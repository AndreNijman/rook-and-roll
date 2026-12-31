// The Quantum Chess search: a small alpha-beta over the real rules, since
// Stockfish has never heard of a wormhole. The same nine bots play here. The
// screen asks Stockfish what the bot would do in ordinary chess and passes it
// in as `hunch`, which this search follows unless physics says otherwise.

import { F, R, apply, eraOf, gen, inCheck, legal, posKey, type Move, type State, type T } from './engine';

export interface Level {
  /** Plies searched after the bot's own move, before captures are played out. */
  depth: number;
  /** Centipawns of misjudgement, and how often a move is simply overlooked. */
  noise: number; slip: number;
  /** Most time to spend, in ms. */
  ms: number;
}

/** By bot id, weakest first. */
export const LEVELS: Record<string, Level> = {
  pip: { depth: 0, noise: 420, slip: 0.4, ms: 300 },
  moss: { depth: 0, noise: 200, slip: 0.2, ms: 300 },
  juniper: { depth: 0, noise: 90, slip: 0.08, ms: 400 },
  rook: { depth: 1, noise: 90, slip: 0.05, ms: 600 },
  vesper: { depth: 1, noise: 35, slip: 0.02, ms: 800 },
  brass: { depth: 1, noise: 10, slip: 0, ms: 1000 },
  nyx: { depth: 2, noise: 10, slip: 0, ms: 1400 },
  grandma: { depth: 3, noise: 4, slip: 0, ms: 2200 },
  storm: { depth: 5, noise: 0, slip: 0, ms: 4000 },
};

const VAL: Record<T, number> = { p: 100, n: 320, b: 350, r: 500, q: 900, k: 0 };
const MATE = 1e5;

/** Centipawns for the side to move. A blindfolded bot (`dots`) cannot tell a queen from a pawn. */
export function evaluate(s: State, dots = false): number {
  const val = (t: T) => (dots && t !== 'k' ? 300 : VAL[t]);
  let sum = 0, heavy = 0;
  const k = [0, 0];
  const size: Record<number, number> = {};
  for (const p of s.b) if (p) { if (p.t !== 'p') heavy += VAL[p.t]; if (p.g) size[p.g] = (size[p.g] ?? 0) + 1; }
  const end = heavy < 2600;
  for (let q = 0; q < 64; q++) {
    const p = s.b[q];
    if (!p) continue;
    const cen = 6 - Math.abs(F(q) - 3.5) - Math.abs(R(q) - 3.5), adv = p.c ? 7 - R(q) : R(q);
    let v = val(p.t) - (p.frz ? 12 : 0);
    if (p.t === 'p') v += adv * (end ? 14 : 5) + (adv > 2 && (F(q) === 3 || F(q) === 4) ? 18 : 0);
    else if (p.t === 'n') v += cen * 8;
    else if (p.t === 'b') v += cen * 5;
    else if (p.t === 'r') v += adv === 6 ? 15 : 0;
    else if (p.t === 'q') v += cen * 2;
    else { k[p.c] = q; v += end ? cen * 8 : -cen * 8 - adv * 10; }
    if (p.h === 'future') v *= 0.8;
    if (p.anti) v *= 0.55;
    if (p.g) v = (v + 20) / size[p.g];
    sum += p.c ? -v : v;
  }
  for (const d of s.sea) sum += (d.p.c ? -1 : 1) * val(d.p.t) * 0.3;
  for (const o of s.rim) sum += (o.p.c ? -1 : 1) * val(o.p.t) * 0.7;
  sum += (s.blind[1] - s.blind[0]) * 15;
  if (end && Math.abs(sum) > 350) {
    const w = sum > 0 ? 0 : 1, l = k[1 - w];
    const edge = Math.abs(F(l) - 3.5) + Math.abs(R(l) - 3.5), gap = Math.max(Math.abs(F(k[0]) - F(k[1])), Math.abs(R(k[0]) - R(k[1])));
    sum += (w ? -1 : 1) * (edge * 12 - gap * 8);
  }
  return s.turn ? -sum : sum;
}

class OutOfTime extends Error {}

export function botMove(s: State, level: Level, o: { seen?: Record<string, number>; hunch?: { f: number; t: number } | null; rnd?: () => number; now?: () => number } = {}): Move | null {
  const rnd = o.rnd ?? Math.random, now = o.now ?? (() => performance.now());
  const dots = s.blind[s.turn] > 0;
  const stop = now() + level.ms;
  let nodes = 0;

  const search = (s: State, d: number, a: number, z: number, ply: number): number => {
    if ((++nodes & 127) === 0 && now() > stop) throw new OutOfTime();
    const quiet = d <= 0;
    let best = -Infinity;
    if (quiet) { best = evaluate(s, dots); if (best >= z || d < -4) return best; if (best > a) a = best; }
    const ms: { m: Move; v: number }[] = [];
    for (const m of gen(s)) {
      const victim = m.t < 64 ? s.b[m.t] : null;
      if (victim?.t === 'k') return MATE - ply;
      const v = victim ? VAL[victim.t] * 10 - (m.f < 64 ? VAL[s.b[m.f]!.t] : 0) : m.k === 'ep' ? 900 : -1e4;
      if (!quiet || v > -1e4) ms.push({ m, v });
    }
    if (!ms.length) return quiet ? best : 0;
    ms.sort((x, y) => y.v - x.v);
    for (const { m } of ms) {
      const v = -search(apply(s, m), d - 1, -z, -a, ply + 1);
      if (v > best) best = v;
      if (v > a) a = v;
      if (a >= z) break;
    }
    // Every move loses the king but he is not attacked now: stalemate.
    if (!quiet && best === -(MATE - ply - 1) && !inCheck(s, s.turn)) return 0;
    return best;
  };

  let root = legal(s).map((m) => {
    const n = apply(s, m);
    let bias = (rnd() + rnd() + rnd() - 1.5) * 2 * level.noise;
    if (m.k === 'castle') bias += 35;
    if (rnd() < level.slip) bias -= 300;
    if (o.seen?.[posKey(n)]) bias -= 60;
    if (!dots && o.hunch && !m.sq && m.f === o.hunch.f && m.t === o.hunch.t) bias += 60;
    return { m, n, bias, v: -evaluate(n, dots) };
  });
  if (!root.length) return null;
  const score = (r: (typeof root)[number]) => (Math.abs(r.v) > MATE / 2 ? r.v : r.v + r.bias);
  const rank = () => root.sort((x, y) => score(y) - score(x));
  rank();
  // Deeper each pass; a pass cut short by the clock is thrown away. After the
  // full-width passes only the best dozen are worth the time.
  try {
    for (let d = 0; d <= level.depth; d++) {
      const pool = d < 2 ? root : root.slice(0, 12);
      const vs: number[] = [];
      let top = -Infinity;
      for (const r of pool) {
        // Late moves only need to be proved worse than the best so far, plus the widest bias.
        const floor = top === -Infinity ? -Infinity : top - 700;
        const v = -search(r.n, d, -Infinity, -floor, 1);
        vs.push(v);
        top = Math.max(top, v);
      }
      pool.forEach((r, i) => { r.v = vs[i]; });
      if (d >= 2) root = pool;
      rank();
    }
  } catch (e) { if (!(e instanceof OutOfTime)) throw e; }
  return root[0].m;
}

/** Whether ordinary chess still means anything here: not in an era that changes how pawns move. */
export const classicalEnough = (s: State) => eraOf(s) !== 2 && s.blind[s.turn] === 0;
