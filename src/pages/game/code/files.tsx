import {
  Bot,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  File,
  FileImage,
  FilePlus,
  FlaskConical,
  Folder,
  FolderOpen,
  Gauge,
  GraduationCap,
  Image,
  Monitor,
  NotebookText,
  Scale,
  Settings2,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import { useMemo, useState } from 'react';
import { isText, type GameFile } from './game-file.js';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { ContextItem, ContextMenu } from '@boardgame-studio/studio-pages/ui/menu';
import type { Place, PlaceKind } from './places.js';

interface Branch {
  name: string;
  /** Ends with `/`; empty for the root. */
  path: string;
  folders: Map<string, Branch>;
  files: GameFile[];
}

function treeOf(files: readonly GameFile[]): Branch {
  const root: Branch = { name: '', path: '', folders: new Map(), files: [] };
  for (const file of files) {
    let branch = root;
    for (const part of file.path.split('/').slice(0, -1)) {
      let next = branch.folders.get(part);
      if (next === undefined) {
        next = { name: part, path: `${branch.path}${part}/`, folders: new Map(), files: [] };
        branch.folders.set(part, next);
      }
      branch = next;
    }
    branch.files.push(file);
  }
  return root;
}

/** The folders that a path is in, the outer one first. */
export function foldersOf(path: string): string[] {
  const parts = path.split('/').slice(0, -1);
  return parts.map((_, index) => `${parts.slice(0, index + 1).join('/')}/`);
}

const ICONS: Record<PlaceKind, LucideIcon> = {
  settings: Settings2,
  rules: Scale,
  bots: Bot,
  metrics: Gauge,
  tutorial: GraduationCap,
  client: Monitor,
  assets: Image,
  guides: NotebookText,
  tests: FlaskConical,
  analytics: ChartColumn,
};

const ROW =
  'flex min-h-8.5 w-full items-center gap-1.5 rounded-md pr-2 text-left text-sm text-quiet hover:bg-raised hover:text-ink [&_svg]:size-4 [&_svg]:shrink-0';
/** Lines up the files with the folders beside them, which have an arrow. */
const ARROW = 'size-4 shrink-0';

/** What can be done with a file or a folder. A folder ends with `/`, and the root is empty. */
export interface FileActions {
  onCopy: (path: string) => void;
  onPaste: (folder: string) => void;
  onNew: (folder: string) => void;
  onDelete: (path: string) => void;
  /** Opens the agent with it in the message. `null` without AI. */
  onAsk: ((path: string) => void) | null;
}

interface Props {
  files: readonly GameFile[];
  places: readonly Place[];
  open: string | null;
  dirty: ReadonlySet<string>;
  closed: ReadonlySet<string>;
  onToggle: (folder: string) => void;
  onOpen: (path: string) => void;
}

/**
 * The game's files as a tree. A search keeps the tree, with what has the words in its path: a folder
 * that is found shows all that is in it. A right click has the actions, and so do the usual keys.
 */
export function Files({
  find,
  copied,
  actions,
  ...props
}: Props & {
  find: string;
  /** The file that a paste would copy. */
  copied: string | null;
  actions: FileActions;
}) {
  const { files, places } = props;
  const [at, setAt] = useState('');
  const words = useMemo(() => find.toLowerCase().split(/\s+/).filter(Boolean), [find]);
  const found = useMemo(
    () => files.filter(({ path }) => words.every((word) => path.toLowerCase().includes(word))),
    [files, words],
  );
  const root = useMemo(() => treeOf(found), [found]);
  const special = useMemo(() => new Map(places.map((place) => [place.path, place])), [places]);
  const pathOf = (target: EventTarget) =>
    (target as Element).closest('[data-path]')?.getAttribute('data-path') ?? '';
  const isFile = at !== '' && !at.endsWith('/');
  const folder = isFile ? (foldersOf(at).at(-1) ?? '') : at;
  return (
    <ContextMenu
      menu={
        <>
          <p className="max-w-72 truncate px-3 py-1.5 font-mono text-[13px] text-quiet">
            {at === '' ? 'The whole project' : at}
          </p>
          {actions.onAsk !== null && (
            <ContextItem
              disabled={at === ''}
              onSelect={() => {
                actions.onAsk?.(at);
              }}
            >
              <AidaIcon aria-hidden />
              Ask the agent
            </ContextItem>
          )}
          <ContextItem
            disabled={!isFile}
            onSelect={() => {
              actions.onCopy(at);
            }}
          >
            <Copy aria-hidden />
            Copy
          </ContextItem>
          <ContextItem
            disabled={copied === null}
            onSelect={() => {
              actions.onPaste(folder);
            }}
          >
            <ClipboardPaste aria-hidden />
            {copied === null ? 'Paste' : `Paste ${copied.split('/').at(-1) ?? ''}`}
          </ContextItem>
          <ContextItem
            onSelect={() => {
              actions.onNew(folder);
            }}
          >
            <FilePlus aria-hidden />
            New file here
          </ContextItem>
          <ContextItem
            disabled={at === ''}
            className="text-bad-ink"
            onSelect={() => {
              actions.onDelete(at);
            }}
          >
            <Trash2 aria-hidden />
            Delete
          </ContextItem>
        </>
      }
    >
      <div
        className="min-h-full"
        onContextMenu={(event) => {
          setAt(pathOf(event.target));
        }}
        onKeyDown={(event) => {
          const path = pathOf(event.target);
          const command = event.metaKey || event.ctrlKey;
          if (path === '') return;
          if (event.key === 'Delete' || (event.key === 'Backspace' && event.metaKey)) {
            actions.onDelete(path);
          } else if (command && event.key === 'c' && !path.endsWith('/')) actions.onCopy(path);
          else if (command && event.key === 'v' && copied !== null) {
            actions.onPaste(path.endsWith('/') ? path : (foldersOf(path).at(-1) ?? ''));
          } else return;
          event.preventDefault();
        }}
      >
        {found.length === 0 ? (
          <p className="p-2 text-sm text-quiet">No file or folder has that name.</p>
        ) : (
          <Level
            {...props}
            branch={root}
            depth={0}
            special={special}
            // What is found shows, also in a closed folder.
            closed={words.length > 0 ? new Set() : props.closed}
          />
        )}
      </div>
    </ContextMenu>
  );
}

type LevelProps = Omit<Props, 'files' | 'places'> & {
  branch: Branch;
  depth: number;
  special: ReadonlyMap<string, Place>;
};

function Level({ branch, depth, ...props }: LevelProps) {
  const { special, open, dirty, closed, onToggle, onOpen } = props;
  const indent = { paddingLeft: 6 + depth * 14 };
  return (
    <ul>
      {[...branch.folders.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((child) => {
          const shut = closed.has(child.path);
          const place = special.get(child.path);
          const Icon = place === undefined ? (shut ? Folder : FolderOpen) : ICONS[place.kind];
          const Arrow = shut ? ChevronRight : ChevronDown;
          return (
            <li key={child.path}>
              <button
                className={ROW}
                style={indent}
                data-path={child.path}
                aria-expanded={!shut}
                title={place === undefined ? child.path : `${child.path} (${place.name})`}
                onClick={() => {
                  onToggle(child.path);
                }}
              >
                <Arrow aria-hidden />
                <Icon aria-hidden className={place && 'text-make-ink'} />
                <span className={cn('min-w-0 truncate', place && 'text-ink')}>{child.name}</span>
              </button>
              {!shut && <Level branch={child} depth={depth + 1} {...props} />}
            </li>
          );
        })}
      {branch.files
        .toSorted((a, b) => a.path.localeCompare(b.path))
        .map((file) => {
          const place = special.get(file.path);
          const Icon = place ? ICONS[place.kind] : isText(file) ? File : FileImage;
          return (
            <li key={file.path}>
              <button
                className={cn(ROW, 'aria-pressed:bg-raised aria-pressed:text-ink')}
                style={indent}
                data-path={file.path}
                aria-pressed={file.path === open}
                title={file.path}
                onClick={() => {
                  onOpen(file.path);
                }}
              >
                <span className={ARROW} />
                <Icon aria-hidden className={place && 'text-make-ink'} />
                <span className={cn('min-w-0 grow truncate', place && 'text-ink')}>
                  {file.path.slice(branch.path.length)}
                </span>
                {dirty.has(file.path) && <Unsaved />}
              </button>
            </li>
          );
        })}
    </ul>
  );
}

/** Quick ways to the places that the framework knows. */
export function Bookmarks({
  places,
  onGo,
}: {
  places: readonly Place[];
  onGo: (place: Place) => void;
}) {
  if (places.length === 0) return null;
  return (
    <section aria-label="Bookmarks" className="shrink-0 border-t border-line p-2">
      <h2 className="px-1.5 pb-1 font-sans text-xs font-semibold text-quiet">Bookmarks</h2>
      <ul className="grid max-h-44 grid-cols-2 gap-x-1 overflow-auto max-sm:max-h-17 max-sm:grid-cols-4">
        {places.map((place) => {
          const Icon = ICONS[place.kind];
          return (
            <li key={`${place.kind} ${place.path}`}>
              <button
                className={cn(ROW, 'pl-1.5')}
                title={place.path}
                onClick={() => {
                  onGo(place);
                }}
              >
                <Icon aria-hidden className="text-make-ink" />
                <span className="truncate">{place.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Unsaved() {
  return (
    <span className="size-2 shrink-0 rounded-full bg-ink">
      <span className="sr-only">Not saved yet</span>
    </span>
  );
}
