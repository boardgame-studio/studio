import { Dialog } from '@boardgame-studio/studio-pages/ui/dialog';
import type { Shortcut } from '@boardgame-studio/studio-pages';
import { ariaOf, SHORTCUTS, shortcutOf, textOf, type Command } from '../../shared/shortcuts.js';
import { Store, useStore } from './store.js';

const IS_MAC = navigator.platform.startsWith('Mac');

/** The keys of a command, for a hint on what does the same. */
export const keysOf = (id: Command): Shortcut => {
  const info = shortcutOf(id);
  return { text: textOf(info, IS_MAC), keys: ariaOf(info, IS_MAC) };
};
/** A tooltip with its keys, such as `Settings (⌘,)`. */
export const withKeys = (text: string, id: Command) => `${text} (${keysOf(id).text})`;

export const areShortcutsOpen = new Store(false);
/** The same keys open and close the window. */
export const toggleShortcuts = () => {
  areShortcutsOpen.set(!areShortcutsOpen.get());
};

/** All shortcuts. Each is a button too, so that the list is also a way to go somewhere. */
export function ShortcutsDialog({
  where,
  isThere = () => true,
  onCommand,
}: {
  /** The page that has the window. */
  where: 'game' | 'list';
  /** Whether a command leads somewhere now. */
  isThere?: (id: Command) => boolean;
  onCommand: (id: Command) => void;
}) {
  const isOpen = useStore(areShortcutsOpen);
  const shown = SHORTCUTS.filter(
    (own) => own.id !== 'shortcuts' && (own.where === 'both' || own.where === where),
  ).filter(({ id }) => isThere(id));
  const groups = [...new Set(shown.map(({ group }) => group))];
  return (
    <Dialog title="Keyboard shortcuts" open={isOpen} onOpenChange={areShortcutsOpen.set}>
      <p className="text-[15px] text-quiet">
        <Keys id="shortcuts" /> shows this list from everywhere, and closes it. You can also click a
        line.
      </p>
      {groups.map((group) => (
        <section key={group} className="grid gap-1">
          <h3 className="text-sm font-semibold text-quiet">{group}</h3>
          <ul>
            {shown
              .filter((own) => own.group === group)
              .map(({ id, title }) => (
                <li key={id}>
                  <button
                    type="button"
                    className="flex min-h-9 w-full items-center justify-between gap-4 rounded-md px-2 text-left text-[15px] hover:bg-raised"
                    onClick={() => {
                      areShortcutsOpen.set(false);
                      // After the window has given the focus back.
                      setTimeout(() => {
                        onCommand(id);
                      });
                    }}
                  >
                    {title}
                    <Keys id={id} />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </Dialog>
  );
}

const Keys = ({ id }: { id: Command }) => (
  <kbd className="rounded border border-line bg-page px-1.5 py-0.5 font-sans text-[13px] font-semibold whitespace-nowrap text-quiet">
    {keysOf(id).text}
  </kbd>
);
