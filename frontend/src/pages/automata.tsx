import { atom } from 'ilha';
import BloodMark from '../components/blood-mark.tsx';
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

  const showingBlood = mode() !== 'haskell';

  const tabClass = (value: LabMode) => {
    const selected = mode() === value;
    if (selected && value === 'blood') {
      return 'border-[var(--blood)] bg-[var(--blood)] text-[var(--blood-on)]';
    }
    if (selected) {
      return 'border-primary bg-primary text-primary-foreground';
    }
    if (value === 'blood') {
      return 'border-[var(--blood)]/45 bg-background text-[var(--blood)] hover:border-[var(--blood)]';
    }
    return 'border-border bg-background text-foreground hover:border-foreground/30';
  };

  return (
    <section
      id='automaton'
      class='automaton-page touch-manipulation overscroll-none'
      data-lab-mode={mode()}
    >
      <header class='relative shrink-0 overflow-hidden border-b border-border pt-16'>
        <div class='technical-grid absolute inset-0 opacity-35' />
        <div class='absolute inset-0 bg-[linear-gradient(to_right,hsl(var(--background)/0.98),hsl(var(--background)/0.78))]' />
        {showingBlood && (
          <div class='pointer-events-none absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_80%_20%,color-mix(in_srgb,var(--blood)_22%,transparent),transparent_62%)]' />
        )}
        <div class='relative mx-auto flex h-full w-full max-w-7xl flex-col items-start justify-between gap-4 px-7 py-6 sm:flex-row sm:items-center sm:gap-5 sm:px-9 sm:py-6 lg:px-10 lg:py-4'>
          <div class='min-w-0'>
            {showingBlood
              ? (
                <p class='flex items-center gap-2 font-mono text-[0.625rem] uppercase tracking-[0.18em] text-[var(--blood)]'>
                  <BloodMark class='h-3.5 w-[0.62rem]' />
                  <span>04 / Blood → WASM</span>
                </p>
              )
              : (
                <p class='font-mono text-[0.625rem] uppercase tracking-[0.16em] text-primary'>
                  04 / Haskell → WASM
                </p>
              )}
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
                class={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border px-3 text-[0.75rem] font-bold ${
                  tabClass(value)
                }`}
                onclick={() => chooseMode(value)}
              >
                {value === 'blood' && <BloodMark class='h-3.5 w-[0.62rem]' />}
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
