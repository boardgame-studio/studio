import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  getVersionFolder,
  listVersions,
  Problem,
  type OutputKind,
} from '@boardgame-studio/studio-project';
import { splitReferences, splitTarget, type Reference } from '../../shared/references.js';

export type NamedKind = Exclude<OutputKind, 'build'>;

/** The files of one kind that the Studio keeps for a game, the newest first. */
export function listOutputs(gameFolder: string, kind: NamedKind) {
  return listVersions(gameFolder)
    .flatMap((version) => {
      const folder = path.join(getVersionFolder(gameFolder, version), kind);
      if (!existsSync(folder)) return [];
      return readdirSync(folder)
        .filter((file) => file.endsWith('.json'))
        .map((file) => ({
          version,
          name: file.slice(0, -'.json'.length),
          at: statSync(path.join(folder, file)).mtime.toISOString(),
        }));
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

/** Reads one of them, or gives `null`. Only what the list has, so a name leads to no other file. */
export function readOutput(
  gameFolder: string,
  kind: NamedKind,
  version: string,
  name: string,
): string | null {
  const known = listOutputs(gameFolder, kind).some(
    (file) => file.version === version && file.name === name,
  );
  if (!known) return null;
  return readFileSync(
    path.join(getVersionFolder(gameFolder, version), kind, `${name}.json`),
    'utf8',
  );
}

const KINDS = { sim: 'simulations', playtest: 'playtests', save: 'saves' } as const;

/**
 * Says how the agent gets what a message refers to, or gives `null` when it refers to nothing. Throws
 * a `Problem` for something that is not there.
 */
export function describeReferences(
  message: string,
  gameFolder: string,
  hasFile: (path: string) => boolean,
): string | null {
  const lines = splitReferences(message).flatMap((part) =>
    typeof part === 'string' ? [] : [describe(part, gameFolder, hasFile)],
  );
  if (lines.length === 0) return null;
  return `[From the Studio: what the designer refers to]\n${[...new Set(lines)].join('\n')}`;
}

function describe(
  { kind, target, at }: Reference,
  gameFolder: string,
  hasFile: (path: string) => boolean,
): string {
  if (kind === 'file') {
    if (!hasFile(target)) throw new Problem(`There is no file ${target}.`);
    if (target.endsWith('/')) return `- The folder ${target}`;
    return `- The file ${target}${at === null ? '' : `, line ${at}`}. Use read_file.`;
  }
  if (kind === 'build') {
    if (!listVersions(gameFolder).includes(target)) {
      throw new Problem(`There is no build ${target}.`);
    }
    return `- The build ${target}. It has no source. Use list_simulations and list_matches for what was played with it.`;
  }
  const { version, name } = splitTarget(target);
  const isThere = listOutputs(gameFolder, KINDS[kind]).some(
    (file) => file.version === version && file.name === name,
  );
  const key = JSON.stringify({ version, name });
  if (kind === 'sim') {
    if (!isThere) throw new Problem(`There is no simulation ${target}.`);
    return `- The simulation ${key}${at === null ? '' : `, and there match ${at}`}. Use read_simulation.`;
  }
  const noun = kind === 'save' ? 'saved match' : 'playtest';
  if (!isThere) throw new Problem(`There is no ${noun} ${target}.`);
  return `- The ${noun} ${key}${at === null ? '' : `, which the designer looks at after move ${at}`}. Use read_match.`;
}
