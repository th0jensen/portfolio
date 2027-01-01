import assert from 'node:assert/strict';
import { renderToString } from 'ilha';
import AutomataBenchmarks from '../components/automata-benchmarks.tsx';
import report from './automata_bench.json' with { type: 'json' };

Deno.test('Compare renders the recorded sizes and all verified workloads without a live lab', async () => {
  const html = await renderToString(() => <AutomataBenchmarks />);
  assert.doesNotMatch(html, /<canvas|data-blood-mount|data-canvas-space/);
  assert.deepEqual(new Set(report.results.map((row) => row.rule)), new Set([0, 1, 2, 3]));
  for (const engine of [report.haskell, report.blood]) {
    for (const bytes of [engine.raw, engine.gzip]) {
      assert.ok(html.includes((bytes / 1e6).toFixed(2) + ' MB'));
    }
  }
  for (const row of report.results) {
    assert.ok(row.haskell > 0 && row.blood > 0);
    assert.ok(html.includes(row.haskell.toFixed(2) + ' ms'));
    assert.ok(html.includes(row.blood.toFixed(2) + ' ms'));
    assert.ok(html.includes((row.haskell / row.blood).toFixed(1) + '×'));
  }
  assert.ok(html.includes(`${report.results.length * report.steps} verified generations`));
});
