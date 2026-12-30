import { SettingsStore } from '@boardgame-studio/studio-project';
import { expect, it, vi } from 'vitest';
import { explain } from '../src/main/agent/connection.js';
import type { Encryption } from '../src/main/keys.js';
import { PlanAi } from '../src/main/platform/plan-ai.js';
import { SignIn } from '../src/main/platform/sign-in.js';
import { startFakeAnthropic } from './fake-anthropic.js';
import { startFakeSignIn } from './fake-sign-in.js';
import { createFolder } from './folder.js';

const nothing: Encryption = {
  isAvailable: () => Promise.resolve(false),
  encrypt: () => Promise.reject(new Error()),
  decrypt: () => Promise.reject(new Error()),
};

async function create() {
  const platform = await startFakeSignIn();
  const settings = new SettingsStore(createFolder(), { BGS_PLATFORM_URL: platform.url });
  const signIn = new SignIn(createFolder(), settings, nothing, async (address) => {
    await platform.allow(address);
  });
  await signIn.start();
  const model = await startFakeAnthropic([
    [{ type: 'text', text: 'One.' }],
    [{ type: 'text', text: 'Two.' }],
  ]);
  platform.ai.model = model.url;
  const planAi = new PlanAi(settings, signIn);
  const ask = async () => {
    const { content } = await planAi
      .connect()
      .client.beta.messages.stream({
        model: 'claude-sonnet-5-6',
        max_tokens: 100,
        messages: [{ role: 'user', content: 'Hello' }],
      })
      .finalMessage();
    return content[0]?.type === 'text' ? content[0].text : null;
  };
  return { platform, signIn, planAi, ask, model };
}

it('sends the sign-in to the platform, and no key of this computer', async () => {
  const { platform, ask } = await create();
  vi.stubEnv('ANTHROPIC_API_KEY', 'very-secret');
  const sent = vi.spyOn(globalThis, 'fetch');
  expect(await ask()).toBe('One.');
  // The picture of the account is asked for at the same time, and can come later.
  expect(platform.calls).toContainEqual(expect.stringMatching(/^\/api\/ai\/v1\/messages/));
  const [, options] = sent.mock.calls.find(([, given]) => given?.method === 'POST') ?? [];
  const headers = new Headers(options?.headers);
  expect(platform.access).toContain(headers.get('authorization')?.replace('Bearer ', ''));
  expect(JSON.stringify([...headers])).not.toContain('very-secret');
  vi.unstubAllEnvs();
  sent.mockRestore();
});

it('gets another token when the platform refuses the one it has', async () => {
  const { platform, ask, model } = await create();
  // The designer signed out on another computer.
  platform.access.clear();
  expect(await ask()).toBe('One.');
  expect(model.requests).toHaveLength(1);
  platform.access.clear();
  platform.refresh.clear();
  const error: unknown = await ask().catch((reason: unknown) => reason);
  expect(explain(error)).toContain('Sign in again');
});

it('says what the platform says when the AI is used up, and what is left', async () => {
  const { platform, planAi, ask } = await create();
  expect(await planAi.readBalance()).toEqual(platform.ai.balance);
  expect(await planAi.connect().isLow()).toBe(false);
  platform.ai.balance = { ...platform.ai.balance, leftDollars: 0, canStart: false };
  expect(await planAi.connect().isLow()).toBe(true);
  const error: unknown = await ask().catch((reason: unknown) => reason);
  expect(explain(error)).toMatch(/^It is used up\. What AIDA changed/);
});

it('ends the access at the platform with a sign-out', async () => {
  const { platform, signIn } = await create();
  await signIn.signOut();
  expect(platform.calls).toContain('/api/ai/sign-out');
  expect(platform.access.size).toBe(0);
  expect(platform.refresh.size).toBe(0);
});
