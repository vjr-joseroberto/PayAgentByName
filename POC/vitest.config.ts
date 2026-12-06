import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['p[0-9]*/**/*.test.ts'],
    exclude: ['**/node_modules/**', 'p7-payment-router/**'], // p7 roda no Hardhat (CommonJS)
    testTimeout: 300_000,
    hookTimeout: 300_000,
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
