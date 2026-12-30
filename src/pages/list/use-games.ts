import type { LibraryFolder } from '@boardgame-studio/studio-protocol';
import { useCallback, useEffect, useState } from 'react';
import type { Answer, ListBridge } from '../../shared/bridge.js';

export interface GamesState {
  /** `null` while the list is loading. */
  readonly folders: readonly LibraryFolder[] | null;
  /** The folders of the games that run. */
  readonly running: readonly string[];
  readonly covers: Readonly<Record<string, string>>;
  readonly error: string | null;
  /** The folder of the game that is starting, or `null`. */
  readonly opening: string | null;
  /** The folder of the game that asks for trust, or `null`. */
  readonly asking: string | null;
  /** The game whose packages are missing or have changed, or `null`. */
  readonly unready: { readonly folder: string; readonly state: 'missing' | 'changed' } | null;
  /** The game that gets its packages now, and how far it is, or `null`. */
  readonly installing: { readonly folder: string; readonly text: string } | null;
  readonly add: () => void;
  /** Makes a game, installs its packages and opens it. Gives a problem, or `null`. */
  readonly create: (name: string, isGuided: boolean) => Promise<string | null>;
  readonly remove: (folder: string) => void;
  /** Moves the folder of a game to the trash. */
  readonly trash: (folder: string) => void;
  readonly open: (folder: string, how?: { trust?: boolean; asItIs?: boolean }) => void;
  /** Installs the packages of a game, and opens it. */
  readonly install: (folder: string) => void;
  readonly cancelInstall: () => void;
  readonly stop: (folder: string) => void;
  readonly dismiss: () => void;
}

/** The list of games, and everything that the designer can do with it. */
export function useGames(studio: ListBridge): GamesState {
  const [folders, setFolders] = useState<readonly LibraryFolder[] | null>(null);
  const [running, setRunning] = useState<readonly string[]>([]);
  const [covers, setCovers] = useState<GamesState['covers']>({});
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const [unready, setUnready] = useState<GamesState['unready']>(null);
  const [installing, setInstalling] = useState<GamesState['installing']>(null);

  const load = useCallback(async () => {
    const answer = await studio.readList();
    if (answer.ok) {
      setFolders(answer.folders);
      setRunning(answer.running);
      setCovers(answer.covers);
    } else setError(answer.problem);
  }, [studio]);
  useEffect(() => {
    const refresh = () => void load();
    refresh();
    // The files can change while the designer is somewhere else.
    window.addEventListener('focus', refresh);
    const stopListening = studio.onShown(refresh);
    return () => {
      stopListening();
      window.removeEventListener('focus', refresh);
    };
  }, [load]);

  const change = async (action: Promise<Answer>) => {
    const answer = await action;
    setError(answer.ok ? null : answer.problem);
    await load();
  };
  const open = useCallback(
    async (folder: string, trust = false, asItIs = false) => {
      setAsking(null);
      setUnready(null);
      setError(null);
      setOpening(folder);
      const answer = await studio.openGame(folder, trust, asItIs);
      setOpening(null);
      if (answer.ok) return;
      if ('asksTrust' in answer) setAsking(folder);
      else if ('asksPackages' in answer) setUnready({ folder, state: answer.asksPackages });
      else setError(answer.problem);
    },
    [studio],
  );
  const install = useCallback(
    async (folder: string) => {
      setUnready(null);
      setError(null);
      setInstalling({ folder, text: 'Starting' });
      const answer = await studio.installPackages(folder);
      setInstalling(null);
      if (answer.ok) await open(folder, false, true);
      else {
        setError(answer.problem);
        await load();
      }
    },
    [studio, open, load],
  );
  const create = async (name: string, isGuided: boolean) => {
    const answer = await studio.createGame(name, isGuided);
    if (!answer.ok) return answer.problem;
    const { folder } = answer;
    await load();
    // Without a sandbox, the designer must trust the packages first.
    const opened = await studio.openGame(folder, false, false);
    if (opened.ok) return null;
    if ('asksTrust' in opened) setAsking(folder);
    else if ('asksPackages' in opened) void install(folder);
    else setError(opened.problem);
    return null;
  };
  useEffect(
    () =>
      studio.onInstallProgress((text) => {
        setInstalling((now) => now && { ...now, text });
      }),
    [studio],
  );
  useEffect(() => studio.onOpenAsked((folder) => void open(folder)), [studio, open]);
  useEffect(() => studio.onInstallAsked((folder) => void install(folder)), [studio, install]);
  return {
    folders,
    running,
    covers,
    error,
    opening,
    asking,
    unready,
    installing,
    add: () => void change(studio.addFolder()),
    create,
    remove: (folder) => void change(studio.removeFolder(folder)),
    trash: (folder) => void change(studio.trashGame(folder)),
    open: (folder, { trust, asItIs } = {}) => void open(folder, trust, asItIs),
    install: (folder) => void install(folder),
    cancelInstall: () => void studio.cancelInstall(),
    stop: (folder) => void change(studio.stopGame(folder)),
    dismiss: () => {
      setAsking(null);
      setUnready(null);
    },
  };
}
