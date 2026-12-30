import type { SimulationReport } from '@boardgame-studio/runtime-batch';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useMemo } from 'react';
import { Badge } from '@boardgame-studio/studio-pages/ui/badge';
import { number } from '../../ui/words.js';
import { comparableOf, compare, type ComparedRow as Row } from './compare.js';
import { botsText } from './words.js';

const VERDICTS = {
  higher: { text: 'Higher', icon: ArrowUp },
  lower: { text: 'Lower', icon: ArrowDown },
};

/** Two results beside each other, and which differences are more than chance. */
export function Compared({
  first,
  second,
  secondInfo,
}: {
  first: SimulationReport;
  second: SimulationReport;
  secondInfo: SimulationInfo;
}) {
  const groups = useMemo(() => compare(comparableOf(first), comparableOf(second)), [first, second]);
  const matches = [first.summary.matches, second.summary.matches];
  const names = [
    'This result',
    `Version ${secondInfo.version}, ${secondInfo.title ?? botsText(second.botNames)}`,
  ];
  const settings = differences(first, second);
  return (
    <div className="grid gap-4">
      {settings.length > 0 && (
        <p>
          The two results also differ in {settings.join(' and ')}, so a difference may come from
          that.
        </p>
      )}
      <div
        className="overflow-x-auto"
        tabIndex={0}
        role="group"
        aria-label="The two results beside each other"
      >
        <table className="w-full min-w-130 text-right text-[15px] tabular-nums [&_td]:border-t [&_td]:border-line [&_td]:py-2.5 [&_td]:pl-4 [&_th]:py-2 [&_th]:pl-4 [&_th]:font-medium [&_th:first-child]:pl-0 [&_th:first-child]:text-left [&_thead_th]:align-bottom [&_thead_th]:text-quiet">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Number</span>
              </th>
              {names.map((name, index) => (
                <th key={name} scope="col">
                  {name}
                  <span className="block text-sm font-normal">
                    {number(matches[index] ?? 0)} matches
                  </span>
                </th>
              ))}
              <th scope="col">Difference</th>
            </tr>
          </thead>
          {groups.map(({ title, rows }) => (
            <tbody key={title}>
              <tr>
                <th scope="rowgroup" colSpan={4} className="pt-5! font-display font-bold!">
                  {title}
                </th>
              </tr>
              {rows.map((row) => (
                <tr key={row.name}>
                  <th scope="row" className="border-t border-line">
                    {row.name}
                  </th>
                  <td>{shown(row, row.values[0])}</td>
                  <td>{shown(row, row.values[1])}</td>
                  <td>
                    <Verdict row={row} />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="text-sm text-quiet">
        &ldquo;Higher&rdquo; and &ldquo;lower&rdquo; are about the second column, for differences
        that chance would give less than once in 100 times. For the others, chance is a good
        explanation. More matches show smaller differences.
      </p>
    </div>
  );
}

function Verdict({ row: { verdict } }: { row: Row }) {
  if (verdict === 'unclear') return <span className="text-quiet">Not clear</span>;
  const { text, icon: Icon } = VERDICTS[verdict];
  return (
    <Badge tone="learn">
      <Icon aria-hidden />
      {text}
    </Badge>
  );
}

function shown({ kind }: Row, value: number | null): string {
  if (value === null) return '–';
  return kind === 'share' ? `${(value * 100).toFixed(1)}%` : number(value);
}

/** What else differs between two results than the game. */
function differences(
  { experiment: a }: SimulationReport,
  { experiment: b }: SimulationReport,
): string[] {
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  return [
    ...(same(a.bots, b.bots) ? [] : ['the bots']),
    ...(same(a.options ?? {}, b.options ?? {}) ? [] : ['the options']),
    ...(a.rotateSeats === b.rotateSeats ? [] : ['whether the bots change seats']),
  ];
}
