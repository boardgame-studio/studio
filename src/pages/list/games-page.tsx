import type { GameEntry, LibraryFolder } from '@boardgame-studio/studio-protocol';
import { TopBar } from '@boardgame-studio/studio-pages';
import { Button } from '@boardgame-studio/design-system/button';
import { CardTitle } from '@boardgame-studio/design-system/card';
import { Confirm, Dialog } from '@boardgame-studio/design-system/dialog';
import { Running } from '@boardgame-studio/design-system/running';
import { State } from '@boardgame-studio/design-system/state';
import { Badge } from '@boardgame-studio/design-system/badge';
import { SwitchField } from '@boardgame-studio/design-system/field';
import {
  ProjectCard,
  ProjectGrid,
  ProjectShapes,
} from '@boardgame-studio/design-system/project-card';
import {
  arrange,
  playersText,
  type ListChoice,
  type ListedProject,
} from '@boardgame-studio/design-system/project-list';
import { ProjectTools, useListChoice } from '@boardgame-studio/design-system/project-tools';
import { Toaster } from '@boardgame-studio/design-system/toaster';
import type { Tone } from '@boardgame-studio/design-system/tone';
import { Dices, FolderPlus, SearchX, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { ListBridge } from '../../shared/bridge.js';
import { DOCS_START } from '../../shared/docs.js';
import { nameOfGame } from '../../shared/name-of-game.js';
import { ProfileBar } from '../profile/profile-bar.js';
import { openSettings, SettingsDialog } from '../profile/settings-dialog.js';
import type { Command } from '../../shared/shortcuts.js';
import { ShortcutHints } from '../ui/shortcut-hints.js';
import { ShortcutsDialog, toggleShortcuts } from '../ui/shortcuts-dialog.js';
import { plural } from '../ui/words.js';
import { askNewGame, NewGame } from './new-game.js';
import { useGames, type GamesState } from './use-games.js';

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
  useEffect(() => studio.onCommand(command), [studio]);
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
      <main className="site mx-auto grid w-full max-w-[1240px] gap-7 px-4 pt-11 pb-10 sm:px-6 lg:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight">Your projects</h1>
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
        {folders === null && error === null && <ProjectShapes label="Looking for games…" />}
        {folders?.length === 0 && (
          <State
            icon={Dices}
            title="No games yet"
            action={
              <Button onClick={() => void studio.openWebsite(DOCS_START)}>
                How to make a game
              </Button>
            }
          >
            Make a new one, or add the folder of a game.
          </State>
        )}
        {games.length > 0 && (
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
        <ProjectGrid view={choice.view}>
          {shown.map((game) => (
            <Game
              key={game.folder}
              game={game}
              state={state}
              view={choice.view}
              isSingle={singles.has(game.folder)}
            />
          ))}
        </ProjectGrid>
        {several.length > 0 && <Folders folders={several} state={state} />}
        {asked && <TrustDialog game={asked} state={state} />}
        {waiting && <PackagesDialog game={waiting} state={state} />}
        <SettingsDialog />
        <ShortcutsDialog where="list" onCommand={command} />
        <ShortcutHints studio={studio} where="list" />
        <Toaster />
      </main>
    </>
  );
}

/** Does what a shortcut says. */
function command(id: Command): void {
  // A window above the page has the keys.
  const isFree = document.querySelector('[role="dialog"]') === null;
  if (id === 'shortcuts') toggleShortcuts();
  else if (id === 'studio-settings') openSettings();
  else if (id === 'new-project' && isFree) askNewGame();
}

/**
 * Asks before a game goes. A game that was added itself can leave the list alone. One in a folder with
 * several games would be found again, so it can only go with its files.
 */
function RemoveGame({
  game,
  isSingle,
  state,
}: {
  game: GameEntry;
  isSingle: boolean;
  state: GamesState;
}) {
  const [withFiles, setWithFiles] = useState(false);
  const title = nameOfGame(game);
  const isTrash = withFiles || !isSingle;
  return (
    <Confirm
      trigger={
        <Button look="ghost" size="icon" aria-label={`Remove ${title}`} title="Remove it">
          <Trash2 aria-hidden />
        </Button>
      }
      onOpenChange={() => {
        setWithFiles(false);
      }}
      title={`Remove ${title}?`}
      text={
        <>
          <p className="font-mono text-[13px] wrap-anywhere">{game.folder}</p>
          <p>
            {isTrash
              ? 'The folder moves to the Trash with everything in it: the code, the builds, the saved matches and the results. You can take it back from there.'
              : 'It leaves this list. Its files stay on your computer, and you can add the folder again.'}
          </p>
          {isSingle && (
            <SwitchField
              label="Also move its files to the Trash"
              checked={withFiles}
              onChange={setWithFiles}
            />
          )}
          <p>What you uploaded stays on the platform.</p>
        </>
      }
      action={isTrash ? 'Move it to the Trash' : 'Remove it'}
      cancel="Keep it"
      onConfirm={() => {
        if (isTrash) state.trash(game.folder);
        else state.remove(game.folder);
      }}
    />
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
            <Confirm
              trigger={
                <Button size="small" look="ghost" aria-label={`Remove ${folder} from the list`}>
                  Remove
                </Button>
              }
              title="Remove this folder from the list?"
              text={
                <>
                  <p className="font-mono text-[13px] wrap-anywhere">{folder}</p>
                  <p>Its games leave the list too. All files stay on your computer.</p>
                </>
              }
              action="Remove it"
              cancel="Keep it"
              onConfirm={() => {
                state.remove(folder);
              }}
            />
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
  view,
  isSingle,
}: {
  game: GameEntry;
  state: GamesState;
  view: ListChoice['view'];
  /** The game itself was added, and not a folder around it. */
  isSingle: boolean;
}) {
  const { folder, description, problem, version, tags, players } = game;
  const title = nameOfGame(game);
  const isRunning = state.running.includes(folder);
  const { status } = describeProject(game, isRunning);
  const blocked =
    problem !== null && !isRunning
      ? 'The game has a problem. Its text is on the card.'
      : state.installing !== null
        ? 'Wait until the packages are installed.'
        : null;
  const open = () => {
    if (blocked !== null) toast(blocked);
    else if (state.opening === null) state.open(folder);
  };
  return (
    <ProjectCard
      view={view}
      title={title}
      link={(content, className) => (
        <button
          type="button"
          aria-label={`${isRunning ? 'Continue' : 'Open'} ${title}`}
          aria-disabled={blocked !== null || state.opening !== null}
          title={blocked ?? undefined}
          className={className}
          onClick={open}
        >
          {content}
        </button>
      )}
      cover={state.covers[folder] ?? null}
      description={description}
      facts={[playersText(players), version !== null && `version ${version}`]
        .filter(Boolean)
        .join(', ')}
      detail={<span title={folder}>{folder}</span>}
      problem={problem}
      badges={
        <Badge tone={STATUS_TONES[status]} isBad={status === 'Has a problem'}>
          {state.opening === folder ? 'Opening…' : status}
        </Badge>
      }
      tags={tags}
      actions={
        <>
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
          <RemoveGame game={game} isSingle={isSingle} state={state} />
        </>
      }
    />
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
