import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: [
        'src/domain/**', 'src/sources/**', 'src/sync/**', 'src/search/**', 'src/db/**',
        'src/embeddings/**', 'src/media.ts', 'src/middleware.ts', 'src/scripts/excerpt.ts',
      ],
      // Need a real Chromium; verified by hand with CUJs 1, 3 and 4.
      exclude: ['src/sync/browser.ts', 'src/sync/thumbnail.ts', 'src/db/migrations/**'],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
