import type { GameEntry, LibraryFolder } from '@boardgame-studio/studio-protocol';
import { TopBar } from '@boardgame-studio/studio-pages';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card, CardTitle } from '@boardgame-studio/studio-pages/ui/card';
import { Confirm, Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { Running } from '@boardgame-studio/studio-pages/ui/running';
import { Loading, Skeleton, State } from '@boardgame-studio/studio-pages/ui/state';
import { Dices, FolderPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ListBridge } from '../../shared/bridge.js';
import { nameOfGame } from '../../shared/name-of-game.js';
import { NewGame } from './new-game.js';
import { useGames, type GamesState } from './use-games.js';

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-5';

/** The list of all games of the designer. */
export function GamesPage({ studio }: { studio: ListBridge }) {
  const state = useGames(studio);
  const { folders, error, asking, unready, installing } = state;
  const find = (wanted: string | undefined | null) =>
    folders?.flatMap(({ games }) => games).find(({ folder }) => folder === wanted);
  const asked = find(asking);
  const waiting = find(unready?.folder);
  const changing = find(installing?.folder);
  /** A folder that is a game itself stands with the others like it. */
  const single = folders?.flatMap(({ folder, games }) =>
    games[0]?.folder === folder ? [games[0]] : [],
  );
  const groups = folders?.filter(({ folder, games }) => games[0]?.folder !== folder);
  return (
    <>
      <TopBar
        links={
          <button type="button" aria-current="page">
            Your projects
          </button>
        }
      />
      <main className="site mx-auto grid w-full max-w-[1240px] gap-6 px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-[32px] leading-tight">Your projects</h1>
          <div className="flex flex-wrap gap-2.5">
            <Button onClick={state.add}>
              <FolderPlus aria-hidden />
              Add a folder…
            </Button>
            <NewGame studio={studio} create={state.create} />
          </div>
        </div>
        {error !== null && (
          <pre
            role="alert"
            className="rounded-xl border border-bad px-5 py-4 wrap-anywhere whitespace-pre-wrap text-bad-ink"
          >
            {error}
          </pre>
        )}
        {installing && (
          <Running tone="make" className="flex flex-wrap items-center justify-between gap-4">
            <div className="grid gap-1">
              <CardTitle>
                Installing the packages of {changing ? nameOfGame(changing) : ''}
              </CardTitle>
              <p role="status" className="text-quiet">
                {installing.text}…
              </p>
            </div>
            <Button onClick={state.cancelInstall}>Cancel</Button>
          </Running>
        )}
        {folders === null && error === null && (
          <Loading label="Looking for games…" className={GRID}>
            {[0, 1, 2].map((place) => (
              <Skeleton key={place} className="h-44 rounded-xl" />
            ))}
          </Loading>
        )}
        {folders?.length === 0 && (
          <State icon={Dices} title="No games yet">
            Make a new one, or add the folder of a game.
          </State>
        )}
        {single && single.length > 0 && (
          <div className={GRID}>
            {single.map((game) => (
              <Game
                key={game.folder}
                game={game}
                state={state}
                remove={<Remove folder={game.folder} state={state} />}
              />
            ))}
          </div>
        )}
        {groups?.map((group) => (
          <Folder key={group.folder} folder={group} state={state} />
        ))}
        {asked && <TrustDialog game={asked} state={state} />}
        {waiting && <PackagesDialog game={waiting} state={state} />}
      </main>
    </>
  );
}

function Remove({ folder, state }: { folder: string; state: GamesState }) {
  return (
    <Button
      size="small"
      look="ghost"
      aria-label={`Remove ${folder} from the list`}
      title="The files stay as they are"
      onClick={() => {
        state.remove(folder);
      }}
    >
      Remove
    </Button>
  );
}

function Folder({
  folder: { folder, games },
  state,
}: {
  folder: LibraryFolder;
  state: GamesState;
}) {
  return (
    <section aria-label={folder} className="grid gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-mono text-[13px] font-medium wrap-anywhere text-quiet">{folder}</h2>
        <Remove folder={folder} state={state} />
      </div>
      {games.length === 0 && (
        <p className="text-quiet">There are no games in this folder anymore.</p>
      )}
      <div className={GRID}>
        {games.map((game) => (
          <Game key={game.folder} game={game} state={state} />
        ))}
      </div>
    </section>
  );
}

function Game({
  game,
  state,
  remove,
}: {
  game: GameEntry;
  state: GamesState;
  /** The button that removes the game, when the game itself was added. */
  remove?: ReactNode;
}) {
  const { folder, description, problem } = game;
  const title = nameOfGame(game);
  const isRunning = state.running.includes(folder);
  const action = isRunning ? 'Continue' : 'Open';
  return (
    <Card role="article" className="flex flex-col gap-4">
      <div className="grid grow content-start gap-2">
        <h2 className="text-xl">{title}</h2>
        {description !== null && <p className="text-[15px] text-quiet">{description}</p>}
        <p className="font-mono text-xs wrap-anywhere text-quiet">{folder}</p>
      </div>
      {problem !== null && (
        <pre className="wrap-anywhere whitespace-pre-wrap text-bad-ink">{problem}</pre>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {remove}
        {isRunning && (
          <Button
            size="small"
            aria-label={`Stop ${title}`}
            title="A match that is not saved is lost"
            onClick={() => {
              state.stop(folder);
            }}
          >
            Stop
          </Button>
        )}
        <Button
          size="small"
          aria-label={`${action} ${title}`}
          disabled={
            (problem !== null && !isRunning) || state.opening !== null || state.installing !== null
          }
          onClick={() => {
            state.open(folder);
          }}
        >
          {state.opening === folder ? 'Opening…' : action}
        </Button>
      </div>
    </Card>
  );
}

/** Asked once for each game, before any of its code runs. */
function TrustDialog({ game, state }: { game: GameEntry; state: GamesState }) {
  return (
    <Confirm
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) state.dismiss();
      }}
      title="Do you trust this folder?"
      text={
        <>
          <p className="font-mono text-[13px] wrap-anywhere">{game.folder}</p>
          <p>
            There is no sandbox on this computer, so opening {nameOfGame(game)} runs the code in its
            folder and the packages that it has installed. They can read and change your files, as
            any program you start. Open it only when you trust the people who wrote it.
          </p>
        </>
      }
      action="Trust and open"
      cancel="Not now"
      look="main"
      onConfirm={() => {
        state.open(game.folder, { trust: true });
      }}
    />
  );
}

/** Asked before the app gets the packages of a game from the internet. */
function PackagesDialog({ game, state }: { game: GameEntry; state: GamesState }) {
  const title = nameOfGame(game);
  const isChanged = state.unready?.state === 'changed';
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) state.dismiss();
      }}
      title={isChanged ? `Update the packages of ${title}?` : `Install the packages of ${title}?`}
    >
      <p className="font-mono text-[13px] wrap-anywhere text-quiet">{game.folder}</p>
      <p className="text-quiet">
        {isChanged
          ? 'The game asks for other packages than those that are installed.'
          : 'The game needs packages, such as the engine, and they are not installed yet.'}{' '}
        The Studio gets them from registry.npmjs.org. No code of a package runs during that.
      </p>
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button onClick={state.dismiss}>Not now</Button>
        {isChanged && (
          <Button
            onClick={() => {
              state.open(game.folder, { asItIs: true });
            }}
          >
            Open without
          </Button>
        )}
        <Button
          look="main"
          tone="make"
          onClick={() => {
            state.install(game.folder);
          }}
        >
          {isChanged ? 'Update and open' : 'Install and open'}
        </Button>
      </div>
    </Dialog>
  );
}
