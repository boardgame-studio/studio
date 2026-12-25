import type { GameFile } from './game-file.js';

export type PlaceKind =
  | 'settings'
  | 'rules'
  | 'bots'
  | 'metrics'
  | 'tutorial'
  | 'client'
  | 'assets'
  | 'guides'
  | 'tests'
  | 'analytics';

/** A folder or a file that the framework knows. */
export interface Place {
  kind: PlaceKind;
  name: string;
  /** A folder ends with `/`. */
  path: string;
  /** What to open there. `null` for a folder that only shows in the list. */
  file: string | null;
}

const CLIENTS: Readonly<Record<string, string>> = {
  dom: 'HTML',
  pixi: 'Pixi',
  three: '3D',
  terminal: 'Terminal',
};

/**
 * The places that this game has: where its `game.json` says, else the standard ones. The build
 * checks them. This only finds what is there, so a mistake in `game.json` leaves a place out.
 */
export function placesOf(files: readonly GameFile[], gameJson: string | null): Place[] {
  const settings = parseSettings(gameJson);
  const paths = new Set(files.map(({ path }) => path));
  const places: Place[] = [];
  const add = (kind: PlaceKind, name: string, path: string, file: string | null) => {
    const exists = path.endsWith('/')
      ? files.some((other) => other.path.startsWith(path))
      : paths.has(path);
    if (exists)
      places.push({ kind, name, path, file: file !== null && paths.has(file) ? file : null });
  };
  /** A module `index.ts` stands for its folder, any other for itself. */
  const addModule = (kind: PlaceKind, name: string, module: string) => {
    add(kind, name, module.replace(/(?<=\/)index\.\w+$/, ''), module);
  };

  add('settings', 'Settings', 'game.json', 'game.json');
  for (const [kind, name] of [
    ['rules', 'Rules'],
    ['bots', 'Bots'],
    ['metrics', 'Metrics'],
    ['tutorial', 'Tutorial'],
  ] as const) {
    addModule(kind, name, textIn(settings, kind) ?? `core/src/${kind}/index.ts`);
  }
  for (const { name, module } of clientsOf(settings) ?? standardClients(files)) {
    // The whole folder of the client, such as `client/dom/`, also its tests.
    add('client', name, module.replace(/(?:src\/)?[^/]+$/, ''), module);
  }
  add('assets', 'Assets', folder(textIn(settings, 'assets') ?? 'client/assets'), null);
  add('guides', 'Guides', 'docs/guides/', 'docs/guides/rules.md');
  add('tests', 'Tests', 'core/test/', null);
  add('analytics', 'Charts', 'analytics.json', 'analytics.json');
  return places;
}

/** The clients that a `game.json` need not name, in the order of the build. */
export function standardClients(
  files: readonly GameFile[],
): { name: string; kind: 'browser' | 'terminal'; module: string }[] {
  const known = Object.keys(CLIENTS);
  return files
    .flatMap(({ path }) => {
      const id = /^client\/([^/]+)\/src\/index\.ts$/.exec(path)?.[1];
      return id === undefined || id === 'shared' || id === 'assets' ? [] : [{ id, path }];
    })
    .sort((a, b) => rank(known, a.id) - rank(known, b.id))
    .map(({ id, path }) => ({
      name: CLIENTS[id] ?? id,
      kind: id === 'terminal' ? 'terminal' : 'browser',
      module: path,
    }));
}

const rank = (known: readonly string[], id: string) =>
  known.includes(id) ? known.indexOf(id) : known.length;

const folder = (path: string) => `${path.replace(/\/+$/, '')}/`;

/** The fields of a `game.json`. None when it cannot be read. */
export function parseSettings(text: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function textIn(settings: Record<string, unknown>, key: string): string | null {
  const value = settings[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

function clientsOf(settings: Record<string, unknown>): { name: string; module: string }[] | null {
  if (!Array.isArray(settings.clients)) return null;
  return (settings.clients as unknown[]).flatMap((client) => {
    const { name, module } = (client ?? {}) as { name?: unknown; module?: unknown };
    return typeof name === 'string' && typeof module === 'string' ? [{ name, module }] : [];
  });
}
