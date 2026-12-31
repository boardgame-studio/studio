import {
  GameView,
  TopBar,
  type HostRecording,
  type StudioHost,
} from '@boardgame-studio/studio-pages';
import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import {
  lazy,
  StrictMode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Loading, Skeleton } from '@boardgame-studio/studio-pages/ui/state';
import { Toaster } from '@boardgame-studio/studio-pages/ui/toaster';
import { AgentPage } from './agent/agent-page.js';
import { agent, refreshAgent } from './agent/agent-store.js';
import { AnalyticsPage } from './analytics-page.js';
import { askAbout, asked } from './agent/ask.js';
import { hasAi } from '../../shared/account.js';
import { splitTarget, type Reference } from '../../shared/references.js';
import { wantedPlace } from './code/code-store.js';
import { read, studio, work } from './bridge.js';
import { BuildsPage } from './builds/builds-page.js';
import { LabPage } from './lab/lab-page.js';
import { openResult, showsSimulations, watchedResult } from './lab/open-result.js';
import { SimulatedMatches } from './lab/simulated-matches.js';
import { keyOf } from './lab/words.js';
import {
  GameMenu,
  loadMenu,
  toPage,
  useIsThere,
  type BuildBefore,
  type PageId,
  type WantedBuild,
} from './pages.js';
import { Page } from './page.js';
import { GameSettings } from './settings.js';
import { account, useHasAi } from '../profile/account.js';
import { useStore } from '../ui/store.js';
import { ShortcutHints } from '../ui/shortcut-hints.js';
import { ShortcutsDialog, toggleShortcuts } from '../ui/shortcuts-dialog.js';
import type { Command } from '../../shared/shortcuts.js';
import { code } from './code/code-store.js';
import { ProfileBar } from '../profile/profile-bar.js';
import { isSettingsOpen, openSettings, SettingsDialog } from '../profile/settings-dialog.js';
import '../ui/style.css';
import '../profile/style.css';
import './style.css';

const root = document.querySelector('#root');
if (!root) throw new Error('The page has no #root.');
const id = new URLSearchParams(location.search).get('id');
if (id === null) throw new Error('The address names no game.');
const askedPage = toPage(new URLSearchParams(location.search).get('page'));

const host: StudioHost = {
  sound: {
    read: () => read(studio.readSound()),
    write: async (choice) => {
      await read(studio.writeSound(choice));
    },
  },
  gamesLink: (
    <button type="button" onClick={() => void studio.showList()}>
      Your projects
    </button>
  ),
  bar: (
    <TopBar
      links={
        <button type="button" onClick={() => void studio.showList()}>
          Your projects
        </button>
      }
    >
      <ProfileBar />
    </TopBar>
  ),
  openWebsite: (url) => void studio.openWebsite(url),
  endGamePage: () => studio.endGamePage(),
};

const askAgent: NonNullable<StudioHost['askAgent']> = ({ kind, version, name, move }) => {
  askAbout({ kind, target: `${version}/${name}`, at: move ?? null });
};

/** The editor is large, so it loads only when the designer opens it. */
const Workspace = lazy(() => import('./code/workspace.js'));

/**
 * Shows an element that stays the same while its page is not on the screen, so that the editor keeps
 * its texts, and what was undone in them.
 */
function Kept({ element }: { element: HTMLElement }) {
  const place = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    place.current?.append(element);
    return () => {
      element.remove();
    };
  }, [element]);
  return <div ref={place} className="site h-full" />;
}

/** The game stays loaded behind the other pages, so that a match goes on. */
function Game({ id }: { id: string }) {
  const [chosen, setShown] = useState<PageId>(askedPage ?? 'playtest');
  const canAsk = useHasAi();
  /** The page of the agent is gone when the AI is. */
  const shown = chosen === 'aida' && !canAsk ? 'playtest' : chosen;
  const [wanted, setWanted] = useState<WantedBuild | null>(null);
  const [codeElement] = useState(() => {
    const element = document.createElement('div');
    element.className = 'h-full';
    return element;
  });
  const [hasCode, setHasCode] = useState(askedPage === 'code');
  const isSimulated = useStore(showsSimulations);
  /** A match of a simulation that the designer watches. It is a part of the page Replays. */
  const [recording, setRecording] = useState<HostRecording>();
  const buildBefore: BuildBefore = useRef(null);
  const endRecording = useCallback((isPlaying: boolean) => {
    setRecording(undefined);
    // Who plays on from a move stays in the build of the match.
    if (!isPlaying) return;
    buildBefore.current = null;
    setShown('playtest');
  }, []);
  const watch = useCallback(
    (info: SimulationInfo, file: unknown, index: number) => {
      // The page Replays shows its simulation when the match closes.
      showsSimulations.set(true);
      const { build } = watchedResult.get();
      watchedResult.set({ build: build === info.version ? build : null, key: keyOf(info) });
      setShown('replays');
      setRecording({
        version: info.version,
        file,
        ...(canAsk && {
          onAsk: (move: number) => {
            askAbout({ kind: 'sim', target: keyOf(info), at: index + 1 }, ` after move ${move}`);
          },
        }),
        onEnd: endRecording,
      });
    },
    [endRecording, canAsk],
  );
  const show = useCallback(
    (page: PageId) => {
      if (page === 'code') setHasCode(true);
      if (recording) endRecording(false);
      setShown(page);
    },
    [recording, endRecording],
  );
  /** Opens what a message to the agent refers to. */
  const open = useCallback(
    ({ kind, target, at }: Reference) => {
      if (kind === 'file') {
        wantedPlace.set({ path: target, line: at });
        show('code');
      } else if (kind === 'sim') {
        openResult.set(splitTarget(target));
        show('simulation-lab');
      } else if (kind === 'build') show('builds');
      else {
        showsSimulations.set(false);
        show('replays');
      }
    },
    [show],
  );
  const times = useStore(asked);
  const answered = useRef(times);
  useEffect(() => {
    if (answered.current === times) return;
    answered.current = times;
    show('aida');
  }, [times, show]);
  useEffect(() => {
    // A guided start goes on where the designer left it.
    Promise.all([read(work.readAgent()), read(studio.readAccount())]).then(([state, known]) => {
      agent.set(state);
      account.set(known);
      if (state.guide && hasAi(known) && askedPage === null) setShown('aida');
    }, console.error);
  }, []);
  // The designer comes from another game, where they were on this page.
  useEffect(
    () =>
      studio.onPageAsked((asked) => {
        const page = toPage(asked);
        if (page !== null) show(page);
      }),
    [show],
  );
  const isThere = useIsThere(shown);
  /** Does what a shortcut says. */
  const command = (id: Command) => {
    const page = toPage(id);
    if (page !== null) {
      if (!isThere(page)) return;
      isSettingsOpen.set(false);
      show(page);
      return;
    }
    const isCode = shown === 'code' && !recording;
    switch (id) {
      case 'shortcuts':
        toggleShortcuts();
        break;
      case 'studio-settings':
        openSettings();
        break;
      case 'projects':
        void studio.showList();
        break;
      // The menu itself knows how to open and fold.
      case 'choose-project':
        document.querySelector<HTMLElement>('.menu > .project')?.click();
        break;
      case 'fold-menu':
        document.querySelector<HTMLElement>('.menu > .fold')?.click();
        break;
      case 'save':
        void code.get().save();
        break;
      case 'close-tab':
        if (isCode) code.get().closeTab();
        break;
      case 'next-tab':
      case 'previous-tab':
        if (isCode) code.get().turnTab(id === 'next-tab' ? 1 : -1);
        break;
      default:
    }
  };
  const doCommand = useRef(command);
  useEffect(() => {
    doCommand.current = command;
  });
  useEffect(
    () =>
      studio.onCommand((id) => {
        doCommand.current(id);
      }),
    [],
  );
  const areSettingsOpen = useStore(isSettingsOpen);
  useEffect(() => {
    // They can have chosen another model there.
    if (!areSettingsOpen) refreshAgent();
  }, [areSettingsOpen]);
  const playtest = useCallback((version: string) => {
    setWanted({ version });
    setShown('playtest');
  }, []);
  const forget = useCallback(() => {
    setWanted(null);
  }, []);
  const withMenu = useMemo((): StudioHost => {
    const pages: Partial<Record<PageId, ReactNode>> = {
      code: <Kept element={codeElement} />,
      builds: (
        <Page>
          <BuildsPage onPlaytest={playtest} />
        </Page>
      ),
      'simulation-lab': (
        <Page>
          <LabPage onWatch={watch} />
        </Page>
      ),
      analytics: (
        <Page>
          <AnalyticsPage />
        </Page>
      ),
      aida: (
        <div className="site h-full">
          <AgentPage
            onSettings={openSettings}
            onPlay={() => {
              show('playtest');
            }}
            onOpen={open}
          />
        </div>
      ),
      settings: <GameSettings />,
    };
    const page = recording ? undefined : pages[shown];
    return {
      ...host,
      ...(canAsk && { askAgent }),
      section: shown === 'replays' ? 'replays' : 'playtest',
      menu: (
        <GameMenu
          shown={shown}
          wanted={wanted}
          recording={recording}
          buildBefore={buildBefore}
          onChosen={forget}
          onShow={show}
        />
      ),
      recording,
      simulations: {
        isShown: isSimulated,
        onShow: showsSimulations.set,
        content: (
          <div className="site">
            <SimulatedMatches
              onWatch={watch}
              onOpenResult={(info) => {
                if (info) openResult.set(info);
                show('simulation-lab');
              }}
            />
          </div>
        ),
      },
      ...(page !== undefined && { page }),
    };
  }, [
    canAsk,
    shown,
    wanted,
    recording,
    isSimulated,
    codeElement,
    show,
    open,
    playtest,
    watch,
    forget,
  ]);
  return (
    <>
      <GameView id={id} host={withMenu} />
      {hasCode &&
        createPortal(
          <Suspense
            fallback={
              <Loading label="Loading the editor…" className="flex h-full flex-col gap-2 p-2">
                <Skeleton className="h-11" />
                <div className="flex grow gap-2">
                  <Skeleton className="w-66" />
                  <Skeleton className="grow" />
                </div>
              </Loading>
            }
          >
            <Workspace game={id} onPlaytest={playtest} />
          </Suspense>,
          codeElement,
        )}
      <SettingsDialog />
      <ShortcutsDialog
        where="game"
        isThere={(id) => {
          const page = toPage(id);
          return page === null || isThere(page);
        }}
        onCommand={command}
      />
      <ShortcutHints
        studio={studio}
        where="game"
        isThere={(id) => (shown === 'code' && !recording) || !['save', 'close-tab'].includes(id)}
      />
      <Toaster />
    </>
  );
}

// The menu is as the designer left it in another game, from the first picture on.
await loadMenu();
createRoot(root).render(
  <StrictMode>
    <Game id={id} />
  </StrictMode>,
);
