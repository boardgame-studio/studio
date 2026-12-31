import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { SkeletonRows } from '../../ui/skeleton-rows.js';
import { FlaskConical, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useGameApi } from '@boardgame-studio/studio-pages';
import { Badge } from '@boardgame-studio/studio-pages/ui/badge';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card, CardTitle } from '@boardgame-studio/studio-pages/ui/card';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import { SelectField } from '@boardgame-studio/studio-pages/ui/field';
import { DeleteSelected, SelectBar, SelectBox } from '@boardgame-studio/studio-pages/ui/select-box';
import { useSelection } from '@boardgame-studio/studio-pages/ui/selection';
import { Loading, State } from '@boardgame-studio/studio-pages/ui/state';
import { messageOf, number, plural, time } from '../../ui/words.js';
import { PageHead } from '../page-head.js';
import { AskButton } from '../agent/ask.js';
import { ResultBadge, UploadsNote, useUploads } from '../platform/uploads.js';
import { useStore } from '../../ui/store.js';
import { TaskPanel } from '../task-panel.js';
import { useTask } from '../tasks.js';
import type { OnWatch } from './key-matches.js';
import { NewRun } from './new-run.js';
import { labBuild, openResult } from './open-result.js';
import { RenameButton } from './rename-button.js';
import { ResultPage } from './result-page.js';
import { useResults } from './use-result.js';
import { botsText, keyOf, nameOf, versionsOf } from './words.js';

const ALL = 'all';
/** What a question says before a result goes. */
export const GOES =
  'from the folder of your game. This cannot be undone. With the same seed, you can play the same matches again.';

/** What many matches between bots say. They run on this computer. */
export function LabPage({ onWatch }: { onWatch: OnWatch }) {
  const { results, problem, load } = useResults();
  const open = useStore(openResult);
  const setOpen = openResult.set;
  const task = useTask('simulate', 'upload-result');
  const view = useUploads();
  const build = useStore(labBuild);
  const versions = versionsOf(results ?? []);
  // The last result of a version can be gone.
  const filter = build !== null && versions.includes(build) ? build : ALL;
  const listed = (results ?? []).filter(({ version }) => filter === ALL || version === filter);

  const api = useGameApi();
  const selection = useSelection(listed.map(keyOf));
  const remove = async (gone: readonly SimulationInfo[]) => {
    try {
      for (const info of gone) await api.simulations.delete(info);
    } catch (error) {
      toast.error(messageOf(error));
    }
    await load();
  };

  const shown = results?.find((item) => open !== null && keyOf(item) === keyOf(open));
  const panel = task && (
    <TaskPanel task={task} isBox>
      {task.result !== null && (open === null || keyOf(open) !== keyOf(task.result)) && (
        <Button
          size="small"
          tone="learn"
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
        upload={view.uploads?.results[keyOf(shown)]}
        others={(results ?? []).filter((item) => item !== shown)}
        onWatch={onWatch}
        onClose={() => {
          setOpen(null);
        }}
        onRenamed={() => void load()}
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
    <div className="grid gap-5">
      <PageHead title="Simulation Lab">
        Bots play many matches on your computer, and here you see who wins, how long it takes and
        what your game tracks.
      </PageHead>
      <NewRun />
      {panel}
      <Card className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <CardTitle>Results</CardTitle>
          {versions.length > 1 && (
            <SelectField
              label="Filter by build"
              className="w-52"
              value={filter}
              onValueChange={(next) => {
                labBuild.set(next === ALL ? null : next);
              }}
              options={[
                { value: ALL, label: 'All builds' },
                ...versions.map((version) => ({ value: version, label: version })),
              ]}
            />
          )}
        </div>
        <UploadsNote view={view} what="results" />
        {problem !== null ? (
          <p role="alert" className="text-bad-ink">
            {problem}
          </p>
        ) : results === null ? (
          <Loading label="Loading the results…">
            <SkeletonRows className="h-13.5" />
          </Loading>
        ) : results.length === 0 ? (
          <State icon={FlaskConical} title="No result yet">
            Start a simulation above. Each result stays in the folder of your game.
          </State>
        ) : (
          <>
            <SelectBar selection={selection} count={listed.length}>
              <DeleteSelected
                selection={selection}
                one="result"
                text={`${selection.ids.length === 1 ? 'It goes' : 'They go'} ${GOES}`}
                onDelete={(ids) => void remove(listed.filter((item) => ids.includes(keyOf(item))))}
              />
            </SelectBar>
            <ul>
              {listed.map((item) => (
                <li key={keyOf(item)} className="flex items-center gap-1 border-t border-line">
                  <SelectBox
                    id={keyOf(item)}
                    name={`${nameOf(item)}, ${time(item.savedAt)}`}
                    selection={selection}
                  />
                  <button
                    type="button"
                    className="flex min-h-11 min-w-0 grow flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-1.5 py-3 text-left hover:bg-raised"
                    onClick={() => {
                      setOpen(item);
                    }}
                  >
                    <span className="font-semibold wrap-anywhere">{nameOf(item)}</span>
                    <Stopped info={item} />
                    <ResultBadge result={view.uploads?.results[keyOf(item)]} />
                    <span className="basis-full text-[15px] text-quiet">
                      {item.title !== null && `${botsText(item.bots)}, `}
                      Version {item.version}, {matchesText(item)}
                      {item.failed > 0 && `, ${plural(item.failed, 'failure')}`},{' '}
                      {time(item.savedAt)}
                    </span>
                  </button>
                  <RenameButton info={item} onRenamed={() => void load()} />
                  <AskButton
                    reference={{ kind: 'sim', target: keyOf(item), at: null }}
                    name={`${nameOf(item)}, ${time(item.savedAt)}`}
                  />
                  <Confirm
                    trigger={
                      <Button
                        size="small"
                        look="ghost"
                        className="px-2"
                        title="Delete"
                        aria-label={`Delete ${nameOf(item)}, ${time(item.savedAt)}`}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    }
                    title="Delete this result?"
                    text={
                      <>
                        <p className="font-semibold wrap-anywhere">{nameOf(item)}</p>
                        <p>It goes {GOES}</p>
                      </>
                    }
                    action="Delete it"
                    cancel="Keep it"
                    onConfirm={() => void remove([item])}
                  />
                </li>
              ))}
            </ul>
          </>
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
  return matches < planned ? <Badge tone="learn">Stopped early</Badge> : null;
}
