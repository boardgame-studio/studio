import {
  createView,
  pairViews,
  parseAnalytics,
  parseReport,
  viewOfSimulation,
  type AnalyticsSettings,
  type SimulationReport,
} from '@boardgame-studio/runtime-batch';
import { useGameApi } from '@boardgame-studio/studio-pages';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { ArrowLeft, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '../../ui/button.js';
import { Card, CardTitle } from '../../ui/card.js';
import { Confirm } from '../../ui/dialog.js';
import { SelectField } from '../../ui/field.js';
import { Loading } from '../../ui/state.js';
import { duration, messageOf, number, plural, time } from '../../ui/words.js';
import { useStore } from '../store.js';
import { startTask, useIsRunning } from '../tasks.js';
import { Compared } from './compared.js';
import { Stopped } from './lab-page.js';
import { Failures, KeyMatches, useWatch, type OnWatch } from './key-matches.js';
import { comparisons } from './open-result.js';
import { PairedCharts, type ChartName } from './paired-charts.js';
import { ReportCharts } from './report-charts.js';
import { botsText, keyOf } from './words.js';

interface Result {
  readonly report: SimulationReport;
  readonly analytics: AnalyticsSettings | undefined;
  /** What is wrong with `analytics.json`. */
  readonly problem: string | null;
}

function useResult(info: Pick<SimulationInfo, 'version' | 'name'> | null) {
  const api = useGameApi();
  const [result, setResult] = useState<{ key: string; value: Result | string } | null>(null);
  const key = info && keyOf(info);
  useEffect(() => {
    if (!info || key === null) return;
    let isActive = true;
    void api.simulations
      .read(info)
      .then(({ report: json, analytics: settings }): Result => {
        const report = parseReport(json);
        if (settings === null) return { report, analytics: undefined, problem: null };
        try {
          return { report, analytics: parseAnalytics(settings, report.metrics), problem: null };
        } catch (error) {
          return { report, analytics: undefined, problem: messageOf(error) };
        }
      })
      .catch(messageOf)
      .then((value) => {
        if (isActive) setResult({ key, value });
      });
    return () => {
      isActive = false;
    };
    // The list comes again after each task, and the result stays the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, key]);
  return result?.key === key ? result.value : null;
}

const NOTHING = 'nothing';

/** One result: its charts, and how it differs from another. */
export function ResultPage({
  info,
  others,
  onClose,
  onDeleted,
  onWatch,
  children,
}: {
  info: SimulationInfo;
  others: readonly SimulationInfo[];
  onClose: () => void;
  onDeleted: () => void;
  onWatch: OnWatch;
  children: ReactNode;
}) {
  const api = useGameApi();
  const isRunning = useIsRunning();
  const result = useResult(info);
  const chosen = useStore(comparisons);
  const other = chosen[keyOf(info)] ?? NOTHING;
  const second = others.find((item) => keyOf(item) === other) ?? null;
  const compared = useResult(second);
  const watch = useWatch(info, onWatch);
  const report = result === null || typeof result === 'string' ? null : result.report;
  return (
    <div className="grid gap-5 px-9 py-8 max-md:px-5 max-md:py-6">
      <div className="grid gap-3">
        <button
          type="button"
          className="inline-flex min-h-9 items-center gap-1.5 justify-self-start text-[15px] text-quiet hover:text-ink"
          onClick={onClose}
        >
          <ArrowLeft aria-hidden className="size-4" />
          Simulation Lab
        </button>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="grid gap-1">
            <h2 className="flex flex-wrap items-center gap-3 text-2xl">
              {botsText(info.bots)}
              <Stopped info={info} />
            </h2>
            <p className="text-quiet">
              Version {info.version}, {time(info.savedAt)}
              {report && `, took ${duration(report.duration)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button
              disabled={isRunning}
              title="Send it to the Simulation Lab of the platform, where only you see it"
              onClick={() => {
                void startTask({ kind: 'upload-result', ...pick(info) }).then((wrong) => {
                  if (wrong !== null) toast.error(wrong);
                });
              }}
            >
              <Upload aria-hidden />
              Upload
            </Button>
            <Confirm
              trigger={
                <Button look="ghost">
                  <Trash2 aria-hidden />
                  Delete
                </Button>
              }
              title="Delete this result?"
              text="Its two files go from the folder of your game. This cannot be undone. With its seed, you can play the same matches again."
              action="Delete it"
              cancel="Keep it"
              onConfirm={() => {
                api.simulations.delete(info).then(onDeleted, (error: unknown) => {
                  toast.error(messageOf(error));
                });
              }}
            />
          </div>
        </div>
      </div>
      {children}
      {result === null && <Loading label="Loading the result…" />}
      {typeof result === 'string' && (
        <p role="alert" className="text-bad">
          {result}
        </p>
      )}
      {report && result !== null && typeof result !== 'string' && (
        <>
          {report.cancelled && (
            <p className="rounded-xl border border-line bg-raised px-5.5 py-4">
              It was stopped early. The numbers are of the {number(info.matches)} matches that were
              played, out of {number(info.planned)}.
            </p>
          )}
          <Card className="grid gap-4.5">
            <CardTitle>Compare</CardTitle>
            <SelectField
              label="Compare this result with"
              className="max-w-120"
              value={second ? other : NOTHING}
              onValueChange={(next) => {
                comparisons.set({ ...chosen, [keyOf(info)]: next });
              }}
              options={[
                { value: NOTHING, label: 'Nothing' },
                ...others.map((item) => ({
                  value: keyOf(item),
                  label: `Version ${item.version}: ${botsText(item.bots)}, ${plural(item.matches, 'match', 'matches')}, ${time(item.savedAt)}`,
                })),
              ]}
              hint={
                others.length === 0
                  ? 'Change your game and simulate again, to see what the change did.'
                  : undefined
              }
            />
            {second !== null && compared === null && <Loading label="Loading the other result…" />}
            {typeof compared === 'string' && (
              <p role="alert" className="text-bad">
                {compared}
              </p>
            )}
            {second && compared !== null && typeof compared !== 'string' && (
              <Compared first={report} second={compared.report} secondInfo={second} />
            )}
          </Card>
          <KeyMatches report={report} watch={watch} />
          <Failures report={report} watch={watch} />
          {result.problem !== null && (
            <p role="alert" className="rounded-xl border border-line bg-raised px-5.5 py-4">
              <code>analytics.json</code> does not fit, so every chart shows: {result.problem}
            </p>
          )}
          <Charts
            first={result}
            second={compared === null || typeof compared === 'string' ? null : compared}
            names={[
              { title: 'This result', detail: detailOf(info) },
              { title: 'Compared with', detail: second ? detailOf(second) : '' },
            ]}
          />
          <Settings report={report} />
        </>
      )}
    </div>
  );
}

const detailOf = ({ version, bots, matches, savedAt }: SimulationInfo) =>
  `Version ${version}, ${botsText(bots)}, ${plural(matches, 'match', 'matches')}, ${time(savedAt)}`;

const pick = ({ version, name }: SimulationInfo) => ({ version, name });

/** All charts of a result, or each beside the same one of another result. */
function Charts({
  first: { report, analytics },
  second,
  names,
}: {
  first: Result;
  second: Result | null;
  names: readonly [ChartName, ChartName];
}) {
  const sections = useMemo(
    () => createView(viewOfSimulation(report), analytics),
    [report, analytics],
  );
  const pairs = useMemo(
    // `analytics.json` is of the game as it is now, so it chooses the charts of both.
    () => second && pairViews(sections, createView(viewOfSimulation(second.report), analytics)),
    [sections, second, analytics],
  );
  return pairs ? (
    <PairedCharts sections={pairs} names={names} />
  ) : (
    <ReportCharts sections={sections} />
  );
}

function Settings({
  report: {
    experiment,
    botNames,
    game: { commit, hasChanges },
  },
}: {
  report: SimulationReport;
}) {
  const options = (experiment.options ?? {}) as Readonly<Record<string, unknown>>;
  const rows: (readonly [string, string])[] = [
    ['Matches', number(experiment.matches)],
    ...botNames.map((name, index) => [`Bot ${index + 1}`, name] as const),
    ['Seats', experiment.rotateSeats === true ? 'Change after each match' : 'Stay the same'],
    ...Object.entries(options).map(
      ([name, value]) => [name, typeof value === 'string' ? value : JSON.stringify(value)] as const,
    ),
    ['Seed', experiment.seed],
    ['Git commit', `${commit ?? 'Not known'}${hasChanges === true ? ', with changes' : ''}`],
  ];
  return (
    <Card className="grid gap-3">
      <CardTitle>Settings</CardTitle>
      <dl className="grid gap-1.5 text-[15px]">
        {rows.map(([name, value], index) => (
          <div key={index} className="flex justify-between gap-4">
            <dt className="text-quiet">{name}</dt>
            <dd className="text-right wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
