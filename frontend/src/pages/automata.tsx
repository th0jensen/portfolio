import Automaton from '../islands/automaton_island.tsx';
import BloodAutomaton from '../islands/blood_automaton.tsx';
import { useLocale } from '../lib/locale.ts';

export default function Automata() {
  const isNorwegian = useLocale()() === 'no';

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
              04 / Haskell + Blood → WASM
            </p>
            <h1 class='mt-1 text-[clamp(1.65rem,4vw,2.75rem)] font-bold leading-none tracking-tighter'>
              {isNorwegian ? 'Cellulære automater' : 'Cellular Automata'}
            </h1>
          </div>
        </div>
      </header>

      <div class='automaton-compare mx-auto grid min-h-0 w-full max-w-[110rem] flex-1 grid-cols-1 gap-0 overflow-auto xl:grid-cols-2 xl:overflow-hidden'>
        <section class='automaton-pane flex min-h-[70dvh] min-w-0 flex-col border-border xl:min-h-0 xl:border-r'>
          <div class='flex shrink-0 items-center justify-between gap-3 border-b border-border px-3 py-2'>
            <p class='font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground'>
              {isNorwegian ? 'Opprinnelig Haskell-motor' : 'Original Haskell engine'}
            </p>
            <p class='font-mono text-[0.625rem] uppercase tracking-[0.12em] text-muted-foreground'>
              {isNorwegian ? 'TypeScript-grensesnitt' : 'TypeScript interface'}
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
    </section>
  );
}
