import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'demos/**/*.test.ts'],
    environment: 'node',
  },
});
