import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import svgr from 'vite-plugin-svgr';
import { VitePWA } from 'vite-plugin-pwa';
import { viteStaticCopy } from 'vite-plugin-static-copy';

export default defineConfig(() => ({
  base: './',
  server: {
    port: 3000,
    proxy: {
      '/api/socket': 'ws://localhost:8082',
      '/api': 'http://localhost:8082',
    },
  },
  build: {
    outDir: 'build',
    chunkSizeWarningLimit: 1100,
  },
  plugins: [
    svgr(),
    react(),
    VitePWA({
      injectRegister: false,
      registerType: 'autoUpdate',
      includeAssets: ['logo_transparent.png', 'SkyproFavicon.png'],
      workbox: {
        importScripts: ['sw-force-update.js'],
        navigateFallbackDenylist: [/\/api(\/|$)/],
        globPatterns: ['**/*.{js,css,html,ttf,woff,woff2,mp3}'],
      },
      manifest: {
        short_name: 'SkyPro Tracker',
        name: 'SkyPro Tracker — secure fleet visibility and operations management',
        theme_color: '#11193d',
        background_color: '#f7f7f4',
        icons: [
          {
            src: 'SkyproFavicon.png',
            sizes: '1254x1254',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },
    }),
    viteStaticCopy({
      targets: [
        { src: 'node_modules/@mapbox/mapbox-gl-rtl-text/dist/mapbox-gl-rtl-text.js', dest: '' },
      ],
    }),
  ],
}));
