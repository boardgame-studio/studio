import process from 'node:process';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The computers of the CI are small: two apps that start at once can crash there.
    fileParallelism: !process.env.CI,
    projects: [
      {
        test: {
          name: 'node',
          include: ['test/**/*.test.ts'],
          exclude: ['test/app/**', 'test/.games/**'],
        },
      },
      {
        // Starts the real app, so it needs a build.
        test: {
          name: 'app',
          include: ['test/app/**/*.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
