// The god-mode code for Spell Chess. It is listened for on every screen, and
// on the page around the hub's frame too (same origin), so it works wherever
// the keyboard focus happens to be. Typed outside a local Spell Chess game,
// it arms god mode for the next one.

import { toast } from './ui/dom';

const CODE = 'qtpzbm';
const ARMED = 'rookroll:god-armed';

export function armGod(): void {
  try { localStorage.setItem(ARMED, '1'); } catch { /* storage blocked */ }
  toast('⚡ God mode is ready. Start a Spell Chess game against a bot or a friend.', 3600);
}

/** True once after armGod(): the next local Spell Chess game starts with god mode. */
export function takeArmedGod(): boolean {
  try {
    const armed = localStorage.getItem(ARMED) === '1';
    localStorage.removeItem(ARMED);
    return armed;
  } catch { return false; }
}

function typing(t: EventTarget | null): boolean {
  // Checked by tag, not instanceof: events from the parent page carry its own element classes.
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable === true);
}

export function listenForGodCode(onCode: () => void): void {
  let typed = '';
  const keys = (e: KeyboardEvent) => {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    typed = (typed + e.key.toLowerCase()).slice(-CODE.length);
    if (typed === CODE) { typed = ''; onCode(); }
  };
  window.addEventListener('keydown', keys);
  try {
    if (window.parent !== window) window.parent.addEventListener('keydown', keys);
  } catch { /* a cross-origin parent: only keys typed in the frame count */ }
}
