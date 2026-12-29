import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Problem } from '@boardgame-studio/studio-project';
import { hasAi, type AccountInfo, type AiSource } from '../../shared/account.js';
import { replaceFile } from '../replace-file.js';
import type { SignIn } from './sign-in.js';

/** Who works with the Studio: their sign-in, the plan that belongs to it, and which AI they want. */
export class Account {
  readonly signIn: SignIn;
  readonly #file: string;
  readonly #listeners = new Set<(info: AccountInfo) => void>();
  #choice: Choice;

  constructor(home: string, signIn: SignIn) {
    this.#file = path.join(home, 'ai.json');
    this.#choice = readChoice(this.#file);
    this.signIn = signIn;
    signIn.onChange = () => {
      this.#tell();
    };
  }

  describe(): AccountInfo {
    const known = this.signIn.describe();
    const { wantsAi, source } = this.#choice;
    const aiSource = source ?? (known.plan?.ai.included === true ? null : 'own');
    return { ...known, wantsAi, aiSource };
  }

  /** Holds for all games, at once. */
  setAi(wantsAi: boolean): Promise<void> {
    return this.#choose({ ...this.#choice, wantsAi });
  }

  chooseAi(source: AiSource): Promise<void> {
    return this.#choose({ ...this.#choice, source });
  }

  async #choose(choice: Choice): Promise<void> {
    await replaceFile(this.#file, `${JSON.stringify(choice)}\n`);
    this.#choice = choice;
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

interface Choice {
  readonly wantsAi: boolean;
  readonly source: AiSource | null;
}

/** AI is on until the designer switches it off. When the file is damaged, they may have done that. */
function readChoice(file: string): Choice {
  if (!existsSync(file)) return { wantsAi: true, source: null };
  try {
    const found: unknown = JSON.parse(readFileSync(file, 'utf8'));
    const { wantsAi, source } = found as { wantsAi?: unknown; source?: unknown };
    return {
      wantsAi: wantsAi === true,
      source: source === 'plan' || source === 'own' ? source : null,
    };
  } catch {
    return { wantsAi: false, source: null };
  }
}
