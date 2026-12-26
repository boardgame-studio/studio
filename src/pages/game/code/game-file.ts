import type { GameFile } from '../../../shared/work.js';

export type { GameFile } from '../../../shared/work.js';

const TEXT =
  /(?:\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|json|md|txt|css|html|svg|ya?ml|glsl|wgsl|frag|vert)|(?:^|\/)(?:\.gitignore|\.nvmrc|LICENSE))$/i;

/** Files that the editor opens as text; the rest, such as images, it only lists. */
export const isText = ({ path, size }: Pick<GameFile, 'path' | 'size'>): boolean =>
  TEXT.test(path) && size <= 1024 * 1024;

const LANGUAGES: [RegExp, string][] = [
  [/\.(ts|tsx|mts|cts)$/i, 'typescript'],
  [/\.(js|jsx|mjs|cjs)$/i, 'javascript'],
  [/\.json$/i, 'json'],
  [/\.md$/i, 'markdown'],
  [/\.css$/i, 'css'],
  [/\.(html|svg)$/i, 'html'],
  [/\.ya?ml$/i, 'yaml'],
];

export const languageOf = (path: string): string =>
  LANGUAGES.find(([pattern]) => pattern.test(path))?.[1] ?? 'plaintext';
