import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  describeSettings,
  KEY_VARIABLES,
  Problem,
  readKey,
  removeKey,
  storeKey,
  type SettingsStore,
} from '@boardgame-studio/studio-project';
import {
  KEY_NAMES,
  type KeyName,
  type KeyStatus,
  type SettingsInfo,
} from '@boardgame-studio/studio-protocol';

/** Encrypts with a password that the system keeps, such as in the keychain of macOS. */
export interface Encryption {
  isAvailable(): Promise<boolean>;
  encrypt(text: string): Promise<Buffer>;
  decrypt(bytes: Buffer): Promise<string>;
}

/**
 * The keys of the designer. The app keeps them encrypted in a file of its own. A key in the
 * environment wins over them, and they win over the plain file that `bgs` uses in a terminal. That
 * file also takes the keys where the system cannot keep a password.
 *
 * Only an upload or the agent decrypts a key, as the system can ask the designer then.
 */
export class Keys {
  readonly #file: string;
  readonly #settings: SettingsStore;
  readonly #encryption: Encryption;

  constructor(home: string, settings: SettingsStore, encryption: Encryption) {
    this.#file = path.join(home, 'keys.json');
    this.#settings = settings;
    this.#encryption = encryption;
  }

  /** What a page may know. It never contains a key. */
  describe(): SettingsInfo {
    const statuses = KEY_NAMES.map((name) => [name, this.#findStatus(name)] as const);
    return {
      ...describeSettings(this.#settings),
      keys: Object.fromEntries(statuses) as Record<KeyName, KeyStatus>,
      otherKeys: statuses
        .filter(([name, status]) => status === 'app' && this.#findPlain(name) !== null)
        .map(([name]) => name),
    };
  }

  /** Returns `null` when there is no such key. Throws a `Problem`, which never contains the key. */
  async read(name: KeyName): Promise<string | null> {
    const encrypted = this.#findStatus(name) === 'app' ? this.#readAll()[name] : undefined;
    if (encrypted === undefined) return this.#findPlain(name)?.value ?? null;
    try {
      return await this.#encryption.decrypt(Buffer.from(encrypted, 'base64'));
    } catch {
      throw new Problem(
        'This computer did not give the password that encrypts your key. Allow it when the system asks, or store the key again in the settings.',
      );
    }
  }

  /** Stores a key as the designer has pasted it. Throws a `Problem`, which never contains the key. */
  async store(name: KeyName, given: string): Promise<void> {
    const key = readKey(name, given);
    if (await this.#encryption.isAvailable()) await this.#encrypt(name, key);
    else storeKey(this.#settings, name, key);
  }

  remove(name: KeyName): void {
    const { [name]: encrypted, ...others } = this.#readAll();
    if (encrypted === undefined) removeKey(this.#settings, name);
    else this.#writeAll(others);
  }

  /** Encrypts a key of the plain file, and takes it out of there. */
  async move(name: KeyName): Promise<void> {
    const plain = this.#findPlain(name);
    if (plain?.source !== 'file') throw new Problem('There is no key in the file.');
    if (!(await this.#encryption.isAvailable())) {
      throw new Problem(
        'This system offers no place for a password, so the key stays in the file.',
      );
    }
    await this.#encrypt(name, readKey(name, plain.value));
    // Only after the other one is there, and can be read.
    if ((await this.read(name)) === plain.value) removeKey(this.#settings, name);
  }

  #findPlain(name: KeyName) {
    return this.#settings.getKey(KEY_VARIABLES[name]);
  }

  #findStatus(name: KeyName): KeyStatus {
    const plain = this.#findPlain(name)?.source ?? 'none';
    return plain !== 'environment' && this.#readAll()[name] !== undefined ? 'app' : plain;
  }

  async #encrypt(name: KeyName, key: string): Promise<void> {
    let encrypted;
    try {
      encrypted = await this.#encryption.encrypt(key);
    } catch {
      throw new Problem(
        'This computer did not give a password to encrypt the key. Nothing changed.',
      );
    }
    this.#writeAll({ ...this.#readAll(), [name]: encrypted.toString('base64') });
  }

  /** A damaged file has no keys. The designer pastes them again then. */
  #readAll(): Partial<Record<KeyName, string>> {
    if (!existsSync(this.#file)) return {};
    try {
      const found: unknown = JSON.parse(readFileSync(this.#file, 'utf8'));
      if (typeof found !== 'object' || found === null) return {};
      return Object.fromEntries(
        Object.entries(found).filter(([, value]) => typeof value === 'string'),
      );
    } catch {
      return {};
    }
  }

  #writeAll(keys: Partial<Record<KeyName, string>>): void {
    mkdirSync(path.dirname(this.#file), { recursive: true });
    const draft = `${this.#file}.${process.pid}`;
    writeFileSync(draft, `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600 });
    chmodSync(draft, 0o600);
    renameSync(draft, this.#file);
  }
}
