import {
  ChevronsDownUp,
  ChevronsUpDown,
  ExternalLink,
  FilePlus,
  Hammer,
  LoaderCircle,
  Play,
  Save,
  Search,
  TestTubeDiagonal,
} from 'lucide-react';
import { AidaIcon } from '@boardgame-studio/studio-pages/ui/aida';
import { getGameApi, API_PATH, type BuildInfo } from '@boardgame-studio/studio-protocol';
import { request } from '@boardgame-studio/studio-pages';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import type { Editor } from '../../../shared/work.js';
import { Button } from '@boardgame-studio/studio-pages/ui/button';
import { cn } from '@boardgame-studio/studio-pages/ui/cn';
import { Confirm } from '@boardgame-studio/studio-pages/ui/dialog';
import { Menu, MenuItem } from '@boardgame-studio/studio-pages/ui/menu';
import { Loading, Skeleton } from '@boardgame-studio/studio-pages/ui/state';
import { BUSY, messageOf, plural } from '../../ui/words.js';
import { askAbout } from '../agent/ask.js';
import { useHasAi } from '../../profile/account.js';
import { read, work } from '../bridge.js';
import { BuildDialog } from '../build-dialog.js';
import { TaskPanel } from '../task-panel.js';
import { startTask, useIsRunning, useTask } from '../tasks.js';
import { code as codeStore, wantedPlace } from './code-store.js';
import { FileTabs } from './file-tabs.js';
import { Bookmarks, Files, foldersOf } from './files.js';
import { isText, type GameFile } from './game-file.js';
import { LOOK, monaco } from './monaco.js';
import { NewFile } from './new-file.js';
import { placesOf, type Place } from './places.js';
import { Problems } from './problems.js';
import { StatusText } from './status.js';
import { modelOf, useCode } from './use-code.js';

/**
 * The editor: the files of the game and their problems, as the platform's site had it. Text changes
 * only here until the designer saves. A new, copied or deleted file changes the folder at once.
 */
export default function Workspace({
  game,
  onPlaytest,
}: {
  /** The ID of the game in the addresses of the Studio. */
  game: string;
  /** Shows the page Playtest with a build. */
  onPlaytest: (version: string) => void;
}) {
  const [tabs, setTabs] = useState<readonly string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  /** The folder of a new file, while its window is open. */
  const [adding, setAdding] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [builds, setBuilds] = useState<readonly BuildInfo[]>([]);

  const onStart = useCallback((list: readonly GameFile[]) => {
    const first = list.find(({ path }) => path === 'game.json')?.path ?? list[0]?.path;
    if (first !== undefined) {
      setOpen(first);
      setTabs([first]);
    }
  }, []);
  const onFiles = useCallback((paths: ReadonlySet<string>) => {
    setTabs((before) => before.filter((path) => paths.has(path)));
  }, []);
  const { files, gameJson, dirty, status, save, reload, refresh, changeFiles } = useCode({
    onStart,
    onFiles,
  });

  const canAsk = useHasAi();
  const host = useRef<HTMLDivElement>(null);
  const sidebar = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor>(null);
  /** Where the cursor and the scroll were in each file. */
  const places = useRef(new Map<string, monaco.editor.ICodeEditorViewState | null>());

  // One editor for the page; opening a file shows its model.
  useEffect(() => {
    if (host.current === null) return;
    const instance = monaco.editor.create(host.current, { ...LOOK, tabSize: 2, model: null });
    editor.current = instance;
    return () => {
      instance.dispose();
      editor.current = null;
    };
  }, []);
  useEffect(() => {
    const instance = editor.current;
    if (instance === null || !canAsk) return;
    const action = instance.addAction({
      id: 'ask-agent',
      label: 'Ask AIDA about This Line',
      contextMenuGroupId: 'navigation',
      run: () => {
        const target = instance.getModel()?.uri.path.slice(1);
        const line = instance.getPosition()?.lineNumber ?? null;
        if (target !== undefined) askAbout({ kind: 'file', target, at: line });
      },
    });
    return () => {
      action.dispose();
    };
  }, [canAsk]);
  useEffect(() => {
    const instance = editor.current;
    if (instance === null || open === null) return;
    instance.setModel(modelOf(open));
    instance.restoreViewState(places.current.get(open) ?? null);
    const seen = places.current;
    return () => {
      if (instance.getModel() !== null) seen.set(open, instance.saveViewState());
    };
  }, [open, files]);

  const unsaved = dirty.size;
  useEffect(() => {
    codeStore.set({ ...codeStore.get(), unsaved, save });
    void work.setUnsaved(unsaved);
    if (unsaved === 0) return;
    // A reload. The app itself asks before it closes the game.
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [unsaved, save]);

  const isLoaded = files !== null;
  useEffect(() => {
    if (!isLoaded) return;
    // The designer may use another editor too.
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
    };
  }, [isLoaded, refresh]);

  const task = useTask('build', 'test');
  const isRunning = useIsRunning();
  const running = task?.status === 'running' ? task.request.kind : null;
  const ended = task === null || running !== null ? null : task.id;
  useEffect(() => {
    if (running !== null) return;
    // A build changes the version in game.json.
    if (ended !== null) void refresh();
    request('GET', `${getGameApi(game).slice(API_PATH.length)}builds`).then(
      (list) => {
        setBuilds(list as BuildInfo[]);
      },
      () => undefined,
    );
  }, [game, running, ended, refresh]);

  const show = (path: string) => {
    setTabs((before) => (before.includes(path) ? before : [...before, path]));
    setOpen(path);
  };
  const closeTab = (path: string) => {
    const at = tabs.indexOf(path);
    const rest = tabs.filter((tab) => tab !== path);
    setTabs(rest);
    if (path !== open) return;
    const next = rest[Math.min(at, rest.length - 1)] ?? null;
    setOpen(next);
  };
  const turnTab = (step: 1 | -1) => {
    const next = tabs.at((tabs.indexOf(open ?? '') + step) % tabs.length);
    if (next !== undefined) setOpen(next);
  };
  // The keys come from the menu of the app, so they need the tabs as they are now.
  useEffect(() => {
    codeStore.set({
      ...codeStore.get(),
      closeTab: () => {
        if (open !== null) closeTab(open);
      },
      turnTab,
    });
  });
  const showPlace = (path: string, line: number, column: number) => {
    show(path);
    // After the file is in the editor.
    setTimeout(() => {
      editor.current?.setPosition({ lineNumber: line, column });
      editor.current?.revealLineInCenter(line);
      editor.current?.focus();
    });
  };
  /** Opens the folders on the way to a path, and brings it into view in the sidebar. */
  const reveal = (path: string) => {
    setFind('');
    const way = [...foldersOf(path), path];
    setClosed((before) => new Set([...before].filter((folder) => !way.includes(folder))));
    setTimeout(() => {
      const row = [...(sidebar.current?.querySelectorAll<HTMLElement>('[data-path]') ?? [])].find(
        (element) => element.dataset.path === path,
      );
      row?.scrollIntoView({ block: 'nearest' });
      row?.focus();
    });
  };
  const go = (place: Place) => {
    if (place.file !== null) show(place.file);
    reveal(place.path);
  };
  // Something that another page wants to show waits until the files are there.
  useEffect(() => {
    if (!isLoaded) return;
    const look = () => {
      const wanted = wantedPlace.get();
      if (!wanted) return;
      wantedPlace.set(null);
      if (!wanted.path.endsWith('/')) showPlace(wanted.path, wanted.line ?? 1, 1);
      reveal(wanted.path);
    };
    const timer = setTimeout(look);
    const stop = wantedPlace.subscribe(look);
    return () => {
      clearTimeout(timer);
      stop();
    };
  });

  const add = async (path: string) => {
    if (!(await changeFiles(() => read(work.writeFile(path, '', null))))) return;
    show(path);
    reveal(path);
  };
  const paste = async (folder: string) => {
    if (copied === null || files === null) return;
    const path = freeName(folder + (copied.split('/').at(-1) ?? ''), files);
    const done = await changeFiles(() => {
      // As it is here, with changes that are not saved.
      const text = modelOf(copied)?.getValue();
      return text === undefined
        ? read(work.copyFile(copied, path))
        : read(work.writeFile(path, text, null));
    });
    if (!done) return;
    show(path);
    reveal(path);
  };
  const remove = async (path: string) => {
    const isGone = (other: string) =>
      path.endsWith('/') ? other.startsWith(path) : other === path;
    if (!(await changeFiles(() => read(work.removeFile(path))))) return;
    if (copied !== null && isGone(copied)) setCopied(null);
    if (open !== null && isGone(open)) {
      const next = tabs.find((tab) => !isGone(tab)) ?? null;
      setOpen(next);
    }
  };
  const openEditor = async (editor: Editor) => {
    try {
      await read(work.openEditor(editor, open));
    } catch (error) {
      toast.error(messageOf(error));
    }
  };

  const openFile = files?.find((file) => file.path === open);
  const known = useMemo(() => placesOf(files ?? [], gameJson), [files, gameJson]);
  const folders = useMemo(
    () => new Set((files ?? []).flatMap(({ path }) => foldersOf(path))),
    [files],
  );
  const isBusy = status.kind === 'saving' || status.kind === 'loading';
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2">
        <StatusText
          status={status}
          unsaved={unsaved}
          onReload={() => void reload()}
          onRetry={() => void (files === null ? reload() : save())}
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canAsk && (
            <Button
              tone="ai"
              blocked={open === null ? 'Open a file first' : null}
              title="Open AIDA with this file in the message"
              onClick={() => {
                if (open !== null) askAboutFile(open);
              }}
            >
              <AidaIcon aria-hidden />
              Ask AIDA
            </Button>
          )}
          <Button
            tone="test"
            disabled={files === null || files.length === 0 || isBusy}
            blocked={isRunning ? BUSY : null}
            title="Save, and run the tests that need no browser"
            onClick={() =>
              void startTask({ kind: 'test' }).then((wrong) => {
                if (wrong !== null) toast.error(wrong);
              })
            }
          >
            {running === 'test' ? (
              <LoaderCircle aria-hidden className="animate-spin" />
            ) : (
              <TestTubeDiagonal aria-hidden />
            )}
            {running === 'test' ? 'Running…' : 'Run tests'}
          </Button>
          <Button
            tone="make"
            disabled={files === null || files.length === 0 || isBusy}
            blocked={isRunning ? BUSY : null}
            onClick={() => {
              setIsAsking(true);
            }}
          >
            {running === 'build' ? (
              <LoaderCircle aria-hidden className="animate-spin" />
            ) : (
              <Hammer aria-hidden />
            )}
            {running === 'build' ? 'Building…' : 'Build'}
          </Button>
          <Menu
            trigger={
              <Button>
                <ExternalLink aria-hidden />
                Open in…
              </Button>
            }
          >
            <MenuItem onSelect={() => void openEditor('vscode')}>VS Code</MenuItem>
            <MenuItem onSelect={() => void openEditor('cursor')}>Cursor</MenuItem>
          </Menu>
          <Button
            look="main"
            tone="make"
            disabled={isBusy}
            blocked={unsaved === 0 ? 'Everything is saved' : null}
            title="Save every file (Cmd+S or Ctrl+S)"
            onClick={() => void save()}
          >
            <Save aria-hidden />
            Save
          </Button>
        </div>
      </div>
      <div className="relative flex min-h-0 grow max-sm:flex-col">
        <h2 className="sr-only">Code</h2>
        <nav
          aria-label="Files"
          className="flex shrink-0 flex-col border-line bg-surface max-sm:h-72 max-sm:border-b md:w-66 md:border-r"
        >
          <div className="flex flex-wrap items-center p-2 pb-1">
            <label className="relative basis-full">
              <span className="sr-only">Find a file or a folder</span>
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-quiet"
              />
              <input
                type="search"
                value={find}
                placeholder="Find a file or a folder"
                onChange={(event) => {
                  setFind(event.target.value);
                }}
                className="min-h-10 w-full rounded-lg border border-line bg-page pr-2 pl-8 text-sm placeholder:text-quiet"
              />
            </label>
            <Tool
              name="New file"
              onClick={() => {
                setAdding('');
              }}
            >
              <FilePlus aria-hidden />
            </Tool>
            <span className="grow" />
            <Tool
              name="Expand all folders"
              onClick={() => {
                setClosed(new Set());
              }}
            >
              <ChevronsUpDown aria-hidden />
            </Tool>
            <Tool
              name="Collapse all folders"
              onClick={() => {
                setClosed(folders);
              }}
            >
              <ChevronsDownUp aria-hidden />
            </Tool>
          </div>
          <div ref={sidebar} className="min-h-0 grow overflow-auto p-2 pt-0">
            {files === null && status.kind === 'loading' && (
              <Loading label="Loading the files…" className="grid gap-1">
                {Array.from({ length: 12 }, (_, row) => (
                  <Skeleton key={row} className="h-7" />
                ))}
              </Loading>
            )}
            {files !== null && files.length > 0 && (
              <Files
                files={files}
                places={known}
                find={find}
                open={open}
                dirty={dirty}
                closed={closed}
                copied={copied}
                onOpen={show}
                onToggle={(folder) => {
                  const next = new Set(closed);
                  if (!next.delete(folder)) next.add(folder);
                  setClosed(next);
                }}
                actions={{
                  onCopy: setCopied,
                  onPaste: (folder) => void paste(folder),
                  onNew: setAdding,
                  onDelete: setDeleting,
                  onAsk: canAsk ? askAboutFile : null,
                }}
              />
            )}
          </div>
          <Bookmarks places={known} onGo={go} />
        </nav>
        <div className="flex min-h-0 min-w-0 grow flex-col">
          <FileTabs tabs={tabs} open={open} dirty={dirty} onOpen={show} onClose={closeTab} />
          {openFile !== undefined && !isText(openFile) && (
            <p className="p-6 text-quiet">
              {openFile.path} is not a text file ({Math.ceil(openFile.size / 1024)} KB). To change
              it, use the program that made it.
            </p>
          )}
          {open !== null && files !== null && openFile === undefined && (
            <p role="alert" className="p-6 text-quiet">
              There is no file <code className="text-ink">{open}</code> anymore. It may have been
              moved or deleted.
            </p>
          )}
          {open === null && files !== null && files.length > 0 && (
            <p className="p-6 text-quiet">Choose a file on the left.</p>
          )}
          <div
            ref={host}
            className={cn(
              'min-h-0 grow',
              (openFile === undefined || !isText(openFile)) && 'invisible h-0 grow-0',
            )}
          />
          <div className="mt-auto">
            {task !== null && (
              <TaskPanel
                task={task}
                files={new Set(files?.map(({ path }) => path))}
                onOpen={showPlace}
                className="border-t"
              >
                {task.status === 'complete' && task.build !== null && (
                  <Button
                    size="small"
                    tone="play"
                    onClick={() => {
                      if (task.build !== null) onPlaytest(task.build);
                    }}
                  >
                    <Play aria-hidden />
                    Playtest it
                  </Button>
                )}
              </TaskPanel>
            )}
            <Problems files={files?.length ?? 0} onOpen={showPlace} />
          </div>
        </div>
      </div>
      <BuildDialog
        open={isAsking}
        versions={builds.map(({ version }) => version)}
        onClose={() => {
          setIsAsking(false);
        }}
      />
      <NewFile
        key={adding}
        folder={adding}
        files={files ?? []}
        onClose={() => {
          setAdding(null);
        }}
        onAdd={(path) => void add(path)}
      />
      <Confirm
        title={deleting?.endsWith('/') ? 'Delete this folder?' : 'Delete this file?'}
        text={`${deleting ?? ''} goes to the trash${
          deleting?.endsWith('/')
            ? `, with ${plural(files?.filter(({ path }) => path.startsWith(deleting)).length ?? 0, 'file')}`
            : ''
        }.`}
        action="Delete it"
        open={deleting !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleting(null);
        }}
        onConfirm={() => {
          if (deleting !== null) void remove(deleting);
        }}
      />
    </div>
  );
}

const askAboutFile = (target: string) => {
  askAbout({ kind: 'file', target, at: null });
};

/** A name that no file has: `deck.ts`, then `deck copy.ts` and `deck copy 2.ts`. */
function freeName(path: string, files: readonly GameFile[]): string {
  const taken = new Set(files.map((file) => file.path));
  const [, stem = path, ending = ''] = /^(.*?[^/])((?:\.[^./]+)*)$/.exec(path) ?? [];
  let name = path;
  for (let count = 1; taken.has(name); count++) {
    name = `${stem} copy${count === 1 ? '' : ` ${count}`}${ending}`;
  }
  return name;
}

/** A small button above the list of files. */
function Tool({
  name,
  onClick,
  children,
}: {
  name: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      look="ghost"
      size="icon"
      className="size-9"
      aria-label={name}
      title={name}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
