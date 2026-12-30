import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { PanelChoice } from '@boardgame-studio/studio-pages';
import { Problem } from '@boardgame-studio/studio-project';

/** How the designer left the menu, for all games. Each game has another storage in its page. */
export class MenuFile {
  readonly #file: string;

  constructor(home: string) {
    this.#file = path.join(home, 'menu.json');
  }

  /** Without a choice, or with a damaged file, it is open. */
  async read(): Promise<PanelChoice> {
    try {
      return toChoice(JSON.parse(await readFile(this.#file, 'utf8'))) ?? { isCollapsed: false };
    } catch {
      return { isCollapsed: false };
    }
  }

  async write(value: unknown): Promise<void> {
    const choice = toChoice(value);
    if (!choice) throw new Problem('The menu cannot look like this.');
    await writeFile(this.#file, `${JSON.stringify(choice)}\n`);
  }
}

function toChoice(value: unknown): PanelChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const { isCollapsed, width } = value as Partial<Record<keyof PanelChoice, unknown>>;
  if (typeof isCollapsed !== 'boolean') return null;
  return { isCollapsed, ...(typeof width === 'number' && { width }) };
}
