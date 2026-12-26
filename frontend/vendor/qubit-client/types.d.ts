type RpcRequest = {
    jsonrpc: "2.0";
    method: string;
    id: string | number;
    params: unknown;
};
/**
 * A JSONRPC-2.0 error.
 */
type RpcError = {
    code: number;
    message: string;
    data: any;
};
/**
 * An incoming message for a specific subscription
 */
type RpcSubscriptionMessage<T> = {
    type: "message";
    id: string | number;
    value: T;
};
type RpcResponse<T> = {
    type: "ok";
    id: string | number;
    value: T;
} | {
    type: "error";
    id: string | number;
    value: RpcError;
} | RpcSubscriptionMessage<T>;

type SocketOptions = {
    WebSocket: unknown;
};

declare function ws(host: string, socket_options?: SocketOptions): {
    close: () => void;
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<any>>;
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<any>>;
    subscribe: (id: string | number, on_data: ((value: any) => void) | undefined) => () => void;
};

type HttpOptions = {
    fetch?: typeof fetch;
};
declare function http(host: string, http_options?: HttpOptions): {
    query: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    mutate: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
};

/** Call an opt-in plain HTTP router mounted under the given path or absolute URL. */
declare function plain_http(base: string, options?: HttpOptions): {
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown>>;
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown>>;
};

type MultiOptions = {
    ws?: SocketOptions;
    http?: HttpOptions;
};
/**
 * Transport that combines both `http` for query and mutate, and `ws` for subscriptions.
 */
declare function multi(host: string, options?: MultiOptions): {
    close: () => void;
    query: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    mutate: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    subscribe: (id: string | number, on_data: ((value: any) => void) | undefined) => () => void;
};

type ClientBuilder<Server> = (host: string) => Server;
/**
 * Interface required for a transport.
 */
type Transport = {
    /** Permanently close this transport and release its resources, if it owns any. */
    close?: () => void;
    /**
     * Make a request that is a query, meaning that it is safe to be cached.
     */
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    /**
     * Make a request that is a mutation, meaning that it should not be cached.
     */
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    /**
     * Start a subscription, calling `on_data` for every message from the server. An unsubscribe
     * method must be returned, which must terminate the subscription when called.
     */
    subscribe?: (id: string | number, on_data?: (value: any) => void) => () => void;
};

type Query<Args extends any[], Return> = {
    query: (...args: Args) => Promise<Return>;
};

type Mutation<Args extends any[], Return> = {
    mutate: (...args: Args) => Promise<Return>;
};

type StreamHandlers<T> = {
    on_data: (data: T) => void;
    /** For a JSON-RPC rejection, `error.cause` contains the server's code, message, and data. */
    on_error: (error: Error) => void;
    on_end: () => void;
};
type StreamHandler<T> = ((data: T) => void) | Partial<StreamHandlers<T>>;
type StreamUnsubscribe = () => void;
/**
 * Helper type to add handler to a list of arguments, in a way that it will be named.
 */
type AddHandler<Arr extends any[], Item> = [...Arr, handler: StreamHandler<Item>];
type Subscription<Args extends any[], Item> = {
    subscribe: (...args: AddHandler<Args, Item>) => StreamUnsubscribe;
};

declare const signal_tag = "@qubit-rs/client/call-signal";
type SignalOption = {
    readonly [Symbol.toStringTag]: typeof signal_tag;
    readonly signal: AbortSignal;
};
/** Add cancellation to one query or mutation without changing its RPC arguments. */
declare function with_signal(signal: AbortSignal): SignalOption;

/**
 * A handler function which must always take the path, represented as an array of strings.
 */
type HandlerFn<TArgs extends any[], TReturn> = (path: string[], ...args: TArgs) => TReturn;
/**
 * Strips the `path` parameter (first parameter) from a `HandlerFn`. This represents the function
 * that is exposed to the end-user.
 */
type StripPath<F> = F extends HandlerFn<infer TArgs, infer TReturn> ? (...args: TArgs) => TReturn : never;
/**
 * A collection of plugins, meaning handlers that include the path parameter.
 */
type Plugins = Record<string, HandlerFn<any[], any>>;
/**
 * For all available handlers, will produce a handler that has the `path` parameter stripped from
 * it.
 */
type Handlers<THandlers extends Plugins> = {
    [K in keyof THandlers]: StripPath<THandlers[K]>;
};

/**
 * Determines if the provided type has a nested object, or is just made up of functions.
 */
type HasNestedObject<T> = {
    [K in keyof T]: T[K] extends (...args: any[]) => any ? T[K] : never;
};
type AtEdge<T, Yes, No> = T extends HasNestedObject<T> ? Yes : No;
/**
 * Add transport cancellation and plugins to the proxy, not to the handler contract.
 */
type Client<TServer, TPlugins extends Plugins = Record<never, never>> = AtEdge<TServer, {
    [K in keyof TServer & ("query" | "mutate")]: TServer[K] extends (...args: infer A) => infer R ? (...args: [...A, SignalOption]) => R : never;
} & TPlugins, {
    [K in keyof TServer]: Client<TServer[K], TPlugins>;
}> & TServer;
/**
 * Build a new client for a server.
 */
declare function build_client<Server>(client: Transport): Client<Server>;
/**
 * Build a new client and inject the following plugins.
 */
declare function build_client<Server, TPlugins extends Plugins>(transport: Transport, plugins: TPlugins): Client<Server, Handlers<TPlugins>>;

export { type Client, type ClientBuilder, type HandlerFn, type HttpOptions, type MultiOptions, type Mutation, type Plugins, type Query, type SocketOptions, type StreamHandler, type StreamUnsubscribe, type Subscription, type Transport, build_client, http, multi, plain_http, with_signal, ws };
