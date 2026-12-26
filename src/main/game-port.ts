import { connect } from 'node:http2';
import { type AddressInfo, createServer, type Server } from 'node:net';
import type { Duplex } from 'node:stream';

/** In bytes. How much a connection sends before the other side has read it. */
const WINDOW = 1024 * 1024;
/** In megabytes. With the usual 10, a game with many large files loses some of its connections. */
const MOST_MEMORY = 1000;

export interface GamePort {
  readonly number: number;
  /** Passes each connection to `bgs`, as one stream of HTTP/2. */
  join(channel: Duplex): void;
  close(): void;
}

/**
 * Opens the port of a game, which only this computer reaches. `bgs` can open none in the sandbox, so
 * the app holds it. Takes the next free one when `wanted` is busy, and any free one for 0.
 */
export async function openPort(wanted: number): Promise<GamePort> {
  let session: ReturnType<typeof connect> | null = null;
  const server = createServer((socket) => {
    if (session === null || session.closed || session.destroyed) {
      socket.destroy();
      return;
    }
    const stream = session.request({ ':method': 'CONNECT', ':authority': 'game' });
    stream.on('error', () => socket.destroy());
    stream.on('close', () => {
      socket.destroySoon();
    });
    socket.on('error', () => {
      stream.close();
    });
    socket.on('close', () => {
      stream.close();
    });
    socket.pipe(stream).pipe(socket);
  });
  const number = await listen(server, wanted);
  return {
    number,
    join: (channel) => {
      session = connect('http://game', {
        createConnection: () => channel,
        maxSessionMemory: MOST_MEMORY,
        settings: { enablePush: false, initialWindowSize: WINDOW },
      });
      // `bgs` has ended. Its last words say why.
      session.on('error', () => undefined);
      channel.on('error', () => undefined);
    },
    close: () => {
      server.close();
      session?.destroy();
    },
  };
}

async function listen(server: Server, wanted: number): Promise<number> {
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(wanted, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    return listen(server, wanted + 1);
  }
  return (server.address() as AddressInfo).port;
}
