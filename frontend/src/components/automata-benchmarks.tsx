import { atom } from 'ilha';
import report from '../lib/automata_bench.json' with { type: 'json' };
import { automata, defaultGridSize, maximumGridSize } from '../lib/automaton.ts';
import { useLocale } from '../lib/locale.ts';

const engines = ['haskell', 'blood'] as const;
const names = { haskell: 'Haskell', blood: 'Blood' };
const life = report.results.filter((row) => row.rule === 0);
const defaults = report.results.filter((row) => row.size === defaultGridSize);
const verified = report.results.length * report.steps;
const grid = (size: number) => `${size} × ${size}`;

export default function AutomataBenchmarks() {
  const no = useLocale()() === 'no';
  const rate = atom(60);
  // Start where a typical Blood run fits the target but slower steps miss it.
  const start = life.findLastIndex((row) => row.blood <= 1000 / 60 && row.p95.blood > 1000 / 60);
  const selected = atom(start < 0 ? Math.floor(life.length / 2) : start);
  const board = life[selected()];
  const deadline = 1000 / rate();
  const number = (n: number, digits = 2) =>
    n.toLocaleString(no ? 'nb-NO' : 'en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  const time = (ms: number) => number(ms) + ' ms';
  const size = (bytes: number) => number(bytes / 1e6) + ' MB';
  // Only use measured sizes. Timings can be noisy around the deadline.
  const largest = (engine: typeof engines[number]) =>
    life.findLast((row) => row.p95[engine] <= deadline)?.size ?? 0;
  const widths = { haskell: largest('haskell'), blood: largest('blood') };
  const factor = widths.haskell && widths.blood
    ? number((widths.blood / widths.haskell) ** 2, 1)
    : null;

  return (
    <div class='automata-bench min-h-0 flex-1 overflow-y-auto overscroll-contain'>
      <div class='mx-auto max-w-5xl px-4 py-7 sm:px-9 lg:py-10'>
        <div class='flex flex-wrap items-center justify-between gap-3'>
          <h2 class='text-2xl font-bold tracking-tight sm:text-3xl'>
            {no ? 'Hvor stort kan rutenettet bli?' : 'How big can the grid get?'}
          </h2>
          <div
            class='flex items-center gap-1'
            role='group'
            aria-label={no ? 'Målhastighet' : 'Target speed'}
          >
            {[30, 60, 120].map((speed) => (
              <button
                type='button'
                class='h-9 min-w-12 cursor-pointer rounded-sm border border-border px-2 font-mono text-sm hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background'
                aria-pressed={rate() === speed ? 'true' : 'false'}
                onclick={() => rate.set(speed)}
              >
                {speed}
              </button>
            ))}
            <span class='ml-2 text-xs text-muted-foreground'>
              {no ? 'generasjoner/s' : 'generations/s'}
            </span>
          </div>
        </div>
        <p class='mt-2 text-sm text-muted-foreground'>
          {no
            ? `Største testede Conway-rutenett der minst 95 % av stegene tok høyst ${
              time(deadline)
            }. Tegning er utelatt.`
            : `Largest tested Conway grid where at least 95% of steps finished within ${
              time(deadline)
            }. Drawing is excluded.`}
        </p>

        <div class='relative my-6 grid grid-cols-2 border-y border-border py-6' aria-live='polite'>
          {engines.map((engine) => {
            const width = widths[engine];
            return (
              <figure class='text-center' style={`--engine:var(--${engine})`}>
                <div class='bench-grid' aria-hidden='true'>
                  <div style={`width:${100 * width / maximumGridSize}%`} />
                </div>
                <figcaption class='mt-4'>
                  <span class='inline-flex items-center gap-2 text-sm font-bold'>
                    <i class='size-2.5 rounded-[2px] bg-[var(--engine)]' />
                    {names[engine]}
                  </span>
                  <strong class='mt-1 block font-mono text-lg tracking-tight sm:text-2xl'>
                    {width ? grid(width) : '—'}
                  </strong>
                  <span class='text-xs text-muted-foreground'>
                    {width
                      ? `${number(width ** 2, 0)} ${no ? 'celler' : 'cells'}`
                      : no
                      ? 'Ingen treff'
                      : 'No size passed'}
                  </span>
                </figcaption>
              </figure>
            );
          })}
          {factor && (
            <p class='col-span-2 mt-5 text-center text-sm md:absolute md:inset-x-0 md:top-1/2 md:mx-auto md:mt-0 md:w-40 md:-translate-y-1/2'>
              {no ? 'Blood klarte ' : 'Blood handled '}
              <strong class='font-mono md:block md:py-1 md:text-3xl'>{factor}×</strong>
              {no ? ' så mange celler' : ' as many cells'}
            </p>
          )}
        </div>

        <div class='flex items-center justify-between gap-2'>
          <label for='bench-size' class='text-lg font-bold tracking-tight'>
            {no ? 'Holder motorene tempoet?' : 'Can they keep up?'}
          </label>
          <output for='bench-size' class='font-mono text-sm'>{grid(board.size)}</output>
        </div>
        <input
          type='range'
          id='bench-size'
          min='0'
          max={life.length - 1}
          step='1'
          class='mt-2 block h-7 w-full cursor-pointer accent-primary'
          value={selected()}
          aria-valuetext={grid(board.size)}
          oninput={(event: Event) =>
            selected.set((event.currentTarget as HTMLInputElement).valueAsNumber)}
        />
        <div
          aria-hidden='true'
          class='mb-4 flex justify-between text-[0.65rem] font-mono text-muted-foreground'
        >
          <span>{grid(life[0].size)}</span>
          <span>{grid(life[life.length - 1].size)}</span>
        </div>
        <div class='grid grid-cols-2 gap-5 text-sm sm:gap-14' aria-live='polite'>
          {engines.map((engine) => {
            const elapsed = board.p95[engine];
            const fits = elapsed <= deadline;
            return (
              <div class='border-l-2 pl-3' style={`border-color:var(--${engine})`}>
                <p class='font-bold'>{names[engine]}</p>
                <dl class='my-2 space-y-1 font-mono text-xs sm:text-sm'>
                  <div class='flex flex-wrap items-baseline justify-between gap-x-2'>
                    <dt class='font-sans text-muted-foreground'>{no ? 'Typisk' : 'Typical'}</dt>
                    <dd>{time(board[engine])}</dd>
                  </div>
                  <div class='flex flex-wrap items-baseline justify-between gap-x-2'>
                    <dt class='font-sans text-muted-foreground'>
                      {no ? 'Trege steg' : 'Slow steps'} (p95)
                    </dt>
                    <dd>{time(elapsed)}</dd>
                  </div>
                </dl>
                <p class='text-xs font-bold sm:text-sm'>
                  {fits
                    ? no
                      ? `${time(deadline - elapsed)} til overs`
                      : `${time(deadline - elapsed)} to spare`
                    : no
                    ? `${time(elapsed - deadline)} over grensen`
                    : `${time(elapsed - deadline)} over budget`}
                </p>
              </div>
            );
          })}
        </div>
        <p class='mt-5 text-sm text-muted-foreground' aria-live='polite'>
          {engines.map((engine) => {
            const name = names[engine];
            if (board[engine] <= deadline && board.p95[engine] > deadline) {
              return no
                ? `${name} holder vanligvis tempoet, men mer enn 5 % av stegene tar for lang tid. `
                : `${name} usually keeps up, but more than 5% of its steps miss the deadline. `;
            }
            return null;
          })}
        </p>
        <details class='mt-7 border-t border-border py-4'>
          <summary class='cursor-pointer font-bold'>
            {no ? 'Alle regler og filstørrelser' : 'All rules and module sizes'}
          </summary>
          <table class='mt-4 w-full text-right font-mono text-[0.68rem] tabular-nums sm:text-sm'>
            <caption class='pb-3 text-left font-sans text-sm text-muted-foreground'>
              {no ? 'Mediantid per generasjon' : 'Median time per generation'} ·{' '}
              {grid(defaultGridSize)}
            </caption>
            <thead class='text-muted-foreground'>
              <tr>
                <th scope='col' class='text-left'>{no ? 'Regel' : 'Rule'}</th>
                <th scope='col'>Haskell</th>
                <th scope='col'>Blood</th>
                <th scope='col'>{no ? 'Faktor' : 'Speedup'}</th>
              </tr>
            </thead>
            <tbody>
              {defaults.map((row) => (
                <tr class='border-t border-border'>
                  <th scope='row' class='py-2 text-left font-sans'>{automata[row.rule].name}</th>
                  <td>{time(row.haskell)}</td>
                  <td>{time(row.blood)}</td>
                  <td>{number(row.haskell / row.blood, 1)}×</td>
                </tr>
              ))}
            </tbody>
            <tbody>
              <tr class='text-muted-foreground'>
                <th scope='col' class='pt-4 text-left'>WASM</th>
                <th scope='col' class='pt-4'>Haskell</th>
                <th scope='col' class='pt-4'>Blood</th>
                <th scope='col' class='pt-4'>{no ? 'Endring' : 'Change'}</th>
              </tr>
              {(['raw', 'gzip'] as const).map((key) => (
                <tr class='border-t border-border'>
                  <th scope='row' class='py-2 text-left font-sans'>
                    {key === 'gzip' ? 'gzip' : no ? 'Ukomprimert' : 'Uncompressed'}
                  </th>
                  <td>{size(report.haskell[key])}</td>
                  <td>{size(report.blood[key])}</td>
                  <td>{number(100 * (report.blood[key] / report.haskell[key] - 1), 0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <details class='space-y-3 border-t border-border py-4 text-sm leading-relaxed text-muted-foreground'>
          <summary class='cursor-pointer text-base font-bold text-foreground'>
            {no ? 'Slik målte jeg' : 'How I measured'}
          </summary>
          <p class='font-mono text-xs'>
            {report.date} · {report.cpu} · {report.os} {report.arch} · Deno {report.deno}
          </p>
          <p>
            {no
              ? `Begge motorene startet med de samme cellene. Etter ${report.warmups} oppvarmingsrunder kjørte jeg ${report.runs} runder med ${report.steps} generasjoner og vekslet på hvilken motor som startet. Alle celler var like i samtlige ${verified} kontrollerte generasjoner i en egen test.`
              : `Both engines started from identical seeded grids. After ${report.warmups} warm-ups I timed ${report.runs} batches of ${report.steps} generations, alternating which engine went first. Every cell matched across all ${verified} verified generations in a separate pass.`}
          </p>
          <p>
            {no
              ? `Typisk tid er medianen av gjennomsnittstiden per steg i hver runde. 95 % av de ${
                report.runs * report.steps
              } målte stegene tok høyst tiden merket p95. Skyveknappen viser de ${life.length} målte størrelsene.`
              : `Typical time is the median of the per-batch averages. At least 95% of the ${
                report.runs * report.steps
              } timed steps finished in the time marked p95 or less. The slider uses all ${life.length} measured sizes.`}
          </p>
          <p>
            {no
              ? 'Rutenettene vises i samme målestokk. Tiden varierer mellom målingene, så et mindre rutenett kan av og til overskride grensen. Tegning i nettleseren kan også redusere hastigheten.'
              : 'Both grids use the same scale. Timing varies between runs, so a smaller grid can occasionally miss the deadline. In the browser, drawing can also reduce playback speed.'}
          </p>
          <p>
            {no
              ? 'Tiden inkluderer kall fra JavaScript til Haskells nextGrid og til Bloods Client.advance via en egen testmodul. Oppstart og lasting er utelatt. Størrelsene gjelder bare WASM-filene i laben (MB, gzip nivå 9). Blood inkluderer grensesnittet. Haskell bruker et separat TypeScript-grensesnitt.'
              : 'Timings include the JavaScript calls to Haskell’s nextGrid and to Blood’s Client.advance via a benchmark adapter. Loading and startup are excluded. Sizes cover only the shipped WASM files (decimal MB, gzip level 9). Blood includes its UI. Haskell uses a separate TypeScript interface.'}
          </p>
        </details>
      </div>
    </div>
  );
}
