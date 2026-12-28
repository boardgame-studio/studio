import type { SimulationProgress } from '@boardgame-studio/studio-protocol';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { number, plural } from '../ui/words.js';

/** How far a simulation is: all matches, and below them those of each thread. */
export function ThreadBars({ progress }: { progress: SimulationProgress }) {
  const { done, matches, failed, left, threads } = progress;
  return (
    <div className="grid gap-4 border-t border-line px-4 py-3.5 text-sm">
      <div className="grid gap-1.5">
        <div className="flex flex-wrap justify-between gap-x-4">
          <span className="text-[15px] font-semibold">
            {number(done)} of {plural(matches, 'match', 'matches')}
          </span>
          <span className="text-quiet">
            {failed > 0 && <span className="text-bad-ink">{plural(failed, 'failure')}, </span>}
            {percent(done / matches)}
            {left !== null && left >= 1000 && `, about ${timeOf(left)} left`}
          </span>
        </div>
        <Bar label="All matches" share={done / matches} className="h-2.5" />
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-5 gap-y-2.5">
        {threads.map((played, thread) => (
          <li key={thread} className="grid gap-1">
            <div className="flex justify-between gap-2 text-quiet">
              <span>Thread {thread + 1}</span>
              <span className="tabular-nums">{number(played)}</span>
            </div>
            <Bar
              label={`Thread ${thread + 1}`}
              share={shareOf(played, matches - done, threads.length)}
              className="h-1.5"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A thread has no fixed number of matches: it takes the next free one. So its bar expects an equal
 * part of what is left. It never goes back, and all bars are full at the same time.
 */
export function shareOf(played: number, left: number, threads: number): number {
  return left === 0 ? 1 : played / (played + left / threads);
}

function Bar({ label, share, className }: { label: string; share: number; className: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.floor(share * 100)}
      className={cn('overflow-hidden rounded-full bg-line', className)}
    >
      <div
        className="h-full rounded-full bg-test transition-[width] duration-150 motion-reduce:transition-none"
        style={{ width: `${share * 100}%` }}
      />
    </div>
  );
}

const percent = (share: number) => `${Math.floor(share * 100)}%`;

function timeOf(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 90 ? plural(seconds, 'second') : plural(Math.round(seconds / 60), 'minute');
}
