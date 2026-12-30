import type { GameBridge } from '../../shared/bridge.js';
import type { WorkBridge } from '../../shared/work.js';

export { Conflict, read } from '../profile/bridge.js';

export const { studio } = window as unknown as { readonly studio: GameBridge };
export const work: WorkBridge = studio.work;
