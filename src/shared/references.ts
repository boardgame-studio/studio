// How a message to the AI Design Agent refers to things of the game, such as `@file:core/deck.ts#12`.

/** What a message can refer to. */
export const REFERENCE_KINDS = ['file', 'sim', 'playtest', 'save', 'build'] as const;
export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

export interface Reference {
  readonly kind: ReferenceKind;
  /** The path of a file or a folder, the version of a build, or the version and the name: `0.3.0/first`. */
  readonly target: string;
  /** The line of a file, the match of a simulation or the move of a match, from 1. */
  readonly at: number | null;
}

const PATTERN = new RegExp(
  String.raw`(?<![\w@])@(${REFERENCE_KINDS.join('|')}):(?:"([^"\n]+)"|([^\s"#]*[^\s"#.,;:!?()]))(?:#(\d+))?`,
  'g',
);

/** Splits a message into its texts and what it refers to. */
export function splitReferences(message: string): (string | Reference)[] {
  const parts: (string | Reference)[] = [];
  let end = 0;
  for (const match of message.matchAll(PATTERN)) {
    if (match.index > end) parts.push(message.slice(end, match.index));
    const [whole, kind, quoted, plain, at] = match;
    parts.push({
      kind: kind as ReferenceKind,
      target: quoted ?? plain ?? '',
      at: at === undefined ? null : Number(at),
    });
    end = match.index + whole.length;
  }
  if (end < message.length) parts.push(message.slice(end));
  return parts;
}

export function writeReference({ kind, target, at }: Reference): string {
  const isPlain = /^[^\s"#]*[^\s"#.,;:!?()]$/.test(target);
  return `@${kind}:${isPlain ? target : `"${target}"`}${at === null ? '' : `#${at}`}`;
}

/** The version and the name of a result or a match. */
export function splitTarget(target: string): { readonly version: string; readonly name: string } {
  const at = target.indexOf('/');
  return at === -1
    ? { version: target, name: '' }
    : { version: target.slice(0, at), name: target.slice(at + 1) };
}
