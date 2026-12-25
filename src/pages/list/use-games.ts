import type { LibraryFolder } from '@boardgame-studio/studio-protocol';
import { useCallback, useEffect, useState } from 'react';
import type { Answer, ListBridge } from '../../shared/bridge.js';

export interface GamesState {
  /** `null` while the list is loading. */
  readonly folders: readonly LibraryFolder[] | null;
  readonly error: string | null;
  /** The folder of the game that is starting, or `null`. */
  readonly opening: string | null;
  /** The folder of the game that asks for trust, or `null`. */
  readonly asking: string | null;
  readonly add: () => void;
  readonly remove: (folder: string) => void;
  readonly open: (folder: string, trust?: boolean) => void;
  readonly dismiss: () => void;
}

/** The list of games, and everything that the designer can do with it. */
export function useGames(studio: ListBridge): GamesState {
  const [folders, setFolders] = useState<readonly LibraryFolder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const load = useCallback(async () => {
    const answer = await studio.readList();
    if (answer.ok) setFolders(answer.folders);
    else setError(answer.problem);
  }, [studio]);
  useEffect(() => {
    const refresh = () => void load();
    refresh();
    // The files can change while the designer is somewhere else.
    window.addEventListener('focus', refresh);
    return () => {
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
    error,
    opening,
    asking,
    add: () => void change(studio.addFolder()),
    remove: (folder) => void change(studio.removeFolder(folder)),
    open: (folder, trust = false) => void open(folder, trust),
    dismiss: () => {
      setAsking(null);
    },
  };
}
