import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from '@boardgame-studio/sdk';
import { getPlatformAddress, Problem, type SettingsStore } from '@boardgame-studio/studio-project';
import type { AccountInfo } from '../../shared/account.js';
import type { Encryption } from '../keys.js';
import { replaceFile } from '../replace-file.js';

/** How long the designer has in the browser, and the platform for an answer, in milliseconds. */
const LONGEST = { signIn: 300_000, answer: 15_000 };
/** A token is renewed when it ends within this time, in milliseconds. An upload can take a while. */
const EARLY = 600_000;

/** In bytes. */
const LARGEST_PICTURE = 1_000_000;

const userSchema = z.object({ picture: z.url() });
const appSchema = z.object({ issuer: z.url(), clientId: z.string().min(1) });
const planSchema = z.object({
  name: z.string(),
  publish: z.boolean(),
  ai: z.object({ own: z.boolean(), included: z.boolean().default(false) }),
});
const accountSchema = z.object({ username: z.string().nullable(), plan: planSchema });
/** How the platform says why there is no AI of the plan. */
const refusedSchema = z.object({ error: z.object({ message: z.string() }) });
const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
});
const keptTokensSchema = z.object({ access: z.string(), refresh: z.string(), endsAt: z.number() });
const savedSchema = appSchema.extend({
  /** The platform that it is for. */
  platform: z.string(),
  username: z.string().nullable(),
  /** Missing until the platform has said it. */
  plan: planSchema.nullable().default(null),
  picture: z.string().startsWith('data:image/').nullable().default(null),
  tokens: z.string(),
});

/** What the sign-in knows of an account. */
export type SignedIn = Omit<AccountInfo, 'wantsAi' | 'aiSource'>;

type App = z.infer<typeof appSchema>;
type Tokens = z.infer<typeof keptTokensSchema>;
type Kept = Omit<z.infer<typeof savedSchema>, 'tokens'> & {
  /** `null` until the system has decrypted them. */
  tokens: Tokens | null;
};

/**
 * The sign-in to the platform, for uploads and their status: OAuth with PKCE in the browser of the
 * designer, who returns to a port of this computer. The tokens are encrypted in a file, or only in
 * the memory where the system keeps no password. No page and no game gets one.
 *
 * The system can ask the designer when the app decrypts them for the first time.
 */
export class SignIn {
  /** Called after somebody signed in or out, or has another username or plan. */
  onChange: () => void = () => undefined;
  readonly #file: string;
  readonly #settings: SettingsStore;
  readonly #encryption: Encryption;
  readonly #openBrowser: (url: string) => Promise<void>;
  #kept: Kept | null | undefined;
  #waiting: AbortController | null = null;
  #renewing: Promise<string | null> | null = null;
  /** The picture is asked for once, as the app asks for the plan each time the designer returns. */
  #hasAskedPicture = false;

  constructor(
    home: string,
    settings: SettingsStore,
    encryption: Encryption,
    openBrowser: (url: string) => Promise<void>,
  ) {
    this.#file = path.join(home, 'sign-in.json');
    this.#settings = settings;
    this.#encryption = encryption;
    this.#openBrowser = openBrowser;
  }

  /** What a page may know. */
  describe(): SignedIn {
    const kept = this.#read();
    return {
      platform: getPlatformAddress(this.#settings),
      isSignedIn: kept !== null,
      username: kept?.username ?? null,
      picture: kept?.picture ?? null,
      plan: kept?.plan ?? null,
    };
  }

  /** Opens the browser, and resolves when the designer is back. A new call ends the one before it. */
  async start(): Promise<SignedIn> {
    this.cancel();
    const waiting = new AbortController();
    this.#waiting = waiting;
    try {
      const platform = getPlatformAddress(this.#settings);
      const app = await this.#findApp(platform);
      const tokens = await this.#askInBrowser(app, waiting.signal);
      const account = await askPlatform(platform, 'uploads/me', tokens.access, accountSchema);
      if (waiting.signal.aborted) {
        await revoke(app, tokens);
        throw new Problem('The sign-in was cancelled.');
      }
      await this.#save({ ...app, platform, ...account, picture: null, tokens });
      void this.#loadPicture(tokens.access);
      return this.describe();
    } finally {
      if (this.#waiting === waiting) this.#waiting = null;
    }
  }

  cancel(): void {
    this.#waiting?.abort();
  }

  async signOut(): Promise<SignedIn> {
    this.cancel();
    await this.#renewing?.catch(() => null);
    const kept = this.#read();
    // The platform may be out of reach, or the tokens. This computer forgets them in any case.
    const tokens = kept && (await this.#decrypt(kept).catch(() => null));
    this.#forget();
    if (kept && tokens) {
      // An access token is good for a day otherwise, also for the AI that the plan pays.
      await ask(`${kept.platform}/api/ai/sign-out`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tokens.access}` },
      }).catch(() => null);
      await revoke(kept, tokens);
    }
    return this.describe();
  }

  /**
   * An access token that is good for a while, or `null` when nobody is signed in. `refused` is one
   * that the platform did not take, so another one is made.
   */
  token(refused?: string): Promise<string | null> {
    // Each refresh token works once, so there is one renewal at a time.
    this.#renewing ??= this.#findToken(refused).finally(() => {
      this.#renewing = null;
    });
    return this.#renewing;
  }

  /** Asks for the username and the plan again. The designer can have others now. */
  async refresh(): Promise<void> {
    const kept = this.#read();
    if (kept === null) return;
    const token = await this.token();
    if (token === null) return;
    const account = await askPlatform(kept.platform, 'uploads/me', token, accountSchema);
    const now = this.#read();
    if (!now?.tokens) return;
    if (!this.#hasAskedPicture) void this.#loadPicture(token);
    const { username, plan } = now;
    if (isDeepStrictEqual({ username, plan }, account)) return;
    await this.#save({ ...now, tokens: now.tokens, ...account });
  }

  /** Gets the picture that the website shows. Without it, the pages show the first letter. */
  async #loadPicture(token: string): Promise<void> {
    this.#hasAskedPicture = true;
    const before = this.#read();
    if (before === null) return;
    const picture = await readPicture(before.issuer, token).catch(() => null);
    const now = this.#read();
    // Somebody else can have signed in meanwhile.
    if (picture === null || !now?.tokens || now.username !== before.username) return;
    if (now.picture !== picture) await this.#save({ ...now, tokens: now.tokens, picture });
  }

  async #findToken(refused?: string): Promise<string | null> {
    const kept = this.#read();
    if (kept === null) return null;
    const tokens = await this.#decrypt(kept);
    const isGood = tokens.endsAt - EARLY > Date.now() && tokens.access !== refused;
    if (isGood) return tokens.access;
    const next = await askTokens(kept, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh,
    });
    if (next === null) {
      this.#forget();
      throw new Problem('Your sign-in has ended. Sign in again.');
    }
    await this.#save({ ...kept, tokens: next });
    return next.access;
  }

  async #findApp(platform: string): Promise<App> {
    const app = await askPlatform(platform, 'uploads/app', null, appSchema);
    if (!isSafe(app.issuer)) throw new Problem(`${platform} names no safe place to sign in.`);
    return { ...app, issuer: app.issuer.replace(/\/$/, '') };
  }

  /** Sends the designer to the browser, and waits for the code that it brings back. */
  async #askInBrowser(app: App, cancelled: AbortSignal): Promise<Tokens> {
    const verifier = createSecret();
    const state = createSecret();
    const server = createServer();
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`;
    const signal = AbortSignal.any([cancelled, AbortSignal.timeout(LONGEST.signIn)]);
    try {
      const code = new Promise<string>((resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(
            new Problem(
              cancelled.aborted
                ? 'The sign-in was cancelled.'
                : 'Nobody signed in within five minutes. Try again.',
            ),
          );
        });
        server.on('request', (request, response) => {
          const url = new URL(request.url ?? '/', redirect);
          const isOurs =
            url.pathname === '/callback' && isSame(url.searchParams.get('state'), state);
          const found = url.searchParams.get('code');
          response.writeHead(isOurs ? 200 : 404, {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
            'referrer-policy': 'no-referrer',
            connection: 'close',
          });
          // Anyone on this computer can call this port. Only the browser of this sign-in has the state.
          if (!isOurs) response.end('Not found.');
          else if (found === null) {
            response.end(createPage('You did not sign in', 'Close this tab, and try it again.'));
            reject(new Problem('The browser did not allow the sign-in.'));
          } else {
            response.end(createPage('Return to Boardgame Studio', 'You can close this tab.'));
            resolve(found);
          }
        });
      });
      code.catch(() => null);
      signal.throwIfAborted();
      const query = new URLSearchParams({
        response_type: 'code',
        client_id: app.clientId,
        redirect_uri: redirect,
        scope: 'profile offline_access',
        state,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      });
      await this.#openBrowser(`${app.issuer}/oauth/authorize?${query}`);
      const tokens = await askTokens(app, {
        grant_type: 'authorization_code',
        code: await code,
        redirect_uri: redirect,
        code_verifier: verifier,
      });
      if (tokens === null) throw new Problem('The sign-in did not work. Try it again.');
      return tokens;
    } finally {
      server.close();
    }
  }

  /** One for another platform does not count. */
  #read(): Kept | null {
    if (this.#kept === undefined) {
      const saved = savedSchema.safeParse(readJson(this.#file));
      this.#kept = saved.success ? { ...saved.data, tokens: null } : null;
    }
    return this.#kept?.platform === getPlatformAddress(this.#settings) ? this.#kept : null;
  }

  async #decrypt(kept: Kept): Promise<Tokens> {
    if (kept.tokens) return kept.tokens;
    try {
      const { tokens } = savedSchema.parse(readJson(this.#file));
      const text = await this.#encryption.decrypt(Buffer.from(tokens, 'base64'));
      kept.tokens = keptTokensSchema.parse(JSON.parse(text));
      return kept.tokens;
    } catch {
      throw new Problem(
        'This computer did not give the password that encrypts your sign-in. Allow it when the system asks, or sign in again in the settings.',
      );
    }
  }

  async #save(kept: Kept & { readonly tokens: Tokens }): Promise<void> {
    this.#kept = kept;
    this.onChange();
    if (!(await this.#encryption.isAvailable())) return;
    try {
      const encrypted = await this.#encryption.encrypt(JSON.stringify(kept.tokens));
      const saved = { ...kept, tokens: encrypted.toString('base64') };
      await replaceFile(this.#file, `${JSON.stringify(saved, null, 2)}\n`);
    } catch (error) {
      // It holds until the app ends. An old file would have a token that no longer works.
      rmSync(this.#file, { force: true });
      console.error('The sign-in could not be stored.', error);
    }
  }

  #forget(): void {
    this.#kept = null;
    rmSync(this.#file, { force: true });
    this.onChange();
  }
}

const createSecret = () => randomBytes(32).toString('base64url');

function isSame(given: string | null, expected: string): boolean {
  const [a, b] = [Buffer.from(given ?? ''), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Over plain HTTP, others on the network could read a token. */
function isSafe(address: string): boolean {
  const { protocol, hostname } = new URL(address);
  return protocol === 'https:' || (protocol === 'http:' && hostname === '127.0.0.1');
}

/** Gives `null` when the code or the token is not good any more. */
async function askTokens(
  { issuer, clientId }: App,
  fields: Readonly<Record<string, string>>,
): Promise<Tokens | null> {
  const response = await ask(`${issuer}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({ ...fields, client_id: clientId }),
  });
  if (response.status === 400 || response.status === 401) return null;
  const answer = tokensSchema.safeParse(await response.json().catch(() => null));
  if (!response.ok || !answer.success) {
    throw new Problem(`${issuer} gave no sign-in (${response.status}). Try again later.`);
  }
  const { access_token: access, refresh_token: refresh, expires_in: seconds } = answer.data;
  return { access, refresh, endsAt: Date.now() + seconds * 1000 };
}

/** Reads the picture as a `data:` address, because the pages of the app load nothing from the internet. */
async function readPicture(issuer: string, token: string): Promise<string | null> {
  const known = await ask(`${issuer}/oauth/userinfo`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const answer = userSchema.safeParse(await known.json());
  if (!known.ok || !answer.success || !isSafe(answer.data.picture)) return null;
  const address = new URL(answer.data.picture);
  // Twice as large as on the page, for a sharp screen.
  if (address.hostname === 'img.clerk.com') address.searchParams.set('width', '72');
  // The token is not for this address.
  const response = await ask(address.href, {});
  const type = response.headers.get('content-type')?.split(';')[0] ?? '';
  if (!response.ok || !/^image\/(?:png|jpeg|webp|gif)$/.test(type)) return null;
  if (Number(response.headers.get('content-length') ?? 0) > LARGEST_PICTURE) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > LARGEST_PICTURE) return null;
  return `data:${type};base64,${bytes.toString('base64')}`;
}

/** Ends the sign-in at the platform too, when it can be reached. */
async function revoke({ issuer, clientId }: App, { refresh }: Tokens): Promise<void> {
  const body = new URLSearchParams({ token: refresh, client_id: clientId });
  await ask(`${issuer}/oauth/token/revoke`, { method: 'POST', body }).catch(() => null);
}

/** Reads what the platform has for the Studio, under `/api`. Throws a `Problem`. */
export async function askPlatform<T>(
  platform: string,
  what: string,
  token: string | null,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await ask(`${platform}/api/${what}`, {
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
  });
  const body: unknown = await response.json().catch(() => null);
  const answer = schema.safeParse(body);
  if (response.ok && answer.success) return answer.data;
  if (response.status === 401) throw new Problem('Your sign-in has ended. Sign in again.');
  if (what === 'uploads/app' && response.status === 404) {
    throw new Problem(`The Studio cannot sign in to ${platform} yet. Use an upload key.`);
  }
  const refused = refusedSchema.safeParse(body);
  if (!response.ok && refused.success) throw new Problem(refused.data.error.message);
  throw new Problem(`${platform} gave an answer that does not fit (${response.status}).`);
}

async function ask(url: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...options,
      // A token goes to this address and no other.
      redirect: 'manual',
      signal: AbortSignal.timeout(LONGEST.answer),
    });
  } catch {
    throw new Problem(`${new URL(url).origin} cannot be reached.`);
  }
}

function readJson(file: string): unknown {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

const createPage = (title: string, text: string) => `<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <meta name="color-scheme" content="dark light" />
  <title>${title}</title>
  <body style="font: 18px system-ui; display: grid; place-content: center; min-height: 90vh; text-align: center">
    <h1>${title}</h1>
    <p>${text}</p>
  </body>
</html>
`;
