import { Check, LoaderCircle, TriangleAlert } from 'lucide-react';
import { plural } from '../../ui/words.js';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import type { Status } from './use-code.js';

/** Whether the code is saved, and what to do when it could not be. */
export function StatusText({
  status,
  unsaved,
  onReload,
  onRetry,
}: {
  status: Status;
  /** How many files have changes that are not saved. */
  unsaved: number;
  onReload: () => void;
  onRetry: () => void;
}) {
  if (status.kind === 'conflict') {
    return (
      <span role="alert" className="flex flex-wrap items-center gap-2.5 text-[15px] text-bad-ink">
        Another program changed a file that you changed here
        <Confirm
          trigger={<Button size="small">Load it here</Button>}
          title="Load the files as they are now?"
          text="Changes here that are not saved yet are lost. To keep them, copy them first."
          action="Load it"
          onConfirm={onReload}
        />
      </span>
    );
  }
  if (status.kind === 'problem') {
    return (
      <span role="alert" className="flex flex-wrap items-center gap-2.5 text-[15px] text-bad-ink">
        <TriangleAlert aria-hidden className="size-4.5" />
        {status.message}
        <Button size="small" onClick={onRetry}>
          Try again
        </Button>
      </span>
    );
  }
  const isBusy = status.kind !== 'ready';
  const isSaved = !isBusy && unsaved === 0;
  return (
    <span
      role="status"
      className={cn('flex items-center gap-1.5 text-[15px]', isSaved ? 'text-ink' : 'text-quiet')}
    >
      {isSaved && <Check aria-hidden className="size-4.5" />}
      {isBusy && <LoaderCircle aria-hidden className="size-4.5 animate-spin" />}
      {!isBusy && !isSaved && <span aria-hidden className="size-2 rounded-full bg-ink" />}
      {status.kind === 'loading'
        ? 'Loading…'
        : isBusy
          ? 'Saving…'
          : isSaved
            ? 'Saved'
            : `${plural(unsaved, 'file')} not saved`}
    </span>
  );
}
