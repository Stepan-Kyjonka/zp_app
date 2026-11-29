/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Content Security Policy jen pro sestavenou appku (dev server Vite potřebuje víc).
// Appka nic nestahuje z cizích serverů: skripty, styly, fonty i Worker jsou z vlastního původu.
// 'unsafe-inline' u stylů kvůli style: direktivám Svelte (inline atributy style).
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const csp = {
  name: 'ygg-csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

// Relativní base: appka funguje na GitHub Pages (/yggdrasil/) i lokálně
export default defineConfig({
  base: './',
  plugins: [
    svelte(),
    csp,
    VitePWA({
      registerType: 'autoUpdate',
      // Registrace service workeru neblokuje první vykreslení
      injectRegister: 'script-defer',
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
        // Nová verze převezme appku hned (jinak čeká, až se zavřou všechna okna)
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
