// @ts-self-types="./types.d.ts"
// src/jsonrpc/index.ts
import { LosslessNumber, isInteger, isLosslessNumber, parse, stringify } from "lossless-json";
function encode_request(value) {
  const text = stringify(value, (_, item) => {
    if (typeof item === "number" && (!Number.isFinite(item) || Number.isInteger(item) && !Number.isSafeInteger(item))) {
      throw new TypeError("Expected a finite number; use bigint for unsafe integers");
    }
    if (typeof item === "function" || typeof item === "symbol") {
      throw new TypeError("Expected JSON data");
    }
    if (item && typeof item === "object") {
      const proto = Object.getPrototypeOf(item);
      if (isLosslessNumber(item) || typeof item.toJSON === "function" || !Array.isArray(item) && proto !== null && Object.getPrototypeOf(proto) !== null) {
        throw new TypeError("Expected plain JSON data or primitive bigint");
      }
    }
    return item;
  });
  if (text === void 0) throw new TypeError("Expected JSON data");
  return text;
}
function tokens(text) {
  return parse(text, null, {
    onDuplicateKey: ({ newValue }) => newValue,
    parseNumber(token) {
      if (!isInteger(token)) return new LosslessNumber(token);
      const n = Number(token);
      return Number.isSafeInteger(n) ? n : BigInt(token);
    }
  });
}
function payload(value) {
  if (value instanceof LosslessNumber) {
    const n = Number(value.value);
    if (!Number.isFinite(n)) throw new RangeError("Expected a finite JSON number");
    return n;
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) value[key] = payload(value[key]);
  }
  return value;
}
function parse_json(text) {
  return payload(tokens(text));
}
function create_payload(id, method, params) {
  return {
    jsonrpc: "2.0",
    method,
    id,
    params
  };
}
function is_rpc_error(value) {
  return Number.isSafeInteger(value?.code) && typeof value?.message === "string";
}
function parse_error(text) {
  const error = tokens(text);
  return is_rpc_error(error) ? payload(error) : null;
}
function parse_response(text, is_ack) {
  try {
    const response = tokens(text);
    if (response?.jsonrpc !== "2.0") return null;
    if ("params" in response && !("id" in response) && "result" in response.params) {
      const { subscription: id2, result } = response.params;
      if (typeof id2 !== "string" && !(Number.isSafeInteger(id2) && id2 >= 0)) return null;
      const item = response.method === "qubit.item";
      if (!item && result && typeof result === "object" && "close_stream" in result) {
        if (result.close_stream !== id2 || !Number.isSafeInteger(result.count) || result.count < 0 || result.error != null && !is_rpc_error(result.error))
          return null;
      }
      return { type: "message", item, id: id2, value: payload(result) };
    }
    const { id } = response;
    if (typeof id !== "string" && !Number.isSafeInteger(id)) return null;
    if ("result" in response && !("error" in response)) {
      const value = is_ack?.(id) ? response.result : payload(response.result);
      return { type: "ok", id, value };
    }
    if (!("result" in response) && is_rpc_error(response.error)) {
      return { type: "error", id, value: payload(response.error) };
    }
  } catch {
  }
  return null;
}

// src/util/socket.ts
function create_socket(host, on_message, on_disconnect, options) {
  const WS = options?.WebSocket ?? WebSocket;
  const queue = /* @__PURE__ */ new Map();
  let active;
  let timer;
  let closed = false;
  let delay = 500;
  let retire;
  function connect() {
    const peer = new WS(host);
    function open() {
      active = peer;
      delay = 500;
      for (const [id, data] of queue) {
        if (active !== peer) break;
        queue.delete(id);
        send(id, data);
      }
    }
    function message(event) {
      on_message(event.data);
    }
    function lost() {
      disconnect(new Error("WebSocket disconnected"));
    }
    peer.addEventListener("open", open);
    peer.addEventListener("message", message);
    peer.addEventListener("close", lost);
    peer.addEventListener("error", lost);
    retire = () => {
      retire = () => {
      };
      active = void 0;
      peer.removeEventListener("open", open);
      peer.removeEventListener("message", message);
      peer.removeEventListener("close", lost);
      peer.removeEventListener("error", lost);
      if (peer.readyState === 0) {
        const ignore = () => {
        };
        peer.addEventListener("error", ignore);
        peer.addEventListener("close", () => peer.removeEventListener("error", ignore), { once: true });
      }
      if (peer.readyState !== 3) peer.close();
    };
  }
  function disconnect(error) {
    retire();
    if (closed) return;
    timer = setTimeout(connect, delay);
    delay = Math.min(3e4, delay * 2);
    on_disconnect(error);
  }
  function send(id, data) {
    if (!active) return void queue.set(id, data);
    try {
      active.send(data);
    } catch (cause) {
      disconnect(new Error("WebSocket disconnected during send", { cause }));
    }
  }
  connect();
  return {
    send,
    disconnect,
    queue,
    close() {
      closed = true;
      clearTimeout(timer);
      queue.clear();
      retire();
    }
  };
}

// src/util/subscription_manager.ts
function create_subscription_manager() {
  const listeners = /* @__PURE__ */ new Map();
  const register = (id, data, disconnect) => {
    if (listeners.has(id)) throw new Error("Subscription ID already in use");
    const listener = { data, disconnect };
    listeners.set(id, listener);
    return () => {
      if (listeners.get(id) === listener) listeners.delete(id);
    };
  };
  return {
    register,
    handle(message) {
      listeners.get(message.id)?.data?.(message.value, message.item);
    },
    clear(error) {
      const previous = [...listeners.values()];
      listeners.clear();
      for (const listener of previous) listener.disconnect?.(error);
    }
  };
}

// src/transport/ws.ts
var capacity = 1024;
function ws(host, socket_options) {
  const subscriptions = create_subscription_manager();
  const pending = /* @__PURE__ */ new Map();
  const cancelled = /* @__PURE__ */ new Set();
  let next_id = 0;
  let closed;
  function disconnect(error) {
    cancelled.clear();
    for (const [id, call] of pending) {
      if (!socket.queue.has(id)) call.reject(error);
    }
    subscriptions.clear(error);
  }
  const socket = create_socket(
    host,
    (data) => {
      const message = parse_response(data, (id) => pending.get(id)?.setup === true);
      if (message?.type === "message") return subscriptions.handle(message);
      if (message && typeof message.id === "number" && !socket.queue.has(message.id)) {
        const call = pending.get(message.id);
        if (call) return call.reply(message);
        if (cancelled.delete(message.id)) return;
      }
      socket.disconnect(
        new Error("WebSocket disconnected: cannot correlate RPC reply", {
          cause: message?.type === "error" ? message.value : void 0
        })
      );
    },
    disconnect,
    socket_options
  );
  const request = async (id, payload2, signal, on_ack) => {
    if (closed) throw closed;
    signal?.throwIfAborted();
    const wire = next_id++;
    const data = encode_request({ ...payload2, id: wire, ...on_ack && { "x-qubit-stream": 2 } });
    if (closed) throw closed;
    signal?.throwIfAborted();
    if (pending.size + cancelled.size >= capacity) throw new Error("WebSocket request capacity exhausted");
    return new Promise((resolve, reject) => {
      function release() {
        pending.delete(wire);
        signal?.removeEventListener("abort", abort);
      }
      function abort() {
        if (!socket.queue.delete(wire)) {
          if (on_ack) return;
          cancelled.add(wire);
        }
        release();
        reject(signal?.reason);
      }
      pending.set(wire, {
        setup: !!on_ack,
        reject(error) {
          release();
          reject(error);
        },
        reply(message) {
          release();
          try {
            if (message.type === "ok") on_ack?.(message.value);
            resolve({ ...message, id });
          } catch (error) {
            reject(error);
          }
        }
      });
      signal?.addEventListener("abort", abort, { once: true });
      socket.send(wire, data);
    });
  };
  return {
    query: request,
    mutate: request,
    subscribe: (id, data, lost) => {
      if (closed) throw closed;
      return subscriptions.register(id, data, lost);
    },
    close() {
      if (closed) return;
      closed = new Error("Transport is closed");
      socket.close();
      disconnect(closed);
    }
  };
}

// src/transport/http.ts
function http_lifetime() {
  const lifetime = new AbortController();
  function request_signal(signal) {
    lifetime.signal.throwIfAborted();
    signal?.throwIfAborted();
    return signal ? AbortSignal.any([lifetime.signal, signal]) : lifetime.signal;
  }
  return { request_signal, close: () => lifetime.abort(new Error("Transport is closed")) };
}
function http(host, http_options) {
  const fetch_impl = http_options?.fetch || fetch;
  const { request_signal, close } = http_lifetime();
  return {
    close,
    query: async (_id, payload2, signal) => {
      const temp_url = new URL(host, "http://example.com");
      temp_url.searchParams.set("input", encodeURIComponent(encode_request(payload2)));
      const url = `${host.replace(/\?.*$/, "")}?${temp_url.searchParams.toString()}`;
      const res = await fetch_impl(url, {
        method: "GET",
        signal: request_signal(signal),
        mode: "cors"
      });
      return parse_response(await res.text());
    },
    mutate: async (_id, payload2, signal) => {
      const res = await fetch_impl(host, {
        method: "POST",
        signal: request_signal(signal),
        mode: "cors",
        headers: { "Content-Type": "application/json" },
        body: encode_request(payload2)
      });
      return parse_response(await res.text());
    }
  };
}

// src/transport/plain_http.ts
function plain_http(base, options) {
  const { request_signal, close } = http_lifetime();
  const request = options?.fetch ?? fetch;
  const [address = "", fragment = ""] = base.split(/(#.*)/s, 2);
  const [root = "", search] = address.split(/\?(.*)/s, 2);
  const prefix = root.replace(/\/+$/, "");
  async function send(method, id, payload2, signal) {
    const active = request_signal(signal);
    const parts = payload2.method.split(".");
    if (parts.includes("")) throw new TypeError("Empty method component in plain HTTP path");
    const path = parts.map(encodeURIComponent).join("/");
    const args = encode_request(payload2.params);
    const query = new URLSearchParams(search);
    if (method === "GET" && args !== "[]") query.set("args", args);
    else query.delete("args");
    const url = `${prefix}/${path}${query.size ? `?${query}` : ""}${fragment}`;
    const response = await request(url, {
      method,
      redirect: "error",
      signal: active,
      ...method === "POST" && { headers: { "Content-Type": "application/json" }, body: args }
    });
    const mime = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
    if (mime === "application/json") {
      const text = await response.text();
      active.throwIfAborted();
      if (response.ok) return { type: "ok", id, value: parse_json(text) };
      try {
        const value = parse_error(text);
        if (value) return { type: "error", id, value };
      } catch {
      }
    }
    if (!response.ok) throw new Error(`Plain HTTP request failed: ${response.status}`);
    throw new TypeError("Expected plain HTTP Content-Type application/json");
  }
  return {
    close,
    query: (id, payload2, signal) => send("GET", id, payload2, signal),
    mutate: (id, payload2, signal) => send("POST", id, payload2, signal)
  };
}

// src/transport/multi.ts
function multi(host, options) {
  const http_client = http(host, options?.http);
  const ws_client = ws(host, options?.ws);
  return {
    query: http_client.query,
    mutate: http_client.mutate,
    subscription_transport: ws_client,
    subscribe: ws_client.subscribe,
    close: () => {
      http_client.close();
      ws_client.close();
    }
  };
}

// src/path_builder.ts
function create_path_builder(handlers, path = []) {
  return new Proxy(
    {},
    {
      get(_, key) {
        if (typeof key !== "string") return void 0;
        const handler = handlers[key];
        if (path.length && Object.hasOwn(handlers, key) && handler) {
          return (...args) => handler([...path], ...args);
        }
        return create_path_builder(handlers, [...path, key]);
      }
    }
  );
}

// src/client.ts
var signal_tag = "@qubit-rs/client/call-signal";
function with_signal(signal) {
  return { [Symbol.toStringTag]: signal_tag, signal };
}
function subscription_error(cause) {
  if (cause instanceof Error) return cause;
  const message = cause && typeof cause === "object" && "message" in cause ? cause.message : void 0;
  const error = new Error(typeof message === "string" ? message : "Subscription failed", { cause });
  if (cause && typeof cause === "object" && "code" in cause) Object.assign(error, { code: cause.code });
  return error;
}
function build_client(client, plugins) {
  let next_id = 0;
  async function send(method, sender, args, signal, on_ack) {
    if (!Number.isSafeInteger(next_id)) throw new Error("RPC request IDs exhausted");
    const id = next_id++;
    const response = await sender(id, create_payload(id, method, args), signal, on_ack);
    if (!response || response.id !== id || response.type === "message") throw new Error("Malformed RPC response");
    if (response.type === "error") throw response.value;
    return response.value;
  }
  function unary(sender) {
    return (method, ...args) => {
      const last = args.at(-1);
      let signal;
      if (last && typeof last === "object" && Symbol.toStringTag in last && last[Symbol.toStringTag] === signal_tag) {
        signal = args.pop().signal;
      }
      return send(method.join("."), sender, args, signal);
    };
  }
  return create_path_builder({
    ...plugins,
    query: unary(client.query),
    mutate: unary(client.mutate),
    subscribe: (path, ...args) => {
      const method = path.join(".");
      const handler = args.pop();
      const { on_data, on_error, on_end } = typeof handler === "function" ? { on_data: handler } : handler;
      const stream = client.subscription_transport ?? client;
      const setup = new AbortController();
      let ended = false;
      let remove;
      let count = 0;
      let expected;
      let failure;
      let unsubscribe;
      function finish(error, remote = false) {
        if (ended) return;
        ended = true;
        setup.abort();
        remove?.();
        if (!remote) unsubscribe?.();
        if (error) on_error?.(error);
        else on_end?.();
      }
      function acknowledge(id) {
        if (remove) return;
        if (typeof id !== "string" && !(typeof id === "number" && Number.isSafeInteger(id) && id >= 0)) {
          throw new Error("Invalid subscription ID in acknowledgement");
        }
        if (!stream.subscribe) throw new Error("Client does not support subscriptions");
        remove = stream.subscribe(
          id,
          (data, item) => {
            if (setup.signal.aborted) return;
            if (!item && data !== null && typeof data === "object" && data.close_stream === id) {
              if (!Number.isSafeInteger(data.count) || data.count < count || expected !== void 0 && expected !== data.count) {
                return finish(new Error("Invalid subscription close count"));
              }
              expected = data.count;
              if (data.error) failure = subscription_error(data.error);
            } else {
              count++;
              try {
                on_data?.(data);
              } catch (cause) {
                return finish(subscription_error(cause));
              }
            }
            if (count === expected) finish(failure, true);
          },
          (error) => finish(error, true)
        );
        unsubscribe = () => send(`${method}_unsub`, stream.query, [id]).catch(() => {
        });
        if (ended) {
          remove();
          if (expected === void 0) unsubscribe();
        } else if (setup.signal.aborted) finish();
      }
      const start = stream.subscribe ? send(method, stream.mutate, args, setup.signal, acknowledge) : Promise.reject(new Error("Client does not support subscriptions"));
      start.then(acknowledge).catch((cause) => {
        if (setup.signal.aborted && cause === setup.signal.reason) finish();
        else finish(subscription_error(cause));
      });
      return () => {
        if (remove) finish();
        else setup.abort();
      };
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
