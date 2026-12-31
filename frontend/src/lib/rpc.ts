import { build_client, http, type RpcOutput } from '@qubit-rs/client';
import type { Data, ExperienceItem, QubitServer } from '../bindings/index.ts';

const origin = typeof window !== 'undefined' ? globalThis.location.origin : '';
const api = build_client<QubitServer>(http(`${origin}/rpc`));
export type RpcData = RpcOutput<Data>;
export type RpcExperienceItem = RpcOutput<ExperienceItem>;
export default api;
