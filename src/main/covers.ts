import { statSync } from 'node:fs';
import path from 'node:path';
import { readInside, readManifest } from '@boardgame-studio/studio-project';

const TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};
const MOST_BYTES = 4_000_000;

/** The last pictures, by file. Each belongs to a time and a size of its file. */
const known = new Map<string, { readonly key: string; readonly cover: string | null }>();

/**
 * The cover of a game as a `data:` address, because the pages of the app read no files of a game. As
 * an image, not even an SVG can run code. Gives `null` without a cover, or when it cannot be read.
 */
export async function readCover(folder: string): Promise<string | null> {
  try {
    const { cover } = readManifest(folder);
    if (cover === undefined) return null;
    const type = TYPES[path.extname(cover).toLowerCase()];
    if (type === undefined) return null;
    const file = path.join(folder, cover);
    const { mtimeMs, size } = statSync(file);
    const key = `${mtimeMs} ${size}`;
    const last = known.get(file);
    if (last?.key === key) return last.cover;
    const bytes = await readInside(folder, cover, MOST_BYTES);
    const read = bytes ? `data:${type};base64,${bytes.toString('base64')}` : null;
    known.set(file, { key, cover: read });
    return read;
  } catch {
    // The list says itself what is wrong with a game.
    return null;
  }
}
