import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GameView } from './game-view.js';
import '../style.css';

const root = document.querySelector('#root');
if (!root) throw new Error('The page has no #root.');
const id = new URLSearchParams(location.search).get('id');
if (id === null) throw new Error('The address names no game.');

createRoot(root).render(
  <StrictMode>
    <GameView id={id} />
  </StrictMode>,
);
