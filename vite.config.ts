import { defineConfig } from 'vite';

// Relative base so the build works at https://yuki638.github.io/tidemark-clay/ on GitHub Pages.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  server: { port: 5191 },
});
