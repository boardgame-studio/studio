import { GameView, type HostRecording, type StudioHost } from '@boardgame-studio/studio-pages';
import {
  lazy,
  StrictMode,
  Suspense,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Loading } from '../ui/state.js';
import { Toaster } from '../ui/toaster.js';
import { AgentPage } from './agent/agent-page.js';
import { studio } from './bridge.js';
import { BuildsPage } from './builds/builds-page.js';
import { LabPage } from './lab/lab-page.js';
import { GameMenu, type BuildBefore, type PageId, type WantedBuild } from './pages.js';
import { AppSettings } from './settings.js';
import '../ui/style.css';
import './style.css';

const root = document.querySelector('#root');
if (!root) throw new Error('The page has no #root.');
const id = new URLSearchParams(location.search).get('id');
if (id === null) throw new Error('The address names no game.');

const host: StudioHost = {
  gamesLink: (
    <button type="button" onClick={() => void studio.showList()}>
      All games
    </button>
  ),
  openWebsite: (url) => void studio.openWebsite(url),
  endGamePage: () => studio.endGamePage(),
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
  const [shown, setShown] = useState<PageId>('playtest');
  const [wanted, setWanted] = useState<WantedBuild | null>(null);
  const [codeElement] = useState(() => {
    const element = document.createElement('div');
    element.className = 'h-full';
    return element;
  });
  const [hasCode, setHasCode] = useState(false);
  /** A match of a simulation that the designer watches. It is a part of the page Simulation Lab. */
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
    (version: string, file: unknown) => {
      setRecording({ version, file, onEnd: endRecording });
    },
    [endRecording],
  );
  const show = useCallback(
    (page: PageId) => {
      if (page === 'code') setHasCode(true);
      if (recording) endRecording(false);
      setShown(page);
    },
    [recording, endRecording],
  );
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
        <div className="site">
          <BuildsPage onPlaytest={playtest} />
        </div>
      ),
      'simulation-lab': (
        <div className="site">
          <LabPage onWatch={watch} />
        </div>
      ),
      'ai-design-agent': (
        <div className="site">
          <AgentPage
            onSettings={() => {
              show('settings');
            }}
          />
        </div>
      ),
      settings: <AppSettings />,
    };
    const page = recording ? undefined : pages[shown];
    return {
      ...host,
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
      ...(page !== undefined && { page }),
    };
  }, [shown, wanted, recording, codeElement, show, playtest, watch, forget]);
  return (
    <>
      <GameView id={id} host={withMenu} />
      {hasCode &&
        createPortal(
          <Suspense fallback={<Loading label="Loading the editor…" className="p-6" />}>
            <Workspace game={id} onPlaytest={playtest} />
          </Suspense>,
          codeElement,
        )}
      <Toaster />
    </>
  );
}

createRoot(root).render(
  <StrictMode>
    <Game id={id} />
  </StrictMode>,
);
