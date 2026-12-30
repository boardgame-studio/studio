import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '@boardgame-studio/studio-project';
import type { Encryption } from '../src/main/keys.js';
import { Account } from '../src/main/platform/account.js';
import { createReadUploads } from '../src/main/platform/read-uploads.js';
import { SignIn } from '../src/main/platform/sign-in.js';
import { hasAi } from '../src/shared/account.js';
import { PLANS, startFakeSignIn } from './fake-sign-in.js';
import { createFolder } from './folder.js';

/** Turns the text around, so that a test sees that nothing is stored as it is. */
const turn = (text: string) => Buffer.from(text).reverse().toString();
const works: Encryption = {
  isAvailable: () => Promise.resolve(true),
  encrypt: (text) => Promise.resolve(Buffer.from(turn(text))),
  decrypt: (bytes) => Promise.resolve(turn(bytes.toString())),
};

async function create({ lifetime = 86_400, encryption = {} } = {}) {
  const platform = await startFakeSignIn({ lifetime });
  const home = createFolder();
  const settings = new SettingsStore(createFolder(), { BGS_PLATFORM_URL: platform.url });
  const open = vi.fn(async (address: string) => {
    await platform.allow(address);
  });
  const make = () => new SignIn(home, settings, { ...works, ...encryption }, open);
  return { platform, home, settings, open, make, file: path.join(home, 'sign-in.json') };
}

describe('the sign-in', () => {
  it('goes through the browser, and is there after a restart', async () => {
    const { platform, open, make, file } = await create();
    const signIn = make();
    expect(await signIn.token()).toBeNull();
    const account = {
      platform: platform.url,
      isSignedIn: true,
      username: 'ana',
      plan: PLANS.hobby,
      picture: null,
    };
    expect(await signIn.start()).toEqual(account);
    // The picture comes after the sign-in, which does not wait for it.
    const picture = expect.stringMatching(/^data:image\/png;base64,/) as string;
    await vi.waitFor(() => {
      expect(signIn.describe()).toEqual({ ...account, picture });
    });
    const token = await signIn.token();
    expect(platform.access).toContain(token);

    const query = new URL(open.mock.calls[0]?.[0] ?? '').searchParams;
    expect(query.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    expect(query.get('code_challenge_method')).toBe('S256');
    await expect(fetch(query.get('redirect_uri') ?? '')).rejects.toThrow();

    const saved = readFileSync(file, 'utf8');
    for (const secret of [...platform.access, ...platform.refresh]) {
      expect(saved).not.toContain(secret);
    }
    const again = make();
    expect(again.describe()).toEqual({ ...account, picture });
    expect(await again.token()).toBe(token);
  });

  it('takes no answer of another program', async () => {
    const { platform, open, make } = await create();
    const seen: number[] = [];
    open.mockImplementation(async (address) => {
      const forge = (state: string | null) =>
        platform.allow(address, (back) => {
          if (state === null) back.searchParams.delete('state');
          else back.searchParams.set('state', state);
        });
      seen.push((await forge('other')).status, (await forge(null)).status);
      seen.push((await platform.allow(address)).status);
    });
    await make().start();
    expect(seen).toEqual([404, 404, 200]);
  });

  it('ends when the designer says no, or cancels', async () => {
    const { platform, open, make, file } = await create();
    const signIn = make();
    open.mockImplementationOnce(async (address) => {
      await platform.allow(address, (back) => {
        back.searchParams.delete('code');
      });
    });
    await expect(signIn.start()).rejects.toThrow('did not allow');
    open.mockImplementationOnce(() => Promise.resolve());
    const waiting = expect(signIn.start()).rejects.toThrow('cancelled');
    await vi.waitFor(() => {
      expect(open).toHaveBeenCalledTimes(2);
    });
    signIn.cancel();
    await waiting;
    expect(signIn.describe().isSignedIn).toBe(false);
    expect(existsSync(file)).toBe(false);
  });

  it('renews a token once, also for two uploads together', async () => {
    const { platform, make } = await create({ lifetime: 60 });
    const signIn = make();
    await signIn.start();
    const [one, two] = await Promise.all([signIn.token(), signIn.token()]);
    expect(one).toBe(two);
    expect(platform.calls.filter((call) => call === '/oauth/token')).toHaveLength(2);
    // The new refresh token is stored, as the old one does not work again.
    expect(platform.access).toContain(await make().token());
  });

  it('ends when the platform does not renew it, and stays without internet', async () => {
    const { platform, make, file } = await create({ lifetime: 60 });
    const signIn = make();
    await signIn.start();
    const reach = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    await expect(signIn.token()).rejects.toThrow('cannot be reached');
    reach.mockRestore();
    expect(signIn.describe().isSignedIn).toBe(true);
    platform.refresh.clear();
    await expect(signIn.token()).rejects.toThrow('Your sign-in has ended');
    expect(signIn.describe().isSignedIn).toBe(false);
    expect(existsSync(file)).toBe(false);
  });

  it('signs out here and at the platform', async () => {
    const { platform, make, file } = await create();
    const signIn = make();
    await signIn.start();
    expect((await signIn.signOut()).isSignedIn).toBe(false);
    expect(platform.refresh.size).toBe(0);
    expect(existsSync(file)).toBe(false);
    expect(await signIn.token()).toBeNull();
  });

  it('stays in the memory where the system keeps no password', async () => {
    const { make, file } = await create({
      encryption: { isAvailable: () => Promise.resolve(false) },
    });
    const signIn = make();
    await signIn.start();
    expect(await signIn.token()).not.toBeNull();
    expect(existsSync(file)).toBe(false);
  });

  it('learns the username that the designer picks later', async () => {
    const { platform, make } = await create();
    platform.account.username = null;
    const signIn = make();
    expect((await signIn.start()).username).toBeNull();
    platform.account.username = 'ana';
    await signIn.refresh();
    expect(signIn.describe().username).toBe('ana');
    expect(make().describe().username).toBe('ana');
  });

  it('is only for its own platform', async () => {
    const { home, make } = await create();
    await make().start();
    const other = new SettingsStore(createFolder(), { BGS_PLATFORM_URL: 'http://127.0.0.1:9' });
    const signIn = new SignIn(home, other, works, () => Promise.resolve());
    expect(signIn.describe().isSignedIn).toBe(false);
    expect(await signIn.token()).toBeNull();
  });
});

describe('the AI of the Studio', () => {
  it('comes with the plan, which holds without internet and ends with the sign-in', async () => {
    const { platform, home, make } = await create();
    const account = new Account(home, make());
    const told = vi.fn();
    account.listen((info) => {
      told(hasAi(info));
    });
    expect(hasAi(account.describe())).toBe(false);
    expect(() => {
      account.checkAi();
    }).toThrow('needs an account');
    await account.signIn.start();
    expect(told).toHaveBeenLastCalledWith(true);
    account.checkAi();

    const reach = vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    await expect(account.signIn.refresh()).rejects.toThrow('cannot be reached');
    reach.mockRestore();
    expect(hasAi(new Account(home, make()).describe())).toBe(true);

    platform.account.plan = PLANS.free;
    await account.signIn.refresh();
    expect(told).toHaveBeenLastCalledWith(false);
    expect(new Account(home, make()).describe().plan).toEqual(PLANS.free);
    platform.account.plan = PLANS.hobby;
    await account.signIn.refresh();
    expect(told).toHaveBeenLastCalledWith(true);
    const calls = told.mock.calls.length;
    await account.signIn.refresh();
    expect(told).toHaveBeenCalledTimes(calls);
    await account.signIn.signOut();
    expect(told).toHaveBeenLastCalledWith(false);
  });

  it('asks once which AI it is, and never takes the key by itself', async () => {
    const { platform, home, make } = await create();
    const account = new Account(home, make());
    await account.signIn.start();
    expect(account.describe().aiSource).toBe('own');
    platform.account.plan = PLANS.designer;
    await account.signIn.refresh();
    expect(account.describe().aiSource).toBeNull();
    await account.chooseAi('plan');
    platform.account.plan = PLANS.hobby;
    await account.signIn.refresh();
    const again = new Account(home, make());
    expect(again.describe().aiSource).toBe('plan');
    await again.chooseAi('own');
    await again.setAi(false);
    expect(new Account(home, make()).describe()).toMatchObject({
      aiSource: 'own',
      wantsAi: false,
    });
  });

  it('stays off when the designer switched it off', async () => {
    const { home, make } = await create();
    const account = new Account(home, make());
    await account.signIn.start();
    await account.setAi(false);
    expect(() => {
      account.checkAi();
    }).toThrow('switched off');
    const again = new Account(home, make());
    expect(again.describe()).toMatchObject({ plan: PLANS.hobby, wantsAi: false });
    await again.setAi(true);
    expect(hasAi(new Account(home, make()).describe())).toBe(true);
    // A choice that cannot be read may have been a no.
    writeFileSync(path.join(home, 'ai.json'), '{');
    expect(hasAi(new Account(home, make()).describe())).toBe(false);
  });
});

it('finds what of a game is on the platform', async () => {
  const { platform, settings, make } = await create();
  const folder = createFolder();
  writeFileSync(path.join(folder, 'game.json'), JSON.stringify({ id: 'dice' }));
  const write = (file: string, value: unknown) => {
    const target = path.join(folder, '.bgs', file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  };
  const report = (contentHash: string, createdAt: string) => ({
    createdAt,
    game: { contentHash },
  });
  const first = '2026-12-29T10:00:00.000Z';
  write('0.1.0/simulations/there.json', report('a', first));
  write('0.1.0/simulations/new.json', report('a', '2026-12-29T11:00:00.000Z'));
  write('0.2.0/simulations/early.json', report('b', '2026-12-29T12:00:00.000Z'));
  write('0.2.0/simulations/damaged.json', '{');
  platform.there.page = '/ana/dice';
  platform.there.builds = [{ version: '0.1.0', contentHash: 'a', isRelease: true }];
  platform.there.results = [
    { version: '0.1.0', startedAt: Date.parse(first), page: '/ana/dice/simulation-lab/1' },
  ];

  const signIn = make();
  const read = createReadUploads(folder, settings, signIn);
  expect(await read()).toBeNull();
  await signIn.start();
  expect(await read()).toEqual({
    page: `${platform.url}/ana/dice`,
    isReleased: true,
    builds: {},
    results: {
      '0.1.0/there': { page: `${platform.url}/ana/dice/simulation-lab/1`, needsBuild: false },
      '0.1.0/new': { page: null, needsBuild: false },
      '0.2.0/early': { page: null, needsBuild: true },
    },
  });
});
