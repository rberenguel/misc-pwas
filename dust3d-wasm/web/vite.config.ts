import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// 1) Injects exact hashed ./assets/*.{js,css} bundle paths into dist/sw.js for full offline PWA precaching.
// 2) Publishes dist/* directly to the parent folder (dust3d-wasm/) so GitHub Pages serves
//    https://<user>.github.io/misc-pwas/dust3d-wasm/ directly without a separate deploy workflow.
function ghPagesPublishPlugin(): Plugin {
  return {
    name: 'gh-pages-publish',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const publishDir = path.resolve(__dirname, '..');
      const swPath = path.join(distDir, 'sw.js');
      const assetsDir = path.join(distDir, 'assets');

      if (fs.existsSync(swPath) && fs.existsSync(assetsDir)) {
        const hashedFiles = fs
          .readdirSync(assetsDir)
          .filter((f) => /\.(js|css)$/.test(f))
          .sort()
          .map((f) => `./assets/${f}`);
        const swContent = fs.readFileSync(swPath, 'utf8');
        const updated = swContent.replace(
          '/*__VITE_PRECACHE_ASSETS__*/',
          hashedFiles.map((u) => `  '${u}',`).join('\n')
        );
        fs.writeFileSync(swPath, updated, 'utf8');
      }

      // Clean stale published assets/ and wasm/ before copying fresh dist/
      for (const sub of ['assets', 'wasm']) {
        const target = path.join(publishDir, sub);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
      }

      // Copy every built file/folder from web/dist/ to dust3d-wasm/
      for (const entry of fs.readdirSync(distDir)) {
        const src = path.join(distDir, entry);
        const dst = path.join(publishDir, entry);
        fs.cpSync(src, dst, { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), ghPagesPublishPlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
  worker: {
    format: 'es',
  },
});
