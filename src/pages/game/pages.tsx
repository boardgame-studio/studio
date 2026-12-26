import {
  Code,
  FlaskConical,
  History,
  Package,
  Play,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { SidePanel, useBuildChoice, type HostRecording } from '@boardgame-studio/studio-pages';
import { useEffect, useRef, type RefObject } from 'react';
import { agent } from './agent/agent-store.js';
import { code } from './code/code-store.js';
import { useStore } from './store.js';
import { useTask } from './tasks.js';

interface MenuPage {
  readonly id: string;
  readonly title: string;
  readonly icon: LucideIcon;
}

/** The pages of a game, in the order and with the names and icons of the platform's site. */
export const PAGES = [
  { id: 'code', title: 'Code', icon: Code },
  { id: 'playtest', title: 'Playtest', icon: Play },
  { id: 'replays', title: 'Replays', icon: History },
  { id: 'builds', title: 'Builds', icon: Package },
  { id: 'simulation-lab', title: 'Simulation Lab', icon: FlaskConical },
  { id: 'ai-design-agent', title: 'AI Design Agent', icon: Sparkles },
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
  const notes = useNotes();
  return (
    <SidePanel name="menu" side="left" label="the menu" className="menu">
      {(isCollapsed) => (
        <nav aria-label="Pages of the game">
          {PAGES.map(({ id, title, icon: Icon }) => {
            const note = notes[id];
            const button = (
              <button
                key={id}
                type="button"
                aria-label={title}
                aria-description={note}
                title={isCollapsed ? title : undefined}
                aria-current={id === shown ? 'page' : undefined}
                onClick={() => {
                  onShow(id);
                }}
              >
                <Icon aria-hidden />
                <span className="name">{title}</span>
                {note !== undefined && <span className="note" title={note} />}
              </button>
            );
            return id === 'ai-design-agent' ? [<hr key="line" />, button] : button;
          })}
        </nav>
      )}
    </SidePanel>
  );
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
