import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { findPackage, isBundle, PLATFORM_VERSION, Problem } from '@boardgame-studio/studio-project';
import { readServedGame, type ServedGame } from '@boardgame-studio/studio-protocol';

const CLI = '@boardgame-studio/studio-cli';
/** In milliseconds. The first start of a large game prepares its packages. */
const LONGEST_START = 60_000;
/** How long `bgs` may take to stop by itself, in milliseconds. */
const LONGEST_STOP = 3000;
/** How much of what `bgs` said is kept for a message, in characters. */
const KEPT_OUTPUT = 4000;

export interface RunningGame extends ServedGame {
  readonly folder: string;
  /** Resolves with the last words of `bgs` when it has ended, also when nobody asked for it. */
  readonly ended: Promise<string>;
  stop(): Promise<void>;
}

/**
 * Starts the `bgs` that is installed in a game. This runs code from the game folder, so the designer
 * must trust it. `bgs` ends when this program ends, also after a crash.
 */
export async function serveGame(folder: string, port: number): Promise<RunningGame> {
  const child = spawn(
    // Electron is also Node.js, so nobody has to install one.
    process.execPath,
    [findCommand(folder), 'serve', folder, '--port', String(port)],
    {
      cwd: folder,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  let output = '';
  const keep = (text: string) => {
    output = (output + text).slice(-KEPT_OUTPUT);
  };
  child.stderr.setEncoding('utf8').on('data', keep);
  // It can end before it reads its input.
  child.stdin.on('error', () => undefined);
  const ended = new Promise<string>((resolve) => {
    child.on('close', () => {
      resolve(output.trim());
    });
    child.on('error', ({ message }) => {
      resolve(message);
    });
  });
  const stop = async () => {
    child.stdin.end();
    const timer = setTimeout(() => child.kill('SIGKILL'), LONGEST_STOP);
    await ended;
    clearTimeout(timer);
  };

  try {
    const game = await new Promise<ServedGame>((resolve, reject) => {
      createInterface({ input: child.stdout }).on('line', (line) => {
        const read = readServedGame(line);
        if (read === null) keep(`${line}\n`);
        else if (read.ok) resolve(read.game);
        else reject(new Problem(read.problem));
      });
      void ended.then((words) => {
        reject(new Problem(explainEnd(words)));
      });
      setTimeout(() => {
        reject(
          new Problem(`The game did not start in ${LONGEST_START / 1000} seconds.\n${output}`),
        );
      }, LONGEST_START).unref();
    });
    return { ...game, folder, ended, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

function findCommand(folder: string): string {
  if (isBundle(folder)) {
    throw new Problem('This is a finished build. Open the folder of the game instead.');
  }
  const found = findPackage(folder, CLI);
  if (!found) {
    throw new Problem(
      `The game has no ${CLI}. Install its packages, for example with: pnpm install`,
    );
  }
  const { bin } = JSON.parse(readFileSync(path.join(found.folder, 'package.json'), 'utf8')) as {
    readonly bin?: { readonly bgs?: string };
  };
  if (bin?.bgs === undefined) throw new Problem(`${CLI} ${found.version} has no bgs.`);
  return path.join(found.folder, bin.bgs);
}

function explainEnd(words: string): string {
  // A core from before the app.
  if (words.startsWith('Unknown command')) {
    return `This game has an older core than the Studio can open. Update its @boardgame-studio packages to ${PLATFORM_VERSION}.`;
  }
  return words === '' ? 'The game ended without a message.' : words;
}

/**
 * A port for a folder, the same each time: the browser keeps settings such as the names of players
 * by port. `bgs` uses the next free one when it is busy.
 */
export function choosePort(folder: string): number {
  let hash = 0;
  for (const character of folder) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 1_000_003;
  // Below the ports that systems give to programs.
  return 40_000 + (hash % 9000);
}
