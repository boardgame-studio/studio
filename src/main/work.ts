import path from 'node:path';
import { app, shell, type WebContents } from 'electron';
import { z } from '@boardgame-studio/sdk';
import { getVersionFolder, Problem, SettingsStore } from '@boardgame-studio/studio-project';
import { MOST_MATCHES, MOST_THREADS, type TaskRequest, type WorkBridge } from '../shared/work.js';
import { DesignAgent } from './agent/design-agent.js';
import { createRunInCopy } from './agent/run-in-copy.js';
import { GameFiles } from './game-files.js';
import { collectTypes } from './game-types.js';
import { answer } from './reply.js';
import { Tasks } from './tasks.js';

const text = z.string();
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const requestSchema: z.ZodType<TaskRequest> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('build'), change: z.enum(['patch', 'minor', 'major', 'keep']) }),
  z.object({ kind: z.literal('test') }),
  z.object({
    kind: z.literal('simulate'),
    matches: z.int().min(1).max(MOST_MATCHES),
    // The IDs of bots. Nothing here can be another option of `bgs`.
    bots: z.array(z.string().regex(/^[^,\s]+$/)).min(1),
    seed: z.string().min(1).nullable(),
    rotate: z.boolean(),
    threads: z.int().min(1).max(MOST_THREADS),
  }),
  z.object({ kind: z.literal('upload-build'), version }),
  z.object({
    kind: z.literal('upload-result'),
    version,
    name: z.string().regex(/^[^/\\]+$/),
  }),
]);

const EDITORS = {
  vscode: { scheme: 'vscode', name: 'VS Code' },
  cursor: { scheme: 'cursor', name: 'Cursor' },
};

/** What the main process does for the pages of one open game. */
export interface Work {
  /** How many files have changes that are not saved. */
  readonly unsaved: number;
  /** Ends what runs, and removes the copy of the agent. */
  stop(): Promise<void>;
}

/** Answers the pages Code, Builds, Simulation Lab and AI Design Agent of a game. */
export function answerWork(
  contents: WebContents,
  folder: string,
  /** Asks the designer, when it is not clear yet. */
  mayUpload: () => Promise<boolean>,
): Work {
  const files = new GameFiles(folder);
  const send = (name: 'onTask' | 'onAgent', value: unknown) => {
    if (!contents.isDestroyed()) contents.send(`work:${name}`, value);
  };
  const tasks = new Tasks(folder, (task) => {
    send('onTask', task);
  });
  const agent = new DesignAgent(folder, new SettingsStore(), createRunInCopy(folder), (state) => {
    send('onAgent', state);
  });
  let unsaved = 0;
  const handle = (name: keyof WorkBridge, action: (...values: unknown[]) => unknown) => {
    answer(contents, `work:${name}`, action);
  };

  handle('listFiles', () => files.list());
  handle('readFile', (file) => files.read(text.parse(file)));
  handle('writeFile', (file, content, hash) =>
    files.write(text.parse(file), text.parse(content), text.nullable().parse(hash)),
  );
  handle('copyFile', async (from, to) => {
    await files.copy(text.parse(from), text.parse(to));
    return null;
  });
  handle('removeFile', async (file) => {
    await shell.trashItem(files.resolve(text.parse(file)));
    return null;
  });
  handle('readTypes', () => collectTypes(files));
  handle('openEditor', async (editor, file) => {
    const { scheme, name } = EDITORS[z.enum(['vscode', 'cursor']).parse(editor)];
    if (app.getApplicationNameForProtocol(`${scheme}://`) === '') {
      throw new Problem(`${name} is not installed on this computer.`);
    }
    const open = (target: string) =>
      shell.openExternal(
        `${scheme}://file/${target.split(path.sep).filter(Boolean).map(encodeURIComponent).join('/')}`,
      );
    await open(files.folder);
    if (file !== null) await open(files.resolve(text.parse(file)));
    return null;
  });
  handle('setUnsaved', (count) => {
    unsaved = z.int().min(0).parse(count);
    return null;
  });
  handle('showBuild', (wanted) => {
    shell.showItemInFolder(path.join(getVersionFolder(folder, version.parse(wanted)), 'build'));
    return null;
  });

  handle('removeVersion', async (wanted) => {
    if (tasks.last?.status === 'running') {
      throw new Problem('Something runs here. Wait for it, or cancel it.');
    }
    await shell.trashItem(getVersionFolder(folder, version.parse(wanted)));
    return null;
  });

  handle('readTask', () => tasks.last);
  handle('startTask', async (value) => {
    const request = requestSchema.parse(value);
    if (request.kind.startsWith('upload') && !(await mayUpload())) {
      throw new Problem('Nothing was uploaded, because the folder of the game is not trusted.');
    }
    tasks.start(request);
    return null;
  });
  handle('cancelTask', () => {
    tasks.cancel();
    return null;
  });

  handle('readAgent', () => agent.state);
  handle('sendToAgent', (words) => {
    agent.send(text.parse(words));
    return null;
  });
  handle('stopAgent', () => {
    agent.stop();
    return null;
  });
  handle('answerAgent', (isAllowed, always) => {
    agent.answer(isAllowed === true, always === true);
    return null;
  });
  handle('acceptChanges', async () => {
    await agent.accept();
    return null;
  });
  handle('discardChanges', async () => {
    await agent.discard();
    return null;
  });
  handle('undoChanges', async (id) => {
    await agent.undo(z.int().parse(id));
    return null;
  });
  handle('resetAgent', async () => {
    await agent.reset();
    return null;
  });

  return {
    get unsaved() {
      return unsaved;
    },
    stop: async () => {
      tasks.cancel();
      await agent.reset();
    },
  };
}
