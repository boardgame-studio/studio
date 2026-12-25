import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ListBridge } from '../../shared/bridge.js';
import { GamesPage } from './games-page.js';
import '@boardgame-studio/studio-pages/style.css';
import './style.css';

const root = document.querySelector('#root');
if (!root) throw new Error('The page has no #root.');
const { studio } = window as unknown as { readonly studio: ListBridge };

createRoot(root).render(
  <StrictMode>
    <GamesPage studio={studio} />
  </StrictMode>,
);
