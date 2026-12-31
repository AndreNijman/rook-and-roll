// Quantum Chess: every rule, with no DOM and no chess.js. The state is plain
// JSON and `apply` is pure, so the bot, the relay, the tests and the screen
// all run the same game. Anything that looks random (which line slides, which
// anomaly strikes) comes from the seed and the move number.
//
// Squares are rank * 8 + file. 64..99 are the orbit: the ring of 36 cells
// around the board, clockwise from the top left as White sees it.

export type C = 0 | 1;
export type T = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type XY = [number, number];

export interface Piece {
  id: number; c: C; t: T;
  /** Where it last came from (-1: nowhere), and the way it was travelling. */
  prev: number; v: XY;
  mv: boolean;
  /** Own turns left frozen. */
  frz: number;
  /** Superposition group (0: none) and the order its copies were placed in. */
  g: number; o: number;
  /** One half of a piece split by a wormhole; both halves share `tw`. */
  h: '' | 'past' | 'future'; tw: number;
  /** Deliberate moves, queen captures, pawn loans. */
  mc: number; mass: number; loans: number;
  anti: boolean;
}

export type Kind = 'dbl' | 'loan' | 'castle' | 'ep' | 'sup' | 'swap' | 'orbit' | 'land';

export interface Move {
  f: number; t: number; k?: Kind;
  /** Superposition: the squares, in order. */
  sq?: number[];
  /** Direction of travel on arrival, and squares travelled. */
  u: XY; n: number;
  /** A bishop that went round the strip: every square on the way, and how many came before the twist. */
  path?: number[]; twist?: number;
}

export interface Slide { line: number; dir: 1 | -1 }
export interface Orbiter { p: Piece; i: number; left: number }

export interface State {
  b: (Piece | null)[];
  turn: C; ep: number; used: [boolean, boolean];
  n: number; clock: number; ply: number;
  ent: number;
  /** Open wormholes: mouths at `a` and 63 - a. */
  holes: { a: number; left: number }[];
  /** Captured pieces on their way back as antimatter. */
  sea: { p: Piece; q: number; left: number }[];
  seed: number;
  /** Colour of every square: 0 light, 1 dark, then the three strange ones. */
  tiles: number[];
  rim: Orbiter[];
  /** Turns each side still sees every piece as a dot. */
  blind: [number, number];
}

export type Law = 'n' | 'b' | 'r' | 'q' | 'p' | 'k' | 'w' | 't' | 'e' | 'a' | 'm' | 'o' | 'd' | 'c' | 'x' | 'v';

/** What `apply` reports for the screen: sentences, animations and the last law that fired. */
export interface Info {
  log: string[];
  law?: Law;
  hole?: number;
  crunch?: boolean;
  slide?: Slide;
  /** Where the piece that moved ended up. */
  at?: number;
}

export const F = (q: number) => q & 7;
export const R = (q: number) => q >> 3;
export const on = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
export const nm = (q: number) => (q > 63 ? 'orbit' : 'abcdefgh'[F(q)] + (R(q) + 1));
const near = (a: number, b: number) => Math.max(Math.abs(F(a) - F(b)), Math.abs(R(a) - R(b)));
export const NAME: Record<T, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const other = (c: C): C => (c ? 0 : 1);

const DIAG: XY[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH: XY[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ALL: XY[] = [...DIAG, ...ORTH];
const HOP: XY[] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

/** Board coordinates of each orbit cell. */
export const RIM: XY[] = Array.from({ length: 36 }, (_, i): XY =>
  i < 10 ? [i - 1, 8] : i < 19 ? [8, 17 - i] : i < 28 ? [26 - i, -1] : [-1, i - 28]);
const RIM_AT = new Map(RIM.map(([x, y], i) => [x * 20 + y, i]));
const clamp = (n: number) => Math.max(0, Math.min(7, n));
/** The board square an orbiting piece can drop onto. */
export const inward = (i: number) => clamp(RIM[i][1]) * 8 + clamp(RIM[i][0]);

export const ERAS = ['Classical', 'Superfluid', 'Mirror', 'Absolute zero', 'Time reversal'];
export const ERA = 8;
export const CRUNCH = 12;
export const eraOf = (s: { ply: number }) => Math.floor(s.ply / ERA) % 5;
export const exitOf = (s: State, q: number) => (s.holes.some((h) => h.a === q || 63 - h.a === q) ? 63 - q : -1);

export const VIOLET = 2, GOLD = 3, BLUE = 4;

/** A repeatable random number for this game, this moment and this purpose. */
function rng(seed: number, n: number, salt: number): number {
  let x = (seed ^ Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return (x ^ (x >>> 15)) >>> 0;
}

export type Anomaly = 'airlock' | 'vertigo' | 'butterfly' | 'quake';
export const ANOMALIES: Record<Anomaly, string> = { airlock: 'Airlock open', vertigo: 'Vertigo', butterfly: 'Butterfly effect', quake: 'Boardquake' };
const ANOMALY_IDS = Object.keys(ANOMALIES) as Anomaly[];

/** One anomaly strikes in every 12 moves: from the 5th to the 10th. */
export function anomalyOf(s: { seed: number; ply: number }): { id: Anomaly; left: number } | null {
  const at = s.ply % 12;
  return at >= 4 && at < 10 ? { id: ANOMALY_IDS[rng(s.seed, Math.floor(s.ply / 12), 1) % 4], left: 10 - at } : null;
}

/** The line that slides once the move numbered `ply` is made. Lines 0-7 are files, 8-15 ranks. */
export function slideAt(seed: number, ply: number): Slide | null {
  if ((ply + 1) % 5 && anomalyOf({ seed, ply })?.id !== 'quake') return null;
  return { line: rng(seed, ply, 2) % 16, dir: rng(seed, ply, 3) & 1 ? 1 : -1 };
}
export function nextSlide(s: State): Slide & { in: number } {
  for (let i = 0; ; i++) {
    const x = slideAt(s.seed, s.ply + i);
    if (x) return { ...x, in: i + 1 };
  }
}
export const lineCells = (line: number) => Array.from({ length: 8 }, (_, i) => (line < 8 ? i * 8 + line : (line - 8) * 8 + i));

export function start(seed: number): State {
  const b: (Piece | null)[] = Array(64).fill(null);
  let n = 1;
  const put = (q: number, t: T, c: C) => {
    b[q] = { id: n++, c, t, prev: -1, v: [0, 0], mv: false, frz: 0, g: 0, o: 0, h: '', tw: 0, mc: 0, mass: 0, loans: 0, anti: false };
  };
  [...'rnbqkbnr'].forEach((t, f) => { put(f, t as T, 0); put(8 + f, 'p', 0); put(48 + f, 'p', 1); put(56 + f, t as T, 1); });
  const tiles: number[] = Array.from({ length: 64 }, (_, q) => ((F(q) + R(q)) % 2 ? 0 : 1));
  for (const code of [VIOLET, GOLD, BLUE]) {
    let q: number, i = 0;
    do q = 16 + (rng(seed, i++, 10 + code) % 32); while (tiles[q] > 1);
    tiles[q] = code;
  }
  return { b, turn: 0, ep: -1, used: [false, false], n, clock: 0, ply: 0, ent: 0, holes: [], sea: [], seed: seed >>> 0, tiles, rim: [], blind: [0, 0] };
}

/** `full` adds castling, superposition and the king's swap, which the inner search leaves out for speed. */
export function gen(s: State, full = false): Move[] {
  const { b, turn: me } = s;
  const out: Move[] = [];
  const up = me ? -1 : 1, era = eraOf(s);
  const airlock = anomalyOf(s)?.id === 'airlock';
  const add = (f: number, t: number, u: XY, n = 1, k?: Kind) => { out.push({ f, t, u, n, k }); };
  const leave = (q: number, x: number, y: number, u: XY, n: number) => {
    const i = RIM_AT.get(x * 20 + y);
    if (i !== undefined && !s.rim.some((r) => r.i === i)) add(q, 64 + i, u, n, 'orbit');
  };
  let rooks = 0;
  for (const p of b) if (p && p.c === me && p.t === 'r') rooks++;
  const chk = full && inCheck(s, me);

  for (let q = 0; q < 64; q++) {
    const p = b[q];
    if (!p || p.c !== me || p.frz) continue;
    const f = F(q), r = R(q);
    const ray = (dirs: XY[], strip: boolean, tunnel: boolean) => {
      for (const [df, dr0] of dirs) {
        let x = f, y = r, dr = dr0, pass = tunnel ? 1 : 0, twist = -1;
        const path: number[] = [];
        for (;;) {
          x += df; y += dr;
          // The Moebius strip: off the a-file or h-file, on again at the
          // opposite edge with the ranks upside down, still travelling.
          if (strip && (x < 0 || x > 7) && y >= 0 && y < 8) { twist = path.length; x = (x + 8) % 8; y = 7 - y; dr = -dr; }
          if (!on(x, y)) { if (airlock) leave(q, x, y, [df, dr], path.length + 1); break; }
          const t = y * 8 + x, o = b[t];
          path.push(t);
          if (!o || o.c !== me) {
            const m: Move = { f: q, t, u: [df, dr], n: path.length };
            if (twist >= 0) { m.path = path.slice(); m.twist = twist; }
            out.push(m);
          }
          if (o && !pass--) break;
        }
      }
    };
    if (p.t === 'p' && era === 2) {
      const ahead = on(f, r + up) ? b[q + 8 * up] : null;
      if (ahead && ahead.c !== me) add(q, q + 8 * up, [0, up]);
      for (const d of [-1, 1]) if (on(f + d, r + up) && !b[q + 8 * up + d]) add(q, q + 8 * up + d, [d, up]);
    } else if (p.t === 'p') {
      if (era === 4 && on(f, r - up) && !b[q - 8 * up]) add(q, q - 8 * up, [0, -up]);
      if (on(f, r + up) && !b[q + 8 * up]) {
        add(q, q + 8 * up, [0, up]);
        const y = r + 2 * up;
        if (y > 0 && y < 7 && !b[q + 16 * up]) add(q, q + 16 * up, [0, up], 2, r === (me ? 6 : 1) ? 'dbl' : 'loan');
      }
      for (const d of [-1, 1]) if (on(f + d, r + up)) {
        const t = q + 8 * up + d, o = b[t], by = b[t - 8 * up];
        if (o) { if (o.c !== me) add(q, t, [d, up]); }
        else if (t === s.ep && by && by.t === 'p' && by.c !== me) add(q, t, [d, up], 1, 'ep');
      }
    } else if (p.t === 'n') {
      const empty: number[] = [];
      for (const [df, dr] of HOP) {
        const u: XY = [Math.sign(df), Math.sign(dr)];
        if (!on(f + df, r + dr)) { if (airlock) leave(q, f + df, r + dr, u, 1); continue; }
        const t = (r + dr) * 8 + f + df, o = b[t];
        if (!o) empty.push(t);
        if (!o || o.c !== me) add(q, t, u);
      }
      if (full && !p.g) empty.forEach((x, i) => empty.slice(i + 1).forEach((y) => out.push({ f: q, t: x, k: 'sup', sq: [x, y], u: [0, 0], n: 1 })));
    } else if (p.t === 'b') ray(DIAG, true, false);
    else if (p.t === 'r') ray(ORTH, false, rooks === 1 || era === 1);
    else if (p.t === 'q') ray(ALL, false, false);
    else {
      for (const [df, dr] of ALL) if (on(f + df, r + dr)) {
        const t = (r + dr) * 8 + f + df, o = b[t];
        if (!o || o.c !== me) add(q, t, [df, dr]);
      }
      if (full && !chk && !p.mv) for (const [rf, d] of [[7, 1], [0, -1]]) {
        const h = b[r * 8 + rf];
        if (!h || h.t !== 'r' || h.c !== me || h.mv || h.frz) continue;
        let ok = true;
        for (let x = f + d; x !== rf; x += d) if (b[r * 8 + x]) ok = false;
        // The square passed over: a plain step there, with no strange tile or slide in the way.
        if (ok) { const mid = b.slice(); mid[q + d] = p; mid[q] = null; if (inCheck({ ...s, b: mid }, me)) ok = false; }
        if (ok) add(q, q + 2 * d, [d, 0], 2, 'castle');
      }
      if (chk && !s.used[me] && r !== (me ? 0 : 7)) b.forEach((o, t) => { if (o && o.c === me && o.t === 'p' && !o.frz) add(q, t, [0, 0], 1, 'swap'); });
    }
  }
  for (const o of s.rim) if (o.p.c === me) {
    const t = inward(o.i), at = b[t];
    if (!at || at.c !== me) add(64 + o.i, t, [F(t) - RIM[o.i][0], R(t) - RIM[o.i][1]], 1, 'land');
  }
  return out;
}

export function inCheck(s: State, c: C): boolean {
  const k = s.b.findIndex((p) => p && p.t === 'k' && p.c === c);
  return gen(s.turn === c ? { ...s, turn: other(c), ep: -1 } : s).some((m) => m.t === k);
}

/** Every legal move, two-square superpositions included. Where two routes reach a square, the shorter one is kept. */
export function legal(s: State): Move[] {
  const best = new Map<string, Move>();
  for (const m of gen(s, true)) {
    const key = `${m.f},${m.sq ?? m.t}${m.k ?? ''}`, had = best.get(key);
    if (!had || m.n < had.n) best.set(key, m);
  }
  return [...best.values()].filter((m) => !inCheck(apply(s, m), s.turn));
}

/** The legal move an action names, or null. Superpositions may name three squares. */
export function resolve(s: State, a: { f: number; t: number; k?: Kind; sq?: number[] }): Move | null {
  let m: Move | undefined;
  if (a.k === 'sup') {
    const p = s.b[a.f], sq = a.sq ?? [];
    if (!p || p.t !== 'n' || p.c !== s.turn || p.g || p.frz || sq.length < 2 || sq.length > 3 || new Set(sq).size !== sq.length) return null;
    const ok = sq.every((q) => q >= 0 && q < 64 && !s.b[q] && Math.abs(F(q) - F(a.f)) * Math.abs(R(q) - R(a.f)) === 2);
    if (ok) m = { f: a.f, t: sq[0], k: 'sup', sq, u: [0, 0], n: 1 };
  } else {
    for (const x of gen(s, true)) if (x.f === a.f && x.t === a.t && x.k === a.k && (!m || x.n < m.n)) m = x;
  }
  return m && !inCheck(apply(s, m), s.turn) ? m : null;
}

const ring = (q: number) => Math.max(Math.abs(F(q) - 3.5), Math.abs(R(q) - 3.5));
const INWARD = Array.from({ length: 64 }, (_, q) => q).filter((q) => ring(q) > 1).sort((a, b) => ring(a) - ring(b));
const turns = (n: number) => `${n} turn${n === 1 ? '' : 's'}`;

/** The state after a move. Every sentence passed to say() is one strange event, and one unit of entropy. */
export function apply(s: State, m: Move, info?: Info): State {
  const b = s.b.slice();
  const me = s.turn, foe = other(me), era = eraOf(s), cold = era === 3 ? 1 : 0, odd = anomalyOf(s)?.id;
  const ch = new Set<number>(m.f < 64 ? [m.f] : []);
  const blind: [number, number] = [s.blind[0], s.blind[1]];
  if (blind[me]) blind[me]--;
  let n = s.n, ep = -1, fresh = 0, ent = s.ent, opened = -1;
  let tiles = s.tiles, rim = s.rim;
  let dead: State['sea'][number] | null = null;
  const say = (law: Law, text: () => string) => { ent++; if (info) { info.log.push(text()); info.law = law; } };

  for (let q = 0; q < 64; q++) { const p = b[q]; if (p && p.c === me && p.frz) b[q] = { ...p, frz: p.frz - 1 }; }
  const clear = (q: number) => { b[q] = null; ch.add(q); };
  const settle = (q: number) => { const p = b[q]; if (p && p.t === 'p' && R(q) === (p.c ? 0 : 7)) b[q] = { ...p, t: 'q' }; };
  const shift = (q: number, t: number) => {
    b[t] = { ...b[q]!, prev: q, v: [F(t) - F(q), R(t) - R(q)], mv: true };
    clear(q); ch.add(t); settle(t);
  };
  const collapse = (q: number) => {
    const g = b[q]!.g;
    b[q] = { ...b[q]!, g: 0 };
    b.forEach((p, i) => { if (p && p.g === g) clear(i); });
  };
  const kill = (q: number): Piece => {
    const v = b[q]!;
    clear(q);
    if (v.g) b.forEach((p, i) => { if (p && p.g === v.g) clear(i); });
    if (v.h) {
      b.forEach((p, i) => {
        if (!p || p.tw !== v.tw) return;
        if (v.h === 'past') { clear(i); say('w', () => `The ${NAME[v.t]}'s past self died, so its future self on ${nm(i)} never happened.`); }
        else b[i] = { ...p, h: '', tw: 0 };
      });
      rim = rim.flatMap((o) => (o.p.tw !== v.tw ? [o] : v.h === 'past' ? [] : [{ ...o, p: { ...o.p, h: '' as const, tw: 0 } }]));
    }
    return v;
  };

  if (m.f < 64 && b[m.f]!.g) collapse(m.f);
  const rider = m.k === 'land' ? rim.find((o) => o.i === m.f - 64)! : null;
  if (rider) rim = rim.filter((o) => o !== rider);
  const p = rider ? rider.p : b[m.f]!;
  let victim: Piece | null = null;
  if (info) info.at = m.t;

  if (m.k === 'sup') {
    b[m.f] = null;
    fresh = n++;
    m.sq!.forEach((q, o) => { b[q] = { ...p, g: fresh, o, prev: m.f, v: [F(q) - F(m.f), R(q) - R(m.f)], mv: true }; ch.add(q); });
    say('n', () => `The knight is now on ${m.sq!.map(nm).join(' and ')}.`);
  } else if (m.k === 'swap') {
    const o = b[m.t]!;
    b[m.t] = { ...p, prev: m.f, v: [0, 0], mv: true };
    b[m.f] = { ...o, prev: m.t, v: [0, 0], mv: true };
    ch.add(m.t);
    say('k', () => `The king was on ${nm(m.t)} the whole time.`);
  } else if (m.k === 'orbit') {
    clear(m.f);
    rim = [...rim, { p: { ...p, prev: -1, v: [0, 0], mv: true }, i: m.t - 64, left: 13 }];
    say('v', () => `The ${NAME[p.t]} left the board and is in orbit.`);
  } else {
    const [ux, uy] = m.u;
    victim = m.k === 'ep' ? kill(m.t - (me ? -8 : 8)) : b[m.t] ? kill(m.t) : null;
    const paradox = Boolean(victim?.g);
    if (!rider) b[m.f] = null;
    ch.add(m.t);
    const mc = p.mc + 1;
    // Round the strip there is no straight line back, so only the last step counts as its heading.
    const v: XY = m.path || rider ? [ux, uy] : [F(m.t) - F(m.f), R(m.t) - R(m.f)];
    const a: Piece = { ...p, prev: rider ? -1 : m.f, v, mv: true, mc };
    b[m.t] = a;
    if (p.t === 'p') {
      if (R(m.t) === (me ? 0 : 7)) a.t = 'q';
      if (m.k === 'dbl' || m.k === 'loan') ep = (m.f + m.t) / 2;
    }
    if (m.k === 'loan') { a.loans = p.loans + 1; a.frz = 2 * a.loans + cold; say('p', () => `The pawn borrowed a step and is frozen for ${turns(a.frz)}.`); }
    if (victim && victim.frz && p.t !== 'k') { a.frz = victim.frz; say('p', () => `The ${NAME[p.t]} inherits the debt: frozen for ${turns(a.frz)}.`); }
    if (m.k === 'castle') { const h = m.f + (ux > 0 ? 3 : -4), t = m.f + ux; b[t] = { ...b[h]!, prev: h, v: [t - h, 0], mv: true }; clear(h); ch.add(t); }

    if (victim && !paradox) {
      const v0 = victim;
      if (p.t !== 'k' && (p.anti || v0.anti)) { kill(m.t); say('a', () => `Matter met antimatter on ${nm(m.t)}. Both are gone for good.`); }
      else if (v0.t !== 'p' && !v0.h && !v0.anti) dead = { p: { ...v0, prev: -1, v: [0, 0], frz: 0, mv: true }, q: m.t, left: 16 };
      // Momentum: whatever stood behind the victim is shoved along the line of arrival.
      if (p.t !== 'n') {
        let x = F(m.t) + ux, y = R(m.t) + uy;
        const q = on(x, y) ? y * 8 + x : -1, o = q < 0 ? null : b[q];
        if (o && o.t !== 'k' && !o.g) {
          let i = era === 1 ? 2 : 1;
          while (i-- && on(x + ux, y + uy) && !b[(y + uy) * 8 + x + ux]) { x += ux; y += uy; }
          const t = y * 8 + x;
          if (t !== q) { shift(q, t); say('m', () => `The impact shoved the ${NAME[o.t]} from ${nm(q)} to ${nm(t)}.`); }
        }
      }
    }
    if (p.t === 'r') {
      const dir = era === 2 ? 1 : -1, sf = dir * ux, sr = dir * uy;
      const twins: number[] = [];
      b.forEach((o, q) => { if (o && o.t === 'r' && o.c === me && q !== m.t && !o.frz) twins.push(q); });
      for (const q of twins) {
        let x = F(q), y = R(q), i = m.n;
        while (i-- && on(x + sf, y + sr) && !b[(y + sr) * 8 + x + sf]) { x += sf; y += sr; }
        const t = y * 8 + x;
        if (t !== q) { shift(q, t); say('r', () => `Its entangled twin slid to ${nm(t)}.`); }
      }
    }
    if (paradox) {
      say('w', () => 'Paradox! The knight was never anywhere. A wormhole opens.');
      opened = m.t;
      if (info) info.hole = m.t;
      const split = (q: number, past: Piece, back: number, stay: boolean) => {
        const cur = b[q]!;
        const x = F(q) + cur.v[0], y = R(q) + cur.v[1];
        const free = (cur.v[0] || cur.v[1]) && on(x, y) && !b[y * 8 + x];
        const to = free ? y * 8 + x : stay ? q : -1;
        clear(q); ch.add(back);
        if (to < 0 || cur.h) {
          b[back] = { ...past, prev: -1, v: [0, 0] };
          say('w', () => `The ${NAME[past.t]} fell back to ${nm(back)}.`);
          return;
        }
        const tw = n++;
        ch.add(to);
        b[back] = { ...past, prev: -1, v: [0, 0], h: 'past', tw };
        b[to] = { ...cur, id: n++, prev: q, h: 'future', tw };
        settle(to);
        say('w', () => `The ${NAME[cur.t]} split: past on ${nm(back)}, future on ${nm(to)}.`);
      };
      // Listed first, so a self thrown next to the hole is not split a second time.
      const hit: [number, Piece][] = [];
      for (let q = 0; q < 64; q++) { const o = b[q]; if (q !== m.t && near(q, m.t) === 1 && o && o.t !== 'k' && !o.g && !o.h && o.prev >= 0) hit.push([q, o]); }
      if (rider && p.t !== 'k') { clear(m.t); rim = [...rim, { ...rider, p }]; say('w', () => `The ${NAME[p.t]} was thrown back into orbit.`); }
      else if (p.t !== 'k' && !b[m.f]) split(m.t, { ...p, frz: a.frz, mv: true }, m.f, false);
      for (const [q, o] of hit) if (b[q] === o && !b[o.prev]) split(q, o, o.prev, true);
    } else if (b[m.t] === a) {
      let at = m.t;
      const exit = m.k === 'castle' ? -1 : exitOf(s, at);
      if (exit >= 0 && !b[exit]) {
        b[exit] = a; clear(at); ch.add(exit); at = exit; settle(at);
        say('w', () => `The ${NAME[p.t]} fell through the wormhole and came out on ${nm(at)}.`);
      }
      const tile = m.k === 'castle' ? 0 : tiles[at];
      if (tile > 1) {
        const from = at;
        let used = true;
        if (tile === VIOLET) {
          blind[foe] = 2;
          say('c', () => `${foe ? 'Black' : 'White'} is blindfolded: every piece looks like a dot for 2 turns.`);
        } else {
          const x = tile === GOLD ? F(at) + ux : 7 - F(at), y = tile === GOLD ? R(at) + uy : R(at), t = y * 8 + x;
          used = on(x, y) && !b[t];
          if (used) {
            b[t] = b[at]; clear(at); ch.add(t); at = t; settle(at);
            say('c', () => (tile === GOLD ? `The gold square bounced the ${NAME[p.t]} on to ${nm(t)}.` : `The blue square swapped the ${NAME[p.t]} over to ${nm(t)}.`));
          }
        }
        if (used) {
          // The colour jumps to another square.
          let q: number, i = 0;
          do q = rng(s.seed, s.ply * 64 + i++, 4) % 64; while (tiles[q] > 1);
          tiles = tiles.slice();
          tiles[from] = tiles[q];
          tiles[q] = tile;
        }
      }
      if (info) info.at = at;
      if (p.t === 'q') {
        const mass = p.mass + (victim ? 1 : 0);
        b[at] = { ...b[at]!, mass };
        if (mass >= 3) {
          let c = 0;
          b.forEach((o, q) => { if (o && b[q] && o.t !== 'k' && near(q, at) <= 1) { kill(q); c++; } });
          if (info) info.hole = at;
          say('q', () => `The queen ate too much and collapsed into a black hole on ${nm(at)}. She took ${c - 1} with her.`);
        } else if (m.n >= 4 - cold) {
          let c = 0;
          b.forEach((o, q) => { if (o && o.t !== 'k' && q !== at && near(q, at) === 1 && !o.frz) { b[q] = { ...o, frz: 1 + cold }; c++; } });
          if (c) say('q', () => `Time stops around the queen: ${c} piece${c > 1 ? 's' : ''} frozen.`);
        }
      }
      if ((p.t === 'n' || p.t === 'b') && mc % 3 === 0) {
        const t: T = p.t === 'n' ? 'b' : 'n';
        b[at] = { ...b[at]!, t };
        say('o', () => `Third move: the ${NAME[p.t]} oscillated into a ${NAME[t]}.`);
      }
      if (p.t === 'k') for (let q = 0; q < 64; q++) if (near(q, at) <= 1) ch.add(q);
    }
    // Butterfly effect: a quiet pawn step is copied by the pawn on the mirrored file.
    if (odd === 'butterfly' && p.t === 'p' && !victim) {
      const q = b.findIndex((o, i) => o !== null && o.t === 'p' && o.c === me && !o.frz && F(i) === 7 - F(m.f));
      const t = q + (me ? -8 : 8);
      if (q >= 0 && on(F(t), R(t)) && !b[t]) { shift(q, t); say('x', () => `Butterfly effect: the pawn on ${nm(q)} stepped to ${nm(t)} too.`); }
    }
  }

  // The dead come back where they fell, once, as antimatter. If the square is taken they wait.
  let sea = s.sea.map((d) => ({ ...d, left: d.left - (era === 4 ? 2 : 1) })).filter((d) => {
    if (d.left > 0 || b[d.q]) return true;
    b[d.q] = { ...d.p, id: n++, anti: true };
    ch.add(d.q);
    say('a', () => `The ${NAME[d.p.t]} that died on ${nm(d.q)} is back, as antimatter.`);
    return false;
  });
  if (dead) sea = [...sea, dead];

  // Updates: a changed neighbour collapses a superposition, and the vanished copies can set off others.
  // At a tie the copy nearest the move's square wins, then the one placed first.
  const home = m.t < 64 ? m.t : m.f;
  for (let again = true; again;) {
    again = false;
    let best = -1, score = 1e9;
    b.forEach((o, q) => {
      if (!o || !o.g || o.g === fresh) return;
      let hit = false;
      for (const c of ch) if (near(c, q) <= 1) { hit = true; break; }
      const d = near(q, home) * 10 + o.o;
      if (hit && d < score) { score = d; best = q; }
    });
    if (best >= 0) { collapse(best); again = true; const q = best; say('n', () => `${nm(q)} updated first, so the knight was always there.`); }
  }
  let holes = s.holes.map((h) => ({ ...h, left: h.left - 1 })).filter((h) => h.left > 0);
  if (opened >= 0) holes = [{ a: opened, left: 10 }, ...holes.filter((h) => h.a !== opened && 63 - h.a !== opened)];

  // Orbit: everything drifts one cell clockwise, and burns up after 12 moves.
  if (rim.length) rim = rim.map((o) => ({ ...o, i: (o.i + 1) % 36, left: o.left - 1 })).filter((o) => {
    if (o.left > 0) return true;
    say('v', () => `The orbiting ${NAME[o.p.t]} burned up.`);
    return false;
  });

  if (ent >= CRUNCH) {
    b.forEach((_, q) => { if (b[q]?.g) collapse(q); });
    for (const q of INWARD) {
      const o = b[q];
      if (!o || o.t === 'k') continue;
      const f = F(q), r = R(q), t = (r + (r < 3 ? 1 : r > 4 ? -1 : 0)) * 8 + f + (f < 3 ? 1 : f > 4 ? -1 : 0);
      if (!b[t]) shift(q, t);
    }
    rim = rim.filter((o) => { const t = inward(o.i); if (b[t]) return true; b[t] = o.p; settle(t); return false; });
    say('e', () => 'Entropy is full. The Big Crunch drags everything toward the centre and seals every wormhole.');
    ent = 0;
    holes = [];
    if (info) info.crunch = true;
  }

  const used: [boolean, boolean] = m.k === 'swap' ? [s.used[0] || me === 0, s.used[1] || me === 1] : s.used;
  let next: State = {
    b, turn: foe, ep, used, n, clock: victim || p.t === 'p' ? 0 : s.clock + 1, ply: s.ply + 1,
    ent, holes, sea, seed: s.seed, tiles, rim, blind,
  };

  // Tectonics: a whole file or rank slides one square, colours and passengers included. Not an update.
  // It jams if it would put the mover's own king in check: otherwise a slide nobody can stop
  // would leave a player with no legal move at all.
  const slide = slideAt(s.seed, s.ply);
  if (slide) {
    const cells = lineCells(slide.line), slid = { ...next, b: b.slice(), tiles: tiles.slice(), ep: -1 };
    cells.forEach((q, i) => {
      const to = cells[(i + slide.dir + 8) % 8], o = b[q];
      slid.b[to] = o && { ...o, mv: true, t: o.t === 'p' && R(to) === (o.c ? 0 : 7) ? 'q' : o.t };
      slid.tiles[to] = tiles[q];
    });
    const jam = inCheck(slid, me);
    if (!jam) next = slid;
    if (info && jam) info.log.push(`The ${lineName(slide.line)} tried to slide, and jammed.`);
    else if (info) { info.slide = slide; info.log.push(`The ${lineName(slide.line)} slid one square.`); info.law ??= 'd'; }
  }

  if (info) {
    if (eraOf(next) !== era) info.log.push(`The ${ERAS[eraOf(next)]} era begins.`);
    const now = anomalyOf(next)?.id;
    if (now && now !== odd) { info.log.push(`Anomaly: ${ANOMALIES[now]}.`); info.law = 'x'; }
  }
  return next;
}

const lineName = (l: number) => (l < 8 ? `${'abcdefgh'[l]}-file` : `${l - 7}${['', 'st', 'nd', 'rd'][l - 7] ?? 'th'} rank`);

/** Two positions with the same key look the same to a player, for the repetition rule. */
export const posKey = (s: State) =>
  [s.turn, eraOf(s), s.ep, s.used, s.sea.length, s.holes.map((h) => h.a), s.rim.map((o) => o.p.id + '@' + o.i), s.tiles.join(''),
    s.b.map((p) => (p ? p.c + p.t + p.frz + (p.g ? 'g' : '') + (p.anti ? 'a' : '') + p.h : '-')).join('')].join('/');
