/** The longest name of a new game. */
export const LONGEST_NAME = 80;

/** The folder for a game with this name. A name without letters from a to z gets a general one. */
export function toFolderName(name: string): string {
  const words = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{Mark}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[-\d]+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return words === '' ? 'new-game' : words;
}
