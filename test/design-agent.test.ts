import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { SettingsStore } from '@boardgame-studio/studio-project';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { Conversations } from '../src/main/agent/conversations.js';
import { DesignAgent } from '../src/main/agent/design-agent.js';
import { DESIGN } from '../src/main/agent/guide.js';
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
  summary: 'A match ends earlier.',
});

async function startAgent(
  answers: readonly Answer[],
  run: Run = () => Promise.reject(new Error()),
  isLow = false,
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
  const home = createFolder();
  const { url, requests } = await startFakeAnthropic(answers);
  const create = () =>
    new DesignAgent(
      folder,
      new SettingsStore(createFolder(), {}),
      () =>
        Promise.resolve({
          client: new Anthropic({ apiKey: 'test', baseURL: url, maxRetries: 0 }),
          isLow: () => Promise.resolve(isLow),
        }),
      run,
      () => undefined,
      new Conversations(home, folder),
    );
  const agent = create();
  onTestFinished(() => agent.reset());
  const waitFor = (status: string) =>
    vi.waitFor(() => {
      expect(agent.state.status).toBe(status);
    }, 5000);
  return {
    folder,
    home,
    agent,
    /** The game opens again, after `agent.close()`. */
    openAgain: () => {
      const next = create();
      onTestFinished(() => next.reset());
      return next;
    },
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

describe('AIDA', () => {
  it('changes a copy, and the game only when the designer accepts', async () => {
    const { agent, send, readRules } = await startAgent([edit, say('A match is shorter now.')]);
    await send('Make it shorter');
    expect(agent.state.items).toEqual([
      { kind: 'you', text: 'Make it shorter' },
      { kind: 'step', text: 'Changed core/rules.ts', failed: false },
      { kind: 'agent', text: 'A match is shorter now.' },
    ]);
    expect(agent.state.changes).toMatchObject([
      { path: 'core/rules.ts', added: 1, removed: 1, summary: 'A match ends earlier.' },
    ]);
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

  it('goes on with a conversation when the game opens again', async () => {
    const { agent, send, openAgain, requests, readRules, folder } = await startAgent([
      edit,
      say('Shorter.'),
      say('Hello again.'),
    ]);
    await send('Make it shorter');
    const { items, conversation } = agent.state;
    await agent.close();
    expect(existsSync(path.join(folder, '.bgs/conversations'))).toBe(false);

    const next = openAgain();
    expect(next.state).toMatchObject({ items, conversation });
    await vi.waitFor(() => {
      expect(next.state.changes).toMatchObject([
        { path: 'core/rules.ts', summary: 'A match ends earlier.' },
      ]);
    }, 5000);
    next.send('Is it good?');
    await vi.waitFor(() => {
      expect(next.state.items.at(-1)).toEqual({ kind: 'agent', text: 'Hello again.' });
      expect(next.state.status).toBe('idle');
    }, 5000);
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain('Make it shorter');
    expect(JSON.stringify(requests.at(-1)?.messages.at(-1))).toContain('may have changed');
    await next.accept();
    expect(readRules()).toContain('target = 50');
    await next.close();
    const last = openAgain();
    await last.undo(0);
    expect(readRules()).toBe(RULES);
  });

  it('leaves out an open change of a file that is another one now', async () => {
    const { agent, send, openAgain, folder, readRules } = await startAgent([edit, say('Done.')]);
    await send('Make it shorter');
    await agent.close();
    writeFileSync(path.join(folder, 'core/rules.ts'), 'mine');
    const next = openAgain();
    await vi.waitFor(() => {
      expect(next.state.items.at(-1)).toMatchObject({ kind: 'note', failed: true });
    }, 5000);
    expect(next.state.changes).toEqual([]);
    expect(readRules()).toBe('mine');
  });

  it('keeps earlier conversations, and changes between them', async () => {
    const { agent, send, home, folder } = await startAgent([edit, say('Shorter.'), say('Longer.')]);
    await send('Make it shorter');
    const first = agent.state.conversation ?? '';
    await agent.reset();
    expect(agent.state).toMatchObject({ conversation: null, items: [], changes: [] });
    await send('Make it longer');
    const second = agent.state.conversation ?? '';
    await agent.open(first);
    expect(agent.state.items[0]).toEqual({ kind: 'you', text: 'Make it shorter' });
    await vi.waitFor(() => {
      expect(agent.state.changes).toHaveLength(1);
    }, 5000);
    await expect(agent.removeConversation(first)).rejects.toThrow('Start a new conversation');
    await agent.close();
    expect(agent.listConversations().map(({ title }) => title)).toEqual([
      'Make it shorter',
      'Make it longer',
    ]);
    await agent.removeConversation(second);
    expect(agent.listConversations().map(({ id }) => id)).toEqual([first]);
    // Another game has its own, and an `id` is no path.
    expect(new Conversations(home, `${folder}-2`).list()).toEqual([]);
    expect(() => new Conversations(home, folder).read('../../keys')).toThrow('not there');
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

  it('finishes when little is left of the AI of the plan', async () => {
    const { send, requests } = await startAgent([edit, edit, say('Done.')], undefined, true);
    await send('Make it shorter');
    const told = requests.map(
      ({ messages }) => JSON.stringify(messages).split('Finish now').length - 1,
    );
    // Once, and it stays in the conversation.
    expect(told).toEqual([0, 1, 1]);
  });

  it('says when there is no key', async () => {
    const folder = createFolder();
    const agent = new DesignAgent(
      folder,
      new SettingsStore(createFolder(), {}),
      () =>
        Promise.resolve({
          client: new Anthropic({ apiKey: null, authToken: null, credentials: null }),
          isLow: () => Promise.resolve(false),
        }),
      () => Promise.reject(new Error()),
      () => undefined,
      new Conversations(createFolder(), folder),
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
        use('write_file', { path: 'texts/new.md', content: 'new', summary: 'A text' }),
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

  it('leads from an idea to a table, and goes on after the app closed', async () => {
    const design = use('write_file', { path: DESIGN, content: '# Harbor\n', summary: 'The rules' });
    const question = {
      kind: 'one',
      question: 'How many players?',
      choices: [
        { label: 'Two', detail: 'A duel' },
        { label: 'Four', detail: 'A party' },
      ],
    };
    const run = vi.fn<Run>(() => Promise.resolve({ code: 0, log: '' }));
    const { agent, send, waitFor, requests, folder } = await startAgent(
      [
        use('ask_designer', { questions: [question] }),
        design,
        say('There it is.'),
        edit,
        say('The rules are there.'),
      ],
      run,
    );
    await agent.setStep('design');
    expect(() => {
      agent.startStep();
    }).toThrow('no step');
    agent.send('Ships', [
      { name: 'rules.pdf', data: Buffer.from('%PDF-1.7 test') },
      { name: 'more.txt', data: Buffer.from('Cards too') },
    ]);
    await waitFor('asking');
    expect(agent.state.questions).toEqual([question]);
    agent.answerQuestions(['Three, sometimes four']);
    await waitFor('idle');
    const [first] = requests[0]?.messages ?? [];
    expect(first?.content).toMatchObject([
      { type: 'document', title: 'rules.pdf', source: { media_type: 'application/pdf' } },
      { type: 'document', title: 'more.txt', source: { type: 'text', data: 'Cards too' } },
      { type: 'text', text: expect.stringMatching(/Write no code[^]*Ships$/) as string },
    ]);
    expect(lastResult(requests[1] ?? { messages: [] })).toContain('Three, sometimes four');
    expect(agent.state.guide).toEqual({ step: 'design', isStarted: true, design: '# Harbor\n' });

    await agent.writeDesign('# My Harbor\n');
    await agent.accept();
    expect(readFileSync(path.join(folder, DESIGN), 'utf8')).toBe('# My Harbor\n');
    expect(agent.state.guide).toMatchObject({ step: 'rules', isStarted: false });

    // Nothing is left of the conversation, but the step is.
    await agent.reset();
    expect(agent.state.guide).toMatchObject({ step: 'rules', isStarted: false });
    agent.startStep();
    await waitFor('idle');
    expect(JSON.stringify(requests.at(-1)?.messages)).toContain('approved the design');
    await agent.accept();
    expect(agent.state.guide).toMatchObject({ step: 'table' });
    await agent.undo(0);
    expect(agent.state.guide).toMatchObject({ step: 'rules', isStarted: true });
    await agent.setStep(null);
    expect(agent.state.guide).toBeNull();
    await expect(send('')).rejects.toThrow('Write what');
  });

  it('takes no other files, and forgets a document that the model cannot read', async () => {
    const { agent, send } = await startAgent([]);
    await agent.setStep('design');
    expect(() => {
      agent.send('Look', [{ name: 'a.png', data: Uint8Array.of(137, 80, 0, 255) }]);
    }).toThrow('a.png is neither');
    expect(agent.state.items).toEqual([]);
    // The API refuses the message.
    await send('Look');
    expect(agent.state.items.at(-1)).toMatchObject({ kind: 'note', failed: true });
    expect(agent.state.guide).toMatchObject({ isStarted: false });
  });

  it('adds a package only after a yes for this one', async () => {
    const add = (name: string, version?: string) =>
      use('add_package', { name, version, folder: 'core', reason: 'It has the cards.' });
    const { agent, waitFor, folder, requests } = await startAgent([
      use('run_checks', {}),
      add('left-pad'),
      add('@boardgame-studio/plugin-playing-cards'),
      add('left-pad', '1.3.0'),
      say('Done.'),
    ]);
    writeFileSync(path.join(folder, 'package.json'), '{}');
    writeFileSync(path.join(folder, 'core/package.json'), '{"name":"rules"}');
    agent.send('Cards, please');
    await waitFor('asking');
    // This is about programs, and not about packages.
    agent.answer(true, true);
    await vi.waitFor(() => {
      expect(agent.state.question?.title).toContain('plugin-playing-cards');
    }, 5000);
    agent.answer(true, false);
    await vi.waitFor(() => {
      expect(agent.state.question?.title).toContain('left-pad');
    }, 5000);
    agent.answer(false, false);
    await waitFor('idle');
    expect(lastResult(requests[2] ?? { messages: [] })).toContain('Give a version');
    await agent.accept();
    expect(JSON.parse(readFileSync(path.join(folder, 'core/package.json'), 'utf8'))).toEqual({
      name: 'rules',
      dependencies: { '@boardgame-studio/plugin-playing-cards': '^1.0.0' },
    });
    expect(agent.state.needsPackages).toBe(true);
  });

  it('checks the types too, and reads the guides of the game', async () => {
    const run = vi.fn<Run>(({ args }) =>
      Promise.resolve({ code: args.includes('--noEmit') ? 2 : 0, log: 'error TS2322' }),
    );
    const { agent, waitFor, folder, requests } = await startAgent(
      [
        use('read_guide', { guide: 'rules' }),
        use('read_guide', { guide: 'clients' }),
        use('read_guide', { guide: 'bots' }),
        use('read_guide', { guide: 'testing' }),
        edit,
        use('run_checks', {}),
        say('Done.'),
      ],
      run,
    );
    const guides = path.join(folder, 'node_modules/@boardgame-studio/studio-cli/guides');
    mkdirSync(guides);
    writeFileSync(path.join(guides, 'GAME_SDK.md'), 'How to write rules');
    writeFileSync(path.join(guides, 'BOTS.md'), 'How to write bots');
    const typescript = path.join(folder, 'node_modules/typescript');
    mkdirSync(typescript);
    writeFileSync(
      path.join(typescript, 'package.json'),
      JSON.stringify({ version: '6.0.0', bin: { tsc: './tsc.js' } }),
    );
    writeFileSync(path.join(folder, 'package.json'), '{"scripts":{"typecheck":"tsc && rm x"}}');
    writeFileSync(path.join(folder, 'core/package.json'), '{"scripts":{"typecheck":"tsc -b"}}');
    agent.send('Check it');
    await waitFor('asking');
    agent.answer(true, false);
    await waitFor('idle');
    expect(lastResult(requests[1] ?? { messages: [] })).toContain('How to write rules');
    expect(lastResult(requests[2] ?? { messages: [] })).toContain('older than the guides');
    expect(lastResult(requests[3] ?? { messages: [] })).toContain('How to write bots');
    // An older core has it in the guide about rules.
    expect(lastResult(requests[4] ?? { messages: [] })).toContain('How to write rules');
    expect(run).toHaveBeenCalledTimes(2);
    expect(lastResult(requests[6] ?? { messages: [] })).toContain('The types of core failed');
    expect(agent.state.checks).toBe('failed');
  });

  it('gets to know what a message refers to', async () => {
    const report = {
      botNames: ['Hard'],
      matches: [
        { index: 0, failure: null },
        { index: 1, failure: null, turns: 42 },
      ],
    };
    const { agent, waitFor, folder, requests } = await startAgent([
      use('read_simulation', { version: '0.3.0', name: 'first run', match: 2 }),
      use('read_match', { kind: 'playtest', version: '0.3.0', name: 'monday', from_move: 2 }),
      use('read_match', { kind: 'save', version: '0.3.0', name: '../../../secret' }),
      say('I looked at them.'),
    ]);
    const write = (kind: string, name: string, content: object) => {
      const place = path.join(folder, '.bgs/0.3.0', kind);
      mkdirSync(place, { recursive: true });
      writeFileSync(path.join(place, `${name}.json`), JSON.stringify(content));
    };
    write('simulations', 'first run', report);
    write('playtests', 'monday', {
      seats: [{ name: 'Ana', bot: null }],
      seed: 'hidden',
      history: [
        { revision: 1, command: 'one' },
        { revision: 2, command: 'two' },
      ],
    });
    for (const [words, problem] of [
      ['@file:core/none.ts', 'There is no file core/none.ts.'],
      ['@sim:0.3.0/none', 'There is no simulation'],
      ['@playtest:"0.3.0/first run"', 'There is no playtest'],
      ['@build:0.4.0', 'There is no build'],
    ] as const) {
      expect(() => {
        agent.send(words);
      }).toThrow(problem);
    }
    agent.send(
      'See @file:core/rules.ts#2, @sim:"0.3.0/first run"#2 and @playtest:0.3.0/monday#1. @build:0.3.0 @file:core/',
    );
    await waitFor('idle');
    const [message] = requests[0]?.messages ?? [];
    const [, references] = message?.content as readonly { readonly text: string }[];
    expect(references?.text).toContain('The file core/rules.ts, line 2.');
    expect(references?.text).toContain('{"version":"0.3.0","name":"first run"}, and there match 2');
    expect(references?.text).toContain('looks at after move 1');
    expect(references?.text).toContain('The folder core/');
    expect(lastResult(requests[1] ?? { messages: [] })).toContain('42');
    const match = lastResult(requests[2] ?? { messages: [] });
    expect(match).toContain('two');
    expect(match).not.toContain('one');
    expect(match).not.toContain('hidden');
    expect(lastResult(requests[3] ?? { messages: [] })).toMatch(/is_error|name/);
  });
});
