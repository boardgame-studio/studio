import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { runNode } from '../commands.js';
import type { Run } from './tools.js';

const LONGEST_RUN = 10 * 60_000;

/** Runs a program for the agent. It does not get the keys of the designer from the environment. */
export const runInCopy: Run = async (args, cwd, signal) => {
  const home = await mkdtemp(path.join(tmpdir(), 'boardgame-studio-home-'));
  try {
    const child = runNode(args, cwd, 'ignore', { BGS_HOME: home });
    let log = '';
    const keep = (text: string) => (log += text);
    child.stdout?.setEncoding('utf8').on('data', keep);
    child.stderr?.setEncoding('utf8').on('data', keep);
    const end = () => child.kill('SIGKILL');
    signal.addEventListener('abort', end);
    const timer = setTimeout(end, LONGEST_RUN);
    const code = await new Promise<number | null>((resolve) => {
      child.on('close', resolve);
      child.on('error', ({ message }) => {
        log += message;
        resolve(null);
      });
    });
    clearTimeout(timer);
    signal.removeEventListener('abort', end);
    return { code, log: stripVTControlCharacters(log) };
  } finally {
    await rm(home, { recursive: true, force: true });
  }
};
