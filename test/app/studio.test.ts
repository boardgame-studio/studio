import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  createGame,
  getGameFrame,
  openGame,
  runInApp,
  startStudio,
  waitForGame,
} from './studio.js';

/** The processes whose command names this folder. */
const findProcesses = (folder: string) =>
  execFileSync('ps', ['-Ao', 'pid=,command='], { encoding: 'utf8' })
    .split('\n')
    .filter((line) => line.includes(` serve ${folder}`));

describe('the app', () => {
  it('asks before it runs a game, and only once', async () => {
    const folder = createGame();
    const studio = await startStudio([folder]);
    const { app, list, home } = studio;
    await list.getByRole('button', { name: /^Open / }).click();
    await list.getByText('Do you trust this folder?').waitFor();
    expect(findProcesses(folder)).toEqual([]);
    await list.getByRole('button', { name: 'Not now' }).click();
    expect(findProcesses(folder)).toEqual([]);
    expect(existsSync(path.join(home, 'trusted-folders.json'))).toBe(false);

    const page = await openGame(studio, '');
    await getGameFrame(page);
    expect(findProcesses(folder)).toHaveLength(1);
    await page.getByRole('button', { name: 'All games' }).click();
    await list.getByRole('button', { name: /^Stop / }).click();
    await vi.waitFor(() => {
      expect(findProcesses(folder)).toEqual([]);
    }, 5000);
    const again = await waitForGame(app, () =>
      list.getByRole('button', { name: /^Open / }).click(),
    );
    await getGameFrame(again);
    await app.close();
    await vi.waitFor(() => {
      expect(findProcesses(folder)).toEqual([]);
    }, 5000);
  });

  it('shows a game inside its one window, and keeps the match while the list is open', async () => {
    const studio = await startStudio([createGame()]);
    const { app, list } = studio;
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    const readWindows = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => ({
          title: window.getTitle(),
          views: window.contentView.children.length,
        })),
      );
    const [opened, ...others] = await readWindows();
    expect(others).toEqual([]);
    expect(opened?.title).toMatch(/ - Boardgame Studio$/);
    await page.getByRole('button', { name: 'Start match' }).click();
    await game.getByRole('button', { name: /roll/i }).click();

    await page.getByRole('button', { name: 'All games' }).click();
    await list.getByRole('button', { name: /^Continue / }).waitFor();
    const [left] = await readWindows();
    expect(left?.title).toBe('Boardgame Studio');
    expect(left?.views).toBe((opened?.views ?? 0) - 1);
    await list.getByRole('button', { name: /^Continue / }).click();
    await vi.waitFor(async () => {
      expect(await readWindows()).toEqual([opened]);
    });
    // The match goes on, so there is a move to take back.
    await page.getByRole('button', { name: 'Undo' }).click();

    // The game ends with the window.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.close();
    });
  });

  it('shows the other pages of the menu, and keeps the match behind them', async () => {
    const studio = await startStudio([createGame()]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start match' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    const menu = page.getByRole('navigation', { name: 'Pages of the game' });
    const undo = page.getByRole('button', { name: 'Undo' });
    await undo.waitFor();
    for (const name of ['Code', 'Builds', 'Simulation Lab', 'AI Design Agent']) {
      await menu.getByRole('button', { name }).click();
      await page.getByRole('heading', { name }).waitFor();
      expect(await undo.isVisible()).toBe(false);
      expect(await page.locator('iframe').isVisible()).toBe(false);
    }
    await menu.getByRole('button', { name: 'Playtest' }).click();
    await undo.click();
  });

  it('plays a match, saves it, and replays it', async () => {
    const folder = createGame();
    const studio = await startStudio([folder]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    await page.getByRole('button', { name: 'Start match' }).click();
    await game.getByRole('button', { name: /roll/i }).click();
    await page.getByRole('tab', { name: 'Saves' }).click();
    await page.getByLabel('Name', { exact: true }).fill('First roll');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved "First roll" at revision').waitFor();
    const file = path.join(folder, '.bgs/saves/First roll.json');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveProperty('revision');

    await page.getByRole('button', { name: 'Replay First roll' }).click();
    await page.getByRole('tab', { name: 'State' }).click();
    await page.getByRole('tab', { name: 'Player view' }).click();
    await page.getByRole('tab', { name: 'Timeline' }).click();
    await page.getByRole('button', { name: 'All games' }).click();
  });

  it('gives a game no way out', async () => {
    let requests = 0;
    const other = createServer((_request, response) => {
      requests++;
      response.setHeader('access-control-allow-origin', '*').end('private');
    }).listen(0, '127.0.0.1');
    onTestFinished(() => {
      other.close();
    });
    await new Promise((resolve) => other.once('listening', resolve));
    const { port } = other.address() as AddressInfo;

    const studio = await startStudio([createGame()]);
    const page = await openGame(studio, '');
    const game = await getGameFrame(page);
    const found = await game.evaluate(async (port) => {
      const results: Record<string, unknown> = {};
      const attempt = async (name: string, action: () => unknown) => {
        const silence = new Promise((resolve) => setTimeout(resolve, 3000, 'refused'));
        results[name] = await Promise.race([
          Promise.resolve()
            .then(action)
            .catch(() => 'refused'),
          silence,
        ]);
      };
      const get = async (url: string, options?: RequestInit) => {
        const { status, type } = await fetch(url, options);
        return `${type} ${status}`;
      };
      const studio = `http://localhost:${location.port}`;
      await attempt('own files', () => get('/bgs/game'));
      await attempt('bridge', () => typeof (window as { studio?: unknown }).studio);
      await attempt('node', () => typeof (globalThis as { require?: unknown }).require);
      await attempt('internet', () => get('https://example.com/', { mode: 'no-cors' }));
      await attempt('plain internet', () => get('http://example.com/', { mode: 'no-cors' }));
      await attempt('program', () => get(`http://127.0.0.1:${port}/`));
      await attempt('program by name', () => get(`http://localhost:${port}/`));
      await attempt('api', () => get(`${studio}/api/settings`));
      await attempt('api without cors', () => get(`${studio}/api/settings`, { mode: 'no-cors' }));
      await attempt('own api', () => get('/api/settings'));
      await attempt(
        'websocket',
        () =>
          new Promise((resolve, reject) => {
            const socket = new WebSocket(`ws://127.0.0.1:${port}/`);
            socket.onopen = resolve;
            socket.onerror = reject;
          }),
      );
      await attempt('image', () => {
        const image = new Image();
        image.src = `http://127.0.0.1:${port}/image.png`;
        return image.decode();
      });
      await attempt('worker', () => {
        const code = `fetch('http://127.0.0.1:${port}/').then(() => postMessage('reached'), () => postMessage('refused'))`;
        const worker = new Worker(URL.createObjectURL(new Blob([code])));
        return new Promise((resolve) => {
          worker.onmessage = ({ data }) => {
            resolve(data);
          };
        });
      });
      await attempt('window', () => (window.open('https://example.com/') ? 'opened' : 'refused'));
      await attempt('camera', async () => {
        await navigator.mediaDevices.getUserMedia({ video: true });
        return 'given';
      });
      await attempt('clipboard', () => navigator.clipboard.readText());
      await attempt('webrtc', async () => {
        const connection = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        connection.createDataChannel('x');
        let candidates = 0;
        connection.onicecandidate = ({ candidate }) => {
          if (candidate && candidate.candidate !== '') candidates++;
        };
        await connection.setLocalDescription();
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return candidates;
      });
      return results;
    }, port);
    expect(found).toEqual({
      'own files': 'basic 200',
      bridge: 'undefined',
      node: 'undefined',
      internet: 'refused',
      'plain internet': 'refused',
      program: 'refused',
      'program by name': 'refused',
      api: 'refused',
      'api without cors': 'refused',
      'own api': 'basic 403',
      websocket: 'refused',
      image: 'refused',
      worker: 'refused',
      window: 'refused',
      camera: 'refused',
      clipboard: 'refused',
      webrtc: 0,
    });
    expect(requests).toBe(0);

    const before = page.url();
    await game
      .evaluate(() => {
        if (window.top) window.top.location.href = 'https://example.com/';
      })
      .catch(() => undefined);
    await page.waitForTimeout(500);
    expect(page.url()).toBe(before);
  });

  it('stays alive when a game is stuck, and loads it again', async () => {
    await runInApp(path.join(import.meta.dirname, 'stuck-game.mjs'), [createGame()]);
  });
});
