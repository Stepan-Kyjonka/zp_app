/**
 * Oslavy (nová úroveň, splněná výzva, nový odznak) – jedna fronta pro celou appku.
 * Zobrazuje je App.svelte, vždy jen první; další přijde po zavření.
 */
import { chime } from '../session/sound';
import { ui } from '../settings.svelte';

export interface Toast {
  id: number;
  title: string;
  detail?: string;
  /** Odznak, který se má v oslavě vykreslit */
  badge?: string;
}

let seq = 0;
export const toasts = $state<{ list: Toast[] }>({ list: [] });

export function celebrate(t: Omit<Toast, 'id'>, sound = true): void {
  toasts.list = [...toasts.list, { ...t, id: ++seq }];
  if (sound && ui.sound) chime('milestone');
}

export function dismissToast(): void {
  toasts.list = toasts.list.slice(1);
}
