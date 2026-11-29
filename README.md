# Yggdrasil

Gamifikační webová appka (PWA) pro psaní diplomové práce. Měří pokrok přímo z Wordu, odměňuje čas a pravidelnost a místo ukazatelů roste pixelový les: každé sezení zasadí strom, každá kapitola je háj a uprostřed roste světový strom Yggdrasil.

> Stav: **MVP ve výstavbě** (Fáze 2). Hotová je kostra appky: vzhled, les, navigace, nastavení a offline režim.

## Soukromí

- Všechna data zůstávají **jen v prohlížeči** (IndexedDB). Žádný server, žádná analytika.
- Z dokumentu Word se ukládají jen **čísla, nadpisy a otisky odstavců**. Text práce se nikam neukládá.
- Repozitář obsahuje jen kód. Tvoje diplomka, profil a zálohy do něj nepatří (`.gitignore` je blokuje).

## Spuštění

```bash
npm install
npm run dev        # vývoj na http://localhost:5173
npm test           # testy logiky (Vitest)
npm run check      # kontrola typů
npm run build      # produkční build do dist/ (včetně service workeru)
npm run preview    # náhled buildu na http://localhost:4173
```

## Instalace jako appka

V Chrome nebo Edge otevři adresu appky a v adresním řádku klikni na ikonu **Nainstalovat**. Yggdrasil se otevře jako samostatné okno, které si dáš vedle Wordu, a funguje i offline.

## Technika

- Vite + TypeScript + Svelte 5, Dexie (IndexedDB), vite-plugin-pwa.
- Pixel art je vlastní: sprity jsou textové mapy v `src/lib/forest/sprites.ts`, scénu kreslí `scene.ts` do malého plátna, které CSS celočíselně zvětší.
- Ikony generuje `npm run icons` (bez externích nástrojů).
- Fonty Inter a Pixelify Sans (licence SIL OFL) jsou uložené lokálně přes Fontsource.
- Nasazení: GitHub Actions → GitHub Pages (`.github/workflows/deploy.yml`).

## Struktura

```
src/
  app.css               design tokeny, liquid glass, ovládací prvky
  App.svelte            kostra: les, hlavička, navigace
  lib/
    db.ts               schéma IndexedDB
    types.ts            doménové typy
    time.ts             denní doba, roční období, data
    levels.ts           úrovně Semínko → Prales (+ Yggdrasil za odevzdání)
    settings.svelte.ts  nastavení vzhledu
    router.svelte.ts    navigace přes #hash
    forest/             pixelový les (sprity, renderer, komponenta)
  views/                obrazovky appky
```
