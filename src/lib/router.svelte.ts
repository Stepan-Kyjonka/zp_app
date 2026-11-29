/**
 * Jednoduchý router přes #hash – funguje na GitHub Pages i offline bez serveru.
 */
export type Route = 'les' | 'sezeni' | 'mise' | 'ai' | 'prehled' | 'nastaveni';

export const ROUTES: { id: Route; label: string }[] = [
  { id: 'les', label: 'Les' },
  { id: 'sezeni', label: 'Sezení' },
  { id: 'mise', label: 'Mise' },
  { id: 'ai', label: 'AI' },
  { id: 'prehled', label: 'Přehled' },
  { id: 'nastaveni', label: 'Nastavení' },
];

function parse(): Route {
  const h = location.hash.replace(/^#\/?/, '') as Route;
  return ROUTES.some((r) => r.id === h) ? h : 'les';
}

export const router = $state({ route: parse() });
addEventListener('hashchange', () => (router.route = parse()));

export function go(r: Route): void {
  location.hash = `/${r}`;
}
