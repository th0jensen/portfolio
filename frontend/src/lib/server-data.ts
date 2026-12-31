import { atom } from 'ilha';
import type { RpcData, RpcExperienceItem } from './rpc.ts';

type ServerData = { data: RpcData; experience: RpcExperienceItem[] };

let current: ServerData;

export const setServerData = (value: ServerData) => (current = value);

export function useServerData<T>(select: (value: ServerData) => T): T {
  return atom<T>(
    typeof window === 'undefined' ? select(current) : (undefined as T),
  )();
}
