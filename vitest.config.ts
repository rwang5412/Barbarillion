import { defineConfig } from 'vitest/config';

// Backend tests only. The frontend in web/ has its own test setup.
export default defineConfig({
  test: {
    include: ['{rules,db,api,worker,tools}/test/**/*.test.ts'],
    // Integration tests share one Postgres database, so files run one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
