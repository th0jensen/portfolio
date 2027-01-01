import { atom } from 'ilha';
import BloodMark from '../components/blood-mark.tsx';
import { attachBloodCanvasSync } from '../lib/automaton_compare.ts';
import { start } from '../lib/blood-ui/host.js';
import { useLocale } from '../lib/locale.ts';

type BloodStatus = 'loading' | 'ready' | 'error';

// Ilha re-runs the component and may detach/reattach refs while rendering.
let mountedHost: HTMLDivElement | null = null;
let boot: Promise<void> | null = null;
let stopHost: (() => void) | undefined;
let detachSync: (() => void) | undefined;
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
  detachSync?.();
  detachSync = undefined;
  stopHost?.();
  stopHost = undefined;
  boot = null;
}

function bootBlood(host: HTMLDivElement, locale: () => string): Promise<void> {
  boot ??= Promise.resolve().then(() => {
    ensureSurface(host);
    return start({
      wasmUrl: '/static/automaton/automata.wasm',
      dark: () => document.documentElement.classList.contains('dark'),
      norwegian: () => locale() === 'no',
    });
  }).then((stop) => {
    stopHost = stop;
    const surface = host.querySelector<HTMLElement>('#surface');
    detachSync?.();
    detachSync = surface ? attachBloodCanvasSync(surface) : undefined;
    publishStatus('ready');
  }).catch((error) => {
    boot = null;
    publishStatus('error', error instanceof Error ? error.message : String(error));
  });
  return boot;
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
  const handmade = isNorwegian ? 'Håndlaget motor' : 'Handmade engine';
  const statusLabel = status() === 'loading'
    ? isNorwegian ? 'Laster Blood WASM…' : 'Loading Blood WASM…'
    : status() === 'error'
    ? errorMessage()
    : isNorwegian
    ? 'Forbedret, håndlaget Blood-motor'
    : 'Improved handmade Blood engine';

  return (
    <div
      ref={mountBlood}
      class='blood-automaton relative flex h-full min-h-0 w-full flex-col bg-card'
    >
      <div class='blood-pane-bar flex shrink-0 items-center justify-between gap-3 border-b px-3 py-2'>
        <p class='flex min-w-0 items-center gap-2 font-mono text-[0.625rem] uppercase tracking-[0.16em] text-[var(--blood)]'>
          <BloodMark class='h-3.5 w-[0.62rem] shrink-0' />
          <span class='font-bold tracking-[0.22em]'>Blood</span>
          <span class='hidden truncate text-[var(--blood)]/70 sm:inline'>{handmade}</span>
        </p>
        <p class='hidden truncate font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground sm:block'>
          {statusLabel}
        </p>
      </div>
      <div
        class='relative min-h-0 flex-1'
        data-blood-mount
        data-morph-preserve='children'
      >
        {status() !== 'ready' && (
          <div class='absolute inset-0 z-10 grid place-items-center bg-background/72 px-6 text-center backdrop-blur-[2px]'>
            <div class='flex max-w-sm flex-col items-center gap-3'>
              <BloodMark class='h-8 w-[1.4rem] text-[var(--blood)]' />
              <p class='text-sm font-bold'>{statusLabel}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
