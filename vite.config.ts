import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'MsTresorerie',
      fileName: 'section-tresorerie',
      formats: ['es'],
    },
    rollupOptions: {
      external: [],
    },
  },
  test: {
    environment: 'jsdom',
  },
});
