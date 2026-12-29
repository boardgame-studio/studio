import { createHash } from 'node:crypto';
import { constants, existsSync, realpathSync } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { Problem } from '@boardgame-studio/studio-project';
import type { GameFile } from '../shared/work.js';
import { DRAFT, replaceFile } from './replace-file.js';
import { Conflict } from './reply.js';

/** What tools make, and what belongs to git. In small letters, as some systems ignore the case. */
const SKIPPED = new Set(['node_modules', '.git', '.bgs', 'dist', 'coverage', '.ds_store']);
const MOST_FILES = 5000;
/** Larger files are not texts that somebody edits. In bytes. */
const LARGEST_TEXT = 1024 * 1024;
const TEXT =
  /(?:\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|json|md|txt|css|html|svg|ya?ml|glsl|wgsl|frag|vert)|(?:^|\/)(?:\.gitignore|\.nvmrc|LICENSE))$/i;

export const hashOf = (content: string | Buffer) =>
  createHash('sha256').update(content).digest('hex');

/** Whether an editor shows the file as text. */
export const isText = ({ path, size }: Pick<GameFile, 'path' | 'size'>) =>
  TEXT.test(path) && size <= LARGEST_TEXT;

/** The files of a game, and nothing outside of its folder. */
export class GameFiles {
  readonly folder: string;

  constructor(folder: string) {
    this.folder = realpathSync(folder);
  }

  async list(): Promise<GameFile[]> {
    const files: GameFile[] = [];
    const visit = async (folder: string): Promise<void> => {
      const entries = await readdir(path.join(this.folder, folder), { withFileTypes: true });
      for (const entry of entries) {
        if (SKIPPED.has(entry.name.toLowerCase()) || DRAFT.test(entry.name)) continue;
        const name = folder + entry.name;
        // A link can lead out of the folder, so links are left out.
        if (entry.isDirectory()) await visit(`${name}/`);
        else if (entry.isFile()) files.push(await this.#describe(name));
        if (files.length > MOST_FILES) {
          throw new Problem(`The folder has more than ${MOST_FILES} files.`);
        }
      }
    };
    await visit('');
    return files.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** Whether there is a file, or a folder for a path that ends with `/`. */
  has(file: string): boolean {
    return existsSync(this.resolve(file.replace(/\/$/, '')));
  }

  async read(file: string): Promise<{ text: string; hash: string }> {
    const content = await readFile(this.resolve(file)).catch(explain(file));
    return { text: content.toString('utf8'), hash: hashOf(content) };
  }

  readBytes(file: string): Promise<Buffer> {
    return readFile(this.resolve(file)).catch(explain(file));
  }

  /** The hash of a file as it is now, or `null` when there is none. */
  async readHash(file: string): Promise<string | null> {
    const target = this.resolve(file);
    return existsSync(target) ? hashOf(await readFile(target)) : null;
  }

  /**
   * Writes a file. `hash` is the content that the change started from, or `null` for a new file.
   * Throws a `Conflict` when the file is another one now.
   */
  async write(file: string, content: string | Buffer, hash: string | null): Promise<string> {
    if ((await this.readHash(file)) !== hash) {
      throw new Conflict(
        hash === null ? `There is a file ${file} already.` : `Another program changed ${file}.`,
      );
    }
    await replaceFile(this.resolve(file), content);
    return hashOf(content);
  }

  async copy(from: string, to: string): Promise<void> {
    const source = this.resolve(from);
    const target = this.resolve(to);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target, constants.COPYFILE_EXCL).catch(explain(to));
  }

  /** The place of a file or folder on this computer. Throws a `Problem` for one that is not in the game. */
  resolve(file: string): string {
    const parts = file.replace(/\/$/, '').split('/');
    const isFine = parts.every(
      (part) =>
        part !== '' &&
        part !== '.' &&
        part !== '..' &&
        // On Windows, these lead elsewhere.
        !/[\\:\0]/.test(part) &&
        !SKIPPED.has(part.toLowerCase()),
    );
    if (!isFine) throw new Problem(`${file} is not a file of the game.`);
    const target = path.join(this.folder, ...parts);
    // A folder on the way can be a link.
    let known = target;
    while (!existsSync(known) && known !== this.folder) known = path.dirname(known);
    const real = path.relative(this.folder, realpathSync(known));
    if (real === '..' || real.startsWith(`..${path.sep}`) || path.isAbsolute(real)) {
      throw new Problem(`${file} is a link out of the folder of the game.`);
    }
    return target;
  }

  async #describe(file: string): Promise<GameFile> {
    const target = path.join(this.folder, file);
    const { size, mtimeMs } = await lstat(target);
    // A picture or a model is not read only to see whether it changed.
    const hash = isText({ path: file, size })
      ? hashOf(await readFile(target))
      : `${size} ${mtimeMs}`;
    return { path: file, hash, size };
  }
}

/** Says what is wrong without the words of the system. */
const explain =
  (file: string) =>
  (error: unknown): never => {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') throw new Problem(`There is no file ${file}.`);
    if (code === 'EEXIST') throw new Problem(`There is a file ${file} already.`);
    throw error;
  };
