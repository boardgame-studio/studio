import path from 'node:path';
import { app, shell, type WebContents } from 'electron';
import { z } from '@boardgame-studio/sdk';
import { getVersionFolder, Problem, type SettingsStore } from '@boardgame-studio/studio-project';
import {
  GUIDE_STEPS,
  MOST_FILES,
  LONGEST_TITLE,
  MOST_MATCHES,
  MOST_THREADS,
  type AgentFile,
  type TaskRequest,
  type WorkBridge,
} from '../shared/work.js';
import { hasAi } from '../shared/account.js';
import { Conversations } from './agent/conversations.js';
import { DesignAgent } from './agent/design-agent.js';
import { connectWithKey } from './agent/connection.js';
import { createRunInCopy } from './agent/run-in-copy.js';
import { CLAUDE_CODE, copyGame, isInGit, toClaudeLink } from './claude-code.js';
import { GamesPlace } from './create-game.js';
import type { Keys } from './keys.js';
import { GameFiles } from './game-files.js';
import { collectTypes } from './game-types.js';
import { createReadUploads } from './platform/read-uploads.js';
import type { Account } from './platform/account.js';
import { readReports } from './platform/read-reports.js';
import { PlanAi } from './platform/plan-ai.js';
import { answer } from './reply.js';
import { Tasks } from './tasks.js';
import { createUpload } from './upload.js';

const text = z.string();
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const requestSchema: z.ZodType<TaskRequest> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('build'), change: z.enum(['patch', 'minor', 'major', 'keep']) }),
  z.object({ kind: z.literal('test') }),
  z.object({
    kind: z.literal('simulate'),
    build: version.nullable(),
    title: z.string().trim().min(1).max(LONGEST_TITLE).nullable(),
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

const filesSchema: z.ZodType<readonly AgentFile[]> = z
  .array(z.object({ name: z.string().max(300), data: z.instanceof(Uint8Array) }))
  .max(MOST_FILES, `Add ${MOST_FILES} files at most.`);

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

/** Answers the pages Code, Builds, Simulation Lab and AIDA of a game. */
export function answerWork(
  contents: WebContents,
  folder: string,
  settings: SettingsStore,
  keys: Keys,
  account: Account,
): Work {
  const files = new GameFiles(folder);
  const send = (name: 'onTask' | 'onAgent', value: unknown) => {
    if (!contents.isDestroyed()) contents.send(`work:${name}`, value);
  };
  const tasks = new Tasks(
    folder,
    (task) => {
      send('onTask', task);
    },
    createUpload(folder, settings, keys, account.signIn),
  );
  const planAi = new PlanAi(settings, account.signIn);
  const agent = new DesignAgent(
    folder,
    settings,
    async () =>
      account.describe().aiSource === 'plan'
        ? planAi.connect()
        : connectWithKey(await keys.read('anthropic')),
    createRunInCopy(folder),
    (state) => {
      send('onAgent', state);
    },
    new Conversations(app.getPath('userData'), folder),
  );
  /** Throws a `Problem` when the agent may not begin with something. */
  const checkStart = async () => {
    account.checkAi();
    const { aiSource } = account.describe();
    if (aiSource === null) throw new Problem('Choose first which AI AIDA uses.');
    if (aiSource === 'own' || (await planAi.readBalance()).canStart) return;
    throw new Problem(
      'The AI of your plan is used up for this month. You can use your own key in the settings.',
    );
  };
  // What it has done stays, for when the designer has AI again.
  const stopListening = account.listen((info) => {
    if (!hasAi(info)) agent.stop();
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

  handle('readUploads', createReadUploads(folder, settings, account.signIn));
  handle('readReports', (chosen) => readReports(folder, settings, account.signIn, chosen));
  handle('readTask', () => tasks.last);
  handle('startTask', (value) => {
    tasks.start(requestSchema.parse(value));
    return null;
  });
  handle('cancelTask', () => {
    tasks.cancel();
    return null;
  });

  handle('readAgent', () => agent.state);
  handle('sendToAgent', async (words, attached) => {
    await checkStart();
    agent.send(text.parse(words), filesSchema.parse(attached));
    return null;
  });
  handle('startGuideStep', async () => {
    await checkStart();
    agent.startStep();
    return null;
  });
  handle('setGuideStep', async (step) => {
    await agent.setStep(z.enum(GUIDE_STEPS).nullable().parse(step));
    return null;
  });
  handle('writeDesign', async (content) => {
    await agent.writeDesign(text.parse(content));
    return null;
  });
  handle('answerQuestions', (answers) => {
    agent.answerQuestions(z.array(text).parse(answers));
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
  handle('listConversations', () => agent.listConversations());
  handle('openConversation', async (id) => {
    await agent.open(text.parse(id));
    return null;
  });
  handle('removeConversation', async (id) => {
    await agent.removeConversation(text.parse(id));
    return null;
  });

  const hasClaudeCode = () => app.getApplicationNameForProtocol(CLAUDE_CODE) !== '';
  let lastCopy: string | null = null;
  handle('readClaudeCode', () => ({ isInstalled: hasClaudeCode(), isInGit: isInGit(folder) }));
  handle('openClaudeCode', async (request, withCopy) => {
    account.checkAi();
    if (!hasClaudeCode()) throw new Problem('Claude Code is not set up on this computer.');
    const { status, changes } = agent.state;
    // The designer would have two versions of the same files.
    if (status !== 'idle' || changes.length > 0) {
      throw new Problem('Wait for AIDA, and accept or discard its changes first.');
    }
    const link = toClaudeLink(files.folder, text.parse(request));
    const copy =
      withCopy === true
        ? await copyGame(files.folder, new GamesPlace(app.getPath('userData')).folder)
        : null;
    lastCopy = copy ?? lastCopy;
    await shell.openExternal(link);
    return copy;
  });
  handle('showGameCopy', () => {
    if (lastCopy !== null) shell.showItemInFolder(lastCopy);
    return null;
  });

  return {
    get unsaved() {
      return unsaved;
    },
    stop: async () => {
      stopListening();
      tasks.cancel();
      await agent.close();
    },
  };
}
