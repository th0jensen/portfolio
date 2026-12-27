import { atom, type AtomHandle } from 'ilha';
import type { RpcExperienceItem as ExperienceItem } from './rpc.ts';

type ExperienceSnapshot = {
  version: number;
  items: ExperienceItem[];
  refreshing: boolean;
};

let latest: ExperienceItem[] | null = null;
let syncing = false;
const mounted = new Map<object, AtomHandle<ExperienceItem[] | null>>();

export function useExperience(initial: ExperienceItem[]): ExperienceItem[] {
  // Live stats arrive from the server after SSR and must not add a snapshot.
  const live = atom<ExperienceItem[] | null>(latest, { snapshot: false });
  if (typeof window !== 'undefined') {
    mounted.set(live.atom, live);
    startSync();
  }
  return live() ?? initial;
}

function publish(items: ExperienceItem[]): void {
  latest = items;
  for (const handle of mounted.values()) handle.set(items);
}

function startSync(): void {
  if (syncing || !/^https?:$/.test(globalThis.location?.protocol ?? '')) return;
  syncing = true;
  void syncLoop().finally(() => {
    syncing = false;
  });
}

async function syncLoop(): Promise<void> {
  let since: number | undefined;
  for (let step = 0; step < 32; step++) {
    const url = since === undefined ? '/api/experience' : `/api/experience?since=${since}`;
    let snapshot: ExperienceSnapshot;
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) return;
      snapshot = await response.json() as ExperienceSnapshot;
    } catch {
      return;
    }
    if (Array.isArray(snapshot.items)) publish(snapshot.items);
    if (!snapshot.refreshing) return;
    since = snapshot.version;
  }
}
