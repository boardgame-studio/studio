import { REFERENCE_KINDS, type ReferenceKind } from '../../../shared/references.js';

/** What the menu below `@` offers. */
export interface Suggestion {
  /** What it puts into the message. A kind ends with a colon, and the menu goes on with its things. */
  readonly text: string;
  readonly kind: ReferenceKind;
  readonly title: string;
  readonly detail: string;
}

const KINDS: Readonly<Record<ReferenceKind, string>> = {
  file: 'A file of the game',
  sim: 'A result of the Simulation Lab',
  playtest: 'A playtest, with its moves',
  save: 'A match that you saved',
  build: 'A build of the game',
};
const MOST = 30;

/** The `@` word that ends at the cursor, or `null`. */
export function findWord(text: string, cursor: number) {
  const match = /(?:^|[\s(])@((?:[a-z]+:)?(?:"[^"\n]*|[^\s"@]*))$/.exec(text.slice(0, cursor));
  const word = match?.[1];
  return word === undefined ? null : { start: cursor - word.length - 1, word };
}

/** What fits to a word: first the kinds, and then the things themselves. */
export function suggest(word: string, things: readonly Suggestion[]): Suggestion[] {
  const [, name, rest = ''] = /^([a-z]+):(.*)$/.exec(word) ?? [];
  const kind = REFERENCE_KINDS.find((known) => known === name);
  const words = (kind ? rest : word).replace(/^"/, '').toLowerCase().split(/\s+/).filter(Boolean);
  const fits = things.filter(
    (thing) =>
      (kind === undefined || thing.kind === kind) &&
      words.every((part) =>
        `${thing.title} ${thing.detail} ${thing.text}`.toLowerCase().includes(part),
      ),
  );
  if (kind) return fits.slice(0, MOST);
  const kinds = REFERENCE_KINDS.filter((known) => known.startsWith(word.toLowerCase())).map(
    (known) => ({ text: `@${known}:`, kind: known, title: `@${known}:`, detail: KINDS[known] }),
  );
  return [...kinds, ...(word === '' ? [] : fits)].slice(0, MOST);
}
