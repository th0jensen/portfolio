import report from '../lib/automata_bench.json' with { type: 'json' };
import { useLocale } from '../lib/locale.ts';

const engines = ['haskell', 'blood'] as const;
const rules = ['Conway’s Life', 'Seeds', 'Brian’s Brain', 'Wireworld'];
const verified = report.results.length * report.steps;
const life = report.results.filter((row) => row.rule === 0);
const highlights = [
  { label: 'WASM', haskell: report.haskell.raw, blood: report.blood.raw, bytes: true },
  { label: 'WASM · gzip', haskell: report.haskell.gzip, blood: report.blood.gzip, bytes: true },
  ...[life[0], life[life.length - 1]].map((row) => ({
    ...row,
    label: `Conway · ${row.size} × ${row.size}`,
    bytes: false,
  })),
];

export default function AutomataBenchmarks() {
  const no = useLocale()() === 'no';
  const number = (n: number, digits = 2) => {
    const text = n.toFixed(digits);
    return no ? text.replace('.', ',') : text;
  };
  const ratio = (haskell: number, blood: number) => number(haskell / blood, 1) + '×';
  const format = (value: number, bytes: boolean) =>
    bytes ? number(value / 1e6) + ' MB' : number(value) + ' ms';

  return (
    <div class='automata-bench min-h-0 flex-1 overflow-y-auto overscroll-contain'>
      <div class='mx-auto max-w-5xl px-4 py-7 sm:px-9 lg:py-10'>
        <div class='flex flex-wrap items-center justify-between gap-3'>
          <h2 class='text-2xl font-bold tracking-tight sm:text-3xl'>
            {no ? 'Før og etter' : 'Before & after'}
          </h2>
          <div class='flex gap-5 font-mono text-xs'>
            <span>
              <i class='bench-dot bg-[var(--haskell)]' />Haskell
            </span>
            <span>
              <i class='bench-dot bg-[var(--blood)]' />Blood
            </span>
          </div>
        </div>

        <div class='my-6 grid grid-cols-2 gap-y-7 border-y border-border py-6 md:grid-cols-4'>
          {highlights.map((metric) => (
            <figure class='text-center even:border-l md:not-first:border-l'>
              <div class='flex justify-center gap-2 sm:gap-5'>
                {engines.map((engine) => (
                  <div class='min-w-16'>
                    <div class='bench-column' aria-hidden='true'>
                      <div
                        class='w-full'
                        style={`background:var(--${engine});height:${
                          100 * metric[engine] / Math.max(metric.haskell, metric.blood)
                        }%`}
                      />
                    </div>
                    <span class='font-mono text-[0.65rem] sm:text-xs'>
                      <span class='sr-only'>{engine === 'blood' ? 'Blood ' : 'Haskell '}</span>
                      {format(metric[engine], metric.bytes)}
                    </span>
                  </div>
                ))}
              </div>
              <figcaption class='mt-2 text-sm font-bold'>
                {metric.label}
                <div class='mt-0.5 text-xs font-normal text-muted-foreground'>
                  {metric.bytes
                    ? `${number(100 * (1 - metric.blood / metric.haskell), 0)}% ${
                      no ? 'mindre' : 'smaller'
                    }`
                    : `${ratio(metric.haskell, metric.blood)} ${no ? 'raskere' : 'faster'}`}
                </div>
              </figcaption>
            </figure>
          ))}
        </div>

        <h3 class='text-xl font-bold tracking-tight'>
          {no ? 'Tid per generasjon' : 'Time per generation'}
        </h3>
        <p class='mt-1 text-sm text-muted-foreground'>
          {no
            ? `Median av ${report.runs} målinger med ${report.steps} generasjoner hver. Lavere er bedre.`
            : `Median of ${report.runs} runs of ${report.steps} generations each. Lower is better.`}
        </p>
        <table class='mt-4 w-full text-right font-mono text-[0.68rem] tabular-nums sm:text-sm'>
          <thead class='text-muted-foreground'>
            <tr>
              <th scope='col' class='text-left'>{no ? 'Regel' : 'Rule'}</th>
              <th scope='col' class='hidden text-left sm:table-cell'>{no ? 'Rutenett' : 'Grid'}</th>
              <th scope='col'>Haskell</th>
              <th scope='col'>Blood</th>
              <th scope='col'>{no ? 'Faktor' : 'Speedup'}</th>
            </tr>
          </thead>
          <tbody>
            {report.results.map((row) => (
              <tr class='border-t border-border'>
                <th scope='row' class='py-2 text-left font-sans text-xs sm:text-sm'>
                  {rules[row.rule]}
                  <span class='block font-mono text-[0.625rem] font-normal text-muted-foreground sm:hidden'>
                    {row.size} × {row.size}
                  </span>
                </th>
                <td class='hidden text-left text-muted-foreground sm:table-cell'>
                  {row.size} × {row.size}
                </td>
                <td>{format(row.haskell, false)}</td>
                <td>{format(row.blood, false)}</td>
                <td class='font-bold'>{ratio(row.haskell, row.blood)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div class='mt-3 space-y-2 border-t border-border pt-5 text-sm leading-relaxed text-muted-foreground'>
          <p class='font-bold text-foreground'>
            {no
              ? `Alle celler var like i samtlige ${verified} kontrollerte generasjoner.`
              : `Every cell matched across all ${verified} verified generations.`}
          </p>
          <p class='font-mono text-xs'>
            {report.date} · {report.cpu} · {report.os} {report.arch} · Deno {report.deno}
          </p>
          <details>
            <summary class='cursor-pointer font-bold text-foreground'>
              {no ? 'Slik målte jeg' : 'How I measured'}
            </summary>
            <p class='mt-2'>
              {no
                ? `Begge motorene startet med de samme cellene. Etter ${report.warmups} oppvarmingsrunder kjørte jeg én motor om gangen og vekslet på hvilken som startet. Jeg sammenlignet hver celle etter hver generasjon i en egen kontrollrunde.`
                : `Both engines started from identical seeded grids. After ${report.warmups} warm-up runs, I timed one engine at a time, alternating which went first. A separate pass checked every cell after each generation.`}
            </p>
            <p class='mt-2'>
              {no
                ? 'Tiden inkluderer kall fra JavaScript til Haskells nextGrid og til Bloods Client.advance via en egen testmodul. Oppstart, lasting og tegning er utelatt. Størrelsene gjelder bare WASM-filene i laben (MB, gzip nivå 9). Blood inkluderer grensesnittet. Haskell bruker et separat TypeScript-grensesnitt.'
                : 'Timings include the JavaScript calls to Haskell’s nextGrid and to Blood’s Client.advance via a benchmark adapter. Loading, startup and rendering are excluded. Sizes cover only the shipped WASM files (decimal MB, gzip level 9). Blood includes its UI. Haskell uses a separate TypeScript interface.'}
            </p>
          </details>
        </div>
      </div>
    </div>
  );
}
