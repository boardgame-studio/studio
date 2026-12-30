import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const root = path.join(import.meta.dirname, 'src/pages');

/** The pages of the app. The main process serves them, see src/main/pages.ts. */
export default defineConfig({
  root,
  // Two addresses serve the same files, so the links between them are relative.
  base: './',
  plugins: [tailwindcss()],
  // A linked core brings its own copies, and two of them do not work in one page.
  resolve: { dedupe: ['react', 'react-dom', 'sonner'] },
  // The workers of the editor.
  worker: { format: 'es' },
  build: {
    outDir: path.join(import.meta.dirname, 'dist/pages'),
    emptyOutDir: true,
    target: 'es2024',
    // The code editor is one large file. It comes from the disk, when the code is opened.
    chunkSizeWarningLimit: 3000,
    rolldownOptions: {
      input: [path.join(root, 'list.html'), path.join(root, 'game.html')],
      onLog(level, log, handle) {
        // "use client" in a package is for the server of the website. These pages have no server.
        if (log.code !== 'MODULE_LEVEL_DIRECTIVE') handle(level, log);
      },
    },
  },
});
