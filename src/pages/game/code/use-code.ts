import { useCallback, useEffect, useRef, useState } from 'react';
import { messageOf } from '../../ui/words.js';
import { Conflict, read, work } from '../bridge.js';
import { isText, languageOf, type GameFile } from './game-file.js';
import { linkWorkspace, loadTypes, monaco, restartTypeScript, uriOf } from './monaco.js';

export type Status =
  { kind: 'loading' | 'ready' | 'saving' | 'conflict' } | { kind: 'problem'; message: string };

export const modelOf = (path: string) => monaco.editor.getModel(uriOf(path));

/**
 * The code of the game: its files as they are in its folder, a model for each text, and what is not
 * saved yet. A change waits for the one before it.
 */
export function useCode({
  onStart,
  onFiles,
}: {
  /** The files are here for the first time. Must stay the same function. */
  onStart: (files: readonly GameFile[]) => void;
  /** The paths that there are now, each time the files come. Must stay the same function. */
  onFiles: (paths: ReadonlySet<string>) => void;
}) {
  const [files, setFiles] = useState<readonly GameFile[] | null>(null);
  const [gameJson, setGameJson] = useState<string | null>(null);
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const [status, setStatus] = useState<Status>({ kind: 'loading' });

  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const unsaved = useRef(new Set<string>());
  /** What the folder has of each open text: its hash, and the state of the model that is it. */
  const saved = useRef(new Map<string, { hash: string; state: number }>());

  const mark = useCallback((path: string, isDirty: boolean) => {
    if (unsaved.current.has(path) === isDirty) return;
    if (isDirty) unsaved.current.add(path);
    else unsaved.current.delete(path);
    setDirty(new Set(unsaved.current));
  }, []);
  const fail = useCallback((error: unknown) => {
    setStatus(
      error instanceof Conflict
        ? { kind: 'conflict' }
        : { kind: 'problem', message: messageOf(error) },
    );
  }, []);

  /**
   * Takes over the files as the folder has them. Unsaved changes stay, unless `fresh`. Every text
   * is a model, so that imports find each other.
   */
  const load = useCallback(
    async (fresh = false) => {
      const [list] = await Promise.all([read(work.listFiles()), loadTypes()]);
      const isKept = ({ path, hash }: GameFile) =>
        modelOf(path) !== null &&
        (unsaved.current.has(path) ? !fresh : saved.current.get(path)?.hash === hash);
      const texts = await Promise.all(
        list
          .filter((file) => isText(file) && !isKept(file))
          .map(async ({ path }) => ({ path, ...(await read(work.readFile(path))) })),
      );
      // Only now, so that the old ones stay when the new ones do not come.
      const paths = new Set(list.map(({ path }) => path));
      for (const model of ownModels()) {
        const path = model.uri.path.slice(1);
        // A text with changes stays, also when another program deleted its file.
        if (paths.has(path) || (!fresh && unsaved.current.has(path))) continue;
        model.dispose();
        saved.current.delete(path);
        mark(path, false);
      }
      // Before the new texts are there, or each import of another file counts as a problem for a while.
      linkWorkspace(
        new Map([
          ...ownModels().map((model) => [model.uri.path.slice(1), model.getValue()] as const),
          ...texts.map(({ path, text }) => [path, text] as const),
        ]),
      );
      for (const { path, hash, text } of texts) {
        let model = modelOf(path);
        if (model === null) {
          const made = monaco.editor.createModel(text, languageOf(path), uriOf(path));
          made.onDidChangeContent(() => {
            mark(path, made.getAlternativeVersionId() !== saved.current.get(path)?.state);
          });
          model = made;
        } else model.setValue(text);
        saved.current.set(path, { hash, state: model.getAlternativeVersionId() });
        mark(path, false);
      }
      if (fresh) restartTypeScript();
      setGameJson(modelOf('game.json')?.getValue() ?? null);
      setFiles(list);
      onFiles(paths);
      return list;
    },
    [mark, onFiles],
  );

  /** Runs one change of the code after the other, so that none starts from an older state. */
  const change = useCallback(
    (action: () => Promise<unknown>): Promise<boolean> => {
      const run = async () => {
        setStatus({ kind: 'saving' });
        try {
          await action();
          setStatus({ kind: 'ready' });
          return true;
        } catch (error) {
          fail(error);
          return false;
        }
      };
      const result = queue.current.then(run);
      queue.current = result;
      return result;
    },
    [fail],
  );

  /** Saves every file with changes; `false` when something could not be. */
  const save = useCallback((): Promise<boolean> => {
    if (unsaved.current.size === 0) return Promise.resolve(true);
    return change(async () => {
      for (const path of [...unsaved.current]) {
        const model = modelOf(path);
        if (model === null) continue;
        const text = model.getValue();
        const state = model.getAlternativeVersionId();
        const hash = await read(work.writeFile(path, text, saved.current.get(path)?.hash ?? null));
        saved.current.set(path, { hash, state });
        // Typed on while it was saved.
        mark(path, model.getAlternativeVersionId() !== state);
        if (path === 'game.json') setGameJson(text);
      }
    });
  }, [change, mark]);

  const reload = useCallback(() => {
    setStatus({ kind: 'loading' });
    return load(true).then(() => {
      setStatus({ kind: 'ready' });
    }, fail);
  }, [load, fail]);

  useEffect(() => {
    let current = true;
    load(true).then((list) => {
      if (!current) return;
      onStart(list);
      setStatus({ kind: 'ready' });
    }, fail);
    return () => {
      current = false;
      for (const model of ownModels()) model.dispose();
      saved.current.clear();
      unsaved.current.clear();
    };
  }, [load, fail, onStart]);

  /** A change of the list of files. The changes in the texts stay as they are. */
  const changeFiles = useCallback(
    (action: () => Promise<unknown>) =>
      change(async () => {
        await action();
        await load();
      }),
    [change, load],
  );

  return {
    files,
    gameJson,
    /** The files with changes that are not saved. */
    dirty,
    status,
    save,
    reload,
    /** Takes over what the folder has now. The unsaved changes stay. */
    refresh: useCallback(() => change(() => load()), [change, load]),
    changeFiles,
  };
}

/** Only the game's own files: a comparison has texts without a path, and disposes them. */
const ownModels = () => monaco.editor.getModels().filter(({ uri }) => uri.scheme === 'file');
