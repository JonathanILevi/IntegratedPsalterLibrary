import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./vitest.setup.ts'],
    include: ['packages/*/tests/**/*.test.ts', 'testers/tests/**/*.test.ts'],
  },
});
