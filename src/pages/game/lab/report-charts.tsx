import {
  drawChart,
  type Chart as Drawn,
  type ViewCard,
  type ViewSection,
} from '@boardgame-studio/runtime-batch';
import { Card, CardTitle } from '@boardgame-studio/studio-pages/ui/card';
import { ChartTips } from './chart-tips.js';
import './report-charts.css';

/**
 * The charts of many matches, the same as those in the report of `bgs simulate`.
 */
export function ReportCharts({ sections }: { sections: readonly ViewSection[] }) {
  return (
    <ChartTips>
      {sections.map(({ title, cards }, index) => (
        // A game may use a title, or a chart, more than once.
        <section key={index} className="grid gap-3">
          <h2 className="mt-3 text-2xl">{title}</h2>
          {/* Beside each other only where a chart fits without scrolling. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,34.5rem),1fr))] items-start gap-5">
            {cards.map((card, place) => (
              <Chart key={place} card={card} />
            ))}
          </div>
        </section>
      ))}
    </ChartTips>
  );
}

function Chart({ card: { title, description, spec } }: { card: ViewCard }) {
  const { svg, legend = [], table } = drawChart(title, spec);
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
          {/* `drawChart` escapes every name that comes from the game. */}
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
export function ChartLegend({ legend }: { legend: NonNullable<Drawn['legend']> }) {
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

export function ChartTable({ title, table }: { title: string; table: Drawn['table'] }) {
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
