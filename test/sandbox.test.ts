import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { findSandboxProblem, runGameProgram } from '../src/main/sandbox.js';
import { createFolder } from './folder.js';

const problem = await findSandboxProblem();

function createGame(): string {
  const folder = createFolder();
  writeFileSync(path.join(folder, 'game.json'), '{}');
  mkdirSync(path.join(folder, 'node_modules'));
  return folder;
}

/** Runs the body of an async function in the sandbox of a game, and gives what it returned. */
async function run(folder: string, code: string): Promise<unknown> {
  const file = path.join(folder, 'program.mjs');
  writeFileSync(
    file,
    `import fs from 'node:fs'; import net from 'node:net'; import { execFileSync } from 'node:child_process';
    try { console.log(JSON.stringify((await (async () => { ${code} })()) ?? 'done')); }
    catch (error) { console.log(JSON.stringify('blocked: ' + (error.cause?.code ?? error.code ?? error.status))); }
    process.exit(0);`,
  );
  const { child } = await runGameProgram({ folder, args: [file], cwd: folder });
  let said = '';
  let wrong = '';
  child.stdout?.setEncoding('utf8').on('data', (text: string) => (said += text));
  child.stderr?.setEncoding('utf8').on('data', (text: string) => (wrong += text));
  await new Promise((resolve) => child.on('close', resolve));
  if (said === '') throw new Error(wrong);
  return JSON.parse(said);
}

const text = JSON.stringify;
const isBlocked = expect.stringMatching(/^blocked/) as unknown;

afterEach(() => {
  vi.unstubAllEnvs();
});

// A computer without a sandbox still runs the other tests. This one says why.
it.runIf(process.platform === 'darwin')('works on this computer', () => {
  expect(problem).toBeNull();
});

describe.skipIf(problem !== null)('a program of a game', () => {
  it('reads its game, and nothing of the designer', async () => {
    const folder = createGame();
    const secret = path.join(createFolder(), 'secret.txt');
    writeFileSync(secret, 'secret');
    writeFileSync(path.join(folder, '.env'), 'KEY=secret');
    expect(await run(folder, `return fs.readFileSync('game.json', 'utf8')`)).toBe('{}');
    expect(await run(folder, `return fs.readFileSync(${text(secret)}, 'utf8')`)).toBe(
      'blocked: ' + (process.platform === 'darwin' ? 'EPERM' : 'ENOENT'),
    );
    expect(
      await run(folder, `return execFileSync('cat', [${text(secret)}], { stdio: 'pipe' }).length`),
    ).toEqual(isBlocked);
    const names = await run(
      folder,
      `try { return fs.readdirSync(${text(homedir())}); } catch { return []; }`,
    );
    expect(names).not.toContain('.ssh');
    expect(await run(folder, `return fs.readFileSync('.env', 'utf8') || 'blocked'`)).toEqual(
      isBlocked,
    );
  });

  it('works in a repository with several games, without the keys of the others', async () => {
    const root = createFolder();
    writeFileSync(path.join(root, 'pnpm-workspace.yaml'), '');
    for (const name of ['chess', 'dice']) {
      mkdirSync(path.join(root, name));
      writeFileSync(path.join(root, name, '.env'), 'KEY=secret');
    }
    const folder = path.join(root, 'chess');
    expect(await run(folder, `process.chdir('..'); return fs.readdirSync('.').length`)).toBe(3);
    expect(
      await run(folder, `return fs.readFileSync('../dice/.env', 'utf8') || 'blocked'`),
    ).toEqual(isBlocked);
    await run(folder, `fs.writeFileSync('../dice/x.txt', 'x')`);
    expect(existsSync(path.join(root, 'dice/x.txt'))).toBe(false);
  });

  it('does not reach a place through a link in the game', async () => {
    const other = createFolder();
    writeFileSync(path.join(other, 'package.json'), '{ "name": "mine" }');
    const folder = createGame();
    mkdirSync(path.join(folder, 'node_modules/@boardgame-studio'));
    symlinkSync(other, path.join(folder, 'node_modules/@boardgame-studio/sdk'));
    symlinkSync(other, path.join(folder, 'node_modules/mine'));
    for (const name of ['@boardgame-studio/sdk', 'mine']) {
      expect(
        await run(folder, `return fs.readFileSync('node_modules/${name}/package.json', 'utf8')`),
      ).toEqual(isBlocked);
    }
    const linked = createGame();
    symlinkSync(other, path.join(linked, '.bgs'));
    await expect(run(linked, '')).rejects.toThrow('is a link to another place');
  });

  it('writes its results, and not what runs later', async () => {
    const folder = createGame();
    mkdirSync(path.join(folder, '.git/hooks'), { recursive: true });
    const write = (file: string) => run(folder, `fs.writeFileSync(${text(file)}, 'x')`);
    expect(await write('.bgs/result.json')).toBe('done');
    expect(await write('game.json')).toBe('done');
    expect(await write('node_modules/.vitest-cache/x')).toBe('done');
    for (const file of ['.bgs/result.json', 'game.json', 'node_modules/.vitest-cache/x']) {
      expect(readFileSync(path.join(folder, file), 'utf8'), file).toBe('x');
    }
    for (const file of ['.git/hooks/pre-commit', 'node_modules/x.js', 'code.ts', '../x.txt']) {
      // Linux gives a folder that nothing leaves.
      if (process.platform === 'darwin') expect(await write(file), file).toEqual(isBlocked);
      else await write(file);
      expect(existsSync(path.join(folder, file)), file).toBe(false);
    }
  });

  it('talks through its channel, and sees that a file has changed', async () => {
    const folder = createGame();
    mkdirSync(path.join(folder, 'client'));
    const file = path.join(folder, 'program.mjs');
    writeFileSync(
      file,
      `import fs from 'node:fs'; import net from 'node:net';
      const channel = new net.Socket({ fd: 3, readable: true, writable: true });
      fs.watch('client', { recursive: true }, (_event, name) => channel.write(name + ';'));
      channel.on('data', (data) => channel.write('echo ' + data + ';'));`,
    );
    const { child, kill } = await runGameProgram({
      folder,
      args: [file],
      cwd: folder,
      hasChannel: true,
    });
    onTestFinished(kill);
    const channel = child.stdio[3] as Duplex;
    let said = '';
    channel.on('data', (data: Buffer) => (said += data.toString()));
    channel.write('hello');
    await vi.waitFor(() => {
      expect(said).toContain('echo hello;');
    }, 5000);
    await vi.waitFor(() => {
      writeFileSync(path.join(folder, 'client/board.ts'), String(Math.random()));
      expect(said).toContain('board.ts;');
    }, 5000);
  });

  it('reaches neither the internet nor another program on this computer', async () => {
    let visits = 0;
    const server = createServer((_request, response) => {
      visits += 1;
      response.end();
    }).listen(0, '127.0.0.1');
    onTestFinished(() => void server.close());
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const connect = (host: string, at: number) =>
      run(
        createGame(),
        `await new Promise((resolve, reject) => net.connect({ host: '${host}', port: ${at}, timeout: 3000 }, resolve).on('error', reject).on('timeout', () => reject(Error('timeout'))))`,
      );
    expect(await connect('127.0.0.1', port)).toEqual(isBlocked);
    expect(await connect('1.1.1.1', 443)).toEqual(isBlocked);
    expect(visits).toBe(0);
  });

  it('gets no keys from the environment', async () => {
    vi.stubEnv('MY_PRIVATE_THING', 'secret');
    vi.stubEnv('ANTHROPIC_API_KEY', 'secret');
    expect(await run(createGame(), `return Object.values(process.env).includes('secret')`)).toBe(
      false,
    );
  });

  it('can stop by itself, and can be ended', async () => {
    const start = async (code: string) => {
      const folder = createGame();
      const file = path.join(folder, 'program.mjs');
      writeFileSync(file, `${code} setInterval(() => {}, 1000); console.log('ready');`);
      const program = await runGameProgram({ folder, args: [file], cwd: folder });
      let said = '';
      program.child.stdout?.setEncoding('utf8').on('data', (words: string) => (said += words));
      await vi.waitFor(() => {
        expect(said).toContain('ready');
      }, 5000);
      const ended = new Promise((resolve) => program.child.once('close', resolve));
      return { ...program, ended, said: () => said };
    };
    const kind = await start(
      `process.once('SIGINT', () => { console.log('kept'); process.exit(0); });`,
    );
    kind.stop();
    await kind.ended;
    expect(kind.said()).toContain('kept');
    const stubborn = await start(`process.on('SIGINT', () => {});`);
    stubborn.kill();
    await stubborn.ended;
  });
});
