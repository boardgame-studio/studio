import { GameView, type StudioHost } from '@boardgame-studio/studio-pages';
import { StrictMode, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { GameBridge } from '../../shared/bridge.js';
import { AppSettings, SettingsButton } from '../settings.js';
import { GameMenu, PAGES, PlannedPage, type PageId } from './pages.js';
import '@boardgame-studio/studio-pages/style.css';
import './style.css';

const root = document.querySelector('#root');
if (!root) throw new Error('The page has no #root.');
const id = new URLSearchParams(location.search).get('id');
if (id === null) throw new Error('The address names no game.');
const { studio } = window as unknown as { readonly studio: GameBridge };

const host: StudioHost = {
  gamesLink: (
    <button type="button" onClick={() => void studio.showList()}>
      All games
    </button>
  ),
  openWebsite: (url) => void studio.openWebsite(url),
  endGamePage: () => studio.endGamePage(),
};

/** The game stays loaded behind the other pages, so that a match goes on. */
function Game({ id }: { id: string }) {
  const [shown, setShown] = useState<PageId | 'settings'>('playtest');
  const withMenu = useMemo((): StudioHost => {
    const page = PAGES.find((page) => page.id === shown);
    return {
      ...host,
      section: shown === 'replays' ? 'replays' : 'playtest',
      menu: <GameMenu shown={shown} onShow={setShown} />,
      settingsLink: (
        <SettingsButton
          isCurrent={shown === 'settings'}
          onOpen={() => {
            // The cog closes the settings too.
            setShown(shown === 'settings' ? 'playtest' : 'settings');
          }}
        />
      ),
      ...(shown === 'settings' && { page: <AppSettings /> }),
      ...(page && 'plan' in page && { page: <PlannedPage page={page} /> }),
    };
  }, [shown]);
  return <GameView id={id} host={withMenu} />;
}

createRoot(root).render(
  <StrictMode>
    <Game id={id} />
  </StrictMode>,
);
