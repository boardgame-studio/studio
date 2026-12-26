import { useGameApi } from '@boardgame-studio/studio-pages';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { FlaskConical } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '../../ui/badge.js';
import { Button } from '../../ui/button.js';
import { Card, CardTitle } from '../../ui/card.js';
import { Loading, State } from '../../ui/state.js';
import { messageOf, number, plural, time } from '../../ui/words.js';
import { PageHead } from '../page-head.js';
import { useStore } from '../store.js';
import { TaskPanel } from '../task-panel.js';
import { useTask } from '../tasks.js';
import type { OnWatch } from './key-matches.js';
import { NewRun } from './new-run.js';
import { openResult } from './open-result.js';
import { ResultPage } from './result-page.js';
import { botsText, keyOf } from './words.js';

/** What many matches between bots say. They run on this computer. */
export function LabPage({ onWatch }: { onWatch: OnWatch }) {
  const api = useGameApi();
  const [results, setResults] = useState<readonly SimulationInfo[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const open = useStore(openResult);
  const setOpen = openResult.set;
  const task = useTask('simulate', 'upload-result');
  const status = task?.status;

  const load = useCallback(
    () =>
      api.simulations.list().then(setResults, (error: unknown) => {
        setProblem(messageOf(error));
      }),
    [api],
  );
  useEffect(() => {
    if (status !== 'running') void load();
  }, [load, status]);

  const shown = results?.find((item) => open !== null && keyOf(item) === keyOf(open));
  const panel = task && (
    <TaskPanel task={task} className="overflow-hidden rounded-xl border">
      {task.result !== null && (open === null || keyOf(open) !== keyOf(task.result)) && (
        <Button
          size="small"
          look="play"
          onClick={() => {
            setOpen(task.result);
          }}
        >
          Open the result
        </Button>
      )}
    </TaskPanel>
  );
  if (shown) {
    return (
      <ResultPage
        key={keyOf(shown)}
        info={shown}
        others={(results ?? []).filter((item) => item !== shown)}
        onWatch={onWatch}
        onClose={() => {
          setOpen(null);
        }}
        onDeleted={() => {
          setOpen(null);
          void load();
        }}
      >
        {panel}
      </ResultPage>
    );
  }
  return (
    <div className="grid gap-5 px-9 py-8 max-md:px-5 max-md:py-6">
      <PageHead title="Simulation Lab">
        Bots play many matches on your computer, and here you see who wins, how long it takes and
        what your game tracks.
      </PageHead>
      <NewRun />
      {panel}
      <Card className="grid gap-3">
        <CardTitle>Results</CardTitle>
        {problem !== null ? (
          <p role="alert" className="text-bad">
            {problem}
          </p>
        ) : results === null ? (
          <Loading label="Loading the results…" />
        ) : results.length === 0 ? (
          <State icon={FlaskConical} title="No result yet">
            Start a simulation above. Each result stays in the folder of your game.
          </State>
        ) : (
          <ul>
            {results.map((item) => (
              <li key={keyOf(item)} className="border-t border-line">
                <button
                  type="button"
                  className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1.5 py-3 text-left hover:bg-raised"
                  onClick={() => {
                    setOpen(item);
                  }}
                >
                  <span className="font-semibold">{botsText(item.bots)}</span>
                  <Stopped info={item} />
                  <span className="basis-full text-[15px] text-quiet">
                    Version {item.version}, {matchesText(item)}
                    {item.failed > 0 && `, ${plural(item.failed, 'failure')}`}, {time(item.savedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

const matchesText = ({ matches, planned }: SimulationInfo) =>
  matches === planned
    ? plural(matches, 'match', 'matches')
    : `${number(matches)} of ${plural(planned, 'match', 'matches')}`;

export function Stopped({ info: { matches, planned } }: { info: SimulationInfo }) {
  return matches < planned ? <Badge>Stopped early</Badge> : null;
}
