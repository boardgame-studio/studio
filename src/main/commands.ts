import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findPackage, isBundle, Problem } from '@boardgame-studio/studio-project';

const CLI = '@boardgame-studio/studio-cli';

/** The path of the `bgs` that is installed in a game. Throws a `Problem`. */
export function findBgs(folder: string): string {
  if (isBundle(folder)) {
    throw new Problem('This is a finished build. Open the folder of the game instead.');
  }
  return findBin(folder, CLI, 'bgs');
}

/** The path of a command of an installed package. Throws a `Problem`. */
export function findBin(folder: string, name: string, command: string): string {
  const found = findPackage(folder, name);
  if (!found) {
    throw new Problem(
      `The game has no ${name}. Install its packages, for example with: pnpm install`,
    );
  }
  const { bin } = JSON.parse(readFileSync(path.join(found.folder, 'package.json'), 'utf8')) as {
    readonly bin?: string | Readonly<Record<string, string>>;
  };
  const file = typeof bin === 'string' ? bin : bin?.[command];
  if (file === undefined) throw new Problem(`${name} ${found.version} has no ${command}.`);
  return path.join(found.folder, file);
}

/** How to run the tests of a game that need no browser. Throws a `Problem` when there are none. */
export function findTests(folder: string): { readonly cwd: string; readonly args: string[] } {
  const root = findTestRoot(folder);
  const cwd = root ?? path.join(folder, 'core');
  if (!existsSync(cwd)) throw new Problem('The game has no tests in core/test.');
  const own = path.relative(cwd, folder).split(path.sep).join('/');
  return {
    cwd,
    args: [
      findBin(cwd, 'vitest', 'vitest'),
      'run',
      // In a repository with several games, only this one.
      ...(root === null || own === '' ? [] : [`${own}/`]),
      '--exclude',
      '**/test/browser/**',
      '--exclude',
      '**/node_modules/**',
    ],
  };
}

/** The nearest folder with a configuration of Vitest, up to the root of the repository. */
function findTestRoot(folder: string): string | null {
  const names = readdirSync(folder);
  if (names.some((name) => /^vitest\.config\.[mc]?[jt]s$/.test(name))) return folder;
  const isRoot = names.includes('.git') || names.includes('pnpm-workspace.yaml');
  const parent = path.dirname(folder);
  return isRoot || parent === folder ? null : findTestRoot(parent);
}

/**
 * Runs a program of a game with the Node.js inside Electron, so nobody has to install one. It runs
 * outside the sandbox, so the designer must trust the code of the game.
 */
export function runNode(
  args: readonly string[],
  cwd: string,
  {
    input = 'ignore',
    own,
    hasChannel = false,
  }: {
    readonly input?: 'pipe' | 'ignore';
    /** Added to the environment, which loses everything that looks like a secret. */
    readonly own: Readonly<Record<string, string>>;
    /** Adds a pipe in both directions, after the three usual ones. */
    readonly hasChannel?: boolean;
  },
): ChildProcess {
  const given = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !/^(?:ANTHROPIC|BGS)_|KEY|TOKEN|SECRET|PASSWORD/i.test(name),
    ),
  );
  const env: NodeJS.ProcessEnv = { ...given, ...own, ELECTRON_RUN_AS_NODE: '1', NO_COLOR: '1' };
  delete env.FORCE_COLOR;
  return spawn(process.execPath, args, {
    cwd,
    env,
    stdio: [input, 'pipe', 'pipe', ...(hasChannel ? (['pipe'] as const) : [])],
    windowsHide: true,
  });
}

/**
 * The file that `bgs simulate` says it wrote, from what it printed. A game runs the command of its
 * own core, and the one before 0.1.0-next.32 names the file "Data".
 */
export const findReport = (log: string): string | null =>
  /^(?:Report|Data): +(.*\.json)$/m.exec(log)?.[1] ?? null;
