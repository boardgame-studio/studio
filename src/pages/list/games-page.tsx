import type { GameEntry, LibraryFolder } from '@boardgame-studio/studio-protocol';
import { TopBar } from '@boardgame-studio/studio-pages';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { Card, CardTitle } from '@boardgame-studio/studio-pages/ui/card';
import { Confirm, Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import { Running } from '@boardgame-studio/studio-pages/ui/running';
import { Loading, Skeleton, State } from '@boardgame-studio/studio-pages/ui/state';
import { Badge, Tag } from '@boardgame-studio/studio-pages/ui/badge';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import {
  arrange,
  playersText,
  type ListedProject,
} from '@boardgame-studio/studio-pages/ui/project-list';
import { ProjectTools, useListChoice } from '@boardgame-studio/studio-pages/ui/project-tools';
import { Toaster } from '@boardgame-studio/studio-pages/ui/toaster';
import { TINT, toneOf, type Tone } from '@boardgame-studio/studio-pages/ui/tone';
import { Dices, FolderPlus, SearchX } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ListBridge } from '../../shared/bridge.js';
import { nameOfGame } from '../../shared/name-of-game.js';
import { ProfileBar } from '../profile/profile-bar.js';
import { SettingsDialog } from '../profile/settings-dialog.js';
import { plural } from '../ui/words.js';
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
  const [choice, change] = useListChoice();
  const games = folders?.flatMap(({ games }) => games) ?? [];
  const describe = (game: GameEntry) => describeProject(game, state.running.includes(game.folder));
  const shown = arrange(games, describe, choice);
  /** The game itself was added, and can go. Of a folder with several, only the folder. */
  const singles = new Set(
    folders?.flatMap(({ folder, games }) => (games[0]?.folder === folder ? [folder] : [])),
  );
  const several = folders?.filter(({ folder }) => !singles.has(folder)) ?? [];
  return (
    <>
      <TopBar
        links={
          <button type="button" aria-current="page">
            Your projects
          </button>
        }
      >
        <ProfileBar />
      </TopBar>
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
        {games.length > 1 && (
          <ProjectTools
            projects={games.map(describe)}
            shown={shown.length}
            choice={choice}
            onChange={change}
            newest="Last build"
          />
        )}
        {games.length > 0 && shown.length === 0 && (
          <State icon={SearchX} title="No project fits">
            Change the search or a filter.
          </State>
        )}
        <div className={choice.view === 'board' ? GRID : 'grid gap-2.5'}>
          {shown.map((game) => (
            <Game
              key={game.folder}
              game={game}
              state={state}
              isRow={choice.view === 'list'}
              remove={singles.has(game.folder) && <Remove folder={game.folder} state={state} />}
            />
          ))}
        </div>
        {several.length > 0 && <Folders folders={several} state={state} />}
        {asked && <TrustDialog game={asked} state={state} />}
        {waiting && <PackagesDialog game={waiting} state={state} />}
        <SettingsDialog />
        <Toaster />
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

/** The folders with several games. The Studio finds new games in them by itself. */
function Folders({ folders, state }: { folders: readonly LibraryFolder[]; state: GamesState }) {
  return (
    <section aria-label="Folders" className="grid gap-2 border-t border-line pt-5">
      <h2 className="text-lg">Folders with several games</h2>
      <ul>
        {folders.map(({ folder, games }) => (
          <li key={folder} className="flex items-center justify-between gap-4">
            <span className="text-sm text-quiet">
              <span className="font-mono text-[13px] wrap-anywhere text-ink">{folder}</span>
              {', '}
              {games.length === 0
                ? 'there are no games in it anymore'
                : plural(games.length, 'game')}
            </span>
            <Remove folder={folder} state={state} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const STATUS_TONES: Readonly<Record<string, Tone>> = {
  'Runs now': 'play',
  Built: 'make',
};

function describeProject(game: GameEntry, isRunning: boolean): ListedProject {
  const { description, tags, players, builtAt, problem } = game;
  return {
    name: nameOfGame(game),
    description,
    tags,
    players,
    status: isRunning
      ? 'Runs now'
      : problem !== null
        ? 'Has a problem'
        : builtAt === null
          ? 'No build yet'
          : 'Built',
    changedAt: builtAt === null ? null : Date.parse(builtAt),
  };
}

function Game({
  game,
  state,
  isRow,
  remove,
}: {
  game: GameEntry;
  state: GamesState;
  /** A line of a list, and not a card of the board. */
  isRow: boolean;
  /** The button that removes the game, when the game itself was added. */
  remove: ReactNode;
}) {
  const { folder, description, problem, version, tags, players } = game;
  const title = nameOfGame(game);
  const isRunning = state.running.includes(folder);
  const { status } = describeProject(game, isRunning);
  const action = isRunning ? 'Continue' : 'Open';
  const facts = [version, playersText(players)].filter((fact) => fact !== null).join(', ');
  return (
    <Card
      role="article"
      className={cn('flex gap-4', isRow ? 'flex-wrap items-center px-4 py-3' : 'flex-col')}
    >
      <div className={cn('flex min-w-0 items-start gap-3.5', isRow && 'grow basis-72')}>
        <span
          aria-hidden
          className={cn(
            'grid size-11 shrink-0 place-items-center rounded-lg font-display text-xl font-bold',
            TINT[toneOf(title)],
          )}
        >
          {title.charAt(0).toUpperCase()}
        </span>
        <div className="grid min-w-0 grow content-start gap-1.5">
          <h2 className={cn('wrap-anywhere', isRow ? 'text-base' : 'text-xl')}>{title}</h2>
          {description !== null && !isRow && (
            <p className="text-[15px] text-quiet">{description}</p>
          )}
          {facts !== '' && <p className="text-sm text-quiet">{facts}</p>}
          <p className="font-mono text-xs wrap-anywhere text-quiet">{folder}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone={STATUS_TONES[status]} isBad={status === 'Has a problem'}>
          {status}
        </Badge>
        {tags.map((tag) => (
          <Tag key={tag}>{tag}</Tag>
        ))}
      </div>
      {problem !== null && (
        <pre className="basis-full wrap-anywhere whitespace-pre-wrap text-bad-ink">{problem}</pre>
      )}
      <div className={cn('flex flex-wrap items-center justify-end gap-2', !isRow && 'mt-auto')}>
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
          tone={isRunning ? 'play' : 'make'}
          aria-label={`${action} ${title}`}
          blocked={
            problem !== null && !isRunning
              ? 'The game has a problem. Its text is on the card.'
              : state.installing !== null
                ? 'Wait until the packages are installed'
                : null
          }
          disabled={state.opening !== null}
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
