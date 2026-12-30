import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import {
  checkPackages,
  explain,
  installPackages,
  listPackages,
  readProgress,
} from '../src/main/packages.js';
import { findSandboxProblem, runInstaller } from '../src/main/sandbox.js';
import { startFakeRegistry } from './fake-registry.js';
import { createFolder } from './folder.js';

const problem = await findSandboxProblem();
const CLI = { name: '@boardgame-studio/studio-cli', version: '1.0.0' };

/** Makes a game with a package for its rules, which asks for these packages. */
function createGame(dependencies: Readonly<Record<string, string>>): string {
  const folder = createFolder();
  const write = (file: string, value: unknown) => {
    mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    writeFileSync(path.join(folder, file), JSON.stringify(value));
  };
  write('game.json', {});
  write('package.json', { private: true, devDependencies: { [CLI.name]: CLI.version } });
  write('core/package.json', { name: 'dice', version: '1.0.0', dependencies });
  write('client/package.json', { name: 'dice-client', dependencies: { dice: 'workspace:*' } });
  writeFileSync(path.join(folder, 'pnpm-workspace.yaml'), 'packages:\n  - core\n  - client\n');
  return folder;
}

function install(folder: string, registry: string, home = createFolder()): Promise<void> {
  const { signal } = new AbortController();
  return installPackages(folder, { home, signal, registry, onProgress: () => undefined });
}

describe('checkPackages', () => {
  it('leaves a core alone that is linked from a folder beside the game', () => {
    const [folder, core] = [createGame({}), createFolder()];
    writeFileSync(path.join(core, 'package.json'), JSON.stringify(CLI));
    mkdirSync(path.join(folder, 'node_modules/@boardgame-studio'), { recursive: true });
    mkdirSync(path.join(folder, 'node_modules/.pnpm'));
    symlinkSync(core, path.join(folder, 'node_modules', CLI.name), 'dir');
    mkdirSync(path.join(folder, 'client/node_modules'));
    symlinkSync(path.join(folder, 'core'), path.join(folder, 'client/node_modules/dice'), 'dir');
    writeFileSync(path.join(folder, 'pnpm-lock.yaml'), 'from: npm');
    writeFileSync(path.join(folder, 'node_modules/.pnpm/lock.yaml'), 'from: link');
    expect(checkPackages(folder)).toBe('ready');
  });
});

describe('installPackages', { timeout: 60_000 }, () => {
  it('installs what a new game asks for, and writes its lockfile', async () => {
    const registry = await startFakeRegistry([CLI, { name: 'cards', version: '2.0.0' }]);
    const folder = createGame({ cards: '^2.0.0' });
    expect(checkPackages(folder)).toBe('missing');
    await install(folder, registry);
    expect(checkPackages(folder)).toBe('ready');
    expect(listPackages(folder)).toEqual([
      { name: CLI.name, version: '1.0.0' },
      { name: 'cards', version: '2.0.0' },
    ]);
    expect(readdirSync(folder).sort()).toEqual(
      [
        'client',
        'core',
        'game.json',
        'node_modules',
        'package.json',
        'pnpm-lock.yaml',
        'pnpm-workspace.yaml',
      ].sort(),
    );
  });

  it('sees that a game asks for something else, and installs that', async () => {
    const registry = await startFakeRegistry([
      CLI,
      { name: 'cards', version: '2.0.0' },
      { name: 'dice-box', version: '1.0.0' },
    ]);
    const folder = createGame({ cards: '2.0.0' });
    const home = createFolder();
    await install(folder, registry, home);
    const file = path.join(folder, 'core/package.json');
    writeFileSync(
      file,
      JSON.stringify({ name: 'dice', dependencies: { cards: '2.0.0', 'dice-box': '1.0.0' } }),
    );
    expect(checkPackages(folder)).toBe('changed');
    await install(folder, registry, home);
    expect(checkPackages(folder)).toBe('ready');
    // As after `git pull`.
    writeFileSync(path.join(folder, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
    expect(checkPackages(folder)).toBe('changed');
  });

  it('runs no script of a package and no hook of a game', async () => {
    const registry = await startFakeRegistry([
      CLI,
      {
        name: 'cards',
        version: '2.0.0',
        scripts: { preinstall: 'touch ran', install: 'touch ran', postinstall: 'touch ran' },
        // Editors and Git look for such files, but not in the packages.
        files: { '.vscode/settings.json': '{}', '.idea/a.xml': '', '.mcp.json': '{}' },
      },
    ]);
    const folder = createGame({ cards: '2.0.0' });
    const ran = path.join(folder, 'node_modules/ran');
    const hook = `require('node:fs').writeFileSync(${JSON.stringify(ran)}, ''); module.exports = {};`;
    writeFileSync(path.join(folder, '.pnpmfile.cjs'), hook);
    const manifest = path.join(folder, 'package.json');
    writeFileSync(
      manifest,
      JSON.stringify({
        private: true,
        packageManager: 'pnpm@9.0.0',
        scripts: { preinstall: `touch ${ran}`, postinstall: `touch ${ran}` },
        devDependencies: { [CLI.name]: CLI.version },
      }),
    );
    writeFileSync(
      path.join(folder, 'pnpm-workspace.yaml'),
      'packages:\n  - core\nallowBuilds:\n  cards: true\ndangerouslyAllowAllBuilds: true\n',
    );
    await install(folder, registry);
    expect(existsSync(ran)).toBe(false);
    const cards = path.join(folder, 'core/node_modules/cards');
    expect(existsSync(path.join(cards, 'ran'))).toBe(false);
    expect(existsSync(path.join(cards, '.vscode/settings.json'))).toBe(true);
  });

  it('refuses a package from today, but not one of ours', async () => {
    const registry = await startFakeRegistry([
      { ...CLI, age: 0 },
      { name: 'cards', version: '2.0.0' },
      { name: 'cards', version: '2.0.1', age: 0 },
    ]);
    const older = createGame({ cards: '^2.0.0' });
    await install(older, registry);
    expect(listPackages(older)).toContainEqual({ name: 'cards', version: '2.0.0' });
    await expect(install(createGame({ cards: '2.0.1' }), registry)).rejects.toThrow(
      /less than a day ago/,
    );
  });

  it('follows no link out of the game', async () => {
    const registry = await startFakeRegistry([CLI]);
    const folder = createGame({});
    const other = createFolder();
    symlinkSync(other, path.join(folder, 'core/node_modules'), 'junction');
    await expect(install(folder, registry)).rejects.toThrow(/is a link/);
    expect(readdirSync(other)).toEqual([]);
  });

  it('leaves the packages of npm and others alone', async () => {
    const folder = createGame({});
    writeFileSync(path.join(folder, 'package-lock.json'), '{}');
    await expect(install(folder, 'http://127.0.0.1:1/')).rejects.toThrow(/with npm/);
  });

  it('can be cancelled', async () => {
    // It takes the question, and never answers.
    const server = createServer(() => {
      stop.abort();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    onTestFinished(() => {
      server.closeAllConnections();
      server.close();
    });
    const stop = new AbortController();
    const folder = createGame({});
    await expect(
      installPackages(folder, {
        home: createFolder(),
        signal: stop.signal,
        onProgress: () => undefined,
        registry: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
      }),
    ).rejects.toThrow('cancelled');
    expect(stop.signal.aborted).toBe(true);
    expect(existsSync(path.join(folder, 'pnpm-lock.yaml'))).toBe(false);
  });

  describe.skipIf(problem !== null)('in the sandbox', () => {
    it('writes and reads nothing outside the game', async () => {
      const registry = await startFakeRegistry([CLI]);
      const other = createFolder();
      writeFileSync(path.join(other, 'package.json'), '{"name":"secret","version":"1.0.0"}');
      const reads = createGame({ secret: `file:${other}` });
      await expect(install(reads, registry)).rejects.toThrow();
      const writes = createGame({});
      const place = path.join(other, 'modules');
      writeFileSync(
        path.join(writes, 'pnpm-workspace.yaml'),
        `packages:\n  - core\nvirtualStoreDir: ${place}\n`,
      );
      await expect(install(writes, registry)).rejects.toThrow();
      expect(existsSync(place)).toBe(false);
    });

    it('does not see the other files of the app', async () => {
      const registry = await startFakeRegistry([CLI]);
      const home = createFolder();
      writeFileSync(path.join(home, 'keys.json'), 'secret');
      await install(createGame({}), registry, home);
      const { child } = await runInstaller({
        args: [
          '-e',
          `console.log(require('node:fs').readFileSync(process.argv[1], 'utf8'))`,
          path.join(home, 'keys.json'),
        ],
        cwd: home,
        read: [path.join(home, 'packages')],
        write: [path.join(home, 'packages')],
        website: '127.0.0.1',
      });
      let said = '';
      child.stdout?.setEncoding('utf8').on('data', (text: string) => (said += text));
      child.stderr?.resume();
      const code = await new Promise((resolve) => child.on('close', resolve));
      expect(said).toBe('');
      expect(code).not.toBe(0);
    });

    it('reaches no other website', async () => {
      const registry = await startFakeRegistry([CLI]);
      const folder = createGame({ cards: 'https://example.com/cards.tgz' });
      await expect(install(folder, registry)).rejects.toThrow(/another website/);
    });

    it('shares no file with the store', async () => {
      const registry = await startFakeRegistry([CLI]);
      const folder = createGame({});
      await install(folder, registry);
      const file = path.join(folder, 'node_modules', CLI.name, 'package.json');
      expect(statSync(file).nlink).toBe(1);
      expect(readFileSync(file, 'utf8')).toContain(CLI.name);
    });
  });
});

it('tells how far the installation is', () => {
  expect(readProgress('Scope: all 3 workspace projects')).toBeNull();
  expect(readProgress('Progress: resolved 5, reused 0, downloaded 0, added 0')).toBe(
    'Found 5 packages',
  );
  expect(
    readProgress(
      'Progress: resolved 5, reused 0, downloaded 0, added 0\nProgress: resolved 5, reused 1, downloaded 2, added 0',
    ),
  ).toBe('Got 3 of 5 packages');
  expect(readProgress('Progress: resolved 5, reused 1, downloaded 4, added 4, done')).toBe(
    'Installed 4 of 5 packages',
  );
});

it('explains why an installation failed', () => {
  expect(explain('getaddrinfo ENOTFOUND registry.npmjs.org')).toMatch(/^registry.npmjs.org does/);
  expect(explain('Progress: resolved 1\nSomething\n    at file.js:1')).toBe(
    'The packages could not be installed.\n\nSomething',
  );
});
