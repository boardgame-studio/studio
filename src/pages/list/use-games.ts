import type { LibraryFolder } from '@boardgame-studio/studio-protocol';
import { useCallback, useEffect, useState } from 'react';
import type { Answer, ListBridge } from '../../shared/bridge.js';

export interface GamesState {
  /** `null` while the list is loading. */
  readonly folders: readonly LibraryFolder[] | null;
  /** The folders of the games that run. */
  readonly running: readonly string[];
  readonly error: string | null;
  /** The folder of the game that is starting, or `null`. */
  readonly opening: string | null;
  /** The folder of the game that asks for trust, or `null`. */
  readonly asking: string | null;
  readonly add: () => void;
  readonly remove: (folder: string) => void;
  readonly open: (folder: string, trust?: boolean) => void;
  readonly stop: (folder: string) => void;
  readonly dismiss: () => void;
}

/** The list of games, and everything that the designer can do with it. */
export function useGames(studio: ListBridge): GamesState {
  const [folders, setFolders] = useState<readonly LibraryFolder[] | null>(null);
  const [running, setRunning] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const load = useCallback(async () => {
    const answer = await studio.readList();
    if (answer.ok) {
      setFolders(answer.folders);
      setRunning(answer.running);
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
  const open = async (folder: string, trust: boolean) => {
    setAsking(null);
    setError(null);
    setOpening(folder);
    const answer = await studio.openGame(folder, trust);
    setOpening(null);
    if (answer.ok) return;
    if ('asksTrust' in answer) setAsking(folder);
    else setError(answer.problem);
  };
  return {
    folders,
    running,
    error,
    opening,
    asking,
    add: () => void change(studio.addFolder()),
    remove: (folder) => void change(studio.removeFolder(folder)),
    open: (folder, trust = false) => void open(folder, trust),
    stop: (folder) => void change(studio.stopGame(folder)),
    dismiss: () => {
      setAsking(null);
    },
  };
}
