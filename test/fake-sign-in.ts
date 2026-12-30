import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { text } from 'node:stream/consumers';
import { onTestFinished } from 'vitest';
import type { Plan } from '../src/shared/account.js';

export const PLANS = {
  free: { name: 'Free', publish: false, ai: { own: false, included: false } },
  hobby: { name: 'Hobby', publish: true, ai: { own: true, included: false } },
  designer: { name: 'Designer', publish: true, ai: { own: true, included: true } },
} satisfies Record<string, Plan>;

/** One gray dot. */
const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mOor6//DwAFgAKAjhD3kQAAAABJRU5ErkJggg==',
  'base64',
);

const SUMMARY = {
  matches: 1,
  endings: { finished: 1, abandoned: 0, stopped: 0 },
  timeouts: 0,
  turns: { count: 2, medianMs: 1500, p90Ms: 2000, longestMs: 2000 },
  bots: [],
  problems: [],
};
/** The numbers of one match, as the page Analytics of the platform has them. */
const REPORTS = {
  count: 1,
  total: SUMMARY,
  selected: SUMMARY,
  builds: [{ ...SUMMARY, build: 1 }],
  reports: [
    {
      matchId: 'a'.repeat(64),
      build: 1,
      playtest: false,
      ending: 'finished',
      startedAt: 0,
      endedAt: 60_000,
      kept: true,
      moves: 2,
      timeouts: 0,
      problems: [],
      players: [],
      match: null,
    },
  ],
  charts: { own: false, problem: null, matches: 1, sections: [] },
  metrics: [],
  names: { 1: '0.1.0' },
};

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
  /** What is left of the AI of the plan, and where a request to it goes, such as a `startFakeAnthropic`. */
  const ai = {
    balance: {
      monthlyDollars: 10,
      leftDollars: 7.426,
      canStart: true,
      renewsAt: Date.UTC(2027, 0, 1),
    },
    model: '',
  };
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
    if (path === '/picture.png') return [200, PICTURE];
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
    if (path === '/oauth/userinfo') return [200, { picture: `${url}/picture.png` }];
    if (path.includes('/reports')) return [200, REPORTS];
    if (path === '/api/ai/balance') return [200, ai.balance];
    if (path === '/api/ai/sign-out') {
      access.clear();
      return [200, { ok: true }];
    }
    if (path.startsWith('/api/ai/v1/messages')) {
      if (!ai.balance.canStart && ai.balance.leftDollars === 0) {
        const error = { type: 'permission_error', code: 'AI_USED_UP', message: 'It is used up.' };
        return [403, { type: 'error', error }];
      }
      return [200, await (await fetch(ai.model, { method: 'POST', body })).text()];
    }
    if (request.method === 'GET') return [200, there];
    uploads.push({ url: path, body: JSON.parse(body) });
    return [201, { page: '/ana/dice', created: true, build: { version: '0.1.0' } }];
  };

  const server = createServer((request, response) => {
    void respond(request).then(([status, answer]) => {
      if (answer instanceof Uint8Array) {
        response.writeHead(status, { 'content-type': 'image/png' }).end(answer);
        return;
      }
      const isStream = typeof answer === 'string';
      response.writeHead(status, {
        'content-type': isStream ? 'text/event-stream' : 'application/json',
      });
      response.end(isStream ? answer : JSON.stringify(answer));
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
  return { url, account, ai, there, uploads, calls, access, refresh, allow };
}
