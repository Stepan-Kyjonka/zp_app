/** Rozhraní pro parsování .docx ve Workeru. */
import type { DocStats } from '../types';

let worker: Worker | null = null;

export function parseInWorker(buf: ArrayBuffer): Promise<DocStats> {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent<{ ok: boolean; stats?: DocStats; error?: string }>) => {
      w.removeEventListener('message', onMsg);
      if (e.data.ok && e.data.stats) resolve(e.data.stats);
      else reject(new Error(e.data.error ?? 'Neznámá chyba parseru'));
    };
    w.addEventListener('message', onMsg);
    // Přenos bez kopírování (buffer se předá Workeru)
    w.postMessage(buf, [buf]);
  });
}
