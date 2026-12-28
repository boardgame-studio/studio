import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { ChartColumn, FlaskConical } from 'lucide-react';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { SelectField } from '@boardgame-studio/studio-pages/ui/field';
import { Loading, Skeleton, State } from '@boardgame-studio/studio-pages/ui/state';
import { plural, time } from '../../ui/words.js';
import { useStore } from '../store.js';
import { Failures, KeyMatches, useWatch, type OnWatch } from './key-matches.js';
import { watchedResult } from './open-result.js';
import { useResult, useResults } from './use-result.js';
import { botsText, keyOf } from './words.js';

const ALL = 'all';

/** The matches of each simulation, to watch them again. They are the second view of the page Replays. */
export function SimulatedMatches({
  onWatch,
  onOpenResult,
}: {
  onWatch: OnWatch;
  /** Without a result, it opens the Simulation Lab as it is. */
  onOpenResult: (info: SimulationInfo | null) => void;
}) {
  const { results, problem } = useResults();
  const { build, key } = useStore(watchedResult);
  const versions = [...new Set(results?.map(({ version }) => version))].sort((a, b) =>
    b.localeCompare(a, 'en', { numeric: true }),
  );
  // The last result of a version can be gone.
  const filter = build !== null && versions.includes(build) ? build : ALL;
  const listed = (results ?? []).filter(({ version }) => filter === ALL || version === filter);
  const info = listed.find((item) => keyOf(item) === key) ?? listed[0];
  if (problem !== null) {
    return (
      <p role="alert" className="text-bad-ink">
        {problem}
      </p>
    );
  }
  if (results === null)
    return (
      <Loading label="Loading the simulations…" className="grid gap-5">
        <Skeleton className="h-46 rounded-xl" />
        <Skeleton className="h-85 rounded-xl" />
      </Loading>
    );
  if (info === undefined) {
    return (
      <State
        icon={FlaskConical}
        title="No simulation yet"
        action={
          <Button
            tone="test"
            onClick={() => {
              onOpenResult(null);
            }}
          >
            Go to the Simulation Lab
          </Button>
        }
      >
        Let bots play many matches. Then you can watch each of them here.
      </State>
    );
  }
  return (
    <div className="grid gap-5">
      <Card className="grid gap-4">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-4 max-md:grid-cols-1">
          <SelectField
            label="Filter by build"
            value={filter}
            onValueChange={(next) => {
              watchedResult.set({ build: next === ALL ? null : next, key });
            }}
            options={[
              { value: ALL, label: 'All builds' },
              ...versions.map((version) => ({ value: version, label: version })),
            ]}
          />
          <SelectField
            label="Simulation"
            value={keyOf(info)}
            onValueChange={(next) => {
              watchedResult.set({ build, key: next });
            }}
            options={listed.map((item) => ({
              value: keyOf(item),
              label: `Version ${item.version}: ${botsText(item.bots)}, ${plural(item.matches, 'match', 'matches')}, ${time(item.savedAt)}`,
            }))}
          />
        </div>
        <Button
          tone="learn"
          className="justify-self-start"
          onClick={() => {
            onOpenResult(info);
          }}
        >
          <ChartColumn aria-hidden />
          Open its result
        </Button>
      </Card>
      <Matches key={keyOf(info)} info={info} onWatch={onWatch} />
    </div>
  );
}

function Matches({ info, onWatch }: { info: SimulationInfo; onWatch: OnWatch }) {
  const result = useResult(info);
  const watch = useWatch(info, onWatch);
  if (result === null)
    return (
      <Loading label="Loading the matches…">
        <Skeleton className="h-85 rounded-xl" />
      </Loading>
    );
  if (typeof result === 'string') {
    return (
      <p role="alert" className="text-bad-ink">
        {result}
      </p>
    );
  }
  return (
    <>
      <KeyMatches report={result.report} watch={watch} />
      <Failures report={result.report} watch={watch} />
    </>
  );
}
