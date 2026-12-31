import { ChartColumn, Code, FlaskConical, History, Package, Play, Settings } from 'lucide-react';
import { Cover } from '@boardgame-studio/studio-pages/ui/cover';
import { AIDA, AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import {
  ProjectMenu,
  useBuildChoice,
  type HostRecording,
  type MenuPage,
  type PanelChoice,
} from '@boardgame-studio/studio-pages';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import type { ListedGames } from '../../shared/bridge.js';
import { messageOf } from '../ui/words.js';
import { agent } from './agent/agent-store.js';
import { read, studio } from './bridge.js';
import { code } from './code/code-store.js';
import { account, useHasAi } from '../profile/account.js';
import { isReleased, useUploads } from './platform/uploads.js';
import { Store, useStore } from '../ui/store.js';
import { keysOf } from '../ui/shortcuts-dialog.js';
import { useNaming } from './lab/use-result.js';
import { useTask } from './tasks.js';

/** The pages of a game, in the order and with the names and icons of the platform's site. */
export const PAGES = [
  { id: 'code', title: 'Code', icon: Code, tone: 'make' },
  { id: 'builds', title: 'Builds', icon: Package, tone: 'make' },
  { id: 'simulation-lab', title: 'Simulation Lab', icon: FlaskConical, tone: 'test' },
  { id: 'playtest', title: 'Playtest', icon: Play, tone: 'play' },
  { id: 'replays', title: 'Replays', icon: History },
  { id: 'analytics', title: 'Analytics', icon: ChartColumn, tone: 'learn' },
  { id: 'aida', title: AIDA.name, icon: AidaIcon, tone: 'ai' },
  { id: 'settings', title: 'Settings', icon: Settings },
] as const satisfies readonly MenuPage[];

export type PageId = (typeof PAGES)[number]['id'];

export const toPage = (id: string | null): PageId | null =>
  PAGES.find((page) => page.id === id)?.id ?? null;

/** How the menu is, for all games. Another `round` draws it anew, with a choice from another game. */
const menuState = new Store<{ readonly menu: PanelChoice; readonly round: number }>({
  menu: { isCollapsed: false },
  round: 0,
});

export async function loadMenu(): Promise<void> {
  const next = await read(studio.readMenu()).catch(() => null);
  const { menu, round } = menuState.get();
  if (next === null || saving !== undefined) return;
  if (next.isCollapsed === menu.isCollapsed && next.width === menu.width) return;
  menuState.set({ menu: next, round: round + 1 });
}

let saving: ReturnType<typeof setTimeout> | undefined;

/** Folding is kept at once. While the designer drags the edge, the width changes with each move. */
function saveMenu(menu: PanelChoice): void {
  const { menu: before, round } = menuState.get();
  menuState.set({ menu, round });
  clearTimeout(saving);
  const write = () => {
    saving = undefined;
    void studio.writeMenu(menu);
  };
  if (menu.isCollapsed === before.isCollapsed) saving = setTimeout(write, 100);
  else write();
}

/** A build that the designer wants to playtest. Another object for each time. */
export interface WantedBuild {
  readonly version: string;
}

/** Says which pages the game has now. */
export function useIsThere(shown: PageId): (id: PageId) => boolean {
  const canAsk = useHasAi();
  // Only a game that others can play has numbers.
  const isSignedIn = useStore(account)?.isSignedIn === true;
  const hasNumbers = useStore(isReleased) === true && isSignedIn;
  return (id) => (id === 'aida' ? canAsk : id === 'analytics' ? hasNumbers || shown === id : true);
}

/** Leads to the pages of the game. */
export function GameMenu({
  shown,
  wanted,
  recording,
  buildBefore,
  onChosen,
  onShow,
}: {
  shown: PageId;
  wanted: WantedBuild | null;
  /** The match that the designer watches. It needs its own build. */
  recording: HostRecording | undefined;
  /** Kept by the parent, because another build makes the menu anew. */
  buildBefore: BuildBefore;
  /** The wanted build is chosen. Another build makes the menu anew, which must not choose it again. */
  onChosen: () => void;
  onShow: (page: PageId) => void;
}) {
  useBuildsOf(wanted, onChosen);
  useBuildOfRecording(recording, buildBefore);
  const notes = useNotes();
  const { name, cover, others } = useGames();
  useUploads();
  useNaming();
  const isThere = useIsThere(shown);
  const { menu, round } = useStore(menuState);
  useEffect(() => {
    // The designer can have folded it in another game.
    const load = () => void loadMenu();
    window.addEventListener('focus', load);
    return () => {
      window.removeEventListener('focus', load);
    };
  }, []);
  return (
    <ProjectMenu
      title={name}
      {...(cover !== null && {
        cover: <Cover src={cover} title={name} className="aspect-square" />,
      })}
      key={round}
      kept={{ start: menu, save: saveMenu }}
      others={others.map((game) => ({
        id: game.folder,
        title: game.name,
        ...(game.cover !== null && {
          cover: <Cover src={game.cover} title={game.name} className="aspect-square" />,
        }),
        link: (content) => (
          <button
            type="button"
            onClick={() => {
              read(studio.openOther(game.folder, shown)).catch((error: unknown) => {
                toast.error(messageOf(error));
              });
            }}
          >
            {content}
          </button>
        ),
      }))}
      all={(content) => (
        <button type="button" onClick={() => void studio.showList()}>
          {content}
        </button>
      )}
      pages={PAGES.filter(({ id }) => isThere(id)).map((page) => ({
        ...page,
        ...notes[page.id],
        shortcut: keysOf(page.id),
      }))}
      shown={shown}
      shortcuts={{
        games: keysOf('choose-project'),
        all: keysOf('projects'),
        fold: keysOf('fold-menu'),
      }}
      linkTo={({ id }, content) => (
        <button
          type="button"
          onClick={() => {
            onShow(id as PageId);
          }}
        >
          {content}
        </button>
      )}
    />
  );
}

/** The last answer, because another build makes the menu anew, which must not show no name for a moment. */
let lastGames: ListedGames = { name: '', cover: null, others: [] };

/** The name of the game, and the other games of the list. */
function useGames(): ListedGames {
  const [games, setGames] = useState(lastGames);
  useEffect(() => {
    const load = () => {
      read(studio.readGames()).then(
        (next) => {
          lastGames = next;
          setGames(next);
        },
        (error: unknown) => {
          toast.error(messageOf(error));
        },
      );
    };
    load();
    // The list can change while the designer is there.
    window.addEventListener('focus', load);
    return () => {
      window.removeEventListener('focus', load);
    };
  }, []);
  return games;
}

const RUNS = { note: 'Something runs here', isRunning: true };

/** What goes on in a page that may not be on the screen. What runs has a light, and the rest a dot. */
function useNotes(): Partial<Record<PageId, Pick<MenuPage, 'note' | 'isRunning'>>> {
  const { unsaved } = useStore(code);
  const state = useStore(agent);
  const build = useTask('build', 'upload-build');
  const simulation = useTask('simulate', 'upload-result');
  return {
    ...(unsaved > 0 && { code: { note: 'It has changes that are not saved' } }),
    ...(build?.status === 'running' && { builds: RUNS }),
    ...(simulation?.status === 'running' && { 'simulation-lab': RUNS }),
    ...(state?.status === 'working' && { aida: { note: 'AIDA works', isRunning: true } }),
    ...(state?.status === 'asking' && { aida: { note: 'AIDA asks you something' } }),
  };
}

/** Finds new builds, and chooses the one that the designer wants to playtest. */
function useBuildsOf(wanted: WantedBuild | null, onChosen: () => void): void {
  const { choose, refresh } = useBuildChoice();
  const task = useTask('build');
  const ended = task?.status === 'complete' ? task.id : null;
  useEffect(() => {
    if (ended !== null) void refresh();
  }, [ended, refresh]);
  useEffect(() => {
    if (!wanted) return;
    // First the list, so that the page knows how new the build is.
    void refresh().then(() => {
      choose(wanted.version);
      onChosen();
    });
  }, [wanted, onChosen, choose, refresh]);
}

/** The build that was chosen before a recording. */
export type BuildBefore = RefObject<{ readonly chosen: string | null } | null>;

/** Chooses the build of a recording, and goes back to the one from before when it ends. */
function useBuildOfRecording(recording: HostRecording | undefined, beforeRef: BuildBefore): void {
  const { chosen, choose, refresh } = useBuildChoice();
  const current = useRef(chosen);
  useEffect(() => {
    current.current = chosen;
  }, [chosen]);
  useEffect(() => {
    if (!recording) {
      if (beforeRef.current) choose(beforeRef.current.chosen);
      beforeRef.current = null;
      return;
    }
    let isWanted = true;
    beforeRef.current ??= { chosen: current.current };
    // First the list, so that the page knows how new the build is.
    void refresh().then(() => {
      if (isWanted) choose(recording.version);
    });
    return () => {
      isWanted = false;
    };
  }, [recording, beforeRef, choose, refresh]);
}
