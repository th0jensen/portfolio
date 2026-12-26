// @ts-self-types="./types.d.ts"
// src/util/promise_manager.ts
function create_promise_manager() {
  const promises = /* @__PURE__ */ new Map();
  return {
    /** Send some payload, for a given ID */
    wait_for: (id) => {
      return new Promise((resolve, reject) => {
        promises.set(id, { resolve, reject });
      });
    },
    /** Resolve a response based on an ID */
    resolve: (response) => {
      const handler = promises.get(response.id);
      if (handler) {
        promises.delete(response.id);
        handler.resolve(response);
      }
    },
    reject: (id, reason) => {
      promises.get(id)?.reject(reason);
      promises.delete(id);
    },
    reject_all: (error) => {
      for (const pending of promises.values()) pending.reject(error);
      promises.clear();
    }
  };
}

// src/jsonrpc/index.ts
function create_payload(id, method, params) {
  return {
    jsonrpc: "2.0",
    method,
    id,
    params
  };
}
function parse_response(response) {
  try {
    if (typeof response === "string") {
      response = JSON.parse(response);
    }
    if (response?.jsonrpc !== "2.0") {
      throw new Error("invalid value for `jsonrpc`");
    }
    if ("params" in response && "subscription" in response.params && "result" in response.params) {
      return {
        type: "message",
        id: response.params.subscription,
        value: response.params.result
      };
    }
    if (typeof response?.id !== "number" && typeof response?.id !== "string" && response?.id !== null) {
      throw new Error("missing `id` field from response");
    }
    if ("result" in response && !("error" in response)) {
      return { type: "ok", id: response.id, value: response.result };
    }
    if ("error" in response && !("result" in response)) {
      if (typeof response.error?.code === "number" && typeof response.error?.message === "string") {
        return { type: "error", id: response.id, value: response.error };
      }
      throw new Error("malformed error object in response");
    }
    throw new Error("invalid response object");
  } catch (e) {
    console.error("Error encountered whilst parsing response");
    console.error(e);
    return null;
  }
}

// src/util/socket.ts
function create_socket(host, on_message, options) {
  let socket_open = false;
  let next_timeout = 0.5;
  const queue = /* @__PURE__ */ new Map();
  const WS = options?.WebSocket || WebSocket;
  let socket;
  let retry;
  function new_socket() {
    const current = new WS(host);
    socket = current;
    current.addEventListener("open", () => {
      if (current !== socket) return;
      socket_open = true;
      next_timeout = 0.5;
      for (const payload of queue.values()) {
        current.send(payload);
      }
      queue.clear();
    });
    current.addEventListener("message", (e) => {
      if (current !== socket) return;
      const message = parse_response(e.data);
      if (message) {
        on_message(message);
      }
    });
    current.addEventListener("close", () => {
      if (current !== socket) return;
      socket = void 0;
      socket_open = false;
      retry = setTimeout(() => {
        retry = void 0;
        next_timeout *= 2;
        new_socket();
      }, next_timeout * 1e3);
    });
  }
  new_socket();
  return {
    close: () => {
      clearTimeout(retry);
      queue.clear();
      const current = socket;
      socket = void 0;
      current?.close();
    },
    discard: (id) => queue.delete(id),
    send: (id, payload) => {
      if (!socket || !socket_open) {
        queue.set(id, payload);
      } else {
        socket.send(payload);
      }
    }
  };
}

// src/util/subscription_manager.ts
function create_subscription_manager() {
  let subscriptions = {};
  function get_subscription(id) {
    let subscription = subscriptions[id];
    if (!subscription) {
      subscription = subscriptions[id] = { queue: [] };
    }
    return subscription;
  }
  return {
    /** Handle an incoming message */
    handle: (message) => {
      const subscription = get_subscription(message.id);
      if (!subscription.handler) {
        subscription.queue.push(message.value);
        return;
      }
      subscription.handler(message.value);
    },
    /** Register a handler for when new data arrives for a given subscription. */
    register: (id, handler) => {
      const subscription = get_subscription(id);
      if (subscription.handler) {
        console.error(`attempted to subscribe to a subscription multiple times (subscription ID: ${id})`);
        return;
      }
      subscription.handler = handler;
      for (const value of subscription.queue) {
        if (subscriptions[id] !== subscription) break;
        handler(value);
      }
      subscription.queue = [];
    },
    /** Remove the given subscription. */
    remove: (id) => {
      delete subscriptions[id];
    },
    clear: () => {
      subscriptions = {};
    }
  };
}

// src/transport/ws.ts
function ws(host, socket_options) {
  const subscriptions = create_subscription_manager();
  const requests = create_promise_manager();
  let next_wire_id = 0;
  let closed;
  const socket = create_socket(
    host,
    (message) => {
      if (message.type === "message") {
        subscriptions.handle(message);
      } else if ("id" in message) {
        requests.resolve(message);
      }
    },
    socket_options
  );
  const send_request = async (id, payload, signal) => {
    if (closed) throw closed;
    signal?.throwIfAborted();
    const wire_id = next_wire_id++;
    const result = requests.wait_for(wire_id);
    const abort = () => {
      socket.discard(wire_id);
      requests.reject(wire_id, signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const data = JSON.stringify({ ...payload, id: wire_id });
      if (!closed && !signal?.aborted) socket.send(wire_id, data);
    } catch (error) {
      requests.reject(wire_id, error);
    }
    try {
      return { ...await result, id };
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  };
  return {
    close: () => {
      if (closed) return;
      closed = new Error("Transport is closed");
      requests.reject_all(closed);
      subscriptions.clear();
      socket.close();
    },
    query: send_request,
    mutate: send_request,
    subscribe: (id, on_data) => {
      if (closed) throw closed;
      if (on_data) {
        subscriptions.register(id, on_data);
      }
      return () => {
        subscriptions.remove(id);
      };
    }
  };
}

// src/transport/http.ts
function http(host, http_options) {
  const fetch_impl = http_options?.fetch || fetch;
  return {
    query: async (_id, payload, signal) => {
      signal?.throwIfAborted();
      const temp_url = new URL(host, "http://example.com");
      temp_url.searchParams.set("input", encodeURIComponent(JSON.stringify(payload)));
      const url = `${host.replace(/\?.*$/, "")}?${temp_url.searchParams.toString()}`;
      const res = await fetch_impl(url, {
        method: "GET",
        mode: "cors",
        signal
      });
      const body = await res.json();
      return parse_response(body);
    },
    mutate: async (_id, payload, signal) => {
      signal?.throwIfAborted();
      const res = await fetch_impl(host, {
        method: "POST",
        signal,
        mode: "cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const body = await res.json();
      return parse_response(body);
    }
  };
}

// src/transport/plain_http.ts
import { stringify } from "lossless-json";
var accept = "application/vnd.qubit.tagged+json";
function decode(_key, value) {
  if (typeof value !== "string") return value;
  if (value.startsWith("s")) return value.slice(1);
  if (value.startsWith("r")) return JSON.parse(value.slice(1));
  if (/^i-?(0|[1-9]\d*)$/.test(value)) return BigInt(value.slice(1));
  throw new TypeError("Invalid plain HTTP string tag");
}
function plain_http(base, options) {
  const send = async (verb, id, payload, signal) => {
    signal?.throwIfAborted();
    const path = payload.method.split(".").map(encodeURIComponent).join("/");
    const url = `${base.replace(/\/$/, "")}/${path}`;
    const args = stringify(payload.params, null, void 0, [
      {
        test: (value) => typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value),
        stringify: (value) => value.toExponential()
      }
    ]);
    if (args === void 0) throw new TypeError("Plain HTTP arguments must be JSON serializable");
    const request = options?.fetch ?? fetch;
    const response = verb === "GET" ? await request(args === "[]" ? url : `${url}?${new URLSearchParams({ args })}`, {
      method: verb,
      signal,
      headers: { accept }
    }) : await request(url, {
      method: verb,
      signal,
      headers: { accept, "Content-Type": "application/json" },
      body: args
    });
    if (!response.ok) {
      if (response.headers.get("Content-Type")?.startsWith("application/json")) {
        const error = await response.json();
        if (typeof error?.code === "number" && typeof error.message === "string") {
          return { type: "error", id, value: error };
        }
      }
      throw new Error(`Plain HTTP request failed: ${response.status}`);
    }
    const mime = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (mime !== accept) throw new TypeError(`Expected plain HTTP Content-Type ${accept}`);
    return { type: "ok", id, value: JSON.parse(await response.text(), decode) };
  };
  return {
    query: (id, payload, signal) => send("GET", id, payload, signal),
    mutate: (id, payload, signal) => send("POST", id, payload, signal)
  };
}

// src/transport/multi.ts
function multi(host, options) {
  const lifetime = new AbortController();
  const fetch_impl = options?.http?.fetch ?? fetch;
  const http_client = http(host, {
    fetch: (input, init) => {
      lifetime.signal.throwIfAborted();
      const signal = init?.signal ? AbortSignal.any([lifetime.signal, init.signal]) : lifetime.signal;
      return fetch_impl(input, { ...init, signal });
    }
  });
  const ws_client = ws(host, options?.ws);
  return {
    close: () => {
      lifetime.abort(new Error("Transport is closed"));
      ws_client.close();
    },
    query: http_client.query,
    mutate: http_client.mutate,
    subscribe: (id, on_data) => {
      return ws_client.subscribe(id, on_data);
    }
  };
}

// src/call_options.ts
var signal_tag = "@qubit-rs/client/call-signal";
function with_signal(signal) {
  return { [Symbol.toStringTag]: signal_tag, signal };
}
function take_signal(args) {
  const last = args.at(-1);
  if (last && typeof last === "object" && Symbol.toStringTag in last && last[Symbol.toStringTag] === signal_tag) {
    args.pop();
    return last.signal;
  }
}

// src/path_builder.ts
function proxy_builder(builder) {
  return new Proxy({}, {
    get(_target, property) {
      return builder(property);
    }
  });
}
function wrap_handlers(handlers, path) {
  const wrapped = {};
  for (const [key, handler] of Object.entries(handlers)) {
    wrapped[key] = (...args) => {
      return handler(path, ...args);
    };
  }
  return wrapped;
}
function create_path_builder(handlers) {
  return proxy_builder((property) => {
    const path = [];
    if (typeof property === "string") {
      path.push(property);
    }
    const proxy = new Proxy(wrap_handlers(handlers, path), {
      get: (target, property2, proxy2) => {
        if (typeof property2 !== "string") {
          console.warn("attempted to access non-string property:", property2);
          return proxy2;
        }
        if (property2 in target) {
          return target[property2];
        }
        path.push(property2);
        return proxy2;
      }
    });
    return proxy;
  });
}

// src/client.ts
var ids_key = /* @__PURE__ */ Symbol.for("@qubit-rs/client/transport-request-ids");
var registry = globalThis;
registry[ids_key] ??= /* @__PURE__ */ new WeakMap();
var next_request_id = registry[ids_key];
function get_handlers(handler) {
  let on_data = (_) => {
  };
  let on_error = (_) => {
  };
  let on_end = () => {
  };
  if (typeof handler === "function") {
    on_data = handler;
  } else {
    if (handler?.on_data) {
      on_data = handler.on_data;
    }
    if (handler?.on_error) {
      on_error = handler.on_error;
    }
    if (handler?.on_end) {
      on_end = handler.on_end;
    }
  }
  return { on_data, on_error, on_end };
}
function subscription_error(cause) {
  if (cause instanceof Error) return cause;
  const message = cause && typeof cause === "object" && "message" in cause ? cause.message : void 0;
  return new Error(typeof message === "string" ? message : "Subscription failed", { cause });
}
function build_client(client, plugins) {
  async function send(method, sender, args, signal) {
    const id = next_request_id.get(client) ?? 0;
    next_request_id.set(client, id + 1);
    const payload = create_payload(id, method.join("."), args);
    const response = await sender(id, payload, signal);
    if (response === null) {
      throw new Error("malformed response from the API");
    }
    if (response.type !== "ok") {
      throw response.value;
    }
    return response.value;
  }
  return create_path_builder({
    ...plugins ?? {},
    query: (method, ...args) => {
      return send(method, client.query, args, take_signal(args));
    },
    mutate: async (method, ...args) => {
      return send(method, client.mutate, args, take_signal(args));
    },
    subscribe: (method, ...args) => {
      const { on_data, on_error, on_end } = get_handlers(args.pop());
      const setup = send(method, client.mutate, args).then((subscription_id) => {
        let count = 0;
        let required_count = null;
        let terminal_error;
        if (typeof subscription_id !== "string" && typeof subscription_id !== "number") {
          throw new Error("cannot subscribe to subscription");
        }
        if (!client.subscribe) {
          throw new Error("client does not support subscriptions");
        }
        const remove = client.subscribe(subscription_id, (data) => {
          if (ended) return;
          if (data !== null && typeof data === "object" && "close_stream" in data && data.close_stream === subscription_id) {
            required_count = data.count;
            if (data.error) terminal_error = subscription_error(data.error);
          } else {
            count += 1;
            if (on_data) {
              on_data(data);
            }
          }
          if (count === required_count) {
            unsubscribe();
          }
        });
        return () => {
          remove();
          if (required_count === null) {
            const unsubscribe_method = [...method.slice(0, -1), `${method.at(-1)}_unsub`];
            send(unsubscribe_method, client.query, [subscription_id]).catch(() => {
            });
          }
          if (terminal_error) on_error(terminal_error);
          else on_end();
        };
      }).catch((error) => {
        on_error(subscription_error(error));
      });
      let ended = false;
      const unsubscribe = () => {
        if (ended) return;
        ended = true;
        setup.then((cleanup) => cleanup?.());
      };
      return unsubscribe;
    }
  });
}
export {
  build_client,
  http,
  multi,
  plain_http,
  with_signal,
  ws
};
