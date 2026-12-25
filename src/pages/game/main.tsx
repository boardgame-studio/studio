import { GameView, type StudioHost } from '@boardgame-studio/studio-pages';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { GameBridge } from '../../shared/bridge.js';
import '@boardgame-studio/studio-pages/style.css';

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

createRoot(root).render(
  <StrictMode>
    <GameView id={id} host={host} />
  </StrictMode>,
);
