import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { copyFile, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Problem } from '@boardgame-studio/studio-project';
import type { FileChange, GameFile } from '../../shared/work.js';
import { GameFiles, hashOf, isText } from '../game-files.js';
import { replaceFile } from '../replace-file.js';
import { Conflict } from '../reply.js';
import { findRoot, SECRET, SHARED } from '../repository.js';
import { createTemporary, removeTemporary } from '../temporary.js';
import { describeChange } from './diff.js';

/** What the designer accepted, so that it can be taken back. */
export interface Accepted {
  readonly files: readonly {
    readonly path: string;
    /** The text before, or `null` when there was no file. */
    readonly before: string | null;
    readonly after: string | null;
  }[];
}

/**
 * A copy of a game for the agent. It works only there, and the game gets what the designer accepts.
 * The copy also has the packages of the game, as links, so that the build and the tests run in it.
 */
export class GameCopy {
  /** The files of the copy. */
  readonly files: GameFiles;
  readonly #game: GameFiles;
  /** The folder that holds the copy. */
  readonly #home: string;
  /** The texts of the game when the copy got them. */
  #base = new Map<string, string>();

  private constructor(game: GameFiles, home: string, folder: string) {
    this.#game = game;
    this.#home = home;
    this.files = new GameFiles(folder);
  }

  static async create(folder: string): Promise<GameCopy> {
    const game = new GameFiles(folder);
    const root = findRoot(game.folder);
    const home = await createTemporary('copy');
    const target = path.join(home, path.basename(root), path.relative(root, game.folder));
    await mkdir(target, { recursive: true });
    const copy = new GameCopy(game, home, target);
    if (root !== game.folder) {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (!entry.isFile() || !SHARED.test(entry.name)) continue;
        await copyFile(
          path.join(root, entry.name),
          path.join(home, path.basename(root), entry.name),
        );
      }
    }
    const files = await copy.#listGame();
    for (const { path: file } of files) await copy.#take(file, files);
    const packages = new Set(['.', ...files.map(({ path: file }) => path.dirname(file))]);
    for (const inside of packages) {
      await linkPackages(
        path.join(game.folder, inside),
        path.join(target, inside),
        game.folder,
        target,
      );
    }
    // Between the game and the root of the repository.
    for (let from = game.folder; from !== root;) {
      from = path.dirname(from);
      const to = path.join(home, path.basename(root), path.relative(root, from));
      await linkPackages(from, to, game.folder, target);
    }
    // A game also finds packages that are installed above its repository.
    for (let from = root; path.dirname(from) !== from;) {
      from = path.dirname(from);
      await linkPackages(from, home, game.folder, target);
    }
    return copy;
  }

  /** Removes the copy. */
  async remove(): Promise<void> {
    await removeTemporary(this.#home);
  }

  /** The files that the agent may see. */
  async list(): Promise<GameFile[]> {
    return (await this.files.list()).filter(({ path: file }) => !SECRET.test(file));
  }

  /** The text of a file of the copy, or `null` when there is none. */
  async readText(file: string): Promise<string | null> {
    return existsSync(this.files.resolve(file)) ? (await this.files.read(file)).text : null;
  }

  async write(file: string, text: string): Promise<void> {
    await writeText(this.files, file, text);
  }

  /** What differs between the copy and the game as the copy got it. */
  async readChanges(): Promise<Omit<FileChange, 'summary'>[]> {
    const now = await this.#readTexts();
    return [...new Set([...this.#base.keys(), ...now.keys()])].sort().flatMap((file) => {
      const before = this.#base.get(file) ?? null;
      const after = now.get(file) ?? null;
      return before === after ? [] : [describeChange(file, before, after)];
    });
  }

  /**
   * Takes over what changed in the game since then. A file that the agent changed too stays as it is
   * in the copy. Returns the paths that changed.
   */
  async refresh(): Promise<string[]> {
    const files = await this.#listGame();
    const own = new Set((await this.readChanges()).map(({ path: file }) => file));
    const changed: string[] = [];
    const paths = new Set(files.map(({ path: file }) => file));
    for (const file of files) {
      if (own.has(file.path)) continue;
      const isSame =
        isText(file) &&
        this.#base.has(file.path) &&
        this.#base.get(file.path) === (await this.#game.read(file.path)).text;
      if (isSame) continue;
      await this.#take(file.path, files);
      if (isText(file)) changed.push(file.path);
    }
    for (const file of this.#base.keys()) {
      if (paths.has(file) || own.has(file)) continue;
      this.#base.delete(file);
      await rm(this.files.resolve(file), { force: true });
      changed.push(file);
    }
    return changed;
  }

  /** The changes with the whole texts, to keep them for another day. */
  async readOpen(): Promise<Accepted['files']> {
    const now = await this.#readTexts();
    return (await this.readChanges()).map(({ path: file }) => ({
      path: file,
      before: this.#base.get(file) ?? null,
      after: now.get(file) ?? null,
    }));
  }

  /**
   * Makes kept changes again. Returns the files that are another one in the game now, whose changes
   * are left out: they would take back what the designer did there.
   */
  async restore(files: Accepted['files']): Promise<string[]> {
    const lost: string[] = [];
    for (const { path: file, before, after } of files) {
      if ((this.#base.get(file) ?? null) !== before) lost.push(file);
      else await writeOrRemove(this.files, file, after);
    }
    return lost;
  }

  /** Puts the changes into the game. Throws a `Conflict` when one of the files is another one now. */
  async accept(): Promise<Accepted> {
    const files = await this.readOpen();
    await apply(this.#game, files);
    for (const { path: file, after } of files) {
      if (after === null) this.#base.delete(file);
      else this.#base.set(file, after);
    }
    return { files };
  }

  /** Brings the game back to before a change. Throws a `Conflict` when a file has changed since. */
  async undo({ files }: Accepted): Promise<void> {
    await apply(
      this.#game,
      files.map(({ path: file, before, after }) => ({ path: file, before: after, after: before })),
    );
    await this.refresh();
  }

  /** Makes the copy the same as the game again. */
  async discard(): Promise<void> {
    for (const { path: file } of await this.readChanges()) {
      const text = this.#base.get(file);
      if (text === undefined) await rm(this.files.resolve(file), { force: true });
      else await writeText(this.files, file, text);
    }
    await this.refresh();
  }

  async #listGame(): Promise<GameFile[]> {
    return (await this.#game.list()).filter(({ path: file }) => !SECRET.test(file));
  }

  /** Copies one file of the game. */
  async #take(file: string, files: readonly GameFile[]): Promise<void> {
    const target = this.files.resolve(file);
    await mkdir(path.dirname(target), { recursive: true });
    const known = files.find((other) => other.path === file);
    if (known && isText(known)) {
      const { text } = await this.#game.read(file);
      await writeFile(target, text);
      this.#base.set(file, text);
    } else await copyFile(this.#game.resolve(file), target);
  }

  async #readTexts(): Promise<Map<string, string>> {
    const files = (await this.list()).filter(isText);
    return new Map(
      await Promise.all(
        files.map(async ({ path: file }) => [file, (await this.files.read(file)).text] as const),
      ),
    );
  }
}

async function writeText(files: GameFiles, file: string, text: string): Promise<void> {
  await replaceFile(files.resolve(file), text);
}

/** Changes files, or none of them when one is not as expected. */
async function apply(game: GameFiles, files: Accepted['files']): Promise<void> {
  for (const { path: file, before } of files) {
    if ((await game.readHash(file)) !== (before === null ? null : hashOf(before))) {
      throw new Conflict(
        `${file} has changed in your game in the meantime, so nothing was changed. Tell AIDA to look at it again.`,
      );
    }
  }
  const done: Accepted['files'][number][] = [];
  try {
    for (const change of files) {
      await writeOrRemove(game, change.path, change.after);
      done.push(change);
    }
  } catch (error) {
    const stuck = await takeBack(game, done);
    const { code, message } = error as NodeJS.ErrnoException;
    const reason = code === 'ENOSPC' ? 'the disk is full' : message;
    throw new Problem(
      stuck.length === 0
        ? `Your game stays as it was, because a file could not be changed: ${reason}`
        : `A file could not be changed: ${reason}. These files of your game have the change already: ${stuck.join(', ')}`,
    );
  }
}

/** Takes changes back, the last one first. Returns the files where that did not work. */
async function takeBack(game: GameFiles, done: Accepted['files']): Promise<string[]> {
  const stuck: string[] = [];
  for (const { path: file, before, after } of [...done].reverse()) {
    try {
      // What another program wrote in the meantime stays.
      if ((await game.readHash(file)) !== (after === null ? null : hashOf(after))) continue;
      await writeOrRemove(game, file, before);
    } catch {
      stuck.push(file);
    }
  }
  return stuck;
}

async function writeOrRemove(game: GameFiles, file: string, text: string | null): Promise<void> {
  if (text === null) await rm(game.resolve(file), { force: true });
  else await writeText(game, file, text);
}

/** Links the installed packages of a folder. A package of the game itself leads to its copy. */
async function linkPackages(from: string, to: string, game: string, copy: string): Promise<void> {
  const link = async (inside: string): Promise<void> => {
    const source = path.join(from, inside);
    if (!existsSync(source)) return;
    await mkdir(path.join(to, inside), { recursive: true });
    for (const name of readdirSync(source)) {
      if (name.startsWith('.')) continue;
      const entry = path.join(inside, name);
      if (name.startsWith('@')) {
        await link(entry);
        continue;
      }
      // The nearest one counts.
      if (!existsSync(path.join(from, entry)) || existsSync(path.join(to, entry))) continue;
      const real = realpathSync(path.join(from, entry));
      const own = path.relative(game, real);
      const isOwn =
        !own.startsWith('..') &&
        !path.isAbsolute(own) &&
        !own.split(path.sep).includes('node_modules');
      await symlink(isOwn ? path.join(copy, own) : real, path.join(to, entry), 'junction');
    }
  };
  await link('node_modules');
}
