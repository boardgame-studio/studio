import type { GameEntry } from '@boardgame-studio/studio-protocol';

/** The name of a game, or of its folder when `game.json` cannot be read. */
export const nameOfGame = ({ name, folder }: Pick<GameEntry, 'name' | 'folder'>): string =>
  name ?? folder.split(/[/\\]/).at(-1) ?? folder;
