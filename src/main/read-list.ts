import {
  findGames,
  GameIds,
  isBundle,
  type Library,
  readManifest,
} from '@boardgame-studio/studio-project';
import type { GameEntry, LibraryFolder } from '@boardgame-studio/studio-protocol';

/** Finds the games in the folders of the designer. This only reads files, and runs no code. */
export function readList(library: Pick<Library, 'folders'>): LibraryFolder[] {
  const ids = new GameIds();
  return library.folders.map((folder) => ({
    folder,
    games: findGames(folder).map((game) => describe(game, ids.idOf(game))),
  }));
}

/**
 * Does not look at the version of the core, unlike the list of `bgs`: the `bgs` of the game says
 * whether it fits when the game opens (`CONTRACT_VERSION`).
 */
function describe(folder: string, id: string): GameEntry {
  const entry = { id, folder, name: null, description: null };
  if (isBundle(folder)) {
    return { ...entry, problem: 'This is a finished build. Open the folder of the game instead.' };
  }
  try {
    const { name, description } = readManifest(folder);
    return { ...entry, name, description, problem: null };
  } catch (error) {
    return { ...entry, problem: error instanceof Error ? error.message : String(error) };
  }
}
