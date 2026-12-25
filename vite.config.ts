import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    // Phaser is most of the download and rarely changes, so it gets a file of its own that browsers can keep.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'phaser', test: /node_modules[\\/]phaser/ }] } } },
    chunkSizeWarningLimit: 1600,
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
