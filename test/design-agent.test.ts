import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { SettingsStore } from '@boardgame-studio/studio-project';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { DesignAgent } from '../src/main/agent/design-agent.js';
import type { Run } from '../src/main/agent/tools.js';
import { startFakeAnthropic, type Answer } from './fake-anthropic.js';
import { createFolder } from './folder.js';

const RULES = 'export const cards = 5;\nexport const target = 100;\n';

const use = (name: string, input: unknown): Answer => [{ type: 'tool_use', name, input }];
const say = (text: string): Answer => [{ type: 'text', text }];
const edit = use('edit_file', {
  path: 'core/rules.ts',
  old_text: 'target = 100',
  new_text: 'target = 50',
});

async function startAgent(
  answers: readonly Answer[],
  run: Run = () => Promise.reject(new Error()),
) {
  const folder = createFolder();
  mkdirSync(path.join(folder, 'core'));
  mkdirSync(path.join(folder, 'node_modules/@boardgame-studio/studio-cli'), { recursive: true });
  writeFileSync(
    path.join(folder, 'node_modules/@boardgame-studio/studio-cli/package.json'),
    JSON.stringify({ version: '1.0.0', bin: { bgs: './main.js' } }),
  );
  writeFileSync(path.join(folder, 'core/rules.ts'), RULES);
  writeFileSync(path.join(folder, '.env'), 'KEY=very-secret');
  const { url, requests } = await startFakeAnthropic(answers);
  const agent = new DesignAgent(
    folder,
    new SettingsStore(createFolder(), {}),
    () => Promise.resolve(null),
    run,
    () => undefined,
    () => new Anthropic({ apiKey: 'test', baseURL: url, maxRetries: 0 }),
  );
  onTestFinished(() => agent.reset());
  const waitFor = (status: string) =>
    vi.waitFor(() => {
      expect(agent.state.status).toBe(status);
    }, 5000);
  return {
    folder,
    agent,
    requests,
    waitFor,
    readRules: () => readFileSync(path.join(folder, 'core/rules.ts'), 'utf8'),
    send: async (text: string) => {
      agent.send(text);
      await waitFor('idle');
    },
  };
}

/** What the model got back from its last tool. */
const lastResult = (request: { readonly messages: readonly { readonly content: unknown }[] }) =>
  JSON.stringify(request.messages.at(-1)?.content);

describe('the design agent', () => {
  it('changes a copy, and the game only when the designer accepts', async () => {
    const { agent, send, readRules } = await startAgent([edit, say('A match is shorter now.')]);
    await send('Make it shorter');
    expect(agent.state.items).toEqual([
      { kind: 'you', text: 'Make it shorter' },
      { kind: 'step', text: 'Changed core/rules.ts', failed: false },
      { kind: 'agent', text: 'A match is shorter now.' },
    ]);
    expect(agent.state.changes).toMatchObject([{ path: 'core/rules.ts', added: 1, removed: 1 }]);
    expect(readRules()).toBe(RULES);

    await agent.accept();
    expect(readRules()).toContain('target = 50');
    expect(agent.state.changes).toEqual([]);
    await agent.undo(0);
    expect(readRules()).toBe(RULES);
    expect(agent.state.items.at(-1)).toMatchObject({ kind: 'accepted', isUndone: true });
  });

  it('does not overwrite what the designer changed in the meantime', async () => {
    const { agent, send, folder, readRules } = await startAgent([edit, say('Done.')]);
    await send('Make it shorter');
    writeFileSync(path.join(folder, 'core/rules.ts'), 'mine');
    await expect(agent.accept()).rejects.toThrow('has changed in your game');
    expect(readRules()).toBe('mine');
    await agent.discard();
    expect(agent.state.changes).toEqual([]);
    expect(readRules()).toBe('mine');
  });

  it('sees no secrets, and nothing outside of the copy', async () => {
    const { send, requests, folder } = await startAgent([
      use('list_files', {}),
      use('read_file', { path: '.env' }),
      use('read_file', { path: '../../etc/hosts' }),
      use('write_file', { path: '../out.ts', content: 'x' }),
      use('search_files', { text: 'very-secret' }),
      say('Nothing.'),
    ]);
    await send('Look around');
    expect(requests).toHaveLength(6);
    expect(JSON.stringify(requests)).not.toContain('KEY=');
    const results = requests.slice(1).map(lastResult);
    expect(results[0]).toContain('core/rules.ts');
    expect(results[0]).not.toContain('.env');
    for (const result of results.slice(1, 4)) expect(result).toContain('"is_error":true');
    expect(results[4]).toContain('Nothing has this text.');
    expect(existsSync(path.join(folder, '../out.ts'))).toBe(false);
  });

  it('runs what it wrote only when the designer allows it', async () => {
    const run = vi.fn<Run>(() => Promise.resolve({ code: 0, log: 'Built' }));
    const check = use('run_checks', {});
    const { agent, waitFor, requests, folder } = await startAgent(
      [check, say('Not checked.'), check, check, say('Checked.')],
      run,
    );
    agent.send('Check it');
    await waitFor('asking');
    expect(agent.state.question?.title).toBe('Build and test the changes?');
    agent.answer(false, true);
    await waitFor('idle');
    expect(run).not.toHaveBeenCalled();
    expect(requests.map(lastResult)[1]).toContain('does not want this');

    agent.send('Now you may');
    await waitFor('asking');
    agent.answer(true, true);
    await waitFor('idle');
    // The second time without a question, and never in the folder of the game.
    expect(run).toHaveBeenCalledTimes(2);
    for (const [program] of run.mock.calls) {
      expect(program.cwd.startsWith(folder)).toBe(false);
      expect(program.folder.startsWith(folder)).toBe(false);
    }
  });

  it('stops, and starts a new conversation without a word of the old one', async () => {
    const { agent, send, waitFor, requests } = await startAgent([null, null, say('Hello.')]);
    agent.send('First');
    await vi.waitFor(() => {
      expect(requests).toHaveLength(1);
    });
    agent.stop();
    await waitFor('idle');
    expect(agent.state.items.at(-1)).toMatchObject({ kind: 'note', text: 'You stopped it.' });
    agent.send('Second');
    await vi.waitFor(() => {
      expect(requests).toHaveLength(2);
    });
    await agent.reset();
    expect(agent.state).toMatchObject({ status: 'idle', items: [], changes: [] });
    await send('Third');
    expect(requests.at(-1)?.messages).toHaveLength(1);
  });

  it('says that an answer broke off, and goes on', async () => {
    const { agent, send } = await startAgent([edit, 'cut', say('Done.')]);
    await send('Make it shorter');
    const { text } = agent.state.items.at(-1) as { text: string };
    expect(text).toContain('broke off');
    expect(text).not.toContain('key');
    expect(agent.state.changes).toHaveLength(1);
    await send('go on');
    expect(agent.state.items.at(-1)).toMatchObject({ kind: 'agent', text: 'Done.' });
  });

  it('says when there is no key', async () => {
    const folder = createFolder();
    const agent = new DesignAgent(
      folder,
      new SettingsStore(createFolder(), {}),
      () => Promise.resolve(null),
      () => Promise.reject(new Error()),
      () => undefined,
      () => new Anthropic({ apiKey: null, authToken: null, credentials: null }),
    );
    onTestFinished(() => agent.reset());
    agent.send('Hello');
    await vi.waitFor(() => {
      expect(agent.state.status).toBe('idle');
    }, 5000);
    const { text } = agent.state.items.at(-1) as { text: string };
    expect(text).toContain('no key');
  });

  // An administrator can write everywhere, and Windows has no such permissions.
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'changes all files of the game or none',
    async () => {
      const { agent, send, folder, readRules } = await startAgent([
        edit,
        use('write_file', { path: 'texts/new.md', content: 'new' }),
        say('Done.'),
      ]);
      const texts = path.join(folder, 'texts');
      mkdirSync(texts);
      chmodSync(texts, 0o500);
      onTestFinished(() => {
        chmodSync(texts, 0o700);
      });
      await send('Make it shorter');
      expect(agent.state.changes).toHaveLength(2);
      await expect(agent.accept()).rejects.toThrow('Your game stays as it was');
      expect(readRules()).toBe(RULES);
      expect(agent.state.changes).toHaveLength(2);

      chmodSync(texts, 0o700);
      await agent.accept();
      expect(readRules()).toContain('target = 50');
      expect(agent.state.changes).toEqual([]);
    },
  );

  it('explains a refusal, and forgets the message', async () => {
    const { agent, send, requests } = await startAgent(['refusal', say('Hello.')]);
    await send('Something odd');
    expect(agent.state.items.at(-1)).toMatchObject({ kind: 'note', failed: true });
    await send('Hello');
    expect(JSON.stringify(requests.at(-1))).not.toContain('Something odd');
  });
});
