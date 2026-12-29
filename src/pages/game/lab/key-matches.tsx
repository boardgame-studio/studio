import {
  findKeyMatches,
  planMatch,
  type Experiment,
  type KeyMatch,
  type SimulationReport,
} from '@boardgame-studio/runtime-batch';
import { useGameApi } from '@boardgame-studio/studio-pages';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { Eye } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card, CardTitle } from '@boardgame-studio/studio-pages/ui/card';
import { TextField } from '@boardgame-studio/studio-pages/ui/field';
import { messageOf, number, plural } from '../../ui/words.js';
import { AskButton } from '../agent/ask.js';
import { keyOf } from './words.js';

type Match = SimulationReport['matches'][number];

/** Opens the file of a match on the page Replays, in the build that played it. */
export type OnWatch = (info: SimulationInfo, file: unknown, index: number) => void;

const REASONS = {
  quickest: 'Quickest',
  longest: 'Longest',
  closest: 'Closest',
  clearest: 'Clearest win',
};
/** More failures than this are only in the file of the result. */
const SHOWN_FAILURES = 20;

/** Plays a match again, one at a time. */
export function useWatch(info: SimulationInfo, onWatch: OnWatch) {
  const api = useGameApi();
  const [loading, setLoading] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const watch = (index: number) => {
    setLoading(index);
    setProblem(null);
    api.simulations
      .playAgain(info, index)
      .then(
        (file) => {
          onWatch(info, file, index);
        },
        (error: unknown) => {
          setProblem(messageOf(error));
        },
      )
      .finally(() => {
        setLoading(null);
      });
  };
  return { info, loading, problem, watch };
}
type Watch = ReturnType<typeof useWatch>;

/** The matches that say the most, and any other by its number, to watch them again. */
export function KeyMatches({ report, watch }: { report: SimulationReport; watch: Watch }) {
  const found = findKeyMatches(report.matches);
  return (
    <Card className="grid gap-4">
      <CardTitle>Key matches</CardTitle>
      {watch.problem !== null && (
        <p role="alert" className="text-bad-ink">
          {watch.problem}
        </p>
      )}
      {found.length > 0 && (
        <ul className="grid text-[15px]">
          {found.map((item) => (
            <li
              key={item.match.index}
              className="flex items-center justify-between gap-4 border-t border-line py-2.5"
            >
              <span className="grid gap-0.5">
                <span className="font-semibold">{nameOf(item)}</span>
                <span className="text-quiet">
                  Match {number(item.match.index + 1)}
                  {item.match.turns !== null && `, ${plural(item.match.turns, 'turn')}`}
                  {endOf(item.match, report)}
                </span>
              </span>
              <MatchButtons index={item.match.index} watch={watch} />
            </li>
          ))}
        </ul>
      )}
      <AnyMatch matches={report.experiment.matches} watch={watch} />
    </Card>
  );
}

/** Such as `Quickest and closest`. */
const nameOf = ({ reasons }: KeyMatch) =>
  reasons
    .map((reason, place) => (place === 0 ? REASONS[reason] : REASONS[reason].toLowerCase()))
    .join(' and ');

/** `, Hard won in seat 2, 31 to 28`, as far as the match has it. */
function endOf(
  { index, winners, scores }: Match,
  { botNames, experiment }: SimulationReport,
): string {
  const { seats } = planMatch(experiment as Experiment, index);
  const points = scores?.every((score) => score !== null)
    ? `, ${scores.map(number).join(' to ')}`
    : '';
  const [winner] = winners ?? [];
  if (winner === undefined || winners?.length !== 1) return `, nobody won alone${points}`;
  const name = botNames[seats[winner]?.entry ?? -1] ?? 'A bot';
  return `, ${name} won in seat ${winner + 1}${points}`;
}

/** What can be done with a match: watch it, or ask the agent about it. */
function MatchButtons({ index, watch }: { index: number; watch: Watch }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      <WatchButton index={index} watch={watch} />
      <AskButton
        reference={{ kind: 'sim', target: keyOf(watch.info), at: index + 1 }}
        name={`match ${index + 1}`}
      />
    </span>
  );
}

function WatchButton({ index, watch }: { index: number; watch: Watch }) {
  return (
    <Button
      size="small"
      disabled={watch.loading !== null}
      onClick={() => {
        watch.watch(index);
      }}
    >
      <Eye aria-hidden />
      {watch.loading === index ? 'Opening…' : 'Watch'}
      <span className="sr-only"> match {index + 1}</span>
    </Button>
  );
}

function AnyMatch({ matches, watch }: { matches: number; watch: Watch }) {
  const [wanted, setWanted] = useState('');
  const [problem, setProblem] = useState<string>();
  return (
    <form
      className="flex flex-wrap items-start gap-3 border-t border-line pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        const chosen = Number(wanted);
        if (Number.isSafeInteger(chosen) && chosen >= 1 && chosen <= matches) {
          watch.watch(chosen - 1);
        } else setProblem(`Choose a number from 1 to ${number(matches)}.`);
      }}
    >
      <TextField
        label="Another match, by its number"
        className="w-60"
        inputMode="numeric"
        value={wanted}
        problem={problem}
        onChange={({ target }) => {
          setWanted(target.value);
          setProblem(undefined);
        }}
      />
      <Button type="submit" className="mt-6.5" disabled={watch.loading !== null}>
        <Eye aria-hidden />
        Watch it
      </Button>
    </form>
  );
}

/** The matches that broke. A replay shows them up to the move before. */
export function Failures({ report, watch }: { report: SimulationReport; watch: Watch }) {
  const failures = report.matches.flatMap(({ index, seed, commands, failure }) =>
    failure === null ? [] : [{ index, seed, commands, failure }],
  );
  if (failures.length === 0) return null;
  return (
    <Card className="grid gap-3">
      <CardTitle>Matches that failed</CardTitle>
      <ul className="grid gap-2 text-[15px]">
        {failures.slice(0, SHOWN_FAILURES).map(({ index, seed, commands, failure }) => (
          <li
            key={index}
            className="flex items-start justify-between gap-4 border-t border-line pt-2"
          >
            <span className="grid min-w-0 gap-0.5 wrap-anywhere">
              <span className="font-semibold">Match {number(index + 1)}</span>
              <span>{failure.message}</span>
              <span className="text-sm text-quiet">
                After {plural(commands, 'move')}. Seed: {seed}
              </span>
            </span>
            {commands > 0 && <MatchButtons index={index} watch={watch} />}
          </li>
        ))}
      </ul>
      {failures.length > SHOWN_FAILURES && (
        <p className="text-sm text-quiet">
          The first {SHOWN_FAILURES} of {number(failures.length)}. The file of the result has all of
          them.
        </p>
      )}
    </Card>
  );
}
