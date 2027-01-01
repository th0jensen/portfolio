import { atom } from 'ilha';
import report from '../lib/automata_bench.json' with { type: 'json' };
import { start } from '../lib/blood-ui/host.js';
import { useLocale } from '../lib/locale.ts';

type BloodStatus = 'loading' | 'ready' | 'error';

// Ilha re-runs the component and may detach/reattach refs while rendering.
let mountedHost: HTMLDivElement | null = null;
let boot: Promise<void> | null = null;
let stopHost: (() => void) | undefined;
let publishStatus: (status: BloodStatus, error?: string) => void = () => {};

function ensureSurface(host: HTMLDivElement): void {
  const mount = host.querySelector<HTMLElement>('[data-blood-mount]');
  if (!mount || mount.querySelector('#surface')) return;
  mount.innerHTML = `
    <div id="surface" class="absolute inset-0" data-height="auto">
      <canvas id="back"></canvas>
      <canvas id="labels"></canvas>
      <div id="access"></div>
    </div>
  `;
}

function shutdownBlood(): void {
  stopHost?.();
  stopHost = undefined;
  boot = null;
}

function bootBlood(host: HTMLDivElement, locale: () => string): Promise<void> {
  if (boot) return boot;
  const pending = Promise.resolve().then(() => {
    ensureSurface(host);
    return start({
      wasmUrl: `/static/automaton/automata.wasm?v=${report.blood.sha256.slice(0, 12)}`,
      dark: () => document.documentElement.classList.contains('dark'),
      norwegian: () => locale() === 'no',
    });
  }).then((stop) => {
    // Switching tabs can unmount the lab while its WASM is still loading.
    if (boot !== pending || !host.isConnected) return stop();
    stopHost = stop;
    publishStatus('ready');
  }).catch((error) => {
    if (boot !== pending) return;
    boot = null;
    publishStatus('error', error instanceof Error ? error.message : String(error));
  });
  boot = pending;
  return pending;
}

export default function BloodAutomaton() {
  const locale = useLocale();
  const status = atom<BloodStatus>('loading');
  const errorMessage = atom('');
  publishStatus = (next, error = '') => {
    status.set(next);
    errorMessage.set(error);
  };

  const mountBlood = (host: HTMLDivElement | null) => {
    mountedHost = host;
    if (!host || typeof window === 'undefined') {
      queueMicrotask(() => {
        if (mountedHost?.isConnected) return;
        shutdownBlood();
      });
      return;
    }

    queueMicrotask(() => {
      if (mountedHost !== host || !host.isConnected) return;
      const liveSurface = host.querySelector('#surface');
      if (boot && stopHost && liveSurface) {
        publishStatus('ready');
        return;
      }
      if (boot && !liveSurface) shutdownBlood();
      void bootBlood(host, () => locale());
    });
  };

  const isNorwegian = locale() === 'no';
  const statusLabel = status() === 'loading'
    ? isNorwegian ? 'Laster Blood WASM…' : 'Loading Blood WASM…'
    : status() === 'error'
    ? errorMessage()
    : '';

  return (
    <div
      ref={mountBlood}
      class='blood-automaton relative flex h-full min-h-0 w-full flex-col bg-card'
    >
      <div
        class='relative min-h-0 flex-1'
        data-blood-mount
        data-morph-preserve='children'
      >
        {status() !== 'ready' && (
          <div class='absolute inset-0 z-10 grid place-items-center bg-background/72 px-6 text-center backdrop-blur-[2px]'>
            <p class='max-w-sm text-sm font-bold'>{statusLabel}</p>
          </div>
        )}
      </div>
    </div>
  );
}
