import assert from 'node:assert/strict';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { mount, renderToString } from 'ilha';
import AutomataBenchmarks from '../components/automata-benchmarks.tsx';
import report from './automata_bench.json' with { type: 'json' };
import { defaultGridSize, maximumGridSize } from './automaton.ts';

const life = report.results.filter((row) => row.rule === 0);
const nextRender = () => new Promise((resolve) => setTimeout(resolve, 0));

Deno.test('Compare reports all rules, shipped sizes and verified generations', async () => {
  const html = await renderToString(AutomataBenchmarks);
  const defaults = report.results.filter((row) => row.size === defaultGridSize);
  assert.deepEqual(defaults.map((row) => row.rule), [0, 1, 2, 3]);
  for (const engine of [report.haskell, report.blood]) {
    for (const bytes of [engine.raw, engine.gzip]) {
      assert.ok(html.includes((bytes / 1e6).toFixed(2) + ' MB'));
    }
  }
  for (const row of defaults) {
    assert.ok(row.haskell > 0 && row.blood > 0);
    assert.ok(html.includes(row.haskell.toFixed(2) + ' ms'));
    assert.ok(html.includes(row.blood.toFixed(2) + ' ms'));
    assert.ok(html.includes((row.haskell / row.blood).toFixed(1) + '×'));
  }
  assert.ok(html.includes(`${report.results.length * report.steps} verified generations`));
});

Deno.test('speed and grid controls use measured Conway steps without mounting either lab', async () => {
  const html = await renderToString(AutomataBenchmarks);
  GlobalRegistrator.register();
  const host = document.createElement('div');
  document.body.append(host);
  let unmount: (() => void) | undefined;
  try {
    host.innerHTML = html;
    unmount = mount(host.firstElementChild!, AutomataBenchmarks, { hydrate: true });
    await nextRender();
    assert.equal(host.querySelector('[aria-pressed="true"]')?.textContent?.trim(), '60');
    for (const rate of [120, 30, 60]) {
      const buttons = host.querySelectorAll('button');
      Array.from(buttons).find((button) => button.textContent?.trim() === String(rate))!.click();
      await nextRender();
      const figures = host.querySelectorAll('figure');
      for (const [index, engine] of (['haskell', 'blood'] as const).entries()) {
        const sizes = life.filter((row) => row.p95[engine] * rate <= 1000).map((row) => row.size);
        const size = Math.max(...sizes);
        assert.equal(
          figures[index].querySelector('strong')?.textContent,
          sizes.length ? `${size} × ${size}` : '—',
        );
      }
    }
    assert.equal(life.at(-1)?.size, maximumGridSize);
    for (const index of [0, life.length - 1]) {
      const slider = host.querySelector<HTMLInputElement>('#bench-size')!;
      slider.value = String(index);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await nextRender();
      const row = life[index];
      assert.equal(host.querySelector('output')?.textContent, `${row.size} × ${row.size}`);
      for (const ms of [row.p95.haskell, row.p95.blood]) {
        assert.ok(host.textContent?.includes(ms.toFixed(2) + ' ms'));
      }
    }
    assert.equal(host.querySelector('canvas, [data-blood-mount], [data-canvas-space]'), null);
  } finally {
    unmount?.();
    host.remove();
    await GlobalRegistrator.unregister();
  }
});
