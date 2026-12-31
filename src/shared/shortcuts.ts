/** What a shortcut does. A page of the game has its own `id`. */
export type Command =
  | 'code'
  | 'builds'
  | 'simulation-lab'
  | 'playtest'
  | 'replays'
  | 'analytics'
  | 'aida'
  | 'settings'
  | 'choose-project'
  | 'projects'
  | 'new-project'
  | 'studio-settings'
  | 'fold-menu'
  | 'shortcuts'
  | 'close-tab'
  | 'next-tab'
  | 'previous-tab'
  | 'save';

export interface ShortcutInfo {
  readonly id: Command;
  readonly title: string;
  readonly group: 'Pages of a game' | 'Everywhere' | 'Code editor';
  /** As Electron writes it. `CmdOrCtrl` is the Command key on a Mac. */
  readonly keys: string;
  /** Where it works: in an open game, in the list of projects, or in both. */
  readonly where: 'game' | 'list' | 'both';
}

const page = (id: Command, title: string, number: number): ShortcutInfo => ({
  id,
  title,
  group: 'Pages of a game',
  keys: `CmdOrCtrl+${number}`,
  where: 'game',
});

/**
 * All shortcuts of the app. The main process listens for them, so that they also work while the focus
 * is in a game, whose page is not ours. The numbers follow the order of the pages in the menu.
 */
export const SHORTCUTS: readonly ShortcutInfo[] = [
  page('code', 'Code', 1),
  page('builds', 'Builds', 2),
  page('simulation-lab', 'Simulation Lab', 3),
  page('playtest', 'Playtest', 4),
  page('replays', 'Replays', 5),
  page('analytics', 'Analytics', 6),
  page('aida', 'AIDA', 7),
  page('settings', 'Settings of the game', 8),
  {
    id: 'shortcuts',
    title: 'Keyboard Shortcuts',
    group: 'Everywhere',
    keys: 'CmdOrCtrl+K',
    where: 'both',
  },
  {
    id: 'choose-project',
    title: 'Choose Another Project',
    group: 'Everywhere',
    keys: 'CmdOrCtrl+P',
    where: 'game',
  },
  {
    id: 'projects',
    title: 'All Your Projects',
    group: 'Everywhere',
    keys: 'CmdOrCtrl+Shift+P',
    where: 'game',
  },
  {
    id: 'new-project',
    title: 'New Game',
    group: 'Everywhere',
    keys: 'CmdOrCtrl+N',
    where: 'list',
  },
  {
    id: 'fold-menu',
    title: 'Fold or Open the Menu',
    group: 'Everywhere',
    keys: 'CmdOrCtrl+B',
    where: 'game',
  },
  {
    id: 'studio-settings',
    title: 'Settings of the Studio',
    group: 'Everywhere',
    keys: 'CmdOrCtrl+,',
    where: 'both',
  },
  { id: 'save', title: 'Save All Files', group: 'Code editor', keys: 'CmdOrCtrl+S', where: 'game' },
  {
    id: 'close-tab',
    title: 'Close Tab',
    group: 'Code editor',
    keys: 'CmdOrCtrl+W',
    where: 'game',
  },
  { id: 'next-tab', title: 'Next Tab', group: 'Code editor', keys: 'Ctrl+Tab', where: 'game' },
  {
    id: 'previous-tab',
    title: 'Previous Tab',
    group: 'Code editor',
    keys: 'Ctrl+Shift+Tab',
    where: 'game',
  },
];

export function shortcutOf(id: Command): ShortcutInfo {
  const found = SHORTCUTS.find((own) => own.id === id);
  if (!found) throw new Error(`There is no shortcut for ${id}.`);
  return found;
}

export const isCommand = (id: unknown): id is Command => SHORTCUTS.some((own) => own.id === id);

const MAC: Readonly<Record<string, string>> = { CmdOrCtrl: '⌘', Ctrl: '⌃', Shift: '⇧', Tab: '⇥' };

/** The keys as people read them: `⇧⌘P` on a Mac, else `Ctrl+Shift+P`. */
export function textOf({ keys }: Pick<ShortcutInfo, 'keys'>, isMac: boolean): string {
  const parts = keys.split('+');
  if (!isMac) return parts.map((part) => (part === 'CmdOrCtrl' ? 'Ctrl' : part)).join('+');
  // A Mac has its own order: Control, Shift, Command, and then the key.
  const order = ['Ctrl', 'Shift', 'CmdOrCtrl'];
  const place = (part: string) => (order.includes(part) ? order.indexOf(part) : order.length);
  return parts
    .toSorted((a, b) => place(a) - place(b))
    .map((part) => MAC[part] ?? part)
    .join('');
}

/** The keys for `aria-keyshortcuts`. */
export const ariaOf = ({ keys }: Pick<ShortcutInfo, 'keys'>, isMac: boolean): string =>
  keys.replace('CmdOrCtrl', isMac ? 'Meta' : 'Control').replace('Ctrl', 'Control');

/** A key that was pressed, as Electron tells it. */
export interface PressedKey {
  readonly key: string;
  readonly code: string;
  readonly control: boolean;
  readonly meta: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
}

/** The command of a pressed key, or `null`. */
export function commandOf(pressed: PressedKey, isMac: boolean): Command | null {
  if (pressed.alt) return null;
  const found = SHORTCUTS.find(({ keys }) => {
    const parts = keys.split('+');
    const key = parts.at(-1) ?? '';
    const isMain = parts.includes('CmdOrCtrl');
    // Another alphabet has other letters on the same keys, and some keyboards need Shift for a number.
    const isKey =
      pressed.key.toLowerCase() === key.toLowerCase() ||
      pressed.code === `Digit${key}` ||
      (!/^\p{ASCII}+$/u.test(pressed.key) && pressed.code === `Key${key}`);
    return (
      isKey &&
      pressed.shift === parts.includes('Shift') &&
      pressed.meta === (isMain && isMac) &&
      pressed.control === (parts.includes('Ctrl') || (isMain && !isMac))
    );
  });
  return found?.id ?? null;
}
