import * as monaco from 'monaco-editor';
import { read, work } from '../bridge.js';

// From this site, never from a CDN. Each worker is a file of its own.
self.MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    if (label === 'typescript' || label === 'javascript') {
      return new Worker(new URL('./workers/typescript.ts', import.meta.url), { type: 'module' });
    }
    if (label === 'json') {
      return new Worker(new URL('./workers/json.ts', import.meta.url), { type: 'module' });
    }
    return new Worker(new URL('./workers/editor.ts', import.meta.url), { type: 'module' });
  },
};

const ts = monaco.typescript;

// No `baseUrl` or `paths`: TypeScript, in Monaco's worker, hangs resolving packages against a
// `file:///` base. The game's own packages are linked with stub files instead (linkWorkspace).
ts.typescriptDefaults.setCompilerOptions({
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  // TypeScript's `bundler` resolution, which reads `exports` as our packages publish them.
  // Monaco's own list of names does not have it.
  // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment
  moduleResolution: 100 as monaco.typescript.ModuleResolutionKind,
  // As the games of this project have it, on top of `strict`.
  strict: true,
  exactOptionalPropertyTypes: true,
  noUncheckedIndexedAccess: true,
  allowNonTsExtensions: true,
  allowImportingTsExtensions: true,
  noEmit: true,
});
ts.typescriptDefaults.setEagerModelSync(true);
// "Untyped function calls may not accept type arguments": only the packages that are not checked
// here, such as the tools for tests, have no types.
ts.typescriptDefaults.setDiagnosticsOptions({ diagnosticCodesToIgnore: [2347] });

// The theme's colors, once: Monaco draws by itself and takes only values.
const theme = getComputedStyle(document.documentElement);
const color = (name: string) => theme.getPropertyValue(`--color-${name}`).trim();
monaco.editor.defineTheme('studio', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'keyword', foreground: color('make-ink').slice(1) },
    { token: 'type.identifier', foreground: 'f0b886' },
    { token: 'string', foreground: '9ad6a8' },
    { token: 'comment', foreground: color('quiet').slice(1) },
  ],
  colors: {
    'editor.background': color('page'),
    'editor.foreground': color('ink'),
    'editorLineNumber.foreground': color('edge'),
    'editorWidget.background': color('raised'),
    'editorHoverWidget.background': color('raised'),
    // Faint enough to read the code on them.
    'diffEditor.insertedLineBackground': '#5fd3971f',
    'diffEditor.insertedTextBackground': '#5fd39714',
    'diffEditor.removedLineBackground': '#ff8f851f',
    'diffEditor.removedTextBackground': '#ff8f8514',
  },
});

export const LOOK = {
  automaticLayout: true,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  theme: 'studio',
  fontFamily: theme.getPropertyValue('--font-mono').trim(),
  fontSize: 14,
} as const;

/**
 * Starts the worker of TypeScript again, for when all files are new. One that runs already takes
 * them one by one, and reports hundreds of problems that are none until it has them all.
 */
export function restartTypeScript(): void {
  // Monaco ends it at each change of its settings, also when they stay the same.
  ts.typescriptDefaults.setCompilerOptions(ts.typescriptDefaults.getCompilerOptions());
}

export const uriOf = (path: string) => monaco.Uri.parse(`file:///${path}`);

let types: Promise<void> | null = null;
/** The packages that the editor has types of. */
const known = new Set<string>();

/** Gives the editor the types of the packages that a game may import, once. */
export function loadTypes(): Promise<void> {
  types ??= read(work.readTypes()).then((files) => {
    for (const path of Object.keys(files)) {
      const name = packageOf(path.slice('file:///node_modules/'.length));
      if (name !== null) known.add(name);
    }
    ts.typescriptDefaults.setExtraLibs(
      Object.entries(files).map(([filePath, content]) => ({ filePath, content })),
    );
  });
  return types;
}

let linked: { dispose(): void }[] = [];

/** The package that an import names; `null` for a file of the game. */
function packageOf(specifier: string): string | null {
  return /^(@[^/]+\/[^/]+|[^@./][^/]*)/.exec(specifier)?.[0] ?? null;
}

/** Packages from outside that the source uses and that the editor knows nothing about. */
let unknown = new Set<string>();
/** The files that use them, by URI. */
let unsure = new Set<string>();

export const packagesNotChecked = () => [...unknown].sort();

/**
 * Errors that only say that a type is not known, which is no news in a file that uses a package
 * without types here: an `any` or `unknown`, or a name that is no type or namespace.
 */
const UNSURE = new Set('2503 2571 2694 2709 2749 7005 7006 7019 7031 7034 7053 18046'.split(' '));

const isSure = ({ code, message }: monaco.editor.IMarker) =>
  !(typeof code === 'string' && UNSURE.has(code)) &&
  !(code === '2339' && message.endsWith("on type 'unknown'."));

monaco.editor.onDidChangeMarkers((uris) => {
  for (const uri of uris) {
    const model = unsure.has(uri.toString()) ? monaco.editor.getModel(uri) : null;
    if (model === null) continue;
    const markers = monaco.editor.getModelMarkers({ resource: uri, owner: 'typescript' });
    const sure = markers.filter(isSure);
    if (sure.length < markers.length) monaco.editor.setModelMarkers(model, 'typescript', sure);
  }
});

const IMPORT = /\b(?:from|import)\s*\(?\s*['"]([^'"\n]+)['"]/g;

/** What Node adds beside its modules, for a test that reads files. */
const NODE = `interface ImportMeta { readonly dirname: string; readonly filename: string }
declare const process: any;
declare const Buffer: any;
`;

/** Makes every import of a package without types an `any`, instead of an error. */
function allowUnknown(textOf: ReadonlyMap<string, string>, own: ReadonlySet<string>): string {
  unknown = new Set();
  unsure = new Set();
  const modules = new Set<string>();
  for (const [path, text] of textOf) {
    if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
    for (const [, specifier = ''] of text.matchAll(IMPORT)) {
      const name = packageOf(specifier);
      if (name === null || known.has(name) || own.has(name)) continue;
      unknown.add(name);
      unsure.add(uriOf(path).toString());
      modules.add(specifier);
    }
  }
  const nodes = [...modules].some((name) => name.startsWith('node:')) ? NODE : '';
  return nodes + [...modules].map((name) => `declare module ${JSON.stringify(name)};\n`).join('');
}

/** The type of a JSON file, as TypeScript itself would read it. */
function typeOfJson(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return `(${[...new Set(value.map(typeOfJson))].join(' | ') || 'never'})[]`;
  }
  if (typeof value !== 'object') return typeof value;
  const fields = Object.entries(value).map(
    ([key, item]) => `${JSON.stringify(key)}: ${typeOfJson(item)};`,
  );
  return `{ ${fields.join(' ')} }`;
}

/** Monaco's TypeScript reads no JSON, so its types stand beside it. */
function jsonTypes(path: string, text: string): string | null {
  if (!path.endsWith('.json')) return null;
  try {
    return `declare const value: ${typeOfJson(JSON.parse(text))};\nexport default value;\n`;
  } catch {
    return null;
  }
}

/**
 * Lets `import 'tic-tac-toe/rules'` find the game's own package, as a pnpm workspace links it: a
 * stub under `node_modules/<name>/` re-exports the file that the package.json's `exports` names.
 * Also gives types to JSON files, and to packages that the editor does not know.
 */
export function linkWorkspace(textOf: ReadonlyMap<string, string>): void {
  for (const disposable of linked) disposable.dispose();
  const exported = [...textOf].flatMap(([path, text]) => exportsOf(path, text));
  const add = (path: string, content: string) =>
    ts.typescriptDefaults.addExtraLib(content, `file:///${path}`);
  linked = [
    add('packages-without-types.d.ts', allowUnknown(textOf, new Set(exported.map((e) => e.name)))),
    ...[...textOf].flatMap(([path, text]) => {
      const content = jsonTypes(path, text);
      return content === null ? [] : [add(`${path}.d.ts`, content)];
    }),
    ...exported.map(({ name, subpath, target }) => {
      const stub = `node_modules/${name}/${subpath === '' ? 'index' : subpath}.d.ts`;
      const up = '../'.repeat(stub.split('/').length - 1);
      const from = JSON.stringify(`${up}${target}`);
      const hasDefault = /\bexport\s+default\b/.test(textOf.get(target) ?? '');
      const content = `export * from ${from};\n${hasDefault ? `export { default } from ${from};\n` : ''}`;
      return add(stub, content);
    }),
  ];
}

interface WorkspaceExport {
  name: string;
  /** `''` for the package itself, `rules` for `tic-tac-toe/rules`. */
  subpath: string;
  /** The file it points at, from the root of the source. */
  target: string;
}

/** The exports of a package.json, each with the file it points at; none for other files. */
function exportsOf(path: string, text: string): WorkspaceExport[] {
  if (path !== 'package.json' && !path.endsWith('/package.json')) return [];
  let manifest: { name?: unknown; exports?: unknown; main?: unknown; types?: unknown };
  try {
    manifest = JSON.parse(text) as typeof manifest;
  } catch {
    return [];
  }
  const { name } = manifest;
  if (typeof name !== 'string') return [];
  const folder = path.slice(0, -'package.json'.length);
  const listed = manifest.exports;
  const entries: [string, unknown][] =
    typeof listed === 'object' &&
    listed !== null &&
    Object.keys(listed).some((key) => key.startsWith('.'))
      ? Object.entries(listed)
      : [['.', listed ?? manifest.types ?? manifest.main ?? './src/index.ts']];
  return entries.flatMap(([key, value]) => {
    const file = fileOf(value);
    if (file === null || key.includes('*')) return [];
    return [
      {
        name,
        subpath: key === '.' ? '' : key.replace(/^\.\//, ''),
        target: folder + file.replace(/^\.\//, ''),
      },
    ];
  });
}

/** The file of one export condition, such as `"./src/index.ts"` or `{ "types": … }`. */
function fileOf(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value !== 'object' || value === null) return null;
  const conditions = value as Record<string, unknown>;
  for (const key of ['types', 'import', 'default']) {
    const file = fileOf(conditions[key]);
    if (file !== null) return file;
  }
  return null;
}

export { monaco };
