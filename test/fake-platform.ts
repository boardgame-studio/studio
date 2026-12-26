import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { json } from 'node:stream/consumers';
import { onTestFinished } from 'vitest';

export interface Sent {
  readonly url: string | undefined;
  readonly key: string | undefined;
  readonly body: Readonly<Record<string, unknown>>;
}

/** A platform on this computer that takes every upload, or none when it `isSilent`. */
export async function startFakePlatform({ isSilent = false } = {}) {
  const sent: Sent[] = [];
  const server = createServer((request, response) => {
    void json(request).then((body) => {
      sent.push({
        url: request.url,
        key: request.headers.authorization,
        body: body as Sent['body'],
      });
      if (isSilent) return;
      response.writeHead(201, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({ page: '/ana/dice', created: true, build: { version: '0.1.0' } }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return { sent, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}
