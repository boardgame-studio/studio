import { X } from 'lucide-react';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { withKeys } from '../../ui/shortcuts-dialog.js';
import { Unsaved } from './files.js';

/** The files that are open, above the editor. */
export function FileTabs({
  tabs,
  open,
  dirty,
  onOpen,
  onClose,
}: {
  tabs: readonly string[];
  open: string | null;
  dirty: ReadonlySet<string>;
  onOpen: (path: string) => void;
  onClose: (path: string) => void;
}) {
  return (
    <ul
      aria-label="Open files"
      className="flex min-w-0 shrink-0 overflow-x-auto border-b border-line bg-surface"
    >
      {tabs.map((path) => (
        <li
          key={path}
          className={cn(
            'flex shrink-0 items-center border-t-2 border-r border-t-transparent border-r-line',
            path === open && 'border-t-dev bg-page',
          )}
        >
          <button
            className="flex min-h-10 items-center gap-2 pr-1 pl-3.5 text-sm text-quiet aria-pressed:text-ink"
            aria-pressed={path === open}
            title={path}
            onClick={() => {
              onOpen(path);
            }}
          >
            {shortName(path, tabs)}
            {dirty.has(path) && <Unsaved />}
          </button>
          <button
            className="mr-1.5 grid size-7 place-items-center rounded text-quiet hover:bg-raised hover:text-ink"
            aria-label={`Close ${path}`}
            title={path === open ? withKeys('Close', 'close-tab') : 'Close'}
            onClick={() => {
              onClose(path);
            }}
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The name of a tab: with its folder when another open file has the same name. */
function shortName(path: string, tabs: readonly string[]): string {
  const [name = path, folder] = path.split('/').toReversed();
  const twin = tabs.some((tab) => tab !== path && tab.split('/').at(-1) === name);
  return twin && folder !== undefined ? `${folder}/${name}` : name;
}
