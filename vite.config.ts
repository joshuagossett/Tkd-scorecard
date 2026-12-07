/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { editionFor } from './src/edition.ts';

// `base` is set by the GitHub Pages workflow (for example /Tkd-scorecard/). Locally it is "/".
const base = process.env.BASE_PATH ?? '/';
// Which of the three apps this build is. See src/edition.ts.
const edition = editionFor(process.env.VITE_EDITION);

export default defineConfig({
  base,
  plugins: [
    react(),
    {
      name: 'edition-titles',
      transformIndexHtml: (html) =>
        html.replace('<title>TKD Scorecard</title>', `<title>${edition.name}</title>`).replace('content="TKD Scorecard"', `content="${edition.shortName}"`),
    },
    VitePWA({
      // The in-chat preview build has no service worker (embedded views do not allow one).
      disable: process.env.NO_PWA === '1',
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.png'],
      manifest: {
        name: edition.name,
        short_name: edition.shortName,
        description: 'Score keeping for ATA Songahm Taekwondo tournaments.',
        theme_color: '#14161a',
        background_color: '#14161a',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'] },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['src/test-setup.ts'],
  },
});
