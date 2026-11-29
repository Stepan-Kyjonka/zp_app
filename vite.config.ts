/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Relativní base: appka funguje na GitHub Pages (/yggdrasil/) i lokálně
export default defineConfig({
  base: './',
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Yggdrasil – les tvé diplomky',
        short_name: 'Yggdrasil',
        description: 'Gamifikace psaní diplomové práce: pokrok z Wordu, sezení, mise a rostoucí pixelový les.',
        lang: 'cs',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#1d3324',
        theme_color: '#2f5a31',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Přednačíst jen to, co appka potřebuje (fonty jen latinka, bez .woff záloh)
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/*cyrillic*', '**/*greek*', '**/*vietnamese*'],
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
