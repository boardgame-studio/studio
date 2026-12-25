import path from 'node:path';
import { defineConfig } from 'vite';

const root = path.join(import.meta.dirname, 'src/pages');

/** The pages of the app. The main process serves them, see src/main/pages.ts. */
export default defineConfig({
  root,
  // Two addresses serve the same files, so the links between them are relative.
  base: './',
  build: {
    outDir: path.join(import.meta.dirname, 'dist/pages'),
    emptyOutDir: true,
    target: 'es2024',
    rolldownOptions: { input: [path.join(root, 'list.html'), path.join(root, 'game.html')] },
  },
});
