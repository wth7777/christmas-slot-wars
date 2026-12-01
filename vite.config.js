import { defineConfig } from 'vite';

export default defineConfig({
  // Crabs should set BASE_PATH to the repository name for GitHub Pages,
  // e.g. BASE_PATH=/christmas-slot-wars/ npm run build
  base: process.env.BASE_PATH || '/',
  build: { 
    outDir: 'dist', 
    emptyOutDir: true,
    minify: false // Disabled due to minifier issues
  }
});