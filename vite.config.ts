import { defineConfig } from 'vite';

// Relative base so the build works at https://yukiworks.live/tidemark-clay/.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  server: { port: 5191 },
});
