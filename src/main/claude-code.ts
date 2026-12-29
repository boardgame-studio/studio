import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { Problem } from '@boardgame-studio/studio-project';
import { LONGEST_REQUEST } from '../shared/work.js';
import { GameFiles } from './game-files.js';
import { findRoot, SECRET } from './repository.js';

/** Claude Code registers it on the computer after its first message. */
export const CLAUDE_CODE = 'claude-cli://';

/**
 * Whether the project of the game has git, so that the designer can go back without a copy. One
 * further up does not count, because it can ignore the game.
 */
export const isInGit = (folder: string): boolean => existsSync(path.join(findRoot(folder), '.git'));

/**
 * The address that opens Claude Code in the folder of a game, with a request that the designer sends
 * there. Throws a `Problem`.
 */
export function toClaudeLink(folder: string, request: string): string {
  const words = request.trim();
  if (words === '') throw new Problem('Write what Claude should do.');
  if (words.length > LONGEST_REQUEST) {
    throw new Problem(`The request can have ${LONGEST_REQUEST} characters at most.`);
  }
  // Claude Code refuses these.
  if (/^[\\/]{2}/.test(folder)) {
    throw new Problem('Claude Code cannot open a folder of the network. Move the game first.');
  }
  const text = `${words}\n\nUse the skills of Boardgame Studio for this.`;
  return `${CLAUDE_CODE}open?cwd=${encodeURIComponent(folder)}&q=${encodeURIComponent(text)}`;
}

/**
 * Copies what the designer wrote to a new folder of `place`, and returns it. Installed packages,
 * builds and files with secrets stay out.
 */
export async function copyGame(folder: string, place: string, now = new Date()): Promise<string> {
  const files = new GameFiles(folder);
  const listed = (await files.list()).filter(({ path: file }) => !SECRET.test(file));
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join('-');
  const target = path.join(place, 'Copies', `${path.basename(files.folder)} ${day} ${time}`);
  await mkdir(path.dirname(target), { recursive: true });
  // Fails when it is there already, so no copy goes over another one.
  await mkdir(target);
  for (const { path: file } of listed) {
    const to = path.join(target, ...file.split('/'));
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(files.resolve(file), to);
  }
  return target;
}
