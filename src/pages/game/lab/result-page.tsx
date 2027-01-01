import {
  createView,
  drawChart,
  pairViews,
  viewOfSimulation,
  type SimulationReport,
} from '@boardgame-studio/runtime-batch';
import { useGameApi } from '@boardgame-studio/studio-pages';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { ArrowLeft, ArrowLeftRight, ExternalLink, Trash2, Upload } from 'lucide-react';
import { Fragment, useMemo, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@boardgame-studio/design-system/button';
import { Card, CardTitle } from '@boardgame-studio/design-system/card';
import { Confirm } from '@boardgame-studio/design-system/dialog';
import { SelectField } from '@boardgame-studio/design-system/field';
import { EditableName } from '@boardgame-studio/design-system/editable-name';
import { Loading, Skeleton } from '@boardgame-studio/design-system/state';
import { BUSY, duration, messageOf, number, plural, time } from '../../ui/words.js';
import type { Uploads } from '../../../shared/work.js';
import { AskButton } from '../agent/ask.js';
import { AnalyseButton, askComparison, askResult } from './analyse.js';
import { studio } from '../bridge.js';
import { ResultBadge } from '../platform/uploads.js';
import { useStore } from '../../ui/store.js';
import { startTask, useIsRunning } from '../tasks.js';
import { Compared } from './compared.js';
import { GOES, Stopped } from './lab-page.js';
import { Failures, KeyMatches, useWatch, type OnWatch } from './key-matches.js';
import { comparisons, openResult } from './open-result.js';
import { PairedCharts, type ChartName } from '@boardgame-studio/design-system/paired-charts';
import { ReportCharts } from '@boardgame-studio/design-system/report-charts';
import { useResult, type Result } from './use-result.js';
import { botsText, keyOf, nameOf } from './words.js';

const NOTHING = 'nothing';

/** One result: its charts, and how it differs from another. */
export function ResultPage({
  info,
  upload,
  others,
  onClose,
  onDeleted,
  onRenamed,
  onWatch,
  children,
}: {
  info: SimulationInfo;
  /** Where it is on the platform, when that is known. */
  upload: Uploads['results'][string] | undefined;
  others: readonly SimulationInfo[];
  onClose: () => void;
  onDeleted: () => void;
  onRenamed: () => void;
  onWatch: OnWatch;
  children: ReactNode;
}) {
  const api = useGameApi();
  const isRunning = useIsRunning();
  const rename = (title: string) =>
    api.simulations.rename(info, title).then(() => {
      onRenamed();
      return null;
    }, messageOf);
  const page = upload?.page ?? null;
  const result = useResult(info);
  const chosen = useStore(comparisons);
  const other = chosen[keyOf(info)] ?? NOTHING;
  const second = others.find((item) => keyOf(item) === other) ?? null;
  const compared = useResult(second);
  const watch = useWatch(info, onWatch);
  const report = result === null || typeof result === 'string' ? null : result.report;
  return (
    <div className="grid gap-5">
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
              <EditableName name={info.title} label="Name of this result" onSave={rename}>
                {botsText(info.bots)}
              </EditableName>
              <Stopped info={info} />
              <ResultBadge result={upload} />
            </h2>
            <p className="text-quiet">
              {info.title !== null && `${botsText(info.bots)}, `}
              Version {info.version}, {time(info.savedAt)}
              {report && `, took ${duration(report.duration)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <AnalyseButton name="this result" question={askResult(info)}>
              Analyse
            </AnalyseButton>
            <AskButton
              hasText
              reference={{ kind: 'sim', target: keyOf(info), at: null }}
              name="this result"
            />
            {page !== null ? (
              <Button tone="share" onClick={() => void studio.openWebsite(page)}>
                <ExternalLink aria-hidden />
                Open it on the platform
              </Button>
            ) : (
              <Button
                tone="share"
                blocked={
                  isRunning
                    ? BUSY
                    : upload?.needsBuild === true
                      ? 'Upload the build that played it first, on the page Builds'
                      : null
                }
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
            )}
            <Confirm
              trigger={
                <Button look="ghost">
                  <Trash2 aria-hidden />
                  Delete
                </Button>
              }
              title="Delete this result?"
              text={`It goes ${GOES}`}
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
      {result === null && (
        <Loading label="Loading the result…" className="grid gap-5">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-85 rounded-xl" />
          <Skeleton className="h-95 rounded-xl" />
        </Loading>
      )}
      {typeof result === 'string' && (
        <p role="alert" className="text-bad-ink">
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
                  label: `Version ${item.version}: ${nameOf(item)}, ${plural(item.matches, 'match', 'matches')}, ${time(item.savedAt)}`,
                })),
              ]}
              hint={
                others.length === 0
                  ? 'Change your game and simulate again, to see what the change did.'
                  : undefined
              }
            />
            {second !== null && (
              <div className="flex flex-wrap gap-3">
                <Button
                  title="Open the other result, compared with this one"
                  onClick={() => {
                    comparisons.set({ ...chosen, [keyOf(second)]: keyOf(info) });
                    openResult.set(second);
                  }}
                >
                  <ArrowLeftRight aria-hidden />
                  Switch the order
                </Button>
                <AnalyseButton name="this comparison" question={askComparison(info, second)}>
                  Analyse the comparison
                </AnalyseButton>
              </div>
            )}
            {second !== null && compared === null && (
              <Loading label="Loading the other result…">
                <Skeleton className="h-60" />
              </Loading>
            )}
            {typeof compared === 'string' && (
              <p role="alert" className="text-bad-ink">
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
          <Missing names={result.missing} />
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

const detailOf = (info: SimulationInfo) => {
  const { version, matches, savedAt } = info;
  return `Version ${version}, ${nameOf(info)}, ${plural(matches, 'match', 'matches')}, ${time(savedAt)}`;
};

const pick = ({ version, name }: SimulationInfo) => ({ version, name });

/** Says why charts of `analytics.json` are not there. */
function Missing({ names }: { names: readonly string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="text-quiet">
      This build does not measure:{' '}
      {names.map((name, index) => (
        <Fragment key={name}>
          {index > 0 && ', '}
          <code>{name}</code>
        </Fragment>
      ))}
      .
    </p>
  );
}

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
    <PairedCharts sections={pairs} names={names} draw={drawChart} />
  ) : (
    <ReportCharts sections={sections} draw={drawChart} />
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
