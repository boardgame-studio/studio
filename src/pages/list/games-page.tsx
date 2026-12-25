import type { GameEntry, LibraryFolder } from '@boardgame-studio/studio-protocol';
import { TopBar } from '@boardgame-studio/studio-pages';
import { AlertDialog } from 'radix-ui';
import { useEffect, useState, type ReactNode } from 'react';
import type { ListBridge } from '../../shared/bridge.js';
import { AppSettings, SettingsButton } from '../settings.js';
import { useGames, type GamesState } from './use-games.js';

/** The list of all games of the designer. */
export function GamesPage({ studio }: { studio: ListBridge }) {
  const state = useGames(studio);
  const { folders, error, asking } = state;
  const [showsSettings, setShowsSettings] = useState(false);
  useEffect(
    () =>
      studio.onShown(() => {
        setShowsSettings(false);
      }),
    [studio],
  );
  const asked = folders?.flatMap(({ games }) => games).find(({ folder }) => folder === asking);
  return (
    <>
      <TopBar>
        {showsSettings && (
          <button
            type="button"
            onClick={() => {
              setShowsSettings(false);
            }}
          >
            Games
          </button>
        )}
        <SettingsButton
          isCurrent={showsSettings}
          onOpen={() => {
            setShowsSettings(!showsSettings);
          }}
        />
      </TopBar>
      {showsSettings && (
        <main>
          <AppSettings />
        </main>
      )}
      <main className="games" hidden={showsSettings}>
        <div className="folder">
          <h1>Games</h1>
          <button type="button" onClick={state.add}>
            Add a folder…
          </button>
        </div>
        {error !== null && (
          <pre role="alert" className="problem">
            {error}
          </pre>
        )}
        {folders === null && error === null && <p role="status">Looking for games…</p>}
        {folders?.length === 0 && <p>There are no games yet. Add the folder of your first game.</p>}
        {folders?.map((folder) => (
          <Folder key={folder.folder} folder={folder} state={state} />
        ))}
        {asked && <TrustDialog game={asked} state={state} />}
      </main>
    </>
  );
}

function Folder({
  folder: { folder, games },
  state,
}: {
  folder: LibraryFolder;
  state: GamesState;
}) {
  const remove = (
    <button
      type="button"
      aria-label={`Remove ${folder} from the list`}
      title="The files stay as they are"
      onClick={() => {
        state.remove(folder);
      }}
    >
      Remove
    </button>
  );
  const [first] = games;
  if (first?.folder === folder) return <Game game={first} state={state} remove={remove} />;
  return (
    <section aria-label={folder}>
      <div className="folder">
        <h2>{folder}</h2>
        {remove}
      </div>
      {games.length === 0 && <p>There are no games in this folder anymore.</p>}
      {games.map((game) => (
        <Game key={game.folder} game={game} state={state} />
      ))}
    </section>
  );
}

const getTitle = ({ name, folder }: GameEntry) => name ?? folder.split(/[/\\]/).at(-1) ?? folder;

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
  const title = getTitle(game);
  const isRunning = state.running.includes(folder);
  const action = isRunning ? 'Continue' : 'Open';
  return (
    <article className="card game">
      <div>
        <h2>{title}</h2>
        {description !== null && <p>{description}</p>}
        <p className="hint">{folder}</p>
      </div>
      <div className="actions">
        {remove}
        {isRunning && (
          <button
            type="button"
            aria-label={`Stop ${title}`}
            title="A match that is not saved is lost"
            onClick={() => {
              state.stop(folder);
            }}
          >
            Stop
          </button>
        )}
        <button
          type="button"
          className="primary"
          aria-label={`${action} ${title}`}
          disabled={(problem !== null && !isRunning) || state.opening !== null}
          onClick={() => {
            state.open(folder);
          }}
        >
          {state.opening === folder ? 'Opening…' : action}
        </button>
      </div>
      {problem !== null && <pre className="problem">{problem}</pre>}
    </article>
  );
}

/** Asked once for each game, before any of its code runs. */
function TrustDialog({ game, state }: { game: GameEntry; state: GamesState }) {
  return (
    <AlertDialog.Root
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) state.dismiss();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay" />
        <AlertDialog.Content className="card dialog">
          <AlertDialog.Title>Do you trust this folder?</AlertDialog.Title>
          <p className="hint">{game.folder}</p>
          <AlertDialog.Description>
            Opening {getTitle(game)} runs the code in its folder and the packages that it has
            installed. They can read and change your files, as any program you start. Open it only
            when you trust the people who wrote it.
          </AlertDialog.Description>
          <div className="actions">
            <AlertDialog.Cancel asChild>
              <button type="button">Not now</button>
            </AlertDialog.Cancel>
            <button
              type="button"
              className="primary"
              onClick={() => {
                state.open(game.folder, true);
              }}
            >
              Trust and open
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
