import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { DiffLine, FileChange } from '../../../shared/work.js';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { plural } from '../../ui/words.js';

/**
 * What differs between the game and the copy of the agent. At first it is one line, so that it does not
 * hide the conversation. It opens to a line for each file, and a file to what it does and its lines.
 */
export function Changes({
  changes,
  children,
}: {
  changes: readonly FileChange[];
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <Card role="region" aria-label="Changes" className="grid gap-2.5 border-ai/45 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-3">
        <h3>
          <button
            type="button"
            aria-expanded={isOpen}
            className="flex min-h-9 items-center gap-2 text-base"
            onClick={() => {
              setOpen(!isOpen);
            }}
          >
            <ChevronRight aria-hidden className={cn('size-4 text-quiet', isOpen && 'rotate-90')} />
            Changes in {plural(changes.length, 'file')}
            <Counts
              added={changes.reduce((sum, { added }) => sum + added, 0)}
              removed={changes.reduce((sum, { removed }) => sum + removed, 0)}
            />
          </button>
        </h3>
        {children}
      </div>
      {isOpen &&
        changes.map((change) => (
          <details
            key={change.path}
            className="overflow-hidden rounded-lg border border-line bg-page"
          >
            <summary className="group flex cursor-pointer items-center gap-x-3 bg-raised px-3 py-2 text-sm">
              <ChevronRight aria-hidden className="size-4 shrink-0 text-quiet in-open:rotate-90" />
              <span className="font-mono wrap-anywhere">{change.path}</span>
              {change.kind !== 'changed' && (
                <span className="text-quiet">{change.kind === 'added' ? 'New' : 'Deleted'}</span>
              )}
              <span className="ml-auto">
                <Counts added={change.added} removed={change.removed} />
              </span>
            </summary>
            {change.summary !== null && (
              <p className="border-b border-line px-3 py-2 text-[15px]">{change.summary}</p>
            )}
            <div
              tabIndex={0}
              role="group"
              aria-label={`Lines of ${change.path}`}
              className="max-h-100 overflow-auto py-1.5 font-mono text-[13px] leading-relaxed"
            >
              <div className="w-max min-w-full">
                {change.lines.map((line, index) => (
                  <Line key={index} line={line} />
                ))}
              </div>
            </div>
          </details>
        ))}
    </Card>
  );
}

const Counts = ({ added, removed }: { added: number; removed: number }) => (
  <span className="text-sm font-normal whitespace-nowrap">
    <span className="text-play-ink">+{added}</span> <span className="text-bad-ink">−{removed}</span>
  </span>
);

const MARKS = { same: ' ', added: '+', removed: '−', gap: '⋯' };

function Line({ line: { kind, text, number } }: { line: DiffLine }) {
  return (
    <div
      className={cn(
        'flex whitespace-pre',
        kind === 'added' && 'bg-play/12',
        kind === 'removed' && 'bg-bad/12',
        kind === 'gap' && 'text-quiet',
      )}
    >
      <span aria-hidden className="w-12 shrink-0 pr-3 text-right text-quiet select-none">
        {number}
      </span>
      <span
        aria-label={kind === 'added' ? 'Added' : kind === 'removed' ? 'Removed' : undefined}
        className="w-5 shrink-0 select-none"
      >
        {MARKS[kind]}
      </span>
      <span>{text}</span>
    </div>
  );
}
