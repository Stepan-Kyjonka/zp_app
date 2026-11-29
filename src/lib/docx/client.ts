/**
 * Rozhraní pro parsování .docx ve Workeru.
 * Parsuje se po jednom (fronta): dva soubory najednou by si jinak mohly
 * prohodit výsledek. Když Worker spadne, parsování skončí chybou a Worker
 * se příště vytvoří znovu, takže sledování souboru se nezasekne.
 */
import type { DocStats } from '../types';

type Reply = { ok: boolean; stats?: DocStats; error?: string };

let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();

function runOne(buf: ArrayBuffer): Promise<DocStats> {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise((resolve, reject) => {
    const done = () => {
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
      w.removeEventListener('messageerror', onErr);
    };
    const onMsg = (e: MessageEvent<Reply>) => {
      done();
      if (e.data.ok && e.data.stats) resolve(e.data.stats);
      else reject(new Error(e.data.error ?? 'Neznámá chyba parseru'));
    };
    const onErr = (e: Event) => {
      done();
      e.preventDefault?.();
      w.terminate();
      if (worker === w) worker = null;
      reject(new Error('Dokument se nepodařilo přečíst (parser spadl). Zkusím to znovu.'));
    };
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    w.addEventListener('messageerror', onErr);
    // Přenos bez kopírování (buffer se předá Workeru)
    w.postMessage(buf, [buf]);
  });
}

export function parseInWorker(buf: ArrayBuffer): Promise<DocStats> {
  const job = queue.then(() => runOne(buf));
  queue = job.catch(() => undefined);
  return job;
}
