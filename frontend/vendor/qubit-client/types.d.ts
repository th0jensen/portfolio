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
    item: boolean;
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
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal, on_ack?: (value: unknown) => void) => Promise<RpcResponse<unknown> | null>;
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal, on_ack?: (value: unknown) => void) => Promise<RpcResponse<unknown> | null>;
    subscribe: (id: string | number, data: ((value: any, item?: boolean) => void) | undefined, lost: ((error: Error) => void) | undefined) => () => void;
    close(): void;
};

type HttpOptions = {
    fetch?: typeof fetch;
};
declare function http(host: string, http_options?: HttpOptions): {
    close: () => void;
    query: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    mutate: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
};

/** Call a plain HTTP router at an absolute URL or a relative mount path. */
declare function plain_http(base: string, options?: HttpOptions): {
    close: () => void;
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
    query: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    mutate: (_id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    subscription_transport: {
        query: (id: string | number, payload: RpcRequest, signal?: AbortSignal, on_ack?: (value: unknown) => void) => Promise<RpcResponse<unknown> | null>;
        mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal, on_ack?: (value: unknown) => void) => Promise<RpcResponse<unknown> | null>;
        subscribe: (id: string | number, data: ((value: any, item?: boolean) => void) | undefined, lost: ((error: Error) => void) | undefined) => () => void;
        close(): void;
    };
    subscribe: (id: string | number, data: ((value: any, item?: boolean) => void) | undefined, lost: ((error: Error) => void) | undefined) => () => void;
    close: () => void;
};

type ClientBuilder<Server> = (host: string) => Server;
/**
 * Interface required for a transport.
 */
type Transport = {
    close?: () => void;
    /** Setup and teardown must use the same connection as notifications. */
    subscription_transport?: Transport;
    /**
     * Make a request that is a query, meaning that it is safe to be cached.
     */
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<unknown> | null>;
    /**
     * Make a request that is a mutation, meaning that it should not be cached.
     */
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal, 
    /** Register synchronously before the first notification can arrive. */
    on_ack?: (value: unknown) => void) => Promise<RpcResponse<unknown> | null>;
    /**
     * Start a subscription, calling `on_data` for every message from the server. An unsubscribe
     * method must be returned, which must terminate the subscription when called.
     */
    subscribe?: (id: string | number, on_data?: (value: any, item?: boolean) => void, on_disconnect?: (error: Error) => void) => () => void;
};

type Query<Args extends any[], Return> = {
    query: (...args: Args) => Promise<Return>;
};

type Mutation<Args extends any[], Return> = {
    mutate: (...args: Args) => Promise<Return>;
};

type StreamHandlers<T> = {
    on_data: (data: T) => void;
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

/** A trailing option distinct from any JSON argument, including { signal: ... }. */
declare function with_signal(signal: AbortSignal): {
    readonly [Symbol.toStringTag]: "@qubit-rs/client/call-signal";
    readonly signal: AbortSignal;
};
type SignalOption = ReturnType<typeof with_signal>;
type Client<T, P = Record<never, never>> = T & (T extends Record<keyof T, (...args: any[]) => any> ? P & {
    [K in keyof T & ("query" | "mutate")]: T[K] extends (...args: infer A) => infer R ? (...args: [...A, SignalOption]) => R : never;
} : {
    [K in keyof T]: Client<T[K], P>;
});
declare function build_client<Server>(client: Transport): Client<Server>;
declare function build_client<Server, TPlugins extends Plugins>(transport: Transport, plugins: TPlugins): Client<Server, Handlers<TPlugins>>;

/** Ordinary JSON has no integer width. Use true when number may also denote a Rust size. */
type RpcOutput<T, Sizes extends boolean = false> = T extends bigint ? number | bigint : T extends number ? true extends Sizes ? T | bigint : T : T extends (infer Item)[] ? Item[] extends T ? RpcOutput<Item, Sizes>[] : RpcFields<T, Sizes> : T extends object ? RpcFields<T, Sizes> : T;
type RpcFields<T, Sizes extends boolean> = {
    [K in keyof T]: RpcOutput<T[K], Sizes>;
};

export { type Client, type ClientBuilder, type HandlerFn, type HttpOptions, type MultiOptions, type Mutation, type Plugins, type Query, type RpcOutput, type SocketOptions, type StreamHandler, type StreamUnsubscribe, type Subscription, type Transport, build_client, http, multi, plain_http, with_signal, ws };
