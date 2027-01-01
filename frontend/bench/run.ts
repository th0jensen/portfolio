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
  async function sample(engine: 'haskell' | 'blood', verify: boolean) {
    if (engine === 'haskell') {
      let grid = await haskell.createGrid(size, size);
      const view = () => new Int32Array(haskell.memory.buffer, grid.pointer, cells.length);
      view().set(cells);
      const start = performance.now();
      for (let i = 0; i < steps; i++) {
        grid = await haskell.nextGrid(grid.pointer, rule);
        if (verify) reference.push(view().slice());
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
        if (!blood.bench_step(handle)) throw Error('Blood step failed');
        if (verify) {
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

  await sample('haskell', true);
  await sample('blood', true);
  const times = { haskell: [] as number[], blood: [] as number[] };
  const order = ['haskell', 'blood'] as const;
  for (let i = -warmups; i < runs; i++) {
    for (const engine of i % 2 ? order.toReversed() : order) {
      const elapsed = await sample(engine, false);
      if (i >= 0) times[engine].push(elapsed);
    }
  }
  function median(values: number[]) {
    values.sort((a, b) => a - b);
    return Number(((values[runs / 2 - 1] + values[runs / 2]) / 2).toFixed(6));
  }
  const result = { rule, size, haskell: median(times.haskell), blood: median(times.blood) };
  console.log(result);
  return result;
}

const results = [];
for (const rule of [0, 1, 2, 3]) results.push(await measure(rule, 72));
for (const size of [144, 300]) results.push(await measure(0, size));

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
