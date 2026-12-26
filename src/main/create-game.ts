import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { Problem } from '@boardgame-studio/studio-project';
import { LONGEST_NAME, toFolderName } from '../shared/new-game.js';
import { findBgs, runNode } from './commands.js';

/** Where new games go. The app remembers the place of the last one. */
export class GamesPlace {
  readonly #file: string;

  constructor(home: string) {
    this.#file = path.join(home, 'new-games.json');
  }

  get folder(): string {
    return readPlace(this.#file) ?? path.join(homedir(), 'Boardgame Studio');
  }

  async choose(folder: string): Promise<void> {
    await writeFile(this.#file, `${JSON.stringify({ folder })}\n`);
  }
}

function readPlace(file: string): string | null {
  try {
    const { folder } = JSON.parse(readFileSync(file, 'utf8')) as { readonly folder?: unknown };
    return typeof folder === 'string' && path.isAbsolute(folder) && existsSync(folder)
      ? folder
      : null;
  } catch {
    return null;
  }
}

/**
 * Makes a small game to start from, in a new folder of `place`, with the `bgs create` that the app
 * brings. Returns the folder. Throws a `Problem`, also when the folder is already there.
 */
export async function createGame(place: string, givenName: string): Promise<string> {
  const name = givenName.trim();
  if (name === '') throw new Problem('Give the game a name.');
  if (name.length > LONGEST_NAME) {
    throw new Problem(`The name can have ${LONGEST_NAME} characters at most.`);
  }
  const folder = path.join(place, toFolderName(name));
  if (existsSync(folder)) {
    throw new Problem(`${folder} exists already. Choose another name or another place.`);
  }
  await mkdir(place, { recursive: true });
  const app = fileURLToPath(new URL('../..', import.meta.url));
  // The code of the app itself, so it needs no sandbox.
  const child = runNode([findBgs(app), 'create', folder, `--name=${name}`], place, { own: {} });
  let said = '';
  child.stdout?.resume();
  child.stderr?.setEncoding('utf8').on('data', (text: string) => (said += text));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once('close', resolve);
    child.once('error', reject);
  });
  if (code !== 0) {
    throw new Problem(stripVTControlCharacters(said).trim() || 'The game could not be made.');
  }
  // As the list names it.
  return realpathSync(folder);
}
