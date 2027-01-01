import { Card, CardTitle } from './card.js';
import { ChartTips } from './chart-tips.js';

/** A chart as `drawChart` of the engine returns it. Names from the game are escaped in `svg`. */
export interface DrawnChart {
  /** `null` when a table says it better. */
  readonly svg: string | null;
  /** Which color is what. A single series needs none. */
  readonly legend?: readonly { readonly name: string; readonly color: number }[];
  readonly table: {
    readonly head: readonly string[];
    readonly rows: readonly (readonly string[])[];
  };
}

/** Draws a chart. The design system does not know the engine, so the page hands it in. */
export type DrawChart<Spec> = (title: string, spec: Spec, width?: number) => DrawnChart;

interface ChartCard<Spec> {
  readonly title: string;
  readonly description: string;
  readonly spec: Spec;
}

/** The charts of many matches, the same as those in the report of `bgs simulate`. */
export function ReportCharts<Spec>({
  sections,
  draw,
}: {
  sections: readonly { readonly title: string; readonly cards: readonly ChartCard<Spec>[] }[];
  draw: DrawChart<Spec>;
}) {
  return (
    <ChartTips>
      {sections.map(({ title, cards }, index) => (
        // A game may use a title, or a chart, more than once.
        <section key={index} className="grid gap-3">
          <h2 className="mt-3 text-2xl">{title}</h2>
          {/* Beside each other only where a chart fits without scrolling. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,34.5rem),1fr))] items-start gap-5">
            {cards.map((card, place) => (
              <Chart key={place} card={card} draw={draw} />
            ))}
          </div>
        </section>
      ))}
    </ChartTips>
  );
}

function Chart<Spec>({
  card: { title, description, spec },
  draw,
}: {
  card: ChartCard<Spec>;
  draw: DrawChart<Spec>;
}) {
  const { svg, legend = [], table } = draw(title, spec);
  const numbers = <ChartTable title={title} table={table} />;
  return (
    <Card className="grid min-w-0 content-start gap-3">
      <CardTitle>{title}</CardTitle>
      <p className="text-[15px] text-quiet">{description}</p>
      <ChartLegend legend={legend} />
      {svg === null ? (
        numbers
      ) : (
        <>
          {/* Its names are escaped, see `DrawnChart`. */}
          <div className="chart" dangerouslySetInnerHTML={{ __html: svg }} />
          <details>
            <summary className="cursor-pointer text-sm text-quiet">Table</summary>
            {numbers}
          </details>
        </>
      )}
    </Card>
  );
}

/** Which color is what. A single series needs none. */
export function ChartLegend({ legend }: { legend: NonNullable<DrawnChart['legend']> }) {
  if (legend.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {legend.map(({ name, color }) => (
        <li key={color} className="flex items-center gap-1.5">
          <span aria-hidden className={`chart-key key-${color}`} />
          {name}
        </li>
      ))}
    </ul>
  );
}

export function ChartTable({ title, table }: { title: string; table: DrawnChart['table'] }) {
  return (
    <div className="chart-table" tabIndex={0} role="group" aria-label={`${title}, as a table`}>
      <table>
        <thead>
          <tr>
            {table.head.map((name, index) => (
              <th key={index} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {row.map((value, column) => (
                <td key={column}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
