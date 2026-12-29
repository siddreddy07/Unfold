import { defineConfig } from 'vitest/config';

// One at a time: free models refuse a rush.
export default defineConfig({
  root: '.',
  test: { include: ['evals/**/*.eval.ts'], testTimeout: 200_000, fileParallelism: false, reporters: 'verbose' },
});
