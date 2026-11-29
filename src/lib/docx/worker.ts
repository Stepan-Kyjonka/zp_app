/// <reference lib="webworker" />
/** Web Worker: parsování .docx mimo hlavní vlákno (rozhraní se nezasekne). */
import { parseDocx } from './parse';

self.onmessage = (e: MessageEvent<ArrayBuffer>) => {
  try {
    const stats = parseDocx(new Uint8Array(e.data));
    self.postMessage({ ok: true, stats });
  } catch (err) {
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
