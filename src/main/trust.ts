import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The game folders whose code the designer trusts. That code runs with all permissions of the
 * designer when there is no sandbox, and when it uploads something.
 */
export class TrustedFolders {
  readonly #file: string;

  constructor(home: string) {
    this.#file = path.join(home, 'trusted-folders.json');
  }

  has(folder: string): boolean {
    return this.#read().includes(folder);
  }

  add(folder: string): void {
    const folders = this.#read();
    if (folders.includes(folder)) return;
    mkdirSync(path.dirname(this.#file), { recursive: true });
    const draft = `${this.#file}.${process.pid}`;
    writeFileSync(draft, `${JSON.stringify([...folders, folder], null, 2)}\n`);
    renameSync(draft, this.#file);
  }

  /** Trusts nothing when the file is damaged. The designer is asked again then. */
  #read(): string[] {
    if (!existsSync(this.#file)) return [];
    try {
      const folders: unknown = JSON.parse(readFileSync(this.#file, 'utf8'));
      return Array.isArray(folders) ? folders.filter((folder) => typeof folder === 'string') : [];
    } catch {
      return [];
    }
  }
}
