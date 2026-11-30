# Yggdrasil

Gamifikační webová appka (PWA) pro psaní diplomové práce. Měří pokrok přímo z Wordu, odměňuje čas a pravidelnost a místo ukazatelů roste pixelový les: každé sezení zasadí strom, každá kapitola je háj a uprostřed roste světový strom Yggdrasil.

> Stav: **MVP hotové a připravené k používání.** Běží na https://stepan-kyjonka.github.io/zp_app/. Další rozšíření (výzvy, odznaky, Deník hrdosti, doplněk do Wordu) přijdou ve Fázi 3.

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

## Jak začít (první den)

1. **Otevři appku v Chrome nebo Edge a nainstaluj ji** (viz výše). Nainstalovaná appka dostane od prohlížeče trvalé úložiště, takže data sama nezmizí.
2. **Připoj diplomku:** na obrazovce Les klikni na *Sledovat soubor diplomky* a vyber svůj `.docx`. Appka si soubor zapamatuje a po každém uložení ve Wordu si nová čísla načte sama (při návratu do okna a každých 30 s). Po restartu prohlížeče stačí jednou kliknout *Povolit čtení souboru*.
   Ve Firefoxu, Safari nebo na mobilu soubor jen přetáhni do okna.
3. **Zkalibruj strany:** zadej, kolik stran má ve Wordu část od Úvodu po Závěr. Podle toho appka přepočítává strany kapitol.
4. **Zkontroluj termíny v Misích.** Milník *Odevzdání* má pracovní termín 31. 3. 2027. Až budeš znát přesný termín, uprav ho tam: počítá se z něj prognóza.
5. **Pracuj se Sezením:** spusť časovač (bloky 50/10, klávesa F = režim soustředění), na konci jedním klepnutím zapiš AI.

## Obrazovky

| Obrazovka | K čemu |
|---|---|
| **Les** | cesta k odevzdání, háje kapitol, prognóza, Ratatoskr s tipy a připomínkami |
| **Sezení** | časovač, druh práce, kapitola, ruční doplnění času |
| **Mise** | výzvy dne a týdne, milníky harmonogramu a úkoly, rytmus (skluz / předstih), schránka nápadů |
| **AI** | rychlý záznam, odhad tokenů, ceny, energie, CO₂ a vody se zdroji, podklad k deklaraci AI |
| **Přehled** | týden po týdnu: hodiny po dnech a druzích práce, nejlepší den, přírůstek stran po kapitolách, AI za týden, nové stromy, hodiny po týdnech (12 týdnů), odznaky |
| **Nastavení** | vzhled, rozsah a cíle kapitol, odhady AI, kontext pro Clauda, záloha a obnova |

## Výzvy a odznaky

- **Výzvy** (Mise): appka nabídne 3 na den a 3 na týden, vybereš si 1–2. Měřitelné (čas, bloky, upravené odstavce, strany kapitoly, literatura, splněný úkol) se splní samy, ostatní odškrtneš. Denní +30 XP, týdenní +100 XP. Nesplněná výzva nic nebere. Denní odemyká úroveň Klíček, týdenní Strom.
- **Odznaky** (Přehled): 17 pixelových medailonů podle návrhu z Fáze 1, za každý +50 XP. Jednou získaný odznak zůstává.
- **Schránka nápadů** (Mise): nápad z Gemini, od Clauda nebo vlastní, ke kapitole. Jde z něj udělat úkol. Otevřené nápady jdou i do kontextu pro Clauda. Za nápady se XP nedává.
- **Podklad k deklaraci AI** (AI): čísla ze záznamů, seznam záznamů úrovně 3 a pracovní návrh textu přílohy. Návrh je potřeba porovnat s doporučeným zněním z čl. 4 odst. 3 MPR 4/2026.

## Zálohování

- Data jsou jen v prohlížeči. **Nastavení → Záloha dat → Stáhnout zálohu** uloží JSON se sezeními, misemi, AI, XP a čísly z dokumentu (bez textu práce).
- Ratatoskr připomene zálohu, když je starší než 7 dní. Nastavení ukáže, jestli je úložiště trvalé.
- **Obnovit ze zálohy** nahradí všechna data v appce. Hodí se při přechodu na jiný počítač nebo prohlížeč.
- Zálohu nedávej do veřejného repozitáře ani na veřejný disk.
- **Historie před Yggdrasilem:** *Nastavení → Přidat historii…* přidá sezení a záznamy AI z doby před používáním appky (soubor historie .json). Nic nesmaže a jde vrátit tlačítkem *Vrátit import*.

## Kontext pro Clauda

**Nastavení → Kontext pro Clauda** vytvoří krátký Markdown se stavem práce (postup, kapitoly, osnova, termíny, AI). Zkopíruj ho do instrukcí Claude projektu, nebo stáhni `.md` a nahraj ho do souborů projektu místo starší verze.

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
    forest/             pixelový les (sprity, renderer, Ratatoskr, zvířata)
    docx/               parser .docx ve Web Workeru
    session/            časovač, sezení, režim soustředění
    missions/           milníky a úkoly
    ai/                 záznam AI, odhady a zdroje čísel (ai-config.json)
    progress.ts         celkový progress, prognóza, kořeny
    weekly.ts           týdenní přehled
    backup.ts           záloha a obnova JSON
    context.ts          kontext pro Clauda
    storage.svelte.ts   trvalé úložiště a připomínka zálohy
  views/                obrazovky appky
```
