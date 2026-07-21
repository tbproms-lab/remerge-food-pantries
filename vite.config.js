import { defineConfig } from 'vite';

export default defineConfig({
  base: '/remerge-food-pantries/',
  build: {
    outDir: 'docs',
    emptyOutDir: true
  }
});
