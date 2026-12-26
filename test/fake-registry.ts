import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { onTestFinished } from 'vitest';
import { createFolder } from './folder.js';

export interface FakePackage {
  readonly name: string;
  readonly version: string;
  /** How long ago it was published, in days. */
  readonly age?: number;
  readonly bin?: Readonly<Record<string, string>>;
  readonly scripts?: Readonly<Record<string, string>>;
  /** More files, by their path. */
  readonly files?: Readonly<Record<string, string>>;
}

/** Starts a registry on this computer, as registry.npmjs.org, with these packages. */
export async function startFakeRegistry(packages: readonly FakePackage[]): Promise<string> {
  const packed = new Map(packages.map((one) => [`/${one.name}/${one.version}.tgz`, pack(one)]));
  const server = createServer((request, response) => {
    const address = decodeURIComponent(request.url ?? '');
    const file = packed.get(address);
    if (file) {
      response.end(file);
      return;
    }
    const versions = packages.filter(({ name }) => `/${name}` === address);
    if (versions.length === 0) {
      response.writeHead(404).end('{}');
      return;
    }
    const origin = `http://${request.headers.host ?? ''}`;
    response.setHeader('content-type', 'application/json').end(
      JSON.stringify({
        name: versions[0]?.name,
        'dist-tags': { latest: versions.at(-1)?.version },
        time: Object.fromEntries(
          versions.map(({ version, age = 30 }) => [
            version,
            new Date(Date.now() - age * 86_400_000).toISOString(),
          ]),
        ),
        versions: Object.fromEntries(
          versions.map(({ name, version, scripts, bin }) => {
            const tarball = `/${name}/${version}.tgz`;
            const hash = createHash('sha512').update(packed.get(tarball) ?? '');
            const dist = {
              tarball: origin + tarball,
              integrity: `sha512-${hash.digest('base64')}`,
            };
            return [version, { name, version, scripts, bin, dist }];
          }),
        ),
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}

function pack({ name, version, scripts, bin, files = {} }: FakePackage): Buffer {
  const folder = createFolder();
  const all = { 'package.json': JSON.stringify({ name, version, scripts, bin }), ...files };
  for (const [file, text] of Object.entries(all)) {
    const place = path.join(folder, 'package', file);
    mkdirSync(path.dirname(place), { recursive: true });
    writeFileSync(place, text);
  }
  execFileSync('tar', ['-czf', 'package.tgz', 'package'], { cwd: folder });
  return readFileSync(path.join(folder, 'package.tgz'));
}
