// The Quantum Chess card on the menu, and what it takes to open it. Pressing
// it tears the card into entangled halves: move one and the other goes the
// opposite way. Bring both into the wormhole and it swallows the menu.

import './quantum.css';
import { play as sound } from '../audio';
import { h } from '../ui/dom';
import { lawArt } from './laws';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const face = () => {
  const icon = h('span.q-icon');
  icon.innerHTML = '<svg viewBox="0 0 144 96" aria-hidden="true"><rect width="144" height="96" rx="18" fill="#ffd9bd"/><g fill="none" stroke="#0fd0d6"><ellipse cx="72" cy="48" rx="60" ry="33" stroke-width="7"/><ellipse cx="72" cy="48" rx="38" ry="21" stroke-width="6"/></g><ellipse cx="72" cy="48" rx="19" ry="10" fill="#2a0f0a"/></svg>' + lawArt('n') + lawArt('n');
  return [icon, h('b', {}, 'Quantum Chess'), h('span.q-blurb', {}, 'Chess, if physics hated you. Pieces in two places, a board that slides, no clock. Play a bot or online.')];
};

export function quantumTile(): HTMLElement {
  const tile: HTMLElement = h('button.q-door', { type: 'button', onclick: () => tear(tile) }, ...face());
  return tile;
}

function tear(tile: HTMLElement): void {
  const home = tile.closest<HTMLElement>('.home')!;
  const from = tile.getBoundingClientRect(), W = from.width, H = from.height;
  const hole = h('div.q-well', { 'aria-hidden': 'true' });
  const tip = h('p.q-tip', { role: 'status' });
  const half = (side: -1 | 1): HTMLElement => h('button.q-door.q-half', { type: 'button', class: side < 0 ? 'l' : 'r', style: `width:${W}px;height:${H}px`,
    'aria-label': `${side < 0 ? 'Left' : 'Right'} half of Quantum Chess. Steer it into the wormhole with the arrow keys, or press Enter.` }, ...face());
  const halves = [half(-1), half(1)];
  const layer: HTMLElement = h('div.q-rift', {}, hole, tip, ...halves);
  home.append(layer);
  tile.classList.add('torn');
  sound('capture');

  // The halves sit at the centre minus v and plus v, always.
  let v: [number, number] = [0, 0], done = false;
  const rest = (): [number, number] => [Math.max(0, (innerWidth - W) / 2 - 12) || 0, innerHeight * (innerWidth < 700 ? 0.3 : 0.16)];
  const show = () => halves.forEach((el, i) => {
    const s = i ? 1 : -1, far = Math.hypot(...v);
    el.style.transform = `translate(${innerWidth / 2 - W / 2 + s * v[0]}px,${innerHeight / 2 - H / 2 + s * v[1]}px) rotate(${s * Math.min(14, far / 24)}deg)`;
  });
  const tell = () => { if (!done) tip.textContent = 'Push one half into the hole. The other will object.'; };
  let timer = window.setTimeout(tell, 2500);

  const shut = () => {
    if (done) return;
    done = true;
    clean();
    layer.remove();
    tile.classList.remove('torn');
    tile.focus();
  };
  const steer = (dx: number, dy: number) => {
    if (done) return;
    const [mx, my] = [innerWidth / 2 - W / 6, innerHeight / 2 - H / 3];
    v = [Math.max(-mx, Math.min(mx, v[0] + dx)), Math.max(-my, Math.min(my, v[1] + dy))];
    show();
    const far = Math.hypot(...v);
    hole.style.setProperty('--near', String(Math.max(0, 1 - far / 320)));
    if (far < 34) crash();
  };

  function crash(): void {
    done = true;
    clearTimeout(timer);
    tip.textContent = '';
    sound('win');
    home.style.overflow = 'clip'; // no scrollbars while the menu spins
    const go = () => { clean(); location.hash = '#quantum'; };
    if (calm()) return go();
    const all: HTMLElement[] = [...home.querySelectorAll<HTMLElement>('.topbar, .hero, .tile, .credits'), ...halves];
    all.forEach((el, i) => {
      const r = el.getBoundingClientRect(), dx = innerWidth / 2 - r.left - r.width / 2, dy = innerHeight / 2 - r.top - r.height / 2;
      const now = halves.includes(el) ? el.style.transform : '';
      el.animate([{ transform: now || 'none' }, { transform: `translate(${dx}px,${dy}px) rotate(${i % 2 ? 540 : -540}deg) scale(0) ${now}` }], { duration: 850, delay: (i % 5) * 60, easing: 'cubic-bezier(.6,0,.9,.4)', fill: 'forwards' });
    });
    hole.classList.add('feed');
    setTimeout(go, 1250);
  }

  let grab: { id: number; s: number; x: number; y: number } | null = null;
  halves.forEach((el, i) => {
    const s = i ? 1 : -1;
    el.onpointerdown = (e) => {
      if (done || grab || e.button) return;
      grab = { id: e.pointerId, s, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      layer.classList.add('held');
      clearTimeout(timer);
    };
    el.onpointermove = (e) => {
      if (grab?.id !== e.pointerId) return;
      steer(s * (e.clientX - grab.x), s * (e.clientY - grab.y));
      grab.x = e.clientX; grab.y = e.clientY;
    };
    // Let go too early and they spring apart again.
    el.onpointerup = el.onpointercancel = (e) => {
      if (grab?.id !== e.pointerId) return;
      grab = null;
      layer.classList.remove('held');
      if (!done) { v = rest(); show(); hole.style.setProperty('--near', '0'); timer = window.setTimeout(tell, 700); }
    };
    el.onkeydown = (e) => {
      const d = ({ ArrowLeft: [-32, 0], ArrowRight: [32, 0], ArrowUp: [0, -32], ArrowDown: [0, 32] } as Record<string, [number, number]>)[e.key];
      if (d) { e.preventDefault(); steer(s * d[0], s * d[1]); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!done) { v = [0, 0]; show(); crash(); } }
    };
  });
  layer.onclick = (e) => { if (e.target === layer) shut(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') shut(); };
  const resize = () => { if (!done) { v = rest(); show(); } };
  // Leaving the menu any other way (the back button) takes the layer with it.
  const clean = () => { clearTimeout(timer); window.removeEventListener('keydown', key); window.removeEventListener('resize', resize); window.removeEventListener('hashchange', clean); };
  window.addEventListener('keydown', key);
  window.addEventListener('resize', resize);
  window.addEventListener('hashchange', clean);

  // Start as the card itself, then come apart.
  halves.forEach((el) => { el.style.transform = `translate(${from.left}px,${from.top}px)`; });
  void layer.offsetWidth;
  v = rest();
  show();
  halves[0].focus({ preventScroll: true });
}
