// The Quantum Chess board: DOM and SVG, not the pixel canvas. It draws a
// state, the orbit around it, and turns clicks, drags and arrow keys into
// moves. Which moves are allowed comes only from the engine.

import {
  F, NAME, R, RIM, anomalyOf, apply, eraOf, exitOf, inCheck, legal, lineCells, nextSlide, nm, resolve,
  type C, type Move, type Piece, type State,
} from '../../quantum/engine';
import type { Game } from '../../quantum/game';
import { h } from '../ui/dom';
import { TILE_ART, pieceHtml } from './laws';

/** The orbit's width, and the size of a square in percent of the whole arena. */
const RING = 0.75, U = 100 / (8 + 2 * RING);
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const TILE_NAME = ['', '', 'violet', 'gold', 'blue'];

export interface BoardOptions {
  onMove(m: Move): void;
  /** Something to tell the player: a hint while choosing, or '' when there is none. */
  onHint(text: string): void;
}

export class QuantumBoard {
  readonly el = h('div.q-arena');
  readonly superpose = h('button.q-pill.hot.hidden');
  private spin = h('div.q-spin');
  private board = h('div.q-board');
  private men = h('div.q-men');
  private arrow = h('div.q-arrow', { 'aria-hidden': 'true' });
  private cells: HTMLButtonElement[] = [];
  private s!: State;
  private me: C = 0;
  private can = false;
  private blind = false;
  private moves: Move[] = [];
  private sel = -1;
  private sup: number[] | null = null;
  private held: { q: number; x: number; y: number; id: number; el: HTMLElement | null; over: number } | null = null;
  private dropped = false;

  constructor(private o: BoardOptions) {
    this.spin.append(this.board, this.arrow, this.men);
    this.el.append(this.spin);
    this.superpose.onclick = () => {
      if (!this.sup) this.sup = [];
      else if (this.sup.length < 2) this.sup = null;
      else return this.confirm();
      this.draw();
      this.hint();
    };
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('pointerdown', (e) => this.press(e));
    this.el.addEventListener('pointerover', (e) => { const q = this.at(e.target); if (!this.held && q >= 0) this.preview(q); });
    this.el.addEventListener('pointerleave', () => { if (!this.held) this.preview(-1); });
    this.el.addEventListener('focusin', (e) => this.preview(this.at(e.target)));
    this.el.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('pointermove', this.drag);
    window.addEventListener('pointerup', this.drop);
    window.addEventListener('pointercancel', this.drop);
  }

  dispose(): void {
    window.removeEventListener('pointermove', this.drag);
    window.removeEventListener('pointerup', this.drop);
    window.removeEventListener('pointercancel', this.drop);
  }

  /** Show a position. `can`: this player may move now. `animate`: the last move was just made. */
  set(g: Game, o: { me: C; can: boolean; blind: boolean; animate: boolean }): void {
    if (o.me !== this.me || !this.cells.length) { this.me = o.me; this.grid(); }
    this.letGo();
    this.s = g.state;
    this.can = o.can;
    this.blind = o.blind;
    this.moves = o.can ? legal(g.state) : [];
    this.sel = -1;
    this.sup = null;
    this.place(g, o.animate);
    this.draw(g.last && [g.last.move.f, ...(g.last.move.sq ?? [g.last.move.t])]);
  }

  // ---------- geometry ----------

  /** Left, top and size of a cell, in percent of the arena, as this player sees it. */
  private spot(q: number): [number, number, number] {
    let [x, y] = q < 64 ? [F(q), R(q)] : RIM[q - 64];
    if (this.me) x = 7 - x; else y = 7 - y;
    if (q < 64) return [(RING + x) * U, (RING + y) * U, U];
    const mid = (n: number) => (n < 0 ? RING / 2 : n > 7 ? 8 + RING * 1.5 : RING + n + 0.5);
    const size = RING * 0.94;
    return [(mid(x) - size / 2) * U, (mid(y) - size / 2) * U, size * U];
  }
  private put(el: HTMLElement, q: number): void {
    const [x, y, size] = this.spot(q);
    el.style.left = `${x}%`; el.style.top = `${y}%`; el.style.width = el.style.height = `${size}%`;
  }

  private grid(): void {
    const cell = (q: number) => (this.cells[q] = h('button', { type: 'button', 'data-q': q }));
    this.board.replaceChildren(...Array.from({ length: 64 }, (_, i) => {
      const q = this.me ? (i >> 3) * 8 + 7 - (i & 7) : (7 - (i >> 3)) * 8 + (i & 7);
      const c = cell(q);
      c.append(h('span.q-tile'), i % 8 ? '' : h('i', {}, R(q) + 1), i > 55 ? h('i.f', {}, nm(q)[0]) : '');
      return c;
    }));
    for (const c of this.spin.querySelectorAll('.q-rim')) c.remove();
    RIM.forEach((_, i) => { const c = cell(64 + i); this.put(c, 64 + i); this.spin.insertBefore(c, this.arrow); });
    this.men.replaceChildren();
  }

  // ---------- drawing ----------

  /** Put every piece where it belongs, sliding it there if the move was just made. */
  private place(g: Game, animate: boolean): void {
    const s = g.state, first = !this.men.childElementCount;
    const move = animate && !calm() ? g.last : null;
    const slide = move?.info.slide, line = slide ? lineCells(slide.line) : [];
    // Where a cell on a sliding line came from, in cell widths as seen on screen.
    const back = slide ? (slide.line < 8 ? [0, slide.dir * (this.me ? -1 : 1)] : [slide.dir * (this.me ? 1 : -1), 0]) : [0, 0];
    const ride = (el: HTMLElement) => el.animate([{ transform: `translate(${back[0] * 100}%,${back[1] * 100}%)` }, { transform: 'none' }], { duration: 480, delay: 260, easing: 'cubic-bezier(.5,0,.2,1.3)', fill: 'backwards' });
    for (const q of line) ride(this.cells[q]);

    const live = new Set<string>();
    const show = (p: Piece, q: number) => {
      const key = `${p.id}_${p.o}`;
      live.add(key);
      let el = [...this.men.children].find((e) => (e as HTMLElement).dataset.key === key) as HTMLElement | undefined;
      if (!el) {
        el = h('div.q-man', { 'data-key': key });
        this.put(el, p.prev >= 0 && !first ? p.prev : q);
        this.men.append(el);
        void el.offsetWidth;
      }
      const was = Number(el.dataset.q ?? -1);
      el.dataset.q = String(q);
      el.className = `q-man ${p.c ? 'b' : 'w'} ${this.blind ? '' : `${p.g ? 'ghost' : ''} ${p.anti ? 'anti' : ''} ${p.h}`}`;
      const html = pieceHtml(p, this.blind);
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
      const i = line.indexOf(was);
      const jump = i >= 0 && line[(i + slide!.dir + 8) % 8] === q;
      const strip = move?.move.path && was === move.move.f;
      if (jump || strip || !animate) { el.style.transition = 'none'; this.put(el, q); void el.offsetWidth; el.style.transition = ''; } else this.put(el, q);
      if (jump) ride(el);
      if (strip) this.round(el, move.move, q);
    };
    s.b.forEach((p, q) => { if (p) show(p, q); });
    for (const o of s.rim) show(o.p, 64 + o.i);
    for (const e of [...this.men.children] as HTMLElement[]) if (e.dataset.key && !live.has(e.dataset.key)) e.remove();

    if (move?.info.hole !== undefined) {
      const hole = h('div.q-hole', { onanimationend: () => hole.remove() });
      this.put(hole, move.info.hole);
      this.men.append(hole);
    }
    if (move?.info.crunch) this.board.animate([{ transform: 'none' }, { transform: 'scale(.78) rotate(5deg)', offset: 0.4 }, { transform: 'none' }], { duration: 750, easing: 'ease-in-out' });
  }

  /** A bishop going round the strip: to the edge, over it, and in again on the other side. */
  private round(el: HTMLElement, m: Move, end: number): void {
    const at = (q: number, dx = 0, dy = 0) => { const [x, y] = this.spot(q); return { left: `${x + dx * U}%`, top: `${y + dy * U}%` }; };
    const step = (a: number, b: number) => { const [x, y] = this.spot(a), [v, w] = this.spot(b); return [Math.sign(Math.round(v - x)), Math.sign(Math.round(w - y))]; };
    const path = m.path!, twist = m.twist!;
    // The heading on screen: read off the squares before the twist, or mirrored from the last leg.
    const [ux, uy] = [m.u[0] * (this.me ? -1 : 1), m.u[1] * (this.me ? 1 : -1)];
    const edge = twist ? path[twist - 1] : m.f, inn = path[twist];
    const [ox, oy] = twist ? step(m.f, edge) : [ux, -uy];
    const n = path.length, stop = (i: number) => Math.max(0.02, Math.min(0.96, i / (n + 1)));
    el.animate([
      { ...at(m.f), opacity: 1, offset: 0 }, { ...at(edge), opacity: 1, offset: stop(twist) }, { ...at(edge, ox * 0.8, oy * 0.8), opacity: 0, offset: stop(twist + 0.5) },
      { ...at(inn, -ux * 0.8, -uy * 0.8), opacity: 0, offset: stop(twist + 0.5) + 0.001 }, { ...at(inn), opacity: 1, offset: stop(twist + 1) }, { ...at(end), offset: 1 },
    ], { duration: 520 + n * 110, easing: 'linear' });
  }

  private draw(last?: number[] | null): void {
    const s = this.s, { sel, sup } = this;
    const checked = inCheck(s, s.turn);
    const of = this.moves.filter((m) => m.f === sel);
    const to = new Set(sup ? of.filter((m) => m.k === 'sup').flatMap((m) => m.sq!) : of.filter((m) => m.k !== 'sup').map((m) => m.t));
    const odd = anomalyOf(s);
    const rim = new Map(s.rim.map((o) => [64 + o.i, o.p]));

    this.cells.forEach((c, q) => {
      const p = q < 64 ? s.b[q] : rim.get(q) ?? null;
      const mine = this.can && p?.c === s.turn;
      const sea = q < 64 && !p ? s.sea.filter((d) => d.q === q).map((d) => Math.max(0, d.left)).sort((a, b) => a - b)[0] : undefined;
      const mouth = q < 64 && exitOf(s, q) >= 0, tile = q < 64 ? s.tiles[q] : 0;
      const was = last === undefined ? c.classList.contains('last') : last?.includes(q);
      c.className = [q < 64 ? ['', 'd', 'violet', 'gold', 'blue'][tile] : 'q-rim', was ? 'last' : '', q === sel ? 'sel' : '', sup?.includes(q) ? 'pick' : '',
        to.has(q) ? (p ? 'to cap' : 'to') : '', checked && p?.t === 'k' && p.c === s.turn ? 'chk' : '', mouth ? 'mouth' : '', mine ? 'own' : ''].filter(Boolean).join(' ');
      if (sea === undefined) delete c.dataset.sea; else c.dataset.sea = String(sea);
      if (q > 63) c.tabIndex = mine || to.has(q) ? 0 : -1;
      else { const art = TILE_ART[tile] ?? '', el = c.firstElementChild as HTMLElement; if (el.dataset.t !== String(tile)) { el.innerHTML = art; el.dataset.t = String(tile); } }
      const what = !p ? '' : `, ${p.c ? 'black' : 'white'} ` + (this.blind ? 'dot' : `${NAME[p.t]}${p.g ? ' in superposition' : ''}${p.h ? `, ${p.h} self` : ''}${p.anti ? ', antimatter' : ''}${p.frz ? `, frozen for ${p.frz}` : ''}`);
      c.setAttribute('aria-label', `${nm(q)}${tile > 1 ? `, ${TILE_NAME[tile]} square` : ''}${mouth ? ', wormhole mouth' : ''}${sea === undefined ? '' : `, a piece returns here in ${sea}`}${what}${to.has(q) ? ', can move here' : ''}`);
    });
    this.el.dataset.era = String(eraOf(s));
    this.el.dataset.odd = odd?.id ?? '';
    // Vertigo: a quarter turn per move. The pieces turn back, so they stay upright.
    this.el.style.setProperty('--a', `${odd?.id === 'vertigo' ? (7 - odd.left) * 90 : 0}deg`);

    const n = nextSlide(s);
    // The arrow sits outside the end the line is leaving, pointing the way it will go.
    const file = n.line < 8, near = n.dir > 0 ? -1 : 8, k = file ? n.line : n.line - 8;
    this.put(this.arrow, 64 + RIM.findIndex(([x, y]) => (file ? x === k && y === near : y === k && x === near)));
    const turn = file ? (n.dir > 0 !== Boolean(this.me) ? -90 : 90) : n.dir > 0 !== Boolean(this.me) ? 0 : 180;
    this.arrow.innerHTML = `<svg viewBox="0 0 45 45" style="rotate:${turn}deg"><path d="M9 9l15 13.500L9 36M23 9l15 13.500L23 36"/></svg><b>${n.in}</b>`;

    this.superpose.classList.toggle('hidden', !of.some((m) => m.k === 'sup'));
    this.superpose.textContent = !sup ? 'Superpose' : sup.length < 2 ? 'Cancel' : 'Confirm';
  }

  private hint(): void {
    const p = this.sel < 0 ? null : this.sel < 64 ? this.s.b[this.sel] : this.s.rim.find((o) => o.i === this.sel - 64)?.p;
    this.o.onHint(this.sup ? (this.sup.length < 2 ? 'Pick two or three squares.' : 'Confirm, or add a third.')
      : !p ? ''
        : p.frz ? `Frozen for ${p.frz} more turn${p.frz > 1 ? 's' : ''}.`
          : !this.moves.some((m) => m.f === this.sel) ? (inCheck(this.s, this.s.turn) ? 'That does not stop the check.' : 'No legal moves from here.') : '');
  }

  // ---------- choosing a move ----------

  private at(t: EventTarget | null): number {
    const c = t instanceof Element ? t.closest<HTMLElement>('[data-q]') : null;
    return c && this.el.contains(c) && c.tagName === 'BUTTON' ? Number(c.dataset.q) : -1;
  }
  private moveTo(q: number): Move | undefined { return this.moves.find((m) => m.f === this.sel && m.t === q && m.k !== 'sup'); }

  private pick(q: number): void {
    const p = q < 0 ? null : q < 64 ? this.s.b[q] : this.s.rim.find((o) => o.i === q - 64)?.p;
    this.sel = this.can && p?.c === this.s.turn ? q : -1;
    this.sup = null;
    this.draw();
    this.hint();
  }

  private confirm(): void {
    const sq = this.sup!, m = resolve(this.s, { f: this.sel, t: sq[0], k: 'sup', sq });
    if (m) return this.o.onMove(m);
    this.sup = [];
    this.draw();
    this.o.onHint('That leaves your king in check.');
  }

  private click(e: MouseEvent): void {
    if (this.dropped && e.detail) { this.dropped = false; return; }
    const q = this.at(e.target);
    if (q < 0 || !this.can) return;
    if (this.sup) {
      if (this.sup.includes(q)) this.sup = this.sup.filter((x) => x !== q);
      else if (this.cells[q].classList.contains('to')) { this.sup.push(q); if (this.sup.length === 3) return this.confirm(); }
      else return this.pick(-1);
      this.draw();
      return this.hint();
    }
    const m = this.moveTo(q);
    if (m) this.o.onMove(m); else this.pick(q === this.sel ? -1 : q);
  }

  /** Arrow keys walk the board as it looks on screen; Escape lets go. */
  private key(e: KeyboardEvent): void {
    if (e.key === 'Escape' && (this.sel >= 0 || this.sup)) { e.preventDefault(); return this.pick(-1); }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key];
    const q = this.at(e.target);
    if (!d || q < 0 || q > 63) return;
    e.preventDefault();
    // Undo the board's quarter turns, then the player's side.
    let [x, y] = d;
    for (let a = parseInt(this.el.style.getPropertyValue('--a')) || 0; a > 0; a -= 90) [x, y] = [-y, x];
    if (this.me) { x = -x; y = -y; }
    const f = F(q) + x, r = R(q) + y;
    if (f >= 0 && f < 8 && r >= 0 && r < 8) this.cells[r * 8 + f].focus();
  }

  // Dragging: a press becomes a drag after 6px. What moves is a copy on top of the page, so the board can be turned any way.
  private press(e: PointerEvent): void {
    this.dropped = false;
    const q = this.at(e.target);
    if (q >= 0 && this.cells[q].classList.contains('own') && !this.sup && !this.held && e.isPrimary && !e.button) this.held = { q, x: e.clientX, y: e.clientY, id: e.pointerId, el: null, over: -1 };
  }
  private man(q: number): HTMLElement | undefined { return ([...this.men.children] as HTMLElement[]).find((e) => e.dataset.q === String(q)); }

  private drag = (e: PointerEvent): void => {
    const d = this.held;
    if (!d || e.pointerId !== d.id) return;
    if (!e.buttons) return this.drop(e); // released outside the page
    if (!d.el) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      this.dropped = true;
      this.pick(d.q);
      const man = this.man(d.q);
      if (!man || !this.moves.some((m) => m.f === d.q)) { this.held = null; return; }
      const size = this.cells[27].getBoundingClientRect().width * 1.15;
      d.el = man.cloneNode(true) as HTMLElement;
      d.el.classList.add('drag');
      d.el.style.width = d.el.style.height = `${size}px`;
      man.classList.add('lifted');
      this.el.append(d.el);
    }
    d.el.style.left = `${e.clientX}px`;
    d.el.style.top = `${e.clientY}px`;
    const over = this.at(document.elementFromPoint(e.clientX, e.clientY));
    if (over !== d.over) this.preview((d.over = over));
  };

  private drop = (e: PointerEvent): void => {
    const d = this.held;
    if (!d || e.pointerId !== d.id) return;
    this.held = null;
    if (!d.el) return;
    // The browser may still send a click for this release; ignore just that one.
    this.dropped = true;
    setTimeout(() => { this.dropped = false; }, 50);
    d.el.remove();
    const man = this.man(d.q);
    man?.classList.remove('lifted');
    this.preview(-1);
    const to = this.at(document.elementFromPoint(e.clientX, e.clientY));
    const m = e.type === 'pointerup' && this.sel === d.q ? this.moveTo(to) : undefined;
    if (!m) return;
    this.o.onMove(m);
  };
  private letGo(): void {
    if (!this.held) return;
    this.held.el?.remove();
    this.man(this.held.q)?.classList.remove('lifted');
    this.held = null;
  }

  /** Outline every square the move to `q` would change, and the way round the strip. */
  private preview(q: number): void {
    for (const c of this.cells) c.classList.remove('chg', 'trail');
    const m = q >= 0 && !this.sup && this.sel >= 0 ? this.moveTo(q) : undefined;
    if (!m) return;
    const s = this.s, n = apply(s, m);
    for (let i = 0; i < 64; i++) {
      const a = s.b[i], b = n.b[i];
      if (a?.id !== b?.id || (a && b && (a.t !== b.t || a.g !== b.g || a.h !== b.h || a.frz < b.frz))) this.cells[i].classList.add('chg');
    }
    for (const i of m.path?.slice(0, -1) ?? []) this.cells[i].classList.add('trail');
  }
}
