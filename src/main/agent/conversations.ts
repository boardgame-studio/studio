import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import type Anthropic from '@anthropic-ai/sdk';
import { Problem } from '@boardgame-studio/studio-project';
import type { AgentItem, ConversationInfo, GuideStep } from '../../shared/work.js';
import { replaceFile } from '../replace-file.js';
import type { Accepted } from './game-copy.js';

const VERSION = 1;
const ID = /^\d+-[0-9a-f]{8}$/;

/** All that it takes to go on with a conversation another day. */
export interface Conversation {
  readonly id: string;
  readonly items: readonly AgentItem[];
  readonly messages: readonly Anthropic.Beta.BetaMessageParam[];
  readonly accepted: readonly { readonly change: Accepted; readonly step: GuideStep | null }[];
  /** What the designer has not decided yet, with the texts of the game from then. */
  readonly open: Accepted['files'];
  readonly summaries: readonly (readonly [string, string])[];
  readonly started: GuideStep | null;
}

interface Kept extends Conversation {
  readonly version: typeof VERSION;
  /** The game opens with it. */
  readonly isCurrent: boolean;
  readonly savedAt: number;
}

/**
 * The conversations about one game. They are with the app and not in the folder of the game: a game
 * from somebody else could bring one along, whose words the agent would take for the designer's.
 */
export class Conversations {
  readonly #folder: string;

  /** `home` is the folder of the app. */
  constructor(home: string, game: string) {
    const key = createHash('sha256').update(game).digest('hex').slice(0, 16);
    this.#folder = path.join(home, 'conversations', key);
  }

  createId(): string {
    return `${Date.now()}-${randomBytes(4).toString('hex')}`;
  }

  /** The newest first. A damaged file is left out. */
  list(): ConversationInfo[] {
    return this.#readAll().map(({ id, items, savedAt }) => ({
      id,
      title: titleOf(items),
      savedAt,
    }));
  }

  /** The one that the designer was in, or `null`. */
  readCurrent(): Conversation | null {
    return this.#readAll().find(({ isCurrent }) => isCurrent) ?? null;
  }

  read(id: string): Conversation {
    const found = ID.test(id) ? this.#read(`${id}.json`) : null;
    if (!found) throw new Problem('This conversation is not there anymore.');
    return found;
  }

  async save(conversation: Conversation, isCurrent: boolean): Promise<void> {
    // Only for the person at this computer.
    mkdirSync(this.#folder, { recursive: true, mode: 0o700 });
    const kept: Kept = { ...conversation, version: VERSION, isCurrent, savedAt: Date.now() };
    await replaceFile(this.#fileOf(conversation.id), JSON.stringify(kept));
  }

  async remove(id: string): Promise<void> {
    if (ID.test(id)) await rm(this.#fileOf(id), { force: true });
  }

  #fileOf(id: string): string {
    return path.join(this.#folder, `${id}.json`);
  }

  #readAll(): Kept[] {
    let names: string[];
    try {
      names = readdirSync(this.#folder);
    } catch {
      return [];
    }
    return names.flatMap((name) => this.#read(name) ?? []).sort((a, b) => b.savedAt - a.savedAt);
  }

  #read(name: string): Kept | null {
    if (!name.endsWith('.json') || !ID.test(name.slice(0, -'.json'.length))) return null;
    try {
      const kept = JSON.parse(readFileSync(path.join(this.#folder, name), 'utf8')) as Kept;
      // A later Studio can write it in another way.
      return (kept.version as number) === VERSION ? kept : null;
    } catch {
      return null;
    }
  }
}

const LONGEST_TITLE = 80;

/** The first words of the designer. */
function titleOf(items: readonly AgentItem[]): string {
  const [line = ''] = (
    items.find(({ kind }) => kind === 'you') as { text: string } | undefined
  )?.text.split('\n') ?? [''];
  return line.length > LONGEST_TITLE ? `${line.slice(0, LONGEST_TITLE - 1)}…` : line;
}
