import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { onTestFinished } from 'vitest';
import type { Plan } from '../src/shared/account.js';

export const PLANS = {
  free: { name: 'Free', publish: false, ai: { own: false } },
  hobby: { name: 'Hobby', publish: true, ai: { own: true } },
} satisfies Record<string, Plan>;

/** What the platform has of the game, as `GET /api/uploads/games/<game>` says it. */
export interface There {
  page: string | null;
  builds: { version: string; contentHash: string; isRelease: boolean }[];
  results: { version: string; startedAt: number; page: string }[];
}

/**
 * A platform on this computer that is also its own sign-in, with PKCE and refresh tokens that work
 * once. `lifetime` is how long an access token is good, in seconds.
 */
export async function startFakeSignIn({ lifetime = 86_400 } = {}) {
  const there: There = { page: null, builds: [], results: [] };
  const account: { username: string | null; plan: Plan } = { username: 'ana', plan: PLANS.hobby };
  const uploads: { url: string; body: unknown }[] = [];
  const calls: string[] = [];
  const challenges = new Map<string, string>();
  const access = new Set<string>();
  const refresh = new Set<string>();
  let url = '';

  const createTokens = () => {
    const tokens = { access_token: randomUUID(), refresh_token: randomUUID() };
    access.add(tokens.access_token);
    refresh.add(tokens.refresh_token);
    return { ...tokens, expires_in: lifetime };
  };
  const exchange = (form: URLSearchParams) => {
    if (form.get('grant_type') === 'refresh_token') {
      return refresh.delete(form.get('refresh_token') ?? '') ? createTokens() : null;
    }
    const code = form.get('code') ?? '';
    const challenge = challenges.get(code);
    challenges.delete(code);
    const verifier = form.get('code_verifier') ?? '';
    const isRight = createHash('sha256').update(verifier).digest('base64url') === challenge;
    return isRight ? createTokens() : null;
  };
  const respond = async (request: IncomingMessage): Promise<[number, unknown]> => {
    const path = request.url ?? '';
    calls.push(path);
    const body = await text(request);
    const form = new URLSearchParams(body);
    if (path === '/api/uploads/app') return [200, { issuer: url, clientId: 'studio' }];
    if (path === '/oauth/token') {
      const tokens = exchange(form);
      return tokens ? [200, tokens] : [400, { error: 'invalid_grant' }];
    }
    if (path === '/oauth/token/revoke') {
      refresh.delete(form.get('token') ?? '');
      return [200, {}];
    }
    if (!access.has((request.headers.authorization ?? '').replace('Bearer ', ''))) return [401, {}];
    if (path === '/api/uploads/me') return [200, account];
    if (request.method === 'GET') return [200, there];
    uploads.push({ url: path, body: JSON.parse(body) });
    return [201, { page: '/ana/dice', created: true, build: { version: '0.1.0' } }];
  };

  const server = createServer((request, response) => {
    void respond(request).then(([status, answer]) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** What the browser does when the designer says yes. Gives the page that they see at the end. */
  const allow = (address: string, change: (back: URL) => void = () => undefined) => {
    const { searchParams } = new URL(address);
    const code = randomUUID();
    challenges.set(code, searchParams.get('code_challenge') ?? '');
    const back = new URL(searchParams.get('redirect_uri') ?? '');
    back.searchParams.set('code', code);
    back.searchParams.set('state', searchParams.get('state') ?? '');
    change(back);
    return fetch(back);
  };
  return { url, account, there, uploads, calls, access, refresh, allow };
}
