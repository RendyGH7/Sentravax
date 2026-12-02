import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Emits `/precache-manifest.json` during production builds so the Service Worker
 * can precache all hashed JS/CSS chunks for full offline SPA navigation.
 */
function sentravaxPrecacheManifest(): Plugin {
  return {
    name: 'sentravax-precache-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const urls = Object.keys(bundle)
        .filter((fileName) => /\.(js|css|svg|png|jpg|jpeg|webp|woff2?)$/i.test(fileName))
        .map((fileName) => `/${fileName.replace(/^\/+/, '')}`);

      this.emitFile({
        type: 'asset',
        fileName: 'precache-manifest.json',
        source: JSON.stringify(urls, null, 2),
      });
    },
  };
}

// https://vite.dev/config/
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    sentravaxPrecacheManifest(),
  ],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/sanctum': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/storage': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/leaflet')) {
            return 'vendor-leaflet';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (id.includes('src/pages/admin/')) {
            return 'area-admin';
          }
          if (id.includes('src/pages/intelligence/')) {
            return 'area-intelligence';
          }
          if (id.includes('src/pages/user/')) {
            return 'area-user';
          }
          if (id.includes('src/pages/public/')) {
            return 'area-public';
          }
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
});
