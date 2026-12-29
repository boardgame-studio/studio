import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Problem } from '@boardgame-studio/studio-project';
import { hasAi, type AccountInfo } from '../../shared/account.js';
import { replaceFile } from '../replace-file.js';
import type { SignIn } from './sign-in.js';

/** Who works with the Studio: their sign-in, the plan that belongs to it, and whether they want AI. */
export class Account {
  readonly signIn: SignIn;
  readonly #file: string;
  readonly #listeners = new Set<(info: AccountInfo) => void>();
  #wantsAi: boolean;

  constructor(home: string, signIn: SignIn) {
    this.#file = path.join(home, 'ai.json');
    this.#wantsAi = readChoice(this.#file);
    this.signIn = signIn;
    signIn.onChange = () => {
      this.#tell();
    };
  }

  describe(): AccountInfo {
    return { ...this.signIn.describe(), wantsAi: this.#wantsAi };
  }

  /** Holds for all games, at once. */
  async setAi(wantsAi: boolean): Promise<void> {
    await replaceFile(this.#file, `${JSON.stringify({ wantsAi })}\n`);
    this.#wantsAi = wantsAi;
    this.#tell();
  }

  /** Throws a `Problem` when the agent may not work. The pages show no agent then. */
  checkAi(): void {
    const info = this.describe();
    if (hasAi(info)) return;
    throw new Problem(
      info.wantsAi
        ? 'The AI Design Agent needs an account with the plan Hobby or Designer.'
        : 'AI is switched off in the settings.',
    );
  }

  /** Calls `listener` after each change. Returns how to end that. */
  listen(listener: (info: AccountInfo) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  #tell(): void {
    const info = this.describe();
    for (const listener of this.#listeners) listener(info);
  }
}

/** AI is on until the designer switches it off. When the file is damaged, they may have done that. */
function readChoice(file: string): boolean {
  if (!existsSync(file)) return true;
  try {
    const found: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return (found as { wantsAi?: unknown } | null)?.wantsAi === true;
  } catch {
    return false;
  }
}
