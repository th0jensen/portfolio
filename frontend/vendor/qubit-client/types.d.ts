declare const subscription_rpc: unique symbol;
type SubscriptionScope = {
    owner?: WebSocket;
    stopping?: boolean;
    setup_signal?: AbortSignal;
    on_ack?: (id: string | number, release: () => void, loss?: AbortSignal) => void;
};
type RpcRequest = {
    [subscription_rpc]?: SubscriptionScope;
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
    item?: boolean;
};
type RpcResponse<T> = {
    type: "ok";
    id: string | number;
    value: T;
    rounded_result?: true;
} | {
    type: "error";
    id: string | number | null;
    value: RpcError;
} | RpcSubscriptionMessage<T>;

type SocketOptions = {
    WebSocket: unknown;
};

declare function ws(host: string, socket_options?: SocketOptions): {
    close: () => void;
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<any>>;
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<any>>;
    subscribe: (id: string | number, on_data?: (value: any, item?: boolean) => void, on_disconnect?: (error: Error) => void, scope?: SubscriptionScope) => () => void;
    for_subscription(this: Transport, setup_signal?: AbortSignal, on_ack?: SubscriptionScope["on_ack"]): {
        mutate: (id: string | number, payload: RpcRequest, signal: AbortSignal | undefined) => Promise<RpcResponse<unknown> | null>;
        subscribe: (id: string | number, on_data: ((value: any, item?: boolean) => void) | undefined, on_disconnect: ((error: Error) => void) | undefined) => () => void;
        query: (id: string | number, payload: RpcRequest, signal: AbortSignal | undefined) => Promise<RpcResponse<unknown> | null>;
    };
};

type HttpOptions = {
    fetch?: typeof fetch;
};
declare function http(host: string, http_options?: HttpOptions): {
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<{
        type: "error";
        id: string | number | null;
        value: RpcError;
    } | {
        type: "ok";
        id: string | number;
        value: unknown;
        rounded_result?: true;
    } | null>;
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<{
        type: "error";
        id: string | number | null;
        value: RpcError;
    } | {
        type: "ok";
        id: string | number;
        value: unknown;
        rounded_result?: true;
    } | null>;
};

/** Call an opt-in plain HTTP router mounted under the given path or absolute URL. */
declare function plain_http(base: string, options?: HttpOptions): {
    tagged: true;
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
    query: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<any>> | Promise<{
        type: "error";
        id: string | number | null;
        value: RpcError;
    } | {
        type: "ok";
        id: string | number;
        value: unknown;
        rounded_result?: true;
    } | null>;
    mutate: (id: string | number, payload: RpcRequest, signal?: AbortSignal) => Promise<RpcResponse<any>> | Promise<{
        type: "error";
        id: string | number | null;
        value: RpcError;
    } | {
        type: "ok";
        id: string | number;
        value: unknown;
        rounded_result?: true;
    } | null>;
    subscribe: (id: string | number, on_data?: (value: any, item?: boolean) => void, on_disconnect?: (error: Error) => void, scope?: SubscriptionScope) => () => void;
    for_subscription: (this: Transport, setup_signal?: AbortSignal, on_ack?: SubscriptionScope["on_ack"]) => {
        mutate: (id: string | number, payload: RpcRequest, signal: AbortSignal | undefined) => Promise<RpcResponse<unknown> | null>;
        subscribe: (id: string | number, on_data: ((value: any, item?: boolean) => void) | undefined, on_disconnect: ((error: Error) => void) | undefined) => () => void;
        query: (id: string | number, payload: RpcRequest, signal: AbortSignal | undefined) => Promise<RpcResponse<unknown> | null>;
    };
};

type ClientBuilder<Server> = (host: string) => Server;
/**
 * Interface required for a transport.
 */
type Transport = {
    /** Tagged plain HTTP preserves the generated distinction between number and bigint. */
    readonly tagged?: boolean;
    /** Select the setup, notification and teardown operations for one subscription. */
    for_subscription?: (setup_signal?: AbortSignal, on_ack?: SubscriptionScope["on_ack"]) => Pick<Transport, "mutate" | "subscribe" | "query">;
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
     * Pass `true` as the second callback argument for explicit data frames, even
     * when their value looks like a legacy close marker.
     */
    subscribe?: (id: string | number, on_data?: (value: any, item?: boolean) => void, on_disconnect?: (error: Error) => void, scope?: SubscriptionScope) => () => void;
};

type Query<Args extends any[], Return, Sizes extends boolean = false, SizeArgs extends number = never> = SizeHint<Sizes, SizeArgs> & {
    query: (...args: Args) => Promise<Return>;
};

type Mutation<Args extends any[], Return, Sizes extends boolean = false, SizeArgs extends number = never> = SizeHint<Sizes, SizeArgs> & {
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
type Subscription<Args extends any[], Item, Sizes extends boolean = false, SizeArgs extends number = never> = SizeHint<Sizes, SizeArgs> & {
    subscribe: (...args: AddHandler<Args, Item>) => StreamUnsubscribe;
};

type SizeHint<Result extends boolean, Args extends number = never> = {
    readonly [Symbol.toStringTag]?: [result: Result, argumentIndices: Args];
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
declare const reserved_plugin_names: readonly ["query", "mutate", "subscribe", "bind", "call", "apply", "then"];
type HandlerMap = Record<string, HandlerFn<any[], any>>;
type PluginKey<K> = string extends K ? never : K extends (typeof reserved_plugin_names)[number] ? never : K;
/**
 * Plugins take the path as their first argument. They cannot shadow RPC operations or native call methods,
 * or make a route thenable.
 */
type Plugins = HandlerMap & {
    [K in (typeof reserved_plugin_names)[number]]?: never;
};
/**
 * For all available handlers, will produce a handler that has the `path` parameter stripped from
 * it.
 */
type Handlers<THandlers extends Plugins> = {
    [K in keyof THandlers as PluginKey<K>]: StripPath<THandlers[K]>;
};

/**
 * Determines if the provided type has a nested object, or is just made up of functions.
 */
type HasNestedObject<T> = {
    [K in keyof T & string]: T[K] extends (...args: any[]) => any ? T[K] : never;
};
type AtEdge<T, Yes, No> = T extends HasNestedObject<T> ? Yes : No;
type RpcValue<T, Sizes extends boolean = false> = T extends bigint ? number | bigint : T extends number ? true extends Sizes ? T | bigint : T : T extends (infer Item)[] ? Item[] extends T ? RpcValue<Item, Sizes>[] : RpcFields<T, Sizes> : T extends object ? RpcFields<T, Sizes> : T;
type RpcFields<T, Sizes extends boolean> = {
    [K in keyof T]: RpcValue<T[K], Sizes>;
};
type RpcArgs<A extends unknown[], I extends number> = {
    [K in keyof A]: RpcValue<A[K], K extends `${I}` ? true : false>;
};
type RpcServer<T> = T extends Query<infer A, infer R, infer S, infer I> ? Query<RpcArgs<A, I>, RpcValue<R, S>> : T extends Mutation<infer A, infer R, infer S, infer I> ? Mutation<RpcArgs<A, I>, RpcValue<R, S>> : T extends Subscription<infer A, infer R, infer S, infer I> ? Subscription<RpcArgs<A, I>, RpcValue<R, S>> : {
    [K in keyof T]: RpcServer<T[K]>;
};
/**
 * Add transport cancellation and plugins to the proxy, not to the handler contract.
 */
type ProxyClient<TServer, TPlugins extends Plugins> = AtEdge<TServer, {
    [K in keyof TServer & ("query" | "mutate")]: TServer[K] extends (...args: infer A) => infer R ? (...args: [...A, SignalOption]) => R : never;
} & {
    [K in keyof TPlugins as PluginKey<K>]: TPlugins[K];
}, {
    [K in keyof TServer]: ProxyClient<TServer[K], TPlugins>;
}> & TServer;
type Client<Server, P extends Plugins = Record<never, never>> = ProxyClient<RpcServer<Server>, P>;
type TaggedTransport = Transport & {
    readonly tagged: true;
};
/**
 * Build a new client for a server.
 */
declare function build_client<Server>(client: TaggedTransport): ProxyClient<Server, Record<never, never>>;
declare function build_client<Server>(client: Transport): Client<Server>;
/**
 * Build a new client and inject the following plugins.
 */
declare function build_client<Server, TPlugins extends Plugins>(transport: TaggedTransport, plugins: TPlugins): ProxyClient<Server, Handlers<TPlugins>>;
declare function build_client<Server, TPlugins extends Plugins>(transport: Transport, plugins: TPlugins): Client<Server, Handlers<TPlugins>>;

export { type Client, type ClientBuilder, type HandlerFn, type HttpOptions, type MultiOptions, type Mutation, type Plugins, type Query, type RpcValue as RpcOutput, type SizeHint, type SocketOptions, type StreamHandler, type StreamUnsubscribe, type Subscription, type Transport, build_client, http, multi, plain_http, with_signal, ws };
