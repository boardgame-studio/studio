import { Code, FlaskConical, History, Package, Play, Settings, Sparkles } from 'lucide-react';
import {
  ProjectMenu,
  useBuildChoice,
  type HostRecording,
  type MenuPage,
} from '@boardgame-studio/studio-pages';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { toast } from 'sonner';
import type { ListedGames } from '../../shared/bridge.js';
import { messageOf } from '../ui/words.js';
import { agent } from './agent/agent-store.js';
import { read, studio } from './bridge.js';
import { code } from './code/code-store.js';
import { useHasAi } from './platform/account.js';
import { useStore } from './store.js';
import { useTask } from './tasks.js';

/** The pages of a game, in the order and with the names and icons of the platform's site. */
export const PAGES = [
  { id: 'code', title: 'Code', icon: Code, tone: 'make' },
  { id: 'playtest', title: 'Playtest', icon: Play, tone: 'play' },
  { id: 'replays', title: 'Replays', icon: History },
  { id: 'builds', title: 'Builds', icon: Package, tone: 'make' },
  { id: 'simulation-lab', title: 'Simulation Lab', icon: FlaskConical, tone: 'test' },
  { id: 'ai-design-agent', title: 'AI Design Agent', icon: Sparkles, tone: 'ai', isApart: true },
  { id: 'settings', title: 'Settings', icon: Settings },
] as const satisfies readonly MenuPage[];

export type PageId = (typeof PAGES)[number]['id'];

/** A build that the designer wants to playtest. Another object for each time. */
export interface WantedBuild {
  readonly version: string;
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
  const canAsk = useHasAi();
  const notes = useNotes();
  const { name, others } = useGames();
  return (
    <ProjectMenu
      title={name}
      others={[
        ...others.map((game) => (
          <button
            key={game.folder}
            type="button"
            onClick={() => {
              read(studio.openOther(game.folder)).catch((error: unknown) => {
                toast.error(messageOf(error));
              });
            }}
          >
            {game.name}
          </button>
        )),
        <button key="all" type="button" onClick={() => void studio.showList()}>
          All your projects
        </button>,
      ]}
      pages={PAGES.filter(({ id }) => canAsk || id !== 'ai-design-agent').map((page) => ({
        ...page,
        note: notes[page.id],
      }))}
      shown={shown}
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
let lastGames: ListedGames = { name: '', others: [] };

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

/** What goes on in a page that may not be on the screen. */
function useNotes(): Partial<Record<PageId, string>> {
  const { unsaved } = useStore(code);
  const state = useStore(agent);
  const build = useTask('build', 'upload-build');
  const simulation = useTask('simulate', 'upload-result');
  return {
    ...(unsaved > 0 && { code: 'It has changes that are not saved' }),
    ...(build?.status === 'running' && { builds: 'Something runs here' }),
    ...(simulation?.status === 'running' && { 'simulation-lab': 'Something runs here' }),
    ...(state?.status === 'working' && { 'ai-design-agent': 'The agent works' }),
    ...(state?.status === 'asking' && { 'ai-design-agent': 'The agent asks you something' }),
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
