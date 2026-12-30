import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { copyFile, cp, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { findPackage, Problem } from '@boardgame-studio/studio-project';
import type { InstalledPackage, PackagesState } from '../shared/bridge.js';
import { findRoot } from './repository.js';
import { findBin } from './commands.js';
import { runInstaller } from './sandbox.js';
import { createTemporary, removeTemporary } from './temporary.js';

const REGISTRY = 'https://registry.npmjs.org/';
const LOCKFILE = 'pnpm-lock.yaml';
const INSTALLED_LOCKFILE = 'node_modules/.pnpm/lock.yaml';
/** The files of other programs that install packages, with their names. */
const OTHERS = { 'package-lock.json': 'npm', 'yarn.lock': 'Yarn', 'bun.lock': 'Bun' } as const;
/** Folders without packages of the game. */
const SKIPPED = new Set(['node_modules', 'dist', 'coverage']);
/** A package must be this old, in minutes: most hacked ones are found and removed within a day. */
const YOUNGEST = 24 * 60;
const CANCELLED = 'The installation was cancelled.';
/** How long the installer may take to stop by itself, in milliseconds. */
const LONGEST_STOP = 5000;
/** How much of what it said is kept for a message, in characters. */
const KEPT_OUTPUT = 20_000;

/** Whether a game has the packages that it asks for. This only reads files. */
export function checkPackages(folder: string): PackagesState {
  const root = findRoot(folder);
  if (!existsSync(path.join(root, 'package.json'))) return 'ready';
  if (findPackage(folder, '@boardgame-studio/studio-cli') === null) return 'missing';
  const [wanted, installed] = [LOCKFILE, INSTALLED_LOCKFILE].map((name) => {
    const file = path.join(root, name);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  });
  if (wanted !== null && installed !== null && wanted !== installed && !hasLinkedCore(root)) {
    return 'changed';
  }
  const isComplete = [...new Set([root, ...findPackageFolders(folder)])].every((at) =>
    readDependencies(at).every((name) => findPackage(at, name) !== null),
  );
  return isComplete ? 'ready' : 'changed';
}

/**
 * Whether the game uses a core from a folder beside it, as `pnpm core:link` does. That is not in the
 * lockfile, and installing the packages would undo it.
 */
function hasLinkedCore(root: string): boolean {
  const link = path.join(root, 'node_modules/@boardgame-studio/studio-cli');
  return (
    existsSync(link) &&
    path.relative(realpathSync(root), realpathSync(link)).startsWith(`..${path.sep}`)
  );
}

/** The packages that the game asks for, with the version that is installed, but not its own parts. */
export function listPackages(folder: string): InstalledPackage[] {
  const folders = [...new Set([findRoot(folder), ...findPackageFolders(folder)])];
  const own = new Set(folders.map((at) => readPackage(at).name));
  const found = folders.flatMap((at) =>
    readDependencies(at).map((name) => [name, findPackage(at, name)?.version ?? null] as const),
  );
  return [...new Map(found)]
    .filter(([name]) => !own.has(name))
    .map(([name, version]) => ({ name, version }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface InstallOptions {
  /** The folder of the app. It keeps the downloaded packages there, for the next game. */
  readonly home: string;
  readonly signal: AbortSignal;
  /** Called with a short text when it is further. */
  readonly onProgress: (text: string) => void;
  /** Tests use their own. */
  readonly registry?: string;
}

/**
 * Installs the packages of a game with the pnpm of the app, so nobody needs a terminal. No code of the
 * game or of a package runs: no install scripts, and no hooks of pnpm. Throws a `Problem`.
 */
export async function installPackages(folder: string, options: InstallOptions): Promise<void> {
  const root = realpathSync(findRoot(folder));
  requirePnpm(root);
  const folders = findPackageFolders(root);
  const targets = folders.map((at) => path.join(at, 'node_modules'));
  for (const place of [...targets, path.join(root, LOCKFILE)]) {
    // A link would open another place.
    if (existsSync(place) && lstatSync(place).isSymbolicLink()) {
      throw new Problem(`${place} is a link to another place, so nothing is installed. Remove it.`);
    }
  }
  const store = path.join(options.home, 'packages');
  await mkdir(store, { recursive: true });
  // Folders that are already there can be opened for the installer on every system.
  const added = targets.filter((place) => !existsSync(place));
  for (const place of added) await mkdir(place);
  try {
    const install = () =>
      runPnpm(['install', '--frozen-lockfile'], options, {
        cwd: root,
        store,
        read: [root, store],
        write: [...targets, store],
      });
    const first = await install();
    if (first.isDone) {
      requireResult(folder);
      return;
    }
    if (!/ERR_PNPM_(?:NO_LOCKFILE|OUTDATED_LOCKFILE|LOCKFILE_CONFIG_MISMATCH)/.test(first.said)) {
      throw new Problem(explain(first.said, options.registry));
    }
    options.onProgress('Choosing the versions');
    await updateLockfile(root, folders, store, options);
    const second = await install();
    if (!second.isDone) throw new Problem(explain(second.said, options.registry));
    requireResult(folder);
  } finally {
    // What belongs to no package of the game stays empty.
    for (const place of added) {
      if (existsSync(place) && readdirSync(place).length === 0)
        await rm(place, { recursive: true });
    }
  }
}

/**
 * Chooses the versions on a copy of the few files that say what the game needs, so that the installer
 * never writes between the files of the game. The app takes only the lockfile back.
 */
async function updateLockfile(
  root: string,
  folders: readonly string[],
  store: string,
  options: InstallOptions,
): Promise<void> {
  const copy = await createTemporary('packages');
  try {
    const files = [
      ...folders.map((at) => path.join(path.relative(root, at), 'package.json')),
      'pnpm-workspace.yaml',
      LOCKFILE,
    ];
    for (const file of files) {
      const from = path.join(root, file);
      if (!existsSync(from) || !lstatSync(from).isFile()) continue;
      await mkdir(path.dirname(path.join(copy, file)), { recursive: true });
      await copyFile(from, path.join(copy, file));
    }
    const patches = path.join(root, 'patches');
    if (existsSync(patches) && lstatSync(patches).isDirectory()) {
      await cp(patches, path.join(copy, 'patches'), { recursive: true });
    }
    const { isDone, said } = await runPnpm(
      ['install', '--lockfile-only', '--no-frozen-lockfile'],
      options,
      { cwd: copy, store, read: [copy, store], write: [copy, store] },
    );
    const made = path.join(copy, LOCKFILE);
    if (!isDone) throw new Problem(explain(said, options.registry));
    if (!existsSync(made) || !lstatSync(made).isFile()) {
      throw new Problem('The installer did not say which versions it chose.');
    }
    const draft = path.join(root, `${LOCKFILE}.${process.pid}`);
    await copyFile(made, draft);
    await rename(draft, path.join(root, LOCKFILE));
  } finally {
    await removeTemporary(copy);
  }
}

async function runPnpm(
  command: readonly string[],
  { registry = REGISTRY, signal, onProgress }: InstallOptions,
  place: {
    readonly cwd: string;
    readonly store: string;
    readonly read: readonly string[];
    readonly write: readonly string[];
  },
): Promise<{ readonly isDone: boolean; readonly said: string }> {
  const isCancelled = () => signal.aborted;
  if (isCancelled()) throw new Problem(CANCELLED);
  const pnpm = path.dirname(realpathSync(fileURLToPath(import.meta.resolve('pnpm'))));
  const { child, stop, kill } = await runInstaller({
    args: [
      path.join(pnpm, 'bin/pnpm.mjs'),
      ...command,
      // Nothing of the game or of a package runs.
      '--ignore-scripts',
      '--ignore-pnpmfile',
      // Not another pnpm, which the game asks for.
      '--pm-on-fail=ignore',
      `--registry=${registry}`,
      `--store-dir=${place.store}`,
      // A file of a game is never the same file as in the store or in another game.
      '--package-import-method=clone-or-copy',
      `--config.minimum-release-age=${YOUNGEST}`,
      // New versions of the core arrive together with those of the Studio.
      '--config.minimum-release-age-exclude=@boardgame-studio/*',
      '--config.confirm-modules-purge=false',
      // Without the internet, the designer hears about it soon.
      '--config.fetch-retries=1',
      '--config.fetch-retry-mintimeout=1000',
      '--reporter=append-only',
    ],
    cwd: place.cwd,
    read: [pnpm, ...place.read],
    write: place.write,
    website: new URL(registry).hostname,
  });
  let said = '';
  const keep = (text: string) => {
    said = (said + stripVTControlCharacters(text)).slice(-KEPT_OUTPUT);
    const progress = readProgress(said);
    if (progress !== null) onProgress(progress);
  };
  child.stdout?.setEncoding('utf8').on('data', keep);
  child.stderr?.setEncoding('utf8').on('data', keep);
  let timer: NodeJS.Timeout | undefined;
  const cancel = () => {
    stop();
    timer = setTimeout(kill, LONGEST_STOP);
  };
  signal.addEventListener('abort', cancel, { once: true });
  // It can have been cancelled while the sandbox started.
  if (isCancelled()) cancel();
  const code = await new Promise<number | null>((resolve) => {
    child.once('close', resolve);
    child.once('error', (error) => {
      said += error.message;
      resolve(null);
    });
  });
  clearTimeout(timer);
  signal.removeEventListener('abort', cancel);
  if (isCancelled()) throw new Problem(CANCELLED);
  return { isDone: code === 0, said };
}

/** From lines such as `Progress: resolved 105, reused 3, downloaded 98, added 60`. */
export function readProgress(said: string): string | null {
  const last = [...said.matchAll(/resolved (\d+), reused (\d+), downloaded (\d+), added (\d+)/g)];
  const [resolved = 0, reused = 0, downloaded = 0, added = 0] = (last.at(-1) ?? [])
    .slice(1)
    .map(Number);
  if (resolved === 0) return null;
  if (added > 0) return `Installed ${added} of ${resolved} packages`;
  if (reused + downloaded > 0) return `Got ${reused + downloaded} of ${resolved} packages`;
  return `Found ${resolved} packages`;
}

/** The words for a designer, before what the installer said. */
export function explain(said: string, registry = REGISTRY): string {
  const reasons: readonly (readonly [RegExp, string])[] = [
    [
      /minimumReleaseAge|MINIMUM_RELEASE_AGE|NO_MATURE/i,
      'A package was published less than a day ago. The Studio waits for a day, because most hacked packages are found by then. Try again tomorrow, or ask for an older version in package.json.',
    ],
    [
      /ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRE|ENETUNREACH|error \(0\)/,
      'registry.npmjs.org does not answer. Check your internet connection.',
    ],
    [
      /ERR_PNPM_(?:NO_MATCHING_VERSION|FETCH_404)/,
      'A package or a version in package.json does not exist.',
    ],
    [
      /ERR_PNPM_UNSUPPORTED_ENGINE/,
      'A package needs another version of Node.js than the one inside the Studio.',
    ],
    [/ENOSPC/, 'The disk is full.'],
  ];
  // The sandbox refuses those, and the installer only sees that there is no answer.
  const isElsewhere =
    said.includes('git ls-remote') ||
    [...said.matchAll(/(?:GET|HEAD) (https?:[^\s]+?):? /g)].some(
      ([, url = '']) => URL.canParse(url) && new URL(url).host !== new URL(registry).host,
    );
  const reason = isElsewhere
    ? `A package comes from another website than ${new URL(registry).host}, and the Studio does not install those. If you trust the game, run pnpm install in a terminal.`
    : reasons.find(([pattern]) => pattern.test(said))?.[1];
  const words = said
    .split('\n')
    .filter((line) => !/^(?:Progress|Packages|Scope):|^\++$|^at /.test(line.trim()))
    .join('\n')
    .trim()
    .slice(-1500);
  return [reason ?? 'The packages could not be installed.', words].filter(Boolean).join('\n\n');
}

/** The settings of a game can send the packages to another place, where the sandbox keeps nothing. */
function requireResult(folder: string): void {
  if (checkPackages(folder) !== 'missing') return;
  throw new Problem(
    'The installer is done, but the packages are not in the folder of the game. Look for unusual settings in pnpm-workspace.yaml.',
  );
}

function requirePnpm(root: string): void {
  if (!existsSync(path.join(root, 'package.json'))) {
    throw new Problem(`${root} has no package.json, so there is nothing to install.`);
  }
  if (existsSync(path.join(root, LOCKFILE))) return;
  for (const [file, name] of Object.entries(OTHERS)) {
    if (existsSync(path.join(root, file))) {
      throw new Problem(
        `This game gets its packages with ${name}, and the Studio only knows pnpm. Install them in a terminal.`,
      );
    }
  }
}

/** The folders with a `package.json`, first the one that was given. It follows no links. */
function findPackageFolders(folder: string): string[] {
  const entries = readdirSync(folder, { withFileTypes: true });
  return [
    ...(entries.some((entry) => entry.name === 'package.json' && entry.isFile()) ? [folder] : []),
    ...entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .filter((entry) => !SKIPPED.has(entry.name))
      .flatMap((entry) => findPackageFolders(path.join(folder, entry.name))),
  ];
}

/**
 * How to check the types of a game, one for each of its packages. Only where the package has a plain
 * call of TypeScript for that, because another command could do anything.
 */
export function findTypeChecks(
  folder: string,
): { readonly name: string; readonly cwd: string; readonly args: readonly string[] }[] {
  return findPackageFolders(folder).flatMap((cwd) => {
    const words = (readPackage(cwd).scripts?.typecheck ?? '').trim().split(/\s+/);
    if (words[0] !== 'tsc' || !words.every((word) => /^[\w./-]+$/.test(word))) return [];
    if (findPackage(cwd, 'typescript') === null) return [];
    const args = [findBin(cwd, 'typescript', 'tsc'), ...words.slice(1), '--noEmit'];
    return [{ name: path.relative(folder, cwd).split(path.sep).join('/') || '.', cwd, args }];
  });
}

/** The names of the packages that a package asks for. */
function readDependencies(folder: string): string[] {
  const { dependencies, devDependencies } = readPackage(folder);
  return Object.keys({ ...dependencies, ...devDependencies });
}

interface PackageFile {
  readonly name?: string;
  readonly scripts?: Readonly<Record<string, string>>;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

/** Reads a `package.json`. A damaged one says nothing. */
function readPackage(folder: string): PackageFile {
  try {
    return JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')) as PackageFile;
  } catch {
    return {};
  }
}
