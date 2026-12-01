import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __APP_VERSION__: '"test"', __BUILD_HASH__: '"test"', __BUILD_DATE__: '"test"' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 120000 },
});
