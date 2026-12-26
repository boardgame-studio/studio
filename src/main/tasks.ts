import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { getVersionFolder, Problem } from '@boardgame-studio/studio-project';
import { readSimulationProgress } from '@boardgame-studio/studio-protocol';
import type { Task, TaskRequest } from '../shared/work.js';
import { findBgs, findReport, findTests, runNode } from './commands.js';
import { type Program, runGameProgram } from './sandbox.js';

/** How much of what a program said is kept, in characters. */
const KEPT_LOG = 200_000;
/** How long a program may take to stop by itself, in milliseconds. */
const LONGEST_STOP = 10_000;

/** What to run for a request. */
export function planTask(
  folder: string,
  request: TaskRequest,
): { readonly cwd: string; readonly args: readonly string[] } {
  if (request.kind === 'test') return findTests(folder);
  const bgs = (...args: string[]) => ({ cwd: folder, args: [findBgs(folder), ...args] });
  switch (request.kind) {
    case 'build':
      return bgs('build', `--${request.change}`);
    case 'simulate':
      return bgs(
        'simulate',
        '--progress',
        `--matches=${request.matches}`,
        `--bots=${request.bots.join(',')}`,
        `--workers=${request.threads}`,
        ...(request.seed === null ? [] : [`--seed=${request.seed}`]),
        ...(request.rotate ? [] : ['--no-rotate']),
      );
    case 'upload-build':
      return bgs('upload', `--build=${request.version}`);
    case 'upload-result':
      return bgs(
        'upload',
        path.join(getVersionFolder(folder, request.version), 'simulations', `${request.name}.json`),
      );
  }
}

/** Runs one program of a game after the other, and says how far it is. */
export class Tasks {
  readonly #folder: string;
  readonly #onChange: (task: Task) => void;
  #task: Task | null = null;
  #program: Promise<Program> | null = null;
  #isCancelled = false;

  constructor(folder: string, onChange: (task: Task) => void) {
    this.#folder = folder;
    this.#onChange = onChange;
  }

  /** The one that runs, or the last one. */
  get last(): Task | null {
    return this.#task;
  }

  start(request: TaskRequest): void {
    if (this.#program) throw new Problem('Something else runs already. Wait for it, or cancel it.');
    const { cwd, args } = planTask(this.#folder, request);
    this.#isCancelled = false;
    this.#task = {
      id: (this.#task?.id ?? 0) + 1,
      request,
      status: 'running',
      log: '',
      progress: null,
      build: null,
      result: null,
      page: null,
    };
    this.#onChange(this.#task);
    // An upload needs the internet and a key, so it cannot run in the sandbox.
    this.#program = request.kind.startsWith('upload')
      ? Promise.resolve(runFreely(args, cwd))
      : runGameProgram({ folder: this.#folder, args, cwd });
    void this.#program.then(
      (program) => {
        this.#follow(program);
      },
      (error: unknown) => {
        this.#read([error instanceof Error ? error.message : String(error)]);
        this.#end('failed');
      },
    );
  }

  #follow({ child, problem }: Program): void {
    if (problem !== null) {
      this.#read([`${problem} This runs with your permissions on this computer.`]);
    }
    let rest = '';
    const read = (text: string) => {
      const lines = (rest + stripVTControlCharacters(text)).split('\n');
      rest = lines.pop() ?? '';
      if (lines.length > 0) this.#read(lines);
    };
    child.stdout?.setEncoding('utf8').on('data', read);
    child.stderr?.setEncoding('utf8').on('data', read);
    child.on('error', ({ message }) => {
      this.#read([message]);
    });
    child.on('close', (code) => {
      if (rest !== '') this.#read([rest]);
      this.#end(code === 0 ? 'complete' : 'failed');
    });
  }

  #end(status: 'complete' | 'failed'): void {
    this.#program = null;
    this.#change({ progress: null, status: this.#isCancelled ? 'cancelled' : status });
  }

  /** Stops the program. A simulation keeps the matches that are over. */
  cancel(): void {
    if (!this.#program) return;
    this.#isCancelled = true;
    void this.#program.then(
      ({ child, stop, kill }) => {
        stop();
        const timer = setTimeout(kill, LONGEST_STOP);
        child.once('close', () => {
          clearTimeout(timer);
        });
      },
      () => undefined,
    );
  }

  #read(lines: readonly string[]): void {
    let change: Partial<Task> = {};
    const said: string[] = [];
    for (const line of lines) {
      const progress = readSimulationProgress(line);
      if (progress !== null) {
        change = { ...change, progress };
        continue;
      }
      said.push(line);
      const report = findReport(line);
      if (report !== null) change = { ...change, result: readResult(report) };
      const page = /(https?:\/\/\S+)$/.exec(line)?.[1];
      if (page !== undefined && this.#task?.request.kind.startsWith('upload') === true) {
        change = { ...change, page };
      }
      const build = /[\\/]\.bgs[\\/](\d+\.\d+\.\d+)[\\/]build/.exec(line)?.[1];
      if (build !== undefined) change = { ...change, build };
    }
    const log = said.length === 0 ? '' : `${said.join('\n')}\n`;
    this.#change({ ...change, log: ((this.#task?.log ?? '') + log).slice(-KEPT_LOG) });
  }

  #change(change: Partial<Task>): void {
    if (!this.#task) return;
    this.#task = { ...this.#task, ...change };
    this.#onChange(this.#task);
  }
}

function runFreely(args: readonly string[], cwd: string): Program {
  const child = runNode(args, cwd);
  return {
    child,
    problem: null,
    stop: () => void child.kill('SIGINT'),
    kill: () => void child.kill('SIGKILL'),
  };
}

/** The name of a result, from the path of its file. */
function readResult(file: string): Task['result'] {
  const [name = '', , version = ''] = file.split(/[\\/]/).toReversed();
  return { version, name: name.replace(/\.json$/, '') };
}
