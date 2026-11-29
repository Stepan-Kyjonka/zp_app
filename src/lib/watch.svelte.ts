/**
 * Sledování souboru diplomky přes File System Access API (Chrome / Edge).
 *
 * - Soubor vybereš jednou, handle se uloží do IndexedDB.
 * - Po restartu prohlížeče Chrome chce jedno kliknutí „Povolit“ (bezpečnost).
 * - Kontrola při návratu do okna a každých 30 s; parsuje se jen při změně data úpravy.
 * - Jiné prohlížeče: výběr souboru nebo přetažení (bez automatického sledování).
 */
import { db, kvGet, kvSet } from './db';
import { ingestFile } from './thesis';
import { ensurePersistent } from './storage.svelte';

/** Minimální typy – showOpenFilePicker a oprávnění nejsou ve standardním lib.dom */
interface PermissionedHandle extends FileSystemFileHandle {
  queryPermission(d: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(d: { mode: 'read' }): Promise<PermissionState>;
}
type PickerWindow = Window & {
  showOpenFilePicker?: (o: unknown) => Promise<PermissionedHandle[]>;
};

const HANDLE_KEY = 'fileHandle';
const INTERVAL_MS = 30_000;

export const watch = $state({
  supported: typeof window !== 'undefined' && 'showOpenFilePicker' in window,
  fileName: '',
  /** none = nic nesledujeme, prompt = je třeba kliknout na Povolit, granted = sledujeme */
  permission: 'none' as 'none' | 'prompt' | 'granted',
  checking: false,
  lastCheck: 0,
  lastChange: 0,
  error: '',
});

let handle: PermissionedHandle | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

async function lastModifiedSeen(): Promise<number> {
  return (await db.snapshots.orderBy('takenAt').last())?.fileModified ?? 0;
}

/** Zkontroluje soubor a při změně ho načte. */
export async function checkNow(): Promise<void> {
  if (!handle || watch.permission !== 'granted' || watch.checking) return;
  watch.checking = true;
  try {
    const file = await handle.getFile();
    watch.fileName = file.name;
    if (file.lastModified !== (await lastModifiedSeen())) {
      const r = await ingestFile(file);
      if (r.changed) watch.lastChange = Date.now();
    }
    watch.error = '';
  } catch (e) {
    // Soubor přesunutý / smazaný / zamčený – zkusíme příště
    watch.error = e instanceof Error && e.name === 'NotFoundError' ? 'Soubor jsem nenašel. Nepřesunul se?' : 'Soubor se teď nepodařilo přečíst, zkusím to znovu.';
  } finally {
    watch.lastCheck = Date.now();
    watch.checking = false;
  }
}

function start(): void {
  if (timer) return;
  timer = setInterval(() => {
    if (!document.hidden) void checkNow();
  }, INTERVAL_MS);
  void checkNow();
}

/** Výběr souboru (musí být z kliknutí). */
export async function pickFile(): Promise<void> {
  const w = window as PickerWindow;
  if (!w.showOpenFilePicker) return;
  try {
    const [h] = await w.showOpenFilePicker({
      types: [
        {
          description: 'Dokument Wordu',
          accept: { 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'] },
        },
      ],
      excludeAcceptAllOption: true,
      multiple: false,
    });
    handle = h;
    await kvSet(HANDLE_KEY, h);
    watch.fileName = h.name;
    watch.permission = 'granted';
    watch.error = '';
    start();
    // Data teď stojí za to uchovat: znovu požádat o trvalé úložiště
    void ensurePersistent();
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) watch.error = 'Soubor se nepodařilo otevřít.';
  }
}

/** Po restartu prohlížeče: obnoví uložený handle (bez dotazu, jen zjistí stav). */
export async function restoreWatch(): Promise<void> {
  if (!watch.supported) return;
  const h = await kvGet<PermissionedHandle>(HANDLE_KEY);
  if (!h) return;
  handle = h;
  watch.fileName = h.name;
  const state = await h.queryPermission({ mode: 'read' });
  watch.permission = state === 'granted' ? 'granted' : 'prompt';
  if (state === 'granted') start();
}

/** Kliknutí „Povolit“ po restartu prohlížeče. */
export async function grantAccess(): Promise<void> {
  if (!handle) return;
  const state = await handle.requestPermission({ mode: 'read' });
  watch.permission = state === 'granted' ? 'granted' : 'prompt';
  if (state === 'granted') start();
}

export async function stopWatching(): Promise<void> {
  if (timer) clearInterval(timer);
  timer = null;
  handle = null;
  await db.kv.delete(HANDLE_KEY);
  watch.permission = 'none';
  watch.fileName = '';
}

// Návrat do okna (např. po uložení ve Wordu) = okamžitá kontrola
if (typeof window !== 'undefined') {
  window.addEventListener('focus', () => void checkNow());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void checkNow();
  });
}
