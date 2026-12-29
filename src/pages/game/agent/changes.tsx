import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DiffLine, FileChange } from '../../../shared/work.js';
import { Card } from '@boardgame-studio/studio-pages/ui/card';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { plural } from '../../ui/words.js';

/** What differs between the game and the copy of the agent. A click on a file shows its lines. */
export function Changes({
  changes,
  children,
}: {
  changes: readonly FileChange[];
  children: ReactNode;
}) {
  return (
    <Card role="region" aria-label="Changes" className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-lg">Changes in {plural(changes.length, 'file')}</h3>
        {children}
      </div>
      {changes.map((change) => (
        <details
          key={change.path}
          className="overflow-hidden rounded-lg border border-line bg-page"
        >
          <summary className="group flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 bg-raised px-3 py-2 text-sm">
            <ChevronRight aria-hidden className="size-4 shrink-0 text-quiet in-open:rotate-90" />
            <span className="font-mono wrap-anywhere">{change.path}</span>
            {change.kind !== 'changed' && (
              <span className="text-quiet">{change.kind === 'added' ? 'New' : 'Deleted'}</span>
            )}
            <span className="ml-auto">
              <span className="text-ink">+{change.added}</span>{' '}
              <span className="text-bad-ink">−{change.removed}</span>
            </span>
            {change.summary !== null && (
              <span className="basis-full pl-7 text-[15px] text-ink">{change.summary}</span>
            )}
          </summary>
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

const MARKS = { same: ' ', added: '+', removed: '−', gap: '⋯' };

function Line({ line: { kind, text, number } }: { line: DiffLine }) {
  return (
    <div
      className={cn(
        'flex whitespace-pre',
        kind === 'added' && 'bg-ink/10',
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
