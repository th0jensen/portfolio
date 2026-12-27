// @ts-self-types="./types.d.ts"
// src/jsonrpc/index.ts
import { LosslessNumber, compareNumber, isInteger, parse } from "lossless-json";
var subscription_rpc = /* @__PURE__ */ Symbol.for("@qubit-rs/client/subscription-rpc");
function encode_request(value) {
  const { rawJSON } = JSON;
  const numbers = [];
  const json = JSON.stringify(value, (_, item) => {
    let n = item;
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      try {
        Number.prototype.valueOf.call(item);
      } catch {
        try {
          n = BigInt.prototype.valueOf.call(item);
        } catch {
          return item;
        }
      }
      if (n === item) n = +item;
    }
    let digits;
    if (typeof n === "bigint") digits = String(n);
    else if (typeof n === "number") {
      if (!Number.isFinite(n)) throw new TypeError("RPC number arguments must be finite");
      if (n === 0 && !rawJSON) digits = "0";
      else if (Number.isInteger(n) && !Number.isSafeInteger(n)) digits = n.toExponential();
      else return n;
    } else return n;
    if (rawJSON) return rawJSON(digits);
    numbers.push(digits);
    return 0;
  });
  if (json === void 0) throw new TypeError("RPC arguments must be JSON serializable");
  if (!numbers.length) return json;
  let index = 0;
  return json.replace(/"(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*/g, (token) => {
    if (token !== "0") return token;
    const digits = numbers[index++];
    if (digits === void 0) throw new TypeError("Unexpected zero in RPC arguments");
    return digits;
  });
}
function create_payload(id, method, params) {
  return {
    jsonrpc: "2.0",
    method,
    id,
    params
  };
}
var rounded_fields = new Map(
  ["id", "code", "subscription", "result", "close_stream", "count"].map((key) => [key, /* @__PURE__ */ new WeakSet()])
);
function parse_json(text) {
  return parse(
    text,
    function(key, value) {
      if (!(value instanceof LosslessNumber)) return value;
      rounded_fields.get(key)?.add(this);
      return Number(value.value);
    },
    {
      parseNumber(token) {
        const value = Number(token);
        if (isInteger(token)) return Number.isSafeInteger(value) ? value : BigInt(token);
        if (Number.isSafeInteger(value) && compareNumber(token, String(value)) !== 0) return new LosslessNumber(token);
        return value;
      },
      // Match JSON.parse when a peer repeats an object key.
      onDuplicateKey: ({ newValue }) => newValue
    }
  );
}
function is_rpc_error(error) {
  return Number.isSafeInteger(error?.code) && !rounded_fields.get("code")?.has(error) && typeof error.message === "string";
}
function is_subscription_id(id) {
  return typeof id === "string" || typeof id === "number" && Number.isSafeInteger(id) && id >= 0;
}
function parse_response(response) {
  try {
    if (typeof response === "string") {
      response = parse_json(response);
    }
    if (response && typeof response === "object" && ("params" in response || "method" in response)) {
      if ("id" in response || "result" in response || "error" in response) {
        throw new Error("mixed RPC reply and notification fields");
      }
      const { method, params } = response;
      const item = method === "qubit.item";
      if (response.jsonrpc !== "2.0" || typeof method !== "string" || !item && !method.endsWith("_notif") || !params || typeof params !== "object" || Array.isArray(params) || !("result" in params) || !is_subscription_id(params.subscription) || rounded_fields.get("subscription")?.has(params)) {
        return "ignored-notification";
      }
      if (!item && params.result?.close_stream === params.subscription) {
        if (rounded_fields.get("close_stream")?.has(params.result) || rounded_fields.get("count")?.has(params.result) || params.result.error && !is_rpc_error(params.result.error))
          return "ignored-notification";
      }
      return { type: "message", id: params.subscription, value: params.result, item };
    }
    if (response?.jsonrpc !== "2.0") {
      throw new Error("invalid value for `jsonrpc`");
    }
    if (typeof response.id === "number" && (!Number.isSafeInteger(response.id) || rounded_fields.get("id")?.has(response))) {
      throw new Error("invalid numeric response ID");
    }
    if ("result" in response && !("error" in response)) {
      if (typeof response.id !== "number" && typeof response.id !== "string") throw new Error("missing response ID");
      if (rounded_fields.get("result")?.has(response))
        return { type: "ok", id: response.id, value: response.result, rounded_result: true };
      return { type: "ok", id: response.id, value: response.result };
    }
    if ("error" in response && !("result" in response)) {
      if (is_rpc_error(response.error)) {
        const id = typeof response.id === "number" || typeof response.id === "string" ? response.id : null;
        return { type: "error", id, value: response.error };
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

// src/util/promise_manager.ts
function create_promise_manager() {
  const promises = /* @__PURE__ */ new Map();
  return {
    /** Send some payload, for a given ID */
    wait_for: (id, on_response) => {
      return new Promise((resolve, reject) => {
        promises.set(id, {
          resolve(response) {
            on_response?.(response);
            resolve(response);
          },
          reject
        });
      });
    },
    /** Resolve a response based on an ID */
    resolve: (response) => {
      if (response.id === null) return;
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
    reject_all: (error, except) => {
      for (const [id, pending] of promises) {
        if (except?.has(id)) continue;
        promises.delete(id);
        pending.reject(error);
      }
    }
  };
}

// src/util/socket.ts
function create_socket(host, on_message, on_disconnect, options) {
  let socket_open = false;
  let next_timeout = 0.5;
  const queue = /* @__PURE__ */ new Map();
  const WS = options?.WebSocket || WebSocket;
  let socket;
  let retry;
  function new_socket() {
    const current = new WS(host);
    socket = current;
    current.addEventListener("error", (event) => {
      if (current !== socket) return;
      disconnect(current, new Error("WebSocket disconnected", { cause: "error" in event ? event.error : void 0 }));
      current.close();
    });
    current.addEventListener("open", () => {
      if (current !== socket) return;
      socket_open = true;
      next_timeout = 0.5;
      for (const [id, payload] of queue) {
        queue.delete(id);
        write(current, payload);
        if (current !== socket) break;
      }
    });
    current.addEventListener("message", (e) => {
      if (current !== socket) return;
      const message = parse_response(e.data);
      if (message === "ignored-notification") return;
      const error = message ? on_message(message, queue) : new Error("WebSocket disconnected: malformed WebSocket response");
      if (error) {
        disconnect(current, error);
        current.close();
      }
    });
    current.addEventListener("close", () => disconnect(current));
  }
  function disconnect(current, error) {
    if (current !== socket) return;
    socket = void 0;
    socket_open = false;
    on_disconnect(queue, error);
    retry = setTimeout(() => {
      retry = void 0;
      next_timeout *= 2;
      new_socket();
    }, next_timeout * 1e3);
  }
  function write(current, payload) {
    try {
      current.send(payload);
    } catch (cause) {
      disconnect(current, new Error("WebSocket disconnected: send failed", { cause }));
      current.close();
    }
  }
  new_socket();
  function connection() {
    if (!socket_open || !socket || socket.readyState >= 2) return void 0;
    return socket;
  }
  return {
    connection,
    reset: (error) => {
      const current = socket;
      if (current) {
        disconnect(current, error);
        current.close();
      }
    },
    close: () => {
      clearTimeout(retry);
      queue.clear();
      const current = socket;
      socket = void 0;
      current?.close();
    },
    discard: (id) => queue.delete(id),
    send: (id, payload) => {
      const current = connection();
      if (!current) {
        queue.set(id, payload);
      } else {
        write(current, payload);
      }
    }
  };
}

// src/util/subscription_manager.ts
function create_subscription_manager() {
  const subscriptions = /* @__PURE__ */ new Map();
  const owners = /* @__PURE__ */ new WeakMap();
  let closed = false;
  function open(id) {
    const subscription = { id, queue: [] };
    subscriptions.set(id, subscription);
    return subscription;
  }
  function release(subscription) {
    if (subscriptions.get(subscription.id) === subscription) subscriptions.delete(subscription.id);
    subscription.queue = [];
    subscription.handler = void 0;
    subscription.loss = void 0;
    subscription.on_disconnect = void 0;
  }
  return {
    acknowledge: (id, scope) => {
      const subscription = open(id);
      owners.set(scope, subscription);
      if (scope.on_ack) {
        subscription.loss = new AbortController();
        scope.on_ack(id, () => release(subscription), subscription.loss.signal);
      }
    },
    can_unsubscribe: (scope) => {
      const owner = owners.get(scope);
      if (!owner) return false;
      const current = subscriptions.get(owner.id);
      return !current || current === owner;
    },
    /** Handle an incoming message */
    handle: (message) => {
      const subscription = subscriptions.get(message.id);
      if (!subscription) return;
      if (!subscription.handler) {
        subscription.queue.push(message);
        return;
      }
      subscription.handler(message.value, message.item);
    },
    /** Register a handler for when new data arrives for a given subscription. */
    register: (id, handler = () => {
    }, on_disconnect, scope) => {
      const subscription = scope ? owners.get(scope) : subscriptions.get(id) ?? open(id);
      if (!subscription || subscription.id !== id)
        throw new Error("Subscription ID does not match its acknowledgement");
      if (subscription.handler) {
        console.error(`attempted to subscribe to a subscription multiple times (subscription ID: ${id})`);
        return () => {
        };
      }
      subscription.handler = handler;
      subscription.on_disconnect = on_disconnect;
      for (const message of subscription.queue) {
        if (closed) break;
        handler(message.value, message.item);
      }
      subscription.queue = [];
      return () => release(subscription);
    },
    clear: (error) => {
      closed = true;
      for (const subscription of subscriptions.values()) {
        if (error) subscription.loss?.abort(error);
        if (error && subscription.on_disconnect) {
          const notify = subscription.on_disconnect;
          queueMicrotask(() => notify(error));
        }
        release(subscription);
      }
    }
  };
}

// src/transport/ws.ts
function ws(host, socket_options) {
  let subscriptions = create_subscription_manager();
  const requests = create_promise_manager();
  let awaiting_reply = /* @__PURE__ */ new Set();
  const cancelled = /* @__PURE__ */ new Map();
  let next_wire_id = 0;
  let closed;
  const socket = create_socket(
    host,
    (message, queued) => {
      if (message.type === "message") {
        subscriptions.handle(message);
      } else if (message.id !== null && !queued.has(message.id) && awaiting_reply.delete(message.id)) {
        requests.resolve(message);
      } else {
        const id = message.id;
        if (typeof id === "number" && Number.isSafeInteger(id) && id >= 0) {
          const word = Math.floor(id / 32);
          const bit = 1 << id % 32;
          const bits = cancelled.get(word) ?? 0;
          if (bits & bit) {
            if (bits === bit) cancelled.delete(word);
            else cancelled.set(word, bits & ~bit);
            return void 0;
          }
        }
        return new Error("WebSocket disconnected: cannot correlate RPC reply", {
          cause: message.type === "error" ? message.value : void 0
        });
      }
      return void 0;
    },
    (queued, error) => {
      awaiting_reply = new Set(queued.keys());
      cancelled.clear();
      subscriptions.clear(error ?? new Error("WebSocket disconnected"));
      subscriptions = create_subscription_manager();
      requests.reject_all(error ?? new Error("WebSocket disconnected before a reply was received"), queued);
    },
    socket_options
  );
  const send_request = async (id, payload, signal) => {
    if (closed) throw closed;
    signal?.throwIfAborted();
    const scope = payload[subscription_rpc];
    const setup_signal = scope?.stopping ? void 0 : scope?.setup_signal;
    setup_signal?.throwIfAborted();
    const wire_id = next_wire_id++;
    const result = requests.wait_for(
      wire_id,
      scope && !scope.stopping ? (response) => {
        if (response.type === "ok" && !response.rounded_result && is_subscription_id(response.value)) {
          scope.owner = socket.connection();
          subscriptions.acknowledge(response.value, scope);
        }
      } : void 0
    );
    const abort = () => {
      const unsent = socket.discard(wire_id);
      requests.reject(wire_id, signal?.reason);
      if (awaiting_reply.delete(wire_id) && !unsent) {
        const word = Math.floor(wire_id / 32);
        const bits = cancelled.get(word);
        if (bits === void 0 && cancelled.size === 128) {
          socket.reset(new Error("WebSocket disconnected: cancellation history is full"));
        } else cancelled.set(word, (bits ?? 0) | 1 << wire_id % 32);
      }
    };
    signal?.addEventListener("abort", abort, { once: true });
    const stop_setup = () => {
      if (socket.discard(wire_id)) {
        awaiting_reply.delete(wire_id);
        requests.reject(wire_id, setup_signal?.reason);
      }
    };
    setup_signal?.addEventListener("abort", stop_setup, { once: true });
    try {
      const data = encode_request({
        ...payload,
        id: wire_id,
        "x-qubit-stream": scope && !scope.stopping ? 2 : void 0
      });
      if (scope?.stopping && (!scope.owner || scope.owner !== socket.connection())) {
        throw new Error("WebSocket disconnected");
      }
      if (scope?.stopping && !subscriptions.can_unsubscribe(scope)) throw new Error("Subscription ID was reused");
      setup_signal?.throwIfAborted();
      if (!closed && !signal?.aborted) {
        awaiting_reply.add(wire_id);
        socket.send(wire_id, data);
      }
    } catch (error) {
      awaiting_reply.delete(wire_id);
      requests.reject(wire_id, error);
    }
    try {
      const reply = await result;
      if (scope && !scope.stopping && reply.type === "ok" && reply.rounded_result)
        throw new Error("Invalid subscription ID in acknowledgement");
      return { ...reply, id };
    } finally {
      signal?.removeEventListener("abort", abort);
      setup_signal?.removeEventListener("abort", stop_setup);
    }
  };
  const subscribe = (id, on_data, on_disconnect, scope) => {
    if (closed) throw closed;
    return subscriptions.register(id, on_data, on_disconnect, scope);
  };
  return {
    close: () => {
      if (closed) return;
      closed = new Error("Transport is closed");
      awaiting_reply.clear();
      cancelled.clear();
      requests.reject_all(closed);
      subscriptions.clear();
      socket.close();
    },
    query: send_request,
    mutate: send_request,
    subscribe,
    for_subscription(setup_signal, on_ack) {
      const scope = { setup_signal, on_ack };
      return {
        mutate: (id, payload, signal) => this.mutate(id, { ...payload, [subscription_rpc]: scope }, signal),
        subscribe: (id, on_data, on_disconnect) => {
          if (!scope.owner || scope.owner !== socket.connection()) throw new Error("WebSocket disconnected");
          if (!this.subscribe) throw new Error("Transport does not support subscriptions");
          return this.subscribe(id, on_data, on_disconnect, scope);
        },
        query: (id, payload, signal) => {
          scope.stopping = true;
          return this.query(id, { ...payload, [subscription_rpc]: scope }, signal);
        }
      };
    }
  };
}

// src/transport/http.ts
function parse_reply(text, id) {
  const reply = parse_response(text);
  if (reply === "ignored-notification" || reply?.type === "message") return null;
  if (reply && reply.id !== id) {
    throw new Error("Cannot correlate HTTP response with RPC request", {
      cause: reply.type === "error" ? reply.value : void 0
    });
  }
  return reply;
}
function http(host, http_options) {
  const fetch_impl = http_options?.fetch || fetch;
  const [address = "", fragment = ""] = host.split(/(#.*)/s, 2);
  const [root = "", search] = address.split(/\?(.*)/s, 2);
  return {
    query: async (id, payload, signal) => {
      signal?.throwIfAborted();
      const query = new URLSearchParams(search);
      query.set("input", encodeURIComponent(encode_request(payload)));
      const url = `${root}?${query}${fragment}`;
      const res = await fetch_impl(url, {
        method: "GET",
        mode: "cors",
        signal
      });
      return parse_reply(await res.text(), id);
    },
    mutate: async (id, payload, signal) => {
      signal?.throwIfAborted();
      const res = await fetch_impl(host, {
        method: "POST",
        signal,
        mode: "cors",
        headers: { "Content-Type": "application/json" },
        body: encode_request(payload)
      });
      return parse_reply(await res.text(), id);
    }
  };
}

// src/transport/plain_http.ts
var accept = "application/vnd.qubit.tagged+json";
function decode(_key, value) {
  if (typeof value !== "string") return value;
  if (value.startsWith("s")) return value.slice(1);
  if (value.startsWith("r")) return parse_json(value.slice(1));
  if (/^i-?(0|[1-9]\d*)$/.test(value)) return BigInt(value.slice(1));
  throw new TypeError("Invalid plain HTTP string tag");
}
function plain_http(base, options) {
  const [address = "", fragment = ""] = base.split(/(#.*)/s, 2);
  const [root = "", search] = address.split(/\?(.*)/s, 2);
  const prefix = root.replace(/\/$/, "");
  const send = async (verb, id, payload, signal) => {
    signal?.throwIfAborted();
    const components = payload.method.split(".");
    if (components.includes("")) throw new TypeError("Empty method component in plain HTTP path");
    const path = components.map(encodeURIComponent).join("/");
    const args = encode_request(payload.params);
    const query = new URLSearchParams(search);
    if (verb === "GET" && args !== "[]") query.set("args", args);
    else query.delete("args");
    const url = `${prefix}/${path}${query.size ? `?${query}` : ""}${fragment}`;
    const request = options?.fetch ?? fetch;
    const response = verb === "GET" ? await request(url, {
      method: verb,
      signal,
      headers: { accept }
    }) : await request(url, {
      method: verb,
      signal,
      headers: { accept, "Content-Type": "application/json" },
      body: args
    });
    const mime = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (!response.ok) {
      if (mime === "application/json") {
        const error = parse_json(await response.text());
        if (is_rpc_error(error)) {
          return { type: "error", id, value: error };
        }
      }
      throw new Error(`Plain HTTP request failed: ${response.status}`);
    }
    if (mime !== accept) throw new TypeError(`Expected plain HTTP Content-Type ${accept}`);
    return { type: "ok", id, value: JSON.parse(await response.text(), decode) };
  };
  return {
    tagged: true,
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
    query: (id, payload, signal) => (payload[subscription_rpc] ? ws_client : http_client).query(id, payload, signal),
    mutate: (id, payload, signal) => (payload[subscription_rpc] ? ws_client : http_client).mutate(id, payload, signal),
    subscribe: ws_client.subscribe,
    for_subscription: ws_client.for_subscription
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
var reserved_plugin_names = ["query", "mutate", "subscribe", "bind", "call", "apply", "then"];
function create_path_builder(handlers) {
  function branch(path, target = {}) {
    return new Proxy(target, {
      get(target2, property) {
        if (typeof property !== "string") return Reflect.get(target2, property);
        const child = [...path, property];
        const handler = path.length && Object.hasOwn(handlers, property) && handlers[property];
        if (handler) return branch(child, (...args) => handler([...path], ...args));
        if (typeof target2 === "function" && (property === "call" || property === "apply" || property === "bind")) {
          return branch(child, target2[property].bind(target2));
        }
        return branch(child);
      }
    });
  }
  return branch([]);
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
  for (const name of reserved_plugin_names) {
    if (plugins && Object.hasOwn(plugins, name)) throw new TypeError(`Reserved plugin name: ${name}`);
  }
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
      const controller = new AbortController();
      let ended = false;
      let registering = false;
      let acknowledged = false;
      let count = 0;
      let required_count = null;
      let remove;
      let cleanup;
      const stream = client.for_subscription?.(controller.signal, own) ?? client;
      function disconnect(error) {
        if (ended || count === required_count) return;
        ended = true;
        cleanup = void 0;
        queueMicrotask(() => {
          remove?.();
          on_error(error);
        });
      }
      function own(id, release, loss) {
        acknowledged = true;
        loss?.addEventListener("abort", () => disconnect(loss.reason), { once: true });
        cleanup = () => {
          cleanup = void 0;
          (remove ?? release)?.();
          if (required_count === null) {
            const unsubscribe_method = [...method.slice(0, -1), `${method.at(-1)}_unsub`];
            send(unsubscribe_method, stream.query, [id]).catch(() => {
            });
          }
        };
        if (ended) cleanup();
      }
      function finish(error) {
        if (ended) return;
        ended = true;
        controller.abort();
        if (!registering) cleanup?.();
        const notify = () => error ? on_error(error) : on_end();
        if (registering) queueMicrotask(notify);
        else notify();
      }
      send(method, stream.mutate, args).then((subscription_id) => {
        let pending = 0;
        let terminal_error;
        if (!is_subscription_id(subscription_id)) throw new Error("Invalid subscription ID in acknowledgement");
        if (!acknowledged) own(subscription_id);
        if (ended) return;
        if (!stream.subscribe) {
          throw new Error("client does not support subscriptions");
        }
        registering = true;
        try {
          remove = stream.subscribe(
            subscription_id,
            (data, item) => {
              if (ended || count === required_count) return;
              if (!item && data !== null && typeof data === "object" && "close_stream" in data && data.close_stream === subscription_id) {
                if (!Number.isSafeInteger(data.count) || data.count < count || required_count !== null && required_count !== data.count) {
                  required_count = null;
                  finish(new Error("Invalid subscription close count"));
                  return;
                }
                required_count = data.count;
                if (data.error) terminal_error = subscription_error(data.error);
              } else {
                count += 1;
                try {
                  const result = on_data(data);
                  if (typeof result?.then === "function") {
                    pending++;
                    Promise.resolve(result).then(
                      () => {
                        if (--pending === 0 && count === required_count) finish(terminal_error);
                      },
                      (error) => finish(subscription_error(error))
                    );
                  }
                } catch (error) {
                  finish(subscription_error(error));
                  return;
                }
              }
              if (count === required_count && pending === 0) {
                finish(terminal_error);
              }
            },
            disconnect
          );
        } finally {
          registering = false;
          if (ended) cleanup?.();
        }
      }).catch((error) => {
        if (!ended) finish(subscription_error(error));
      });
      return () => finish();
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
