import { useBuildChoice } from '@boardgame-studio/studio-pages';
import { ExternalLink, FolderOpen, Hammer, PackageOpen, Play, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import { DeleteSelected, SelectBar, SelectBox } from '@boardgame-studio/studio-pages/ui/select-box';
import { useSelection } from '@boardgame-studio/studio-pages/ui/selection';
import { State } from '@boardgame-studio/studio-pages/ui/state';
import { BUSY, messageOf, time } from '../../ui/words.js';
import { AskButton } from '../agent/ask.js';
import { read, studio, work } from '../bridge.js';
import { BuildDialog } from '../build-dialog.js';
import { PageHead } from '../page-head.js';
import { BuildBadge, UploadsNote, useUploads } from '../platform/uploads.js';
import { TaskPanel } from '../task-panel.js';
import { startTask, useIsRunning, useTask } from '../tasks.js';

/** The same build again brings only its charts, when they have changed. */
const isThere = (state: string | undefined) => state === 'uploaded' || state === 'released';

/** The builds of the game on this computer. */
export function BuildsPage({ onPlaytest }: { onPlaytest: (version: string) => void }) {
  const { builds, chosen, choose, refresh } = useBuildChoice();
  const [isAsking, setIsAsking] = useState(false);
  const isRunning = useIsRunning();
  const view = useUploads();
  const { uploads } = view;
  const page = uploads?.page ?? null;
  const task = useTask('build', 'upload-build');
  const upload = (version: string) => {
    void startTask({ kind: 'upload-build', version }).then((wrong) => {
      if (wrong !== null) toast.error(wrong);
    });
  };
  const selection = useSelection(builds.map(({ version }) => version));
  const remove = async (versions: readonly string[]) => {
    try {
      for (const version of versions) {
        await read(work.removeVersion(version));
        if (chosen === version) choose(null);
      }
      toast.success(
        `Moved ${versions.length === 1 ? (versions[0] ?? '') : `${versions.length} builds`} to the trash.`,
      );
    } catch (error) {
      toast.error(messageOf(error));
    }
    await refresh();
  };
  const newest = builds[0];
  return (
    <div className="grid gap-5">
      <PageHead title="Builds">
        A build is a finished version of your game. It has no source, and it does not change
        anymore, so you can test it and give it to others.
      </PageHead>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid gap-0.5">
          <h3 className="text-[22px]">A new build</h3>
          <p className="text-quiet">
            {newest === undefined
              ? 'It is made of your files as they are now, and stays on this computer.'
              : `The newest one is ${newest.version}.`}
          </p>
        </div>
        <Button
          look="main"
          tone="make"
          blocked={isRunning ? BUSY : null}
          onClick={() => {
            setIsAsking(true);
          }}
        >
          <Hammer aria-hidden />
          Build the game
        </Button>
      </Card>
      {task && (
        <TaskPanel task={task} isBox>
          {task.status === 'complete' && task.build !== null && (
            <Button
              size="small"
              tone="play"
              onClick={() => {
                if (task.build !== null) onPlaytest(task.build);
              }}
            >
              <Play aria-hidden />
              Playtest it
            </Button>
          )}
        </TaskPanel>
      )}
      <Card className="grid gap-3">
        <div className="grid gap-0.5">
          <h3 className="text-[22px]">On this computer</h3>
          <p className="max-w-[68ch] text-quiet">
            Upload a build to play it with others. Only you see it on the platform until you release
            it there.
          </p>
          <UploadsNote view={view} what="builds" />
          {page !== null && (
            <Button
              size="small"
              look="ghost"
              className="justify-self-start"
              onClick={() => void studio.openWebsite(page)}
            >
              <ExternalLink aria-hidden />
              Open the game on the platform
            </Button>
          )}
        </div>
        {builds.length === 0 ? (
          <State icon={PackageOpen} title="No build yet" />
        ) : (
          <>
            <SelectBar selection={selection} count={builds.length}>
              <DeleteSelected
                selection={selection}
                one="build"
                blocked={isRunning ? BUSY : null}
                text={<Gone count={selection.ids.length} />}
                onDelete={(versions) => void remove(versions)}
              />
            </SelectBar>
            <ol>
              {builds.map(({ version, builtAt }) => (
                <li
                  key={version}
                  className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line py-3.5"
                >
                  <SelectBox id={version} name={version} selection={selection} />
                  <div className="grid min-w-50 flex-1 gap-1">
                    <span className="flex flex-wrap items-center gap-3">
                      <strong className="text-lg">{version}</strong>
                      <BuildBadge state={uploads?.builds[version]} />
                    </span>
                    <span className="text-[15px] text-quiet">Built {time(builtAt)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="small"
                      tone="play"
                      aria-label={`Playtest ${version}`}
                      onClick={() => {
                        onPlaytest(version);
                      }}
                    >
                      <Play aria-hidden />
                      Playtest
                    </Button>
                    <Confirm
                      trigger={
                        <Button
                          size="small"
                          tone="share"
                          blocked={
                            isRunning
                              ? BUSY
                              : uploads?.builds[version] === 'other'
                                ? 'Another build has this version on the platform. Build again with a new version.'
                                : null
                          }
                          aria-label={`Upload ${version}`}
                        >
                          <Upload aria-hidden />
                          {isThere(uploads?.builds[version]) ? 'Upload its charts' : 'Upload'}
                        </Button>
                      }
                      title={`Upload ${version}?`}
                      text={
                        <>
                          <p>
                            The build goes to the platform, with its charts from{' '}
                            <code>analytics.json</code>. Your code stays on this computer.
                          </p>
                          <p>
                            The platform takes each version once. Only you see it there until you
                            release it.
                          </p>
                        </>
                      }
                      action="Upload it"
                      look="main"
                      tone="share"
                      onConfirm={() => {
                        upload(version);
                      }}
                    />
                    <AskButton
                      reference={{ kind: 'build', target: version, at: null }}
                      name={version}
                    />
                    <Button
                      size="small"
                      look="ghost"
                      className="px-2"
                      title="Show it in its folder"
                      aria-label={`Show ${version} in its folder`}
                      onClick={() => {
                        read(work.showBuild(version)).catch((error: unknown) => {
                          toast.error(messageOf(error));
                        });
                      }}
                    >
                      <FolderOpen aria-hidden />
                    </Button>
                    <Confirm
                      trigger={
                        <Button
                          size="small"
                          look="ghost"
                          className="px-2"
                          title="Delete"
                          blocked={isRunning ? BUSY : null}
                          aria-label={`Delete ${version}`}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      }
                      title={`Delete ${version}?`}
                      text={<Gone count={1} />}
                      action="Delete it"
                      cancel="Keep it"
                      onConfirm={() => {
                        void remove([version]);
                      }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </Card>
      <BuildDialog
        open={isAsking}
        versions={builds.map(({ version }) => version)}
        onClose={() => {
          setIsAsking(false);
        }}
      />
    </div>
  );
}

/** What goes with some builds, for the question before. */
function Gone({ count }: { count: number }) {
  const [version, build] = count === 1 ? ['this version', 'build'] : ['these versions', 'builds'];
  return (
    <>
      <p>
        All that is kept for {version} goes with the {build}: playtests, saved matches and results
        of simulations.
      </p>
      <p>
        {count === 1 ? 'It goes' : 'They go'} to the trash of your computer. Your code stays, and so
        does what you uploaded.
      </p>
    </>
  );
}
