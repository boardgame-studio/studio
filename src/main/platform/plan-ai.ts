import Anthropic from '@anthropic-ai/sdk';
import { z } from '@boardgame-studio/sdk';
import { getPlatformAddress, Problem, type SettingsStore } from '@boardgame-studio/studio-project';
import type { Balance } from '../../shared/account.js';
import type { Connection } from '../agent/connection.js';
import { askPlatform, type SignIn } from './sign-in.js';

const balanceSchema = z.object({
  monthlyDollars: z.number().positive(),
  leftDollars: z.number().min(0),
  canStart: z.boolean(),
  renewsAt: z.number(),
});

/**
 * The AI that comes with the plan. Its requests go to the platform with the sign-in, and the platform
 * sends them to Anthropic and counts what they cost. The Studio never sees a key for it.
 */
export class PlanAi {
  readonly #settings: SettingsStore;
  readonly #signIn: SignIn;

  constructor(settings: SettingsStore, signIn: SignIn) {
    this.#settings = settings;
    this.#signIn = signIn;
  }

  async readBalance(): Promise<Balance> {
    const platform = getPlatformAddress(this.#settings);
    return askPlatform(platform, 'ai/balance', await this.#token(), balanceSchema);
  }

  connect(): Connection {
    const client = new Anthropic({
      baseURL: `${getPlatformAddress(this.#settings)}/api/ai`,
      // Without these, the client would send a key that it finds on this computer.
      apiKey: null,
      authToken: 'set-below',
      fetch: (address, options) => this.#send(address, options),
    });
    return { client, isLow: async () => !(await this.readBalance()).canStart };
  }

  /** The agent can work for longer than a token is good, so each request asks for one. */
  async #send(address: string | URL | Request, options: RequestInit = {}): Promise<Response> {
    const send = (token: string) => {
      const headers = new Headers(options.headers);
      headers.set('authorization', `Bearer ${token}`);
      // The token goes to this address and no other.
      return fetch(address, { ...options, headers, redirect: 'error' });
    };
    const token = await this.#token();
    const response = await send(token);
    if (response.status !== 401) return response;
    // After a sign-out on another computer, the platform takes only newer tokens.
    await response.body?.cancel();
    return send(await this.#token(token));
  }

  async #token(refused?: string): Promise<string> {
    const token = await this.#signIn.token(refused);
    if (token === null) throw new Problem('Sign in again to use the AI of your plan.');
    return token;
  }
}
