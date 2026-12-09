import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Strips Vite's default `crossorigin` attribute from local built `./assets/*`
 * script and stylesheet tags. Behind cookie-authenticated proxies (such as
 * published Cloud Run / IAP links), anonymous `crossorigin` can omit session
 * cookies on module/CSS fetches and silently stall startup before React boots.
 */
function stripLocalCrossoriginPlugin(): Plugin {
  return {
    name: 'strip-local-crossorigin',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html
          .replace(
            /(<script\b[^>]*\btype="module"[^>]*?)\s+crossorigin(?:="[^"]*")?([^>]*\bsrc="\.\/assets\/)/gi,
            '$1$2'
          )
          .replace(
            /(<link\b[^>]*\brel="(?:stylesheet|modulepreload)"[^>]*?)\s+crossorigin(?:="[^"]*")?([^>]*\bhref="\.\/assets\/)/gi,
            '$1$2'
          );
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), stripLocalCrossoriginPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  build: {
    modulePreload: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'three-vendor': ['three'],
        },
      },
    },
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    hmr: false,
  },
});
