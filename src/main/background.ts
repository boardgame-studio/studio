import { app } from 'electron';

/**
 * Whether the app works without a window on the screen, for its tests. Then the developer can go on
 * working: the app takes no focus, and is not in the Dock.
 */
export const isInBackground = process.env.STUDIO_BACKGROUND === '1';

/** Call it before the app is ready. */
export function prepareBackground(): void {
  if (!isInBackground) return;
  if (process.platform === 'darwin') app.setActivationPolicy('accessory');
  // Otherwise the pages would be slow, or stop, because nobody can see them.
  for (const name of [
    'disable-renderer-backgrounding',
    'disable-background-timer-throttling',
    'disable-backgrounding-occluded-windows',
  ]) {
    app.commandLine.appendSwitch(name);
  }
}
