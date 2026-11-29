/**
 * Jemné zvonění generované přes Web Audio (žádné zvukové soubory).
 * AudioContext se odemkne prvním kliknutím (Začít blok), pak může zvonit i sám.
 */
let ctx: AudioContext | null = null;

export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Dva tóny dolů = konec bloku, dva nahoru = konec pauzy */
export function chime(kind: 'focus-end' | 'break-end' | 'milestone'): void {
  if (!ctx) unlockAudio();
  if (!ctx) return;
  const notes = kind === 'focus-end' ? [784, 587.33] : kind === 'break-end' ? [587.33, 784] : [523.25, 659.25, 783.99];
  const t0 = ctx.currentTime + 0.02;
  notes.forEach((f, i) => {
    const t = t0 + i * 0.28;
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 1.2);
  });
}
