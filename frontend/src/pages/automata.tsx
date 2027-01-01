import { atom } from 'ilha';
import Automaton from '../islands/automaton_island.tsx';
import BloodAutomaton from '../islands/blood_automaton.tsx';
import { type LabMode, setLabMode } from '../lib/automaton_compare.ts';
import { useLocale } from '../lib/locale.ts';

export default function Automata() {
  const isNorwegian = useLocale()() === 'no';
  const mode = atom<LabMode>('blood');
  setLabMode(mode());

  const chooseMode = (next: LabMode) => {
    setLabMode(next);
    mode.set(next);
  };

  const labels = isNorwegian
    ? {
      blood: 'Blood',
      haskell: 'Haskell',
      compare: 'Sammenlign',
      haskellEngine: 'Opprinnelig Haskell-motor',
      haskellUi: 'TypeScript-grensesnitt',
      synced: 'Tegning synkroniseres mellom lerretene',
    }
    : {
      blood: 'Blood',
      haskell: 'Haskell',
      compare: 'Compare',
      haskellEngine: 'Original Haskell engine',
      haskellUi: 'TypeScript interface',
      synced: 'Canvas input is synced between engines',
    };

  return (
    <section
      id='automaton'
      class='automaton-page touch-manipulation overscroll-none'
    >
      <header class='relative shrink-0 overflow-hidden border-b border-border pt-16'>
        <div class='technical-grid absolute inset-0 opacity-35' />
        <div class='absolute inset-0 bg-[linear-gradient(to_right,hsl(var(--background)/0.98),hsl(var(--background)/0.78))]' />
        <div class='relative mx-auto flex h-full w-full max-w-7xl items-center justify-between gap-5 px-7 py-6 sm:px-9 sm:py-6 lg:px-10 lg:py-4'>
          <div class='min-w-0'>
            <p class='font-mono text-[0.625rem] uppercase tracking-[0.16em] text-primary'>
              {mode() === 'haskell' ? '04 / Haskell → WASM' : '04 / Blood → WASM'}
            </p>
            <h1 class='mt-1 text-[clamp(1.65rem,4vw,2.75rem)] font-bold leading-none tracking-tighter'>
              {isNorwegian ? 'Cellulære automater' : 'Cellular Automata'}
            </h1>
          </div>
          <div
            class='flex shrink-0 items-center gap-1'
            role='tablist'
            aria-label={isNorwegian ? 'Motorvisning' : 'Engine view'}
          >
            {(['blood', 'haskell', 'compare'] as const).map((value) => (
              <button
                type='button'
                role='tab'
                aria-selected={mode() === value}
                class={`h-9 cursor-pointer rounded-sm border px-3 text-[0.75rem] font-bold ${
                  mode() === value
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-foreground hover:border-foreground/30'
                }`}
                onclick={() => chooseMode(value)}
              >
                {labels[value]}
              </button>
            ))}
          </div>
        </div>
      </header>

      {mode() === 'compare'
        ? (
          <div class='automaton-compare mx-auto grid min-h-0 w-full max-w-[110rem] flex-1 grid-cols-1 gap-0 overflow-auto xl:grid-cols-2 xl:overflow-hidden'>
            <section class='automaton-pane flex min-h-[70dvh] min-w-0 flex-col border-border xl:min-h-0 xl:border-r'>
              <div class='flex shrink-0 items-center justify-between gap-3 border-b border-border px-3 py-2'>
                <p class='font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground'>
                  {labels.haskellEngine}
                </p>
                <p class='font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground'>
                  {labels.synced}
                </p>
              </div>
              <div class='automaton-island-host min-h-0 flex-1'>
                <Automaton />
              </div>
            </section>

            <section class='automaton-pane flex min-h-[70dvh] min-w-0 flex-col xl:min-h-0'>
              <div class='automaton-island-host min-h-0 flex-1'>
                <BloodAutomaton />
              </div>
            </section>
          </div>
        )
        : (
          <div class='automaton-island-host mx-auto min-h-0 w-full max-w-7xl flex-1 px-0 pb-7 sm:px-4 lg:px-10 lg:pb-0'>
            {mode() === 'haskell' ? <Automaton /> : <BloodAutomaton />}
          </div>
        )}
    </section>
  );
}
