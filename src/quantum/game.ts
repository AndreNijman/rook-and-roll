// A Quantum Chess game as a seed plus the list of moves made. Replaying the
// list gives the position, the log and the saved game, and is all the relay
// stores and sends.

import {
  NAME, apply, inCheck, legal, nm, posKey, resolve, start,
  type C, type Info, type Kind, type Move, type State,
} from './engine';

export interface QuantumAct { f: number; t: number; k?: Kind; sq?: number[] }
export interface LogLine { by: C; head: string; notes: string[] }
export interface Result { winner: 'w' | 'b' | null; reason: string }

export interface Game {
  state: State;
  log: LogLine[];
  /** The last move, and what it set off, for the screen. */
  last: { move: Move; info: Info } | null;
  seen: Record<string, number>;
  result: Result | null;
}

const KINDS: Kind[] = ['dbl', 'loan', 'castle', 'ep', 'sup', 'swap', 'orbit', 'land'];
export const sideOf = (c: C): 'w' | 'b' => (c ? 'b' : 'w');
const isInt = (x: unknown, max: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max;

/** An action from the network with only the fields that belong, or null. */
export function cleanAct(raw: unknown): QuantumAct | null {
  if (!raw || typeof raw !== 'object') return null;
  const { f, t, k, sq } = raw as Record<string, unknown>;
  if (!isInt(f, 99) || !isInt(t, 99)) return null;
  if (k !== undefined && !KINDS.includes(k as Kind)) return null;
  if (k !== 'sup') return k ? { f, t, k: k as Kind } : { f, t };
  if (!Array.isArray(sq) || sq.length < 2 || sq.length > 3 || !sq.every((q) => isInt(q, 63))) return null;
  return { f, t: sq[0], k, sq: sq.slice() };
}

export const actOf = (m: Move): QuantumAct => ({ f: m.f, t: m.t, ...(m.k ? { k: m.k } : {}), ...(m.sq ? { sq: m.sq } : {}) });

export function newGame(seed: number): Game {
  const state = start(seed);
  return { state, log: [], last: null, seen: { [posKey(state)]: 1 }, result: null };
}

function step(g: Game, m: Move): Game {
  const s = g.state, info: Info = { log: [] };
  const p = m.k === 'land' ? s.rim.find((o) => o.i === m.f - 64)!.p : s.b[m.f]!;
  const takes = m.k === 'ep' || (m.k !== 'swap' && m.t < 64 && s.b[m.t]);
  const state = apply(s, m, info);
  const key = posKey(state);
  const head = m.k === 'sup' ? `${NAME[p.t]} ${nm(m.f)} superposes` : `${NAME[p.t]} ${nm(m.f)} ${takes ? 'takes' : 'to'} ${nm(m.t)}`;
  return {
    state, log: [...g.log, { by: s.turn, head, notes: info.log }], last: { move: m, info },
    seen: { ...g.seen, [key]: (g.seen[key] ?? 0) + 1 }, result: null,
  };
}

function outcome(g: Game): Result | null {
  const s = g.state;
  if (!legal(s).length) return inCheck(s, s.turn) ? { winner: s.turn ? 'w' : 'b', reason: 'checkmate' } : { winner: null, reason: 'stalemate' };
  if (s.clock >= 100) return { winner: null, reason: 'the 50-move rule' };
  if (g.seen[posKey(s)] >= 3) return { winner: null, reason: 'repetition' };
  return null;
}

/** Make one move. Null if it is not legal here. */
export function act(g: Game, a: QuantumAct): Game | null {
  if (g.result) return null;
  const m = resolve(g.state, a);
  if (!m) return null;
  const next = step(g, m);
  next.result = outcome(next);
  return next;
}

/** Rebuild a game. Stops at the first move that does not fit, which a list we stored never has. */
export function replay(seed: number, acts: QuantumAct[]): Game {
  let g = newGame(seed);
  for (const a of acts) {
    const m = resolve(g.state, a);
    if (!m) break;
    g = step(g, m);
  }
  g.result = outcome(g);
  return g;
}
