import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { Store } from '../../ui/store.js';

/** The result on the page Simulation Lab. It stays open while other pages are shown. */
export const openResult = new Store<Pick<SimulationInfo, 'version' | 'name'> | null>(null);

/** The build that the list of results is filtered by, or `null`. */
export const labBuild = new Store<string | null>(null);

/** What the page Replays shows: the matches of people, or those of simulations. */
export const showsSimulations = new Store(false);

/** The simulation on the page Replays, by its key, and the build that its list is filtered by. */
export const watchedResult = new Store<{
  readonly build: string | null;
  readonly key: string | null;
}>({ build: null, key: null });

/** What each result is compared with, by the keys of both. It stays while other pages are shown. */
export const comparisons = new Store<Readonly<Record<string, string>>>({});
