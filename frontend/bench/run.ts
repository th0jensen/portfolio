import { createHash } from 'node:crypto';
import { cpus } from 'node:os';
import { gzipSync } from 'node:zlib';
import { loadWasm } from '../src/lib/automaton.ts';

type Blood = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  bench_open(size: number, rule: number): bigint;
  bench_row(handle: bigint, row: number): number;
  bench_step(handle: bigint): number;
  bench_close(handle: bigint): void;
};

const cpu = cpus()[0].model;
const haskell = await loadWasm(new URL('../../automaton/', import.meta.url).href);
const { instance } = await WebAssembly.instantiate(Deno.readFileSync(Deno.args[0]), {
  env: { client_pointer: (address: number) => address, client_now: () => performance.now() },
});
const blood = instance.exports as Blood;
const steps = 20;
const runs = 12;
const warmups = 3;

function sizes(file: string) {
  const bytes = Deno.readFileSync('../automaton/' + file);
  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    raw: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
  };
}

// Use the same repeatable mix of valid cell states on both sides, including edges.
function seed(size: number, rule: number) {
  let state = 42;
  return Uint8Array.from({ length: size * size }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * [2, 2, 3, 4][rule]);
  });
}

function bloodRow(handle: bigint, y: number, size: number) {
  const address = blood.bench_row(handle, y);
  if (!address) throw Error('Invalid Blood row');
  return new Uint8Array(blood.memory.buffer, address, size);
}

async function measure(rule: number, size: number) {
  const cells = seed(size, rule);
  const reference: Int32Array[] = [];
  const durations = { haskell: [] as number[], blood: [] as number[] };
  async function sample(engine: 'haskell' | 'blood', phase: 'verify' | 'warmup' | 'time') {
    if (engine === 'haskell') {
      let grid = await haskell.createGrid(size, size);
      const view = () => new Int32Array(haskell.memory.buffer, grid.pointer, cells.length);
      view().set(cells);
      const start = performance.now();
      for (let i = 0; i < steps; i++) {
        const before = performance.now();
        grid = await haskell.nextGrid(grid.pointer, rule);
        if (phase === 'time') durations.haskell.push(performance.now() - before);
        if (phase === 'verify') reference.push(view().slice());
      }
      return (performance.now() - start) / steps;
    }

    const handle = blood.bench_open(size, rule);
    if (!handle) throw Error('Blood grid allocation failed');
    try {
      for (let y = 0; y < size; y++) {
        bloodRow(handle, y, size).set(cells.subarray(y * size, (y + 1) * size));
      }
      const start = performance.now();
      for (let i = 0; i < steps; i++) {
        const before = performance.now();
        if (!blood.bench_step(handle)) throw Error('Blood step failed');
        if (phase === 'time') durations.blood.push(performance.now() - before);
        if (phase === 'verify') {
          for (let y = 0; y < size; y++) {
            const row = bloodRow(handle, y, size);
            for (let x = 0; x < size; x++) {
              if (row[x] !== reference[i][y * size + x]) {
                throw Error(
                  `Rule ${rule}, size ${size}, generation ${i + 1}: mismatch at ${x},${y}`,
                );
              }
            }
          }
        }
      }
      return (performance.now() - start) / steps;
    } finally {
      blood.bench_close(handle);
    }
  }

  await sample('haskell', 'verify');
  await sample('blood', 'verify');
  const times = { haskell: [] as number[], blood: [] as number[] };
  const order = ['haskell', 'blood'] as const;
  for (let i = -warmups; i < runs; i++) {
    for (const engine of i % 2 ? order.toReversed() : order) {
      const elapsed = await sample(engine, i < 0 ? 'warmup' : 'time');
      if (i >= 0) times[engine].push(elapsed);
    }
  }
  function median(values: number[]) {
    values.sort((a, b) => a - b);
    return Number(((values[runs / 2 - 1] + values[runs / 2]) / 2).toFixed(6));
  }
  function p95(values: number[]) {
    values.sort((a, b) => a - b);
    return Number(values[Math.ceil(values.length * 0.95) - 1].toFixed(6));
  }
  const result = {
    rule,
    size,
    haskell: median(times.haskell),
    blood: median(times.blood),
    p95: { haskell: p95(durations.haskell), blood: p95(durations.blood) },
  };
  console.log(result);
  return result;
}

const results = [];
// Sample more densely near the 30, 60 and 120 steps/s thresholds.
const widths = [
  48,
  60,
  72,
  84,
  96,
  108,
  120,
  132,
  144,
  156,
  168,
  192,
  216,
  228,
  240,
  252,
  264,
  288,
  300,
];
for (const size of widths) results.push(await measure(0, size));
for (const rule of [1, 2, 3]) results.push(await measure(rule, 72));

const report = {
  date: new Date().toISOString().slice(0, 10),
  cpu,
  os: Deno.build.os,
  arch: Deno.build.arch,
  deno: Deno.version.deno,
  steps,
  runs,
  warmups,
  haskell: sizes('automaton.wasm'),
  blood: sizes('automata.wasm'),
  results,
};
await Deno.writeTextFile('src/lib/automata_bench.json', JSON.stringify(report, null, 2) + '\n');
