import { stripVTControlCharacters } from 'node:util';
import { Problem } from '@boardgame-studio/studio-project';
import { readSimulationProgress } from '@boardgame-studio/studio-protocol';
import type { Task, TaskRequest } from '../shared/work.js';
import { findBgs, findReport, findTests } from './commands.js';
import { type Program, runGameProgram } from './sandbox.js';
import type { Upload, UploadRequest } from './upload.js';

/** How much of what a program said is kept, in characters. */
const KEPT_LOG = 200_000;
/** How long a program may take to stop by itself, in milliseconds. */
const LONGEST_STOP = 10_000;

type ProgramRequest = Exclude<TaskRequest, UploadRequest>;

/** What to run for a request. */
export function planTask(
  folder: string,
  request: ProgramRequest,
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
        ...(request.build === null ? [] : [`--build=${request.build}`]),
        `--matches=${request.matches}`,
        `--bots=${request.bots.join(',')}`,
        `--workers=${request.threads}`,
        ...(request.seed === null ? [] : [`--seed=${request.seed}`]),
        ...(request.rotate ? [] : ['--no-rotate']),
      );
  }
}

/** Runs one program or upload of a game after the other, and says how far it is. */
export class Tasks {
  readonly #folder: string;
  readonly #onChange: (task: Task) => void;
  readonly #upload: Upload;
  #task: Task | null = null;
  /** Stops what runs. `null` when nothing does. */
  #stop: (() => void) | null = null;
  #isCancelled = false;

  constructor(folder: string, onChange: (task: Task) => void, upload: Upload) {
    this.#folder = folder;
    this.#upload = upload;
    this.#onChange = onChange;
  }

  /** The one that runs, or the last one. */
  get last(): Task | null {
    return this.#task;
  }

  start(request: TaskRequest): void {
    if (this.#stop) throw new Problem('Something else runs already. Wait for it, or cancel it.');
    const run =
      request.kind === 'upload-build' || request.kind === 'upload-result'
        ? () => this.#send(request)
        : this.#prepare(request);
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
    this.#stop = run();
  }

  /** Throws a `Problem` when there is nothing to run. Otherwise returns what starts it. */
  #prepare(request: ProgramRequest): () => () => void {
    const plan = planTask(this.#folder, request);
    return () => {
      const started = runGameProgram({ folder: this.#folder, ...plan });
      void started.then(
        (program) => {
          this.#follow(program);
        },
        (error: unknown) => {
          this.#fail(error);
        },
      );
      return () => {
        void started.then(stopProgram, () => undefined);
      };
    };
  }

  #send(request: UploadRequest): () => void {
    const stop = new AbortController();
    this.#upload(request, stop.signal).then(
      ({ page, text }) => {
        this.#change({ page });
        this.#read([text, page]);
        this.#end('complete');
      },
      (error: unknown) => {
        this.#fail(error);
      },
    );
    return () => {
      stop.abort();
    };
  }

  #fail(error: unknown): void {
    this.#read([error instanceof Error ? error.message : String(error)]);
    this.#end('failed');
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
    this.#stop = null;
    this.#change({ progress: null, status: this.#isCancelled ? 'cancelled' : status });
  }

  /** Stops what runs. A simulation keeps the matches that are over. */
  cancel(): void {
    if (!this.#stop) return;
    this.#isCancelled = true;
    this.#stop();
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

function stopProgram({ child, stop, kill }: Program): void {
  stop();
  const timer = setTimeout(kill, LONGEST_STOP);
  child.once('close', () => {
    clearTimeout(timer);
  });
}

/** The name of a result, from the path of its file. */
function readResult(file: string): Task['result'] {
  const [name = '', , version = ''] = file.split(/[\\/]/).toReversed();
  return { version, name: name.replace(/\.json$/, '') };
}
