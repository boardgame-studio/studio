import { showKeys } from '@boardgame-studio/studio-pages';
import { useEffect, useState } from 'react';
import type { ProfileBridge } from '../../shared/bridge.js';
import { SHORTCUTS, type Command } from '../../shared/shortcuts.js';
import { keysOf } from './shortcuts-dialog.js';

/** Who copies a text is quicker than this, and sees nothing, in milliseconds. */
const WAIT = 150;
/** The menu of a game shows the keys of its pages itself, and these. */
const IN_MENU: readonly Command[] = ['choose-project', 'fold-menu'];

/**
 * Shows all shortcuts with the command key while it is held: those of the menu in the menu, and the
 * others at the bottom of the window.
 */
export function ShortcutHints({
  studio,
  where,
  isThere = () => true,
}: {
  studio: Pick<ProfileBridge, 'onCommandKey'>;
  where: 'game' | 'list';
  /** Whether a command does something now. */
  isThere?: (id: Command) => boolean;
}) {
  const [areShown, setShown] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (next: boolean) => {
      showKeys(next);
      setShown(next);
    };
    const stop = studio.onCommandKey((isHeld) => {
      clearTimeout(timer);
      if (!isHeld) show(false);
      else
        timer = setTimeout(() => {
          show(true);
        }, WAIT);
    });
    return () => {
      clearTimeout(timer);
      showKeys(false);
      stop();
    };
  }, [studio]);
  if (!areShown) return null;
  const others = SHORTCUTS.filter(
    ({ id, keys, group, where: place }) =>
      keys.startsWith('CmdOrCtrl') &&
      group !== 'Pages of a game' &&
      !IN_MENU.includes(id) &&
      (place === 'both' || place === where) &&
      isThere(id),
  );
  return (
    <div className="site pointer-events-none fixed inset-x-0 bottom-5 z-60 flex justify-center px-4">
      <ul
        aria-label="Shortcuts"
        className="flex flex-wrap justify-center gap-x-5 gap-y-2 rounded-xl border border-line bg-raised px-5 py-3 text-[15px] shadow-(--shadow)"
      >
        {others.map(({ id, title }) => (
          <li key={id} className="flex items-center gap-2">
            <kbd className="keys">{keysOf(id).text}</kbd>
            {title}
          </li>
        ))}
      </ul>
    </div>
  );
}
