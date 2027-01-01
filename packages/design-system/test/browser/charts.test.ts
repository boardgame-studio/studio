import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import '../../src/theme.css';
import '../../src/report-charts.css';
import { PairedCharts } from '../../src/paired-charts.js';
import { ReportCharts, type DrawnChart } from '../../src/report-charts.js';

/** Draws as the engine does: one mark with a tip, or only a table for an empty chart. */
function draw(title: string, spec: string, width = 760): DrawnChart {
  return {
    svg:
      spec === ''
        ? null
        : `<svg viewBox="0 0 ${width} 100" data-width="${width}"><rect class="part" tabindex="0" data-tip="${title}: ${spec}" width="50" height="50"></rect></svg>`,
    legend: [{ name: spec, color: 1 }],
    table: { head: ['Name', 'Value'], rows: [[title, spec]] },
  };
}

async function show(element: ReactElement, width: number): Promise<HTMLElement> {
  const place = document.createElement('div');
  place.style.width = `${width}px`;
  document.body.append(place);
  const root = createRoot(place);
  onTestFinished(() => {
    root.unmount();
    place.remove();
  });
  await act(async () => {
    root.render(element);
    await Promise.resolve();
  });
  return place;
}

const widths = (place: HTMLElement) =>
  [...place.querySelectorAll('svg')].map((svg) => Number(svg.dataset.width));
const columns = (place: HTMLElement) => {
  const pair = place.querySelector('.chart-pair');
  return pair === null ? 0 : getComputedStyle(pair).gridTemplateColumns.split(' ').length;
};

it('shows each chart with its table, and the tip of a mark', async () => {
  const cards = [
    { title: 'Turns', description: 'How many.', spec: '12' },
    { title: 'Ties', description: 'How often.', spec: '' },
  ];
  const place = await show(
    createElement(ReportCharts<string>, { sections: [{ title: 'Length', cards }], draw }),
    900,
  );
  expect(place.querySelectorAll('svg')).toHaveLength(1);
  // The second has no picture, so its table is there at once.
  expect(place.querySelectorAll('table')).toHaveLength(2);
  expect(place.querySelectorAll('details')).toHaveLength(1);
  await act(async () => {
    place
      .querySelector('rect')
      ?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 5, clientY: 5 }));
    await Promise.resolve();
  });
  expect(place.textContent).toContain('Turns: 12');
});

const pairOf = (specs: [string | null, string | null]) =>
  createElement(PairedCharts<string>, {
    sections: [{ title: 'Length', cards: [{ title: 'Turns', description: 'How many.', specs }] }],
    names: [
      { title: 'First', detail: '100 matches' },
      { title: 'Second', detail: '200 matches' },
    ],
    draw,
  });

it('draws two results for the room that they have', async () => {
  const wide = await show(pairOf(['12', '14']), 900);
  await expect.poll(() => columns(wide)).toBe(2);
  const [first = 0, second] = widths(wide);
  expect(first).toBe(second);
  expect(first).toBeGreaterThan(300);
  expect(first).toBeLessThan(450);

  const narrow = await show(pairOf(['12', '14']), 360);
  // Each on a line of its own, as wide as the place.
  await expect.poll(() => widths(narrow).every((width) => width <= 360)).toBe(true);
  expect(widths(narrow)).toHaveLength(2);
  expect(columns(narrow)).toBe(1);
});

it('says when one of two results has nothing to show', async () => {
  const place = await show(pairOf(['12', null]), 900);
  expect(place.querySelectorAll('svg')).toHaveLength(1);
  expect(place.textContent).toContain('Nothing to show here');
});
