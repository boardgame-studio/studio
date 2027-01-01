'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { Card, CardTitle } from './card.js';
import { ChartTips } from './chart-tips.js';
import { ChartLegend, ChartTable, type DrawChart, type DrawnChart } from './report-charts.js';

/** Below this, the texts of a chart have no room, and the two are one below the other. */
const LEAST_WIDTH = 270;
const MOST_WIDTH = 560;
/** Before the page is measured, as when a server draws it. About half of a box on a laptop. */
const FIRST_WIDTH = 440;
const GAP = 24;

/** What is below a chart, to tell the two apart. */
export interface ChartName {
  readonly title: string;
  readonly detail: string;
}
type Names = readonly [ChartName, ChartName];

interface PairedCard<Spec> {
  readonly title: string;
  readonly description: string;
  /** `null` where a result has nothing to show. */
  readonly specs: readonly [Spec | null, Spec | null];
}

/** The charts of two results, each pair in one box. */
export function PairedCharts<Spec>({
  sections,
  names,
  draw,
}: {
  sections: readonly { readonly title: string; readonly cards: readonly PairedCard<Spec>[] }[];
  names: Names;
  draw: DrawChart<Spec>;
}) {
  /** The room for a pair, or `null` before it is measured. */
  const [area, setArea] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // Before the browser paints, so that nobody sees the first guess.
  useLayoutEffect(() => {
    if (!root.current) return;
    // The charts are drawn for the width that they have, so their texts always keep their size.
    const observer = new ResizeObserver(([entry]) => {
      setArea(Math.floor(entry?.contentRect.width ?? 0));
    });
    observer.observe(root.current);
    return () => {
      observer.disconnect();
    };
  }, []);
  const { width, layout } = placeOf(area);
  return (
    <ChartTips>
      {/* As wide as the inside of a box. */}
      <div className="px-6">
        <div ref={root} />
      </div>
      {sections.map(({ title, cards }, index) => (
        <section key={index} className="grid gap-3">
          <h2 className="mt-3 text-2xl">{title}</h2>
          {cards.map((card, place) => (
            <Pair key={place} {...{ card, names, draw, width, layout }} />
          ))}
        </section>
      ))}
    </ChartTips>
  );
}

/** How wide each chart of a pair is, and the class that places the two. */
function placeOf(area: number | null): { width: number; layout: string } {
  if (area === null) return { width: FIRST_WIDTH, layout: 'chart-pair' };
  const half = Math.floor((area - GAP) / 2);
  const isBeside = half >= LEAST_WIDTH;
  return {
    width: Math.min(MOST_WIDTH, Math.max(LEAST_WIDTH, isBeside ? half : area)),
    layout: isBeside ? 'chart-pair chart-pair-beside' : 'chart-pair chart-pair-below',
  };
}

function Pair<Spec>({
  card: { title, description, specs },
  names,
  draw,
  width,
  layout,
}: {
  card: PairedCard<Spec>;
  names: Names;
  draw: DrawChart<Spec>;
  width: number;
  layout: string;
}) {
  const charts = specs.map((spec) => (spec === null ? null : draw(title, spec, width)));
  const legends = charts.map((chart) => chart?.legend ?? []);
  const isShared = JSON.stringify(legends[0]) === JSON.stringify(legends[1]);
  const hasPicture = charts.some((chart) => chart !== null && chart.svg !== null);
  return (
    <Card className="grid min-w-0 content-start gap-3">
      <CardTitle>{title}</CardTitle>
      <p className="text-[15px] text-quiet">{description}</p>
      {isShared && <ChartLegend legend={legends[0] ?? []} />}
      <div className={layout}>
        {charts.map((chart, place) => (
          <figure key={place} className="grid min-w-0 content-start gap-2">
            {!isShared && <ChartLegend legend={legends[place] ?? []} />}
            <Picture title={`${title}, ${names[place]?.title ?? ''}`} chart={chart} />
            <figcaption className="text-center text-[15px]">
              <span className="block font-semibold">{names[place]?.title}</span>
              <span className="text-sm text-quiet">{names[place]?.detail}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {hasPicture && (
        <details>
          <summary className="cursor-pointer text-sm text-quiet">Tables</summary>
          <div className={layout}>
            {charts.map(
              (chart, place) =>
                chart && (
                  <figure key={place} className="min-w-0">
                    <ChartTable
                      title={`${title}, ${names[place]?.title ?? ''}`}
                      table={chart.table}
                    />
                    <figcaption className="pt-2 text-center text-sm font-semibold">
                      {names[place]?.title}
                    </figcaption>
                  </figure>
                ),
            )}
          </div>
        </details>
      )}
    </Card>
  );
}

function Picture({ title, chart }: { title: string; chart: DrawnChart | null }) {
  if (chart === null) return <p className="py-10 text-center text-quiet">Nothing to show here</p>;
  if (chart.svg === null) return <ChartTable title={title} table={chart.table} />;
  // Its names are escaped, see `DrawnChart`.
  return <div className="chart" dangerouslySetInnerHTML={{ __html: chart.svg }} />;
}
