import { stripVTControlCharacters } from 'node:util';
import { runGameProgram } from '../sandbox.js';
import type { Run } from './tools.js';

const LONGEST_RUN = 10 * 60_000;

/** Runs programs for the agent in the copy of a game, with the packages of the game. */
export const createRunInCopy =
  (game: string): Run =>
  async ({ folder, args, cwd }, signal) => {
    const { child, kill } = await runGameProgram({ folder, args, cwd, packagesOf: game });
    let log = '';
    const keep = (text: string) => (log += text);
    child.stdout?.setEncoding('utf8').on('data', keep);
    child.stderr?.setEncoding('utf8').on('data', keep);
    if (signal.aborted) kill();
    signal.addEventListener('abort', kill);
    const timer = setTimeout(kill, LONGEST_RUN);
    const code = await new Promise<number | null>((resolve) => {
      child.on('close', resolve);
      child.on('error', ({ message }) => {
        log += message;
        resolve(null);
      });
    });
    clearTimeout(timer);
    signal.removeEventListener('abort', kill);
    return { code, log: stripVTControlCharacters(log) };
  };
