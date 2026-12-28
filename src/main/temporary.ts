import { realpathSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PREFIX = 'boardgame-studio-';
const NAME = /^boardgame-studio-(?:copy|home|packages)-(\d+)-[^-]+$/;

/** The folders of this run of the app that are still there. */
const made = new Set<string>();

/** Makes a temporary folder. Its name says which run of the app it belongs to. */
export async function createTemporary(kind: 'copy' | 'home' | 'packages'): Promise<string> {
  const start = path.join(tmpdir(), `${PREFIX}${kind}-${process.pid}-`);
  const folder = realpathSync(await mkdtemp(start));
  made.add(folder);
  return folder;
}

/** Never throws. What stays is removed when the app quits, or when it starts again. */
export async function removeTemporary(folder: string): Promise<void> {
  try {
    // A program that has just stopped can still write a file there.
    await rm(folder, { recursive: true, force: true, maxRetries: 3 });
    made.delete(folder);
  } catch (error) {
    console.error(error);
  }
}

/** Removes the folders of this run, before the app quits. */
export async function removeAllTemporary(): Promise<void> {
  await Promise.all([...made].map(removeTemporary));
}

/** Removes the folders of runs that crashed. */
export async function removeLeftovers(): Promise<void> {
  const entries = await readdir(tmpdir(), { withFileTypes: true });
  await Promise.allSettled(
    entries.map(async (entry) => {
      const run = NAME.exec(entry.name)?.[1];
      if (run === undefined || !entry.isDirectory() || isRunning(Number(run))) return;
      await rm(path.join(tmpdir(), entry.name), { recursive: true, force: true, maxRetries: 3 });
    }),
  );
}

function isRunning(id: number): boolean {
  try {
    process.kill(id, 0);
    return true;
  } catch (error) {
    // The program of another user is running too.
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}
