import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { SoundChoice } from '@boardgame-studio/studio-pages';
import { Problem } from '@boardgame-studio/studio-project';

/**
 * The volumes that the designer chose, for all games. Each game has a session of its own, and so
 * another storage in its page. They are not in the settings of `bgs`, because the `bgs` of a game with
 * an older core refuses a setting that it does not know.
 */
export class SoundFile {
  readonly #file: string;

  constructor(home: string) {
    this.#file = path.join(home, 'sound.json');
  }

  /** Without a choice, or with a damaged file, it is `null`. */
  async read(): Promise<SoundChoice | null> {
    try {
      return toChoice(JSON.parse(await readFile(this.#file, 'utf8')));
    } catch {
      return null;
    }
  }

  async write(value: unknown): Promise<void> {
    const choice = toChoice(value);
    if (!choice) throw new Problem('These volumes are not possible.');
    await writeFile(this.#file, `${JSON.stringify(choice)}\n`);
  }
}

function toChoice(value: unknown): SoundChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const { isOn, effects, music } = value as Partial<Record<keyof SoundChoice, unknown>>;
  if (typeof isOn !== 'boolean' || !isVolume(effects) || !isVolume(music)) return null;
  return { isOn, effects, music };
}

const isVolume = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 1;
