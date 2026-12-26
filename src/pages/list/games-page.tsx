import type { GameEntry, LibraryFolder } from '@boardgame-studio/studio-protocol';
import { TopBar } from '@boardgame-studio/studio-pages';
import { AlertDialog } from 'radix-ui';
import type { ReactNode } from 'react';
import type { ListBridge } from '../../shared/bridge.js';
import { NewGame } from './new-game.js';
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
  return (
    <>
      <TopBar />
      <main className="games">
        <div className="folder">
          <h1>Games</h1>
          <div className="actions">
            <button type="button" onClick={state.add}>
              Add a folder…
            </button>
            <NewGame studio={studio} create={state.create} />
          </div>
        </div>
        {error !== null && (
          <pre role="alert" className="problem">
            {error}
          </pre>
        )}
        {folders === null && error === null && <p role="status">Looking for games…</p>}
        {folders?.length === 0 && (
          <p>There are no games yet. Make a new one, or add the folder of a game.</p>
        )}
        {folders?.map((folder) => (
          <Folder key={folder.folder} folder={folder} state={state} />
        ))}
        {asked && <TrustDialog game={asked} state={state} />}
        {waiting && <PackagesDialog game={waiting} state={state} />}
        {changing && <InstallDialog game={changing} state={state} />}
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
            There is no sandbox on this computer, so opening {getTitle(game)} runs the code in its
            folder and the packages that it has installed. They can read and change your files, as
            any program you start. Open it only when you trust the people who wrote it.
          </AlertDialog.Description>
          <div className="actions">
            <AlertDialog.Cancel asChild>
              <button type="button">Not now</button>
            </AlertDialog.Cancel>
            <button
              type="button"
              className="primary"
              onClick={() => {
                state.open(game.folder, { trust: true });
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

/** Asked before the app gets the packages of a game from the internet. */
function PackagesDialog({ game, state }: { game: GameEntry; state: GamesState }) {
  const title = getTitle(game);
  const isChanged = state.unready?.state === 'changed';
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
          <AlertDialog.Title>
            {isChanged ? `Update the packages of ${title}?` : `Install the packages of ${title}?`}
          </AlertDialog.Title>
          <p className="hint">{game.folder}</p>
          <AlertDialog.Description>
            {isChanged
              ? 'The game asks for other packages than those that are installed.'
              : 'The game needs packages, such as the engine, and they are not installed yet.'}{' '}
            The Studio gets them from registry.npmjs.org. No code of a package runs during that.
          </AlertDialog.Description>
          <div className="actions">
            <AlertDialog.Cancel asChild>
              <button type="button">Not now</button>
            </AlertDialog.Cancel>
            {isChanged && (
              <button
                type="button"
                onClick={() => {
                  state.open(game.folder, { asItIs: true });
                }}
              >
                Open without
              </button>
            )}
            <button
              type="button"
              className="primary"
              onClick={() => {
                state.install(game.folder);
              }}
            >
              {isChanged ? 'Update and open' : 'Install and open'}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

function InstallDialog({ game, state }: { game: GameEntry; state: GamesState }) {
  return (
    <AlertDialog.Root open>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay" />
        <AlertDialog.Content className="card dialog" onEscapeKeyDown={state.cancelInstall}>
          <AlertDialog.Title>Installing the packages of {getTitle(game)}</AlertDialog.Title>
          <AlertDialog.Description role="status">{state.installing?.text}…</AlertDialog.Description>
          <div className="actions">
            <button type="button" onClick={state.cancelInstall}>
              Cancel
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
