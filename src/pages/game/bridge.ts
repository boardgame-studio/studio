import type { GameBridge } from '../../shared/bridge.js';

/** The main process of the app. */
export const { studio } = window as unknown as { readonly studio: GameBridge };
