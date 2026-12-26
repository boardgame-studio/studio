import { type ChildProcess, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SandboxManager } from '@anthropic-ai/sandbox-runtime';
import { Problem } from '@boardgame-studio/studio-project';
import { runNode } from './commands.js';
import { findRoot, SECRET } from './repository.js';

/** What the sandbox needs to know about a program of a game. */
export interface GameProgram {
  /** The folder of the game, or of its copy. The program reads its repository, and writes its results. */
  readonly folder: string;
  readonly args: readonly string[];
  readonly cwd: string;
  /** The game whose installed packages a copy uses. */
  readonly packagesOf?: string;
  /** Adds a pipe in both directions, `child.stdio[3]`. A program has no other way to be reached. */
  readonly hasChannel?: boolean;
}

/**
 * What the sandbox needs to know about the program that installs packages. It is a program of the app,
 * but it reads what a game wrote and what strangers published.
 */
export interface Installer {
  readonly args: readonly string[];
  readonly cwd: string;
  readonly read: readonly string[];
  /** These must exist on Linux. */
  readonly write: readonly string[];
  /** The only host that it reaches. */
  readonly website: string;
}

export interface Program {
  readonly child: ChildProcess;
  /** Why the program runs without the sandbox, or `null` when it is inside. */
  readonly problem: string | null;
  /** Asks the program to stop, so that it can keep what it has. */
  readonly stop: () => void;
  /** Ends the program and everything that it started. */
  readonly kill: () => void;
}

/** The places with files of people. A program sees nothing there but what it needs. */
const PRIVATE = [
  homedir(),
  '/Users',
  '/home',
  '/root',
  '/Volumes',
  '/mnt',
  '/media',
  '/run/media',
  '/tmp',
  '/private/tmp',
  '/private/var/folders',
  '/var/tmp',
  tmpdir(),
];

/** The only names that a program gets from the environment of the app, so that no key is among them. */
const KEPT_ENV = /^(?:PATH|LANG|LC_\w+|TZ|USER|LOGNAME|SHELL|TERM)$/;

/**
 * Runs inside, before the program. A signal does not reach through every sandbox, but the input does:
 * when it ends, also because the app is gone, the program gets its signal from itself. The variable
 * goes away, so that the programs that this one starts do not listen too.
 */
const LISTEN = `if (process.env.STUDIO_LISTENS === '1') {
  delete process.env.STUDIO_LISTENS;
  process.stdin.on('end', () => process.kill(process.pid, 'SIGINT')).on('error', () => {}).resume().unref();
}`;

const quote = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

let checked: Promise<string | null> | null = null;
/** How many programs run inside now. */
let running = 0;

/** Why programs cannot run in the sandbox on this computer, or `null` when they can. */
export function findSandboxProblem(): Promise<string | null> {
  checked ??= prepare();
  return checked;
}

async function prepare(): Promise<string | null> {
  if (process.env.STUDIO_SANDBOX === 'off') return 'The sandbox is switched off.';
  if (process.platform === 'win32') return 'The sandbox does not work on Windows yet.';
  if (!SandboxManager.isSupportedPlatform()) return 'The sandbox does not work on this system.';
  const { errors } = SandboxManager.checkDependencies();
  if (errors.length > 0) return `The sandbox needs more programs: ${errors.join(', ')}.`;
  const home = await createHome();
  try {
    await SandboxManager.initialize({
      network: {
        allowedDomains: [],
        deniedDomains: [],
        // Without it, `bgs serve` does not see on macOS that a file has changed. It tells a program
        // the names of files that change elsewhere, but not what is in them.
        allowMachLookup: ['com.apple.FSEvents'],
      },
      filesystem: { denyRead: [], allowWrite: [], denyWrite: [] },
    });
    // Some systems have the programs, and still refuse to lock one in.
    const child = await startInside({ args: ['-e', '0'], cwd: home, home, read: [], write: [] });
    let words = '';
    child.stderr?.setEncoding('utf8').on('data', (text: string) => (words += text));
    child.stdout?.resume();
    child.stdin?.end();
    const code = await new Promise((resolve) => {
      child.on('close', resolve);
      child.on('error', resolve);
    });
    return code === 0 ? null : `The sandbox does not start: ${words.trim().slice(0, 300)}`;
  } catch (error) {
    return `The sandbox does not start: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

/**
 * Runs a program with the code of a game or of its packages. Inside the sandbox it has no internet, no
 * keys, and no files but the game, its packages and the system. It writes only the results of the game.
 */
export async function runGameProgram(program: GameProgram): Promise<Program> {
  const problem = await findSandboxProblem();
  const home = await createHome();
  const clean = () => void rm(home, { recursive: true, force: true, maxRetries: 3 });
  if (problem !== null) {
    const child = runNode(program.args, program.cwd, {
      input: 'pipe',
      own: { BGS_HOME: home },
      hasChannel: program.hasChannel === true,
    });
    child.stdin?.on('error', () => undefined);
    child.once('close', clean).once('error', clean);
    return {
      child,
      problem,
      stop: () => void child.kill('SIGINT'),
      kill: () => void child.kill('SIGKILL'),
    };
  }
  try {
    const child = await startInside({
      args: program.args,
      cwd: program.cwd,
      home,
      read: listReadable(program),
      write: await prepareWritable(program),
      hasChannel: program.hasChannel === true,
    });
    child.once('close', clean).once('error', clean);
    return follow(child);
  } catch (error) {
    clean();
    throw error;
  }
}

/**
 * Runs the program that installs packages. Inside the sandbox it reaches one website, and writes only
 * the packages. Without one, it runs with the permissions of the designer, but not with their settings.
 */
export async function runInstaller(installer: Installer): Promise<Program> {
  const { args, cwd } = installer;
  const problem = await findSandboxProblem();
  const home = await createHome();
  const clean = () => void rm(home, { recursive: true, force: true, maxRetries: 3 });
  try {
    if (problem === null) {
      const child = await startInside({ ...installer, home });
      child.once('close', clean).once('error', clean);
      return follow(child);
    }
    const own = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, LOCALAPPDATA: home };
    const child = runNode(args, cwd, { own });
    child.once('close', clean).once('error', clean);
    const kill = () => void child.kill('SIGKILL');
    return { child, problem, stop: () => void child.kill('SIGINT'), kill };
  } catch (error) {
    clean();
    throw error;
  }
}

/** How to stop a program in the sandbox. */
function follow(child: ChildProcess): Program {
  // It can end before it reads its input.
  child.stdin?.on('error', () => undefined);
  return {
    child,
    problem: null,
    stop: () => child.stdin?.end(),
    kill: () => {
      if (child.pid === undefined || child.exitCode !== null) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // It has just ended.
      }
    },
  };
}

async function startInside(program: {
  readonly args: readonly string[];
  readonly cwd: string;
  readonly home: string;
  readonly read: readonly string[];
  readonly write: readonly string[];
  readonly hasChannel?: boolean;
  readonly website?: string;
}): Promise<ChildProcess> {
  const { home, website } = program;
  const env: NodeJS.ProcessEnv = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => KEPT_ENV.test(name))),
    HOME: home,
    BGS_HOME: home,
    ELECTRON_RUN_AS_NODE: '1',
    NO_COLOR: '1',
    STUDIO_LISTENS: '1',
  };
  const command = [
    process.execPath,
    '--import',
    `data:text/javascript,${encodeURIComponent(LISTEN)}`,
    ...program.args,
  ];
  // The sandbox sets a folder for temporary files that all its programs share.
  const own = [
    `TMPDIR=${home}`,
    // The one website is behind the proxy of the sandbox, whatever its name is.
    ...(website === undefined ? [] : ['NO_PROXY=', 'no_proxy=']),
  ];
  const line = ['env', ...own, ...command].map(quote).join(' ');
  const { read, write } = program;
  const split = website === undefined ? splitForLinux : splitInstallerForLinux;
  const { hidden, shown } =
    process.platform === 'linux' ? split(read, write) : { hidden: [], shown: read };
  // On Linux the way to the website is a file, in the folder for temporary files that is hidden.
  const socket = SandboxManager.getLinuxHttpSocketPath();
  const door = website !== undefined && socket !== undefined ? [socket] : [];
  // The other programs run at the same time. Only who knows this name reaches the website.
  const commandId = randomBytes(24).toString('base64url');
  const { argv, env: given } = await SandboxManager.wrapWithSandboxArgv(
    line,
    '/bin/bash',
    {
      filesystem: {
        denyRead: [
          ...PRIVATE.filter((place) => existsSync(place)),
          ...read.filter((place) => !write.includes(place)).flatMap(listSecrets),
          ...hidden,
        ],
        allowRead: [home, findRuntime(), findSandboxPackage(), ...door, ...shown],
        allowWrite: [home, ...write],
        denyWrite: [],
      },
    },
    undefined,
    undefined,
    { commandId },
  );
  if (website !== undefined) {
    SandboxManager.registerCommandNetworkLists(commandId, { allowedDomains: [website] });
  }
  const [file = '', ...args] = argv;
  running += 1;
  const child = spawn(file, args, {
    cwd: program.cwd,
    env: { ...pickChanged(given), ...env },
    stdio: ['pipe', 'pipe', 'pipe', ...(program.hasChannel ? (['pipe'] as const) : [])],
    // A group of its own, so that the app can end the program with everything around it.
    detached: true,
  });
  let isOver = false;
  const end = () => {
    if (isOver) return;
    isOver = true;
    running -= 1;
    if (website !== undefined) SandboxManager.unregisterCommandNetworkLists(commandId);
    // It removes what the sandbox left in folders, which other programs may still need.
    if (running === 0) SandboxManager.cleanupAfterCommand();
  };
  child.once('close', end).once('error', end);
  return child;
}

/** What the sandbox adds to the environment of the app, and not that environment itself. */
const pickChanged = (env: NodeJS.ProcessEnv) =>
  Object.fromEntries(Object.entries(env).filter(([name, value]) => process.env[name] !== value));

const createHome = async () =>
  realpathSync(await mkdtemp(path.join(tmpdir(), 'boardgame-studio-home-')));

/** The folder of the Node.js that runs the program: the one inside Electron, with its libraries. */
function findRuntime(): string {
  const file = realpathSync(process.execPath);
  return /^.*?\.app(?=\/)/.exec(file)?.[0] ?? path.dirname(file);
}

/** On Linux a helper of the sandbox runs inside of it. */
const findSandboxPackage = () =>
  path.resolve(
    realpathSync(fileURLToPath(import.meta.resolve('@anthropic-ai/sandbox-runtime'))),
    '../..',
  );

/** The repository of the game, and its installed packages. */
function listReadable({ folder, packagesOf }: GameProgram): string[] {
  // Tests start at the root of a repository with several games, and use what the games share.
  const readable = new Set([findRoot(realpathSync(folder))]);
  for (const game of packagesOf === undefined ? [folder] : [folder, packagesOf]) {
    const start = realpathSync(game);
    for (let at = start; ; at = path.dirname(at)) {
      const packages = path.join(at, 'node_modules');
      // The folder of the packages can be a link, but not to any other place.
      if (existsSync(packages) && path.basename(realpathSync(packages)) === 'node_modules') {
        readable.add(realpathSync(packages));
      }
      for (const linked of listLinkedCore(packages)) readable.add(linked);
      if (at === start) {
        for (const linked of listLinkedCore(path.join(at, 'core/node_modules')))
          readable.add(linked);
      }
      if (path.dirname(at) === at) break;
    }
  }
  return [...readable];
}

/**
 * The packages of the core that lead to a checkout of it, for people who work on both. A link to
 * anything else gives nothing, because a game can bring links to any place.
 */
function listLinkedCore(packages: string): string[] {
  const scope = path.join(packages, '@boardgame-studio');
  if (!existsSync(scope)) return [];
  return readdirSync(scope).flatMap((name) => {
    const link = path.join(scope, name);
    if (!existsSync(link)) return [];
    const target = realpathSync(link);
    if (target.split(path.sep).includes('node_modules')) return [];
    if (readName(target) !== `@boardgame-studio/${name}`) return [];
    const root = findRoot(target);
    if (readName(root) !== 'boardgame-studio') return [target];
    return [
      path.join(root, 'packages'),
      path.join(root, 'plugins'),
      path.join(root, 'node_modules'),
    ].filter((place) => existsSync(place));
  });
}

/**
 * On Linux, a readable folder covers the writable places inside it. So the folder around each writable
 * place is hidden on its own, and its parts come back one by one. A new file beside them is not saved.
 */
function splitForLinux(
  read: readonly string[],
  write: readonly string[],
): { readonly hidden: string[]; readonly shown: string[] } {
  const isPackages = (place: string) => place.includes(`${path.sep}node_modules${path.sep}`);
  const folders = [
    ...new Set(write.filter((place) => !isPackages(place)).map((place) => path.dirname(place))),
  ];
  const parts = folders.flatMap((folder) =>
    readdirSync(folder)
      .map((name) => path.join(folder, name))
      .filter((place) => !write.includes(place) && !isSecret(path.basename(place))),
  );
  return {
    // The links between packages would break one by one, so there only the writable folder is apart.
    hidden: [...folders, ...write.filter(isPackages)],
    shown: [...read.filter((place) => !folders.includes(place)), ...parts],
  };
}

/**
 * The same for the installer, which writes in many folders of a repository. Only the folders on the
 * way to a writable place come back in parts, and nothing beside a place that it may not read.
 */
function splitInstallerForLinux(
  read: readonly string[],
  write: readonly string[],
): { readonly hidden: string[]; readonly shown: string[] } {
  const hidden: string[] = [];
  const show = (place: string): string[] => {
    if (write.includes(place)) return [];
    if (!write.some((inner) => inner.startsWith(place + path.sep))) return [place];
    hidden.push(place);
    return readdirSync(place)
      .filter((name) => !isSecret(name))
      .flatMap((name) => show(path.join(place, name)));
  };
  const shown = read.flatMap(show);
  return { hidden, shown };
}

/** A file with keys, or the history of a repository. */
const isSecret = (name: string) => name === '.git' || SECRET.test(name);

/** The files with keys that a program could read, and the history of its repository. */
function listSecrets(folder: string): string[] {
  if (path.basename(folder) === 'node_modules' || !statSync(folder).isDirectory()) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const place = path.join(folder, entry.name);
    if (isSecret(entry.name)) return [place];
    const isOther = !entry.isDirectory() || ['node_modules', '.bgs'].includes(entry.name);
    return isOther ? [] : listSecrets(place);
  });
}

function readName(folder: string): unknown {
  try {
    return (
      JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')) as { name?: unknown }
    ).name;
  } catch {
    return undefined;
  }
}

/**
 * Where a program may write: the results, the version of the game, and the notes of the tests. Not the
 * code, the packages or the settings of editors and Git, because those can run later without a sandbox.
 */
async function prepareWritable({ folder, cwd }: GameProgram): Promise<string[]> {
  const game = realpathSync(folder);
  const results = path.join(game, '.bgs');
  await mkdir(results, { recursive: true });
  const places = [results, path.join(game, 'game.json')];
  const installed = path.join(cwd, 'node_modules');
  const packages = existsSync(installed) ? realpathSync(installed) : null;
  // The folder of the packages can be a link, but not to any other place.
  if (packages !== null && path.basename(packages) === 'node_modules') {
    for (const name of ['.vite/vitest', '.vite-temp', '.vitest-cache']) {
      await mkdir(path.join(packages, name), { recursive: true });
      places.push(path.join(packages, name));
    }
  }
  for (const place of places) {
    // A link would open another place.
    if (existsSync(place) && realpathSync(place) !== place) {
      throw new Problem(`${place} is a link to another place, so nothing runs here. Remove it.`);
    }
  }
  return places.filter((place) => existsSync(place));
}
