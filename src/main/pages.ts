import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** What `vite build` made of src/pages. */
const PAGES = path.resolve(import.meta.dirname, '../pages');

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  // The icons of the editor.
  '.ttf': 'font/ttf',
};

/** The icon of the app, for its window and the Dock. */
export const ICON = path.join(PAGES, 'icon.png');

/** Answers with one of the pages of the app, or one of their files. `frames` may be inside of it. */
export async function answerWithPage(name: string, frames = "'none'"): Promise<Response> {
  const file = path.join(PAGES, path.normalize(`/${name}`));
  const type = TYPES[path.extname(file)];
  if (type === undefined) return new Response(null, { status: 404 });
  let content: Buffer<ArrayBuffer>;
  try {
    content = await readFile(file);
  } catch {
    return new Response(null, { status: 404 });
  }
  return new Response(content, {
    headers: {
      'content-type': type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        // The build puts the smallest fonts into the style.
        "font-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        `frame-src ${frames}`,
        "frame-ancestors 'none'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; '),
    },
  });
}
