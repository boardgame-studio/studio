import type { SimulationInfo } from '@boardgame-studio/studio-protocol';
import { Store } from '../store.js';

/** The result on the page Simulation Lab. It stays open while the designer watches a match of it. */
export const openResult = new Store<Pick<SimulationInfo, 'version' | 'name'> | null>(null);
