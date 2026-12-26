import { findReport } from '../src/main/commands.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { writeSimulationProgress } from '@boardgame-studio/studio-protocol';
import type { Task } from '../src/shared/work.js';
import { planTask, Tasks } from '../src/main/tasks.js';
import { createFolder } from './folder.js';

/** A game with a `bgs` that runs this code. */
function createGame(code: string): string {
  const folder = createFolder();
  const cli = path.join(folder, 'node_modules/@boardgame-studio/studio-cli');
  mkdirSync(cli, { recursive: true });
  writeFileSync(
    path.join(cli, 'package.json'),
    JSON.stringify({ version: '1.0.0', type: 'module', bin: { bgs: './main.js' } }),
  );
  writeFileSync(path.join(cli, 'main.js'), code);
  return folder;
}

function startTasks(code: string) {
  const states: Task[] = [];
  const tasks = new Tasks(createGame(code), (task) => states.push(task));
  const waitForEnd = () =>
    vi.waitFor(() => {
      expect(tasks.last?.status).not.toBe('running');
      return tasks.last;
    }, 10_000);
  return { tasks, states, waitForEnd };
}

const SIMULATE = {
  kind: 'simulate',
  matches: 10,
  bots: ['easy', 'Random'],
  seed: 'a b',
  rotate: false,
  threads: 2,
} as const;

const PROGRESS = { done: 5, matches: 10, failed: 0, left: 900, threads: [3, 2] };

describe('what bgs does for a page', () => {
  it('gets its settings', () => {
    const folder = createGame('');
    expect(planTask(folder, SIMULATE).args.slice(1)).toEqual([
      'simulate',
      '--progress',
      '--matches=10',
      '--bots=easy,Random',
      '--workers=2',
      '--seed=a b',
      '--no-rotate',
    ]);
    expect(planTask(folder, { kind: 'build', change: 'minor' }).args[1]).toBe('build');
    expect(planTask(folder, { kind: 'upload-build', version: '1.2.3' }).args.slice(1)).toEqual([
      'upload',
      '--build=1.2.3',
    ]);
  });

  it('says how far it is, and where its result is', async () => {
    const { tasks, states, waitForEnd } = startTasks(`
      console.log('Playing');
      console.log(${JSON.stringify(writeSimulationProgress(PROGRESS))});
      setTimeout(() => console.log('Data:   /games/x/.bgs/0.1.0/simulations/2026-12-26 10-00-00.json'), 100);
    `);
    tasks.start(SIMULATE);
    expect(() => {
      tasks.start(SIMULATE);
    }).toThrow('already');
    expect(await waitForEnd()).toMatchObject({
      status: 'complete',
      progress: null,
      result: { version: '0.1.0', name: '2026-12-26 10-00-00' },
    });
    expect(states.map(({ progress }) => progress)).toContainEqual(PROGRESS);
    expect(tasks.last?.log).not.toContain('threads');
  });

  it('fails with what the program said, and can be cancelled', async () => {
    const failing = startTasks(
      `console.error('core/rules.ts:3:1 is wrong'); process.exitCode = 1;`,
    );
    failing.tasks.start({ kind: 'build', change: 'keep' });
    expect(await failing.waitForEnd()).toMatchObject({
      status: 'failed',
      // Without a sandbox, the log says that first.
      log: expect.stringMatching(/(?:^|\n)core\/rules.ts:3:1 is wrong\n$/) as unknown,
    });
    const endless = startTasks('setInterval(() => {}, 1000);');
    endless.tasks.start({ kind: 'build', change: 'keep' });
    endless.tasks.cancel();
    expect(await endless.waitForEnd()).toMatchObject({ status: 'cancelled' });
  });
});

describe('the file of a finished simulation', () => {
  it('is found in what the command prints, before and since 0.1.0-next.32', () => {
    const file = '/games/my game/.bgs/0.1.0/simulations/one.json';
    expect(findReport(`20 matches\n\nReport: ${file}\n`)).toBe(file);
    const page = file.replace('.json', '.html');
    expect(findReport(`20 matches\n\nReport: ${page}\nData:   ${file}\n`)).toBe(file);
    expect(findReport('It failed.')).toBeNull();
  });
});
