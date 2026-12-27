import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    // Some tests spawn `node scripts/new-game.mjs` or parse the wasm/GLB assets; allow
    // headroom on slower or busy machines.
    testTimeout: 20_000,
  },
});
