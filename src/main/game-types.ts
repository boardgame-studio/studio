import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { GameFiles } from './game-files.js';

/** The tools of a project. They have many types, and the source of a game does not use them. */
const TOOLS =
  /^(?:@boardgame-studio\/studio-|@types\/node$|@vitest\/|vitest$|vite$|playwright|typescript$|eslint|@eslint\/|prettier$)/;
/** All types together, in characters. More would make the editor slow. */
const MOST_TEXT = 24_000_000;

interface Manifest {
  readonly name?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

/**
 * Collects the types of the packages that a game has installed, with those that they use, by their
 * address in the editor: `file:///node_modules/<package>/<path>`.
 */
export async function collectTypes(files: GameFiles): Promise<Record<string, string>> {
  const manifests = (await files.list())
    .filter(({ path: file }) => /(?:^|\/)package\.json$/.test(file))
    .map(({ path: file }) => path.join(files.folder, file));
  const own = new Set(manifests.map((file) => readManifest(file).name));
  const queue = manifests.flatMap((file) => {
    const { dependencies, devDependencies } = readManifest(file);
    return Object.keys({ ...dependencies, ...devDependencies })
      .filter((name) => !own.has(name) && !TOOLS.test(name))
      .map((name) => ({ name, from: path.dirname(file) }));
  });
  const types: Record<string, string> = {};
  const seen = new Set<string>();
  let length = 0;
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { name, from } = next;
    if (seen.has(name)) continue;
    const folder = findFrom(from, name);
    if (folder === null) continue;
    seen.add(name);
    const found = findTypeFiles(folder);
    if (found.length === 0) {
      const other = name.startsWith('@') ? name.slice(1).replace('/', '__') : name;
      if (!name.startsWith('@types/')) queue.push({ name: `@types/${other}`, from });
      continue;
    }
    const texts = ['package.json', ...found].map(
      (file) => [file, readFileSync(path.join(folder, file), 'utf8')] as const,
    );
    length += texts.reduce((sum, [, text]) => sum + text.length, 0);
    if (length > MOST_TEXT) break;
    for (const [file, text] of texts) {
      types[`file:///node_modules/${name}/${file.split(path.sep).join('/')}`] = text;
    }
    const { dependencies, peerDependencies } = readManifest(path.join(folder, 'package.json'));
    for (const other of Object.keys({ ...dependencies, ...peerDependencies })) {
      queue.push({ name: other, from: folder });
    }
  }
  return types;
}

function readManifest(file: string): Manifest {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Manifest;
  } catch {
    // The designer can be in the middle of a change.
    return {};
  }
}

/** The folder of a package as Node.js finds it from another folder. */
function findFrom(from: string, name: string): string | null {
  for (let folder = from; ; folder = path.dirname(folder)) {
    const candidate = path.join(folder, 'node_modules', name);
    if (existsSync(path.join(candidate, 'package.json'))) return realpathSync(candidate);
    if (path.dirname(folder) === folder) return null;
  }
}

function findTypeFiles(folder: string, inside = ''): string[] {
  return readdirSync(path.join(folder, inside), { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(inside, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : findTypeFiles(folder, file);
    }
    return /\.d\.[mc]?ts$/.test(entry.name) ? [file] : [];
  });
}
