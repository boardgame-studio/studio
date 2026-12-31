import type { Session, WebContents } from 'electron';
import { API_PATH, readBuildId, readGameHost } from '@boardgame-studio/studio-protocol';
import { answerWithPage } from './pages.js';

/** The page of the app around a game. The game expects it on `localhost`, with the port of `bgs`. */
export const PAGES_PATH = '/bgs/studio/';

/** Who an address belongs to. Only these two exist for the window of a game. */
export function readAddress(url: string, origin: string): 'studio' | 'game' | null {
  if (!URL.canParse(url)) return null;
  const { protocol, hostname, port, username, password } = new URL(url);
  const { port: own } = new URL(origin);
  if (!['http:', 'ws:'].includes(protocol) || port !== own) return null;
  if (username !== '' || password !== '') return null;
  if (hostname === 'localhost') return 'studio';
  return readGameHost(hostname) === null ? null : 'game';
}

/** Whether a page may load an address. A game reaches its own files, and not the API of the Studio. */
export function mayLoad(url: string, from: string, origin: string): boolean {
  if (/^(?:data|blob|devtools):/.test(url)) return true;
  const target = readAddress(url, origin);
  return target === 'game' || (target === 'studio' && readAddress(from, origin) !== 'game');
}

/**
 * Locks the session of one game. Its page has no internet, does not reach other programs on this
 * computer, and gets no permissions. This holds for the page only: `bgs` runs outside of it.
 */
export async function lockSession(session: Session, origin: string): Promise<void> {
  const { port } = new URL(origin);
  const frames = `http://*.localhost:${port}`;
  /** The page of the app may use the clipboard, for its editor, and the full screen. The game may do nothing. */
  const isAllowed = (permission: string, from: string) =>
    ['clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(permission) &&
    readAddress(from, origin) === 'studio';
  session.setPermissionRequestHandler((_contents, permission, answer, { requestingUrl }) => {
    answer(isAllowed(permission, requestingUrl));
  });
  session.setPermissionCheckHandler((_contents, permission, from) => isAllowed(permission, from));
  session.setDevicePermissionHandler(() => false);
  session.on('will-download', (event, item) => {
    // A match that the designer keeps as a file. Only the page of the app can make this address.
    if (!item.getURL().startsWith(`blob:${origin}/`)) event.preventDefault();
  });
  session.webRequest.onBeforeRequest(({ url, frame, referrer }, answer) => {
    answer({ cancel: !mayLoad(url, frame?.url ?? referrer, origin) });
  });
  // Whatever finds another way out, such as WebRTC, meets a proxy that does not exist.
  await session.setProxy({
    proxyRules: 'http://127.0.0.1:9',
    proxyBypassRules: 'localhost;*.localhost',
  });
  session.protocol.handle('http', async (request) => {
    const target = readAddress(request.url, origin);
    if (target === null) return new Response(null, { status: 403 });
    const { pathname } = new URL(request.url);
    if (target === 'studio' && !pathname.startsWith(API_PATH)) {
      return pathname.startsWith(PAGES_PATH)
        ? answerWithPage(pathname.slice(PAGES_PATH.length), frames)
        : new Response(null, { status: 404 });
    }
    return session.fetch(request, { bypassCustomProtocolHandlers: true });
  });
}

/** Whether an address is the page of this game, or of one of its builds. */
function isPageOf(id: string, url: string): boolean {
  const found = readGameHost(new URL(url).hostname);
  return found !== null && (found === id || readBuildId(found)?.game === id);
}

/** Keeps a window on the page that it shows, and closes the other ways out. */
export function lockContents(contents: WebContents, origin: string, id: string): void {
  contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  contents.on('will-frame-navigate', (event) => {
    const target = readAddress(event.url, origin);
    const isGame = target === 'game' && isPageOf(id, event.url);
    if (event.isMainFrame ? target !== 'studio' : !isGame) event.preventDefault();
  });
}
