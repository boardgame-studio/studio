import { Check, CircleX, LoaderCircle, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Tone } from '@boardgame-studio/studio-pages/ui/tone';
import type { Task } from '../../shared/work.js';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { studio } from './bridge.js';
import { cancelTask, task as store } from './tasks.js';
import { ThreadBars } from './thread-bars.js';

const NAMES = {
  build: { name: 'Build', running: 'Building…', cancelled: 'Cancelled. Your code is as it was' },
  test: { name: 'Tests', running: 'Running…', cancelled: 'Cancelled' },
  simulate: { name: 'Simulation', running: 'Starting…', cancelled: 'Stopped' },
  'upload-build': { name: 'Upload', running: 'Uploading…', cancelled: 'Cancelled' },
  'upload-result': { name: 'Upload', running: 'Uploading…', cancelled: 'Cancelled' },
};

const TONES = {
  build: 'make',
  test: 'test',
  simulate: 'test',
  'upload-build': 'share',
  'upload-result': 'share',
} as const satisfies Record<Task['request']['kind'], Tone>;

/** What a program of the game says, and how it ends. A place in a file is a link to it. */
export function TaskPanel({
  task,
  children,
  files = NONE,
  onOpen,
  isBox = false,
  className,
}: {
  task: Task;
  /** What to do next, when it worked. */
  children?: ReactNode;
  /** The paths that become links. */
  files?: ReadonlySet<string>;
  onOpen?: (path: string, line: number, column: number) => void;
  /** It stands alone on a page, and not at the edge of one. */
  isBox?: boolean;
  className?: string;
}) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [task.log, task.status]);
  const { name } = NAMES[task.request.kind];
  const title = task.request.kind === 'simulate' ? task.request.title : null;
  const { page } = task;
  return (
    <section
      aria-label={name}
      className={cn(
        'border-line bg-surface',
        isBox && 'overflow-hidden rounded-xl border',
        className,
        isBox && task.status === 'running' && 'running',
      )}
      style={{ '--tone': `var(--${TONES[task.request.kind]})` } as CSSProperties}
    >
      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-1.5 text-[15px]">
        <span className="font-semibold wrap-anywhere">{title ?? name}</span>
        <Outcome task={task} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {page !== null && (
            <Button size="small" onClick={() => void studio.openWebsite(page)}>
              Open it on the platform
            </Button>
          )}
          {task.status !== 'running' && children}
          {task.status === 'running' ? (
            <Button size="small" onClick={cancelTask}>
              {task.request.kind === 'simulate' ? 'Stop' : 'Cancel'}
            </Button>
          ) : (
            <Button
              look="ghost"
              size="icon"
              className="size-9"
              aria-label={`Close the messages: ${name}`}
              onClick={() => {
                store.set(null);
              }}
            >
              <X aria-hidden />
            </Button>
          )}
        </div>
      </div>
      {task.progress && <ThreadBars progress={task.progress} />}
      {task.log !== '' && (
        <pre
          tabIndex={0}
          aria-label={`Messages: ${name}`}
          className="max-h-56 overflow-auto border-t border-line px-4 py-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-quiet"
        >
          {onOpen ? withLinks(task.log, files, onOpen) : task.log}
          <div ref={end} />
        </pre>
      )}
    </section>
  );
}

const NONE: ReadonlySet<string> = new Set();

/** The count at the end of what Vitest prints, such as `2 failed | 24 passed`. */
const countIn = (log: string) =>
  [...log.matchAll(/^ +Tests +(.+) \(\d+\)$/gm)].at(-1)?.[1]?.replaceAll(' | ', ', ');

function describe({ request: { kind }, status, log, progress, build, result }: Task): string {
  switch (status) {
    case 'running':
      return progress ? 'Playing…' : NAMES[kind].running;
    case 'cancelled':
      return kind === 'simulate' && result
        ? 'Stopped. The matches that were over are in the result'
        : NAMES[kind].cancelled;
    case 'complete':
      if (kind === 'build') return `Version ${build ?? ''} is ready`;
      if (kind === 'test') return countIn(log) ?? 'They passed';
      return kind === 'simulate' ? 'The result is ready' : 'It is on the platform';
    case 'failed':
      if (kind === 'test') return countIn(log) ?? 'They could not run';
      if (kind === 'simulate' && result) return 'It ended, but some matches failed';
      return 'It failed. The messages say why';
  }
}

function Outcome({ task }: { task: Task }) {
  const { status } = task;
  const Icon = { running: LoaderCircle, complete: Check, cancelled: CircleX, failed: CircleX }[
    status
  ];
  return (
    <span
      role={status === 'failed' ? 'alert' : 'status'}
      className={cn(
        'flex min-w-0 items-start gap-1.5',
        {
          running: 'text-quiet',
          complete: 'text-ink',
          cancelled: 'text-quiet',
          failed: 'text-bad-ink',
        }[status],
      )}
    >
      <Icon
        aria-hidden
        className={cn('mt-0.5 size-4.5 shrink-0', status === 'running' && 'animate-spin')}
      />
      {describe(task)}
    </span>
  );
}

/** Such as `core/src/rules.ts:12:3`, or a file alone. */
const PLACE = /([\w@.-]+(?:\/[\w@.-]+)*\.\w+)(?::(\d+)(?::(\d+))?)?/g;

function withLinks(
  log: string,
  known: ReadonlySet<string>,
  onOpen: (path: string, line: number, column: number) => void,
): ReactNode[] {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of log.matchAll(PLACE)) {
    const [text, found = '', line = '1', column = '1'] = match;
    // Tests name their files from the root of the repository, or from the folder of the rules.
    const path = [...known].find(
      (file) => file === found || found.endsWith(`/${file}`) || file === `core/${found}`,
    );
    if (path === undefined) continue;
    parts.push(
      log.slice(at, match.index),
      <button
        key={match.index}
        type="button"
        className="text-ink underline underline-offset-3 hover:no-underline"
        onClick={() => {
          onOpen(path, Number(line), Number(column));
        }}
      >
        {text}
      </button>,
    );
    at = match.index + text.length;
  }
  return [...parts, log.slice(at)];
}
