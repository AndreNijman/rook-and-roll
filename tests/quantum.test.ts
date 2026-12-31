import { describe, expect, it } from 'vitest';
import {
  BLUE, GOLD, RIM, VIOLET, anomalyOf, apply, gen, inCheck, inward, legal, lineCells, resolve, slideAt, start,
  type Anomaly, type Kind, type Move, type Piece, type State, type T,
} from '../src/quantum/engine';
import { act, actOf, cleanAct, newGame, replay, type QuantumAct } from '../src/quantum/game';
import { LEVELS, botMove } from '../src/quantum/bot';
import { toFen } from '../src/quantum/fen';

const sq = (n: string) => 'abcdefgh'.indexOf(n[0]) + 8 * (Number(n[1]) - 1);
// Move numbers in each era with no slide due and no anomaly.
const QUIET = [0, 11, 22, 25, 35];
let id = 100;
/** "wke1 bpg6g7": white king e1, black pawn g6 that came from g7. */
function pos(txt: string, o: Partial<State> & { era?: number } = {}): State {
  const s = start(1);
  s.b = Array(64).fill(null);
  s.tiles = s.tiles.map((_, q) => ((q + (q >> 3)) % 2 ? 0 : 1));
  s.n = 500;
  s.ply = QUIET[o.era ?? 0];
  for (const x of txt.split(' ')) {
    const at = sq(x.slice(2, 4)), prev = x[4] ? sq(x.slice(4, 6)) : -1;
    s.b[at] = { id: id++, c: x[0] === 'b' ? 1 : 0, t: x[1] as T, prev, v: prev < 0 ? [0, 0] : [(at & 7) - (prev & 7), (at >> 3) - (prev >> 3)], mv: true, frz: 0, g: 0, o: 0, h: '', tw: 0, mc: 0, mass: 0, loans: 0, anti: false };
  }
  const { era: _, ...rest } = o;
  return { ...s, ...rest };
}
const at = (s: State, n: string) => s.b[sq(n)];
const set = (s: State, n: string, p: Partial<Piece>) => { Object.assign(s.b[sq(n)]!, p); return s; };
function mv(s: State, f: string, t: string, k?: Kind): State {
  const m = legal(s).find((m) => m.f === sq(f) && m.t === sq(t) && m.k === k);
  if (!m) throw new Error(`${f}${t} ${k ?? ''} should be legal`);
  return apply(s, m);
}
const can = (s: State, f: string, t: string) => legal(s).some((m) => m.f === sq(f) && m.t === sq(t) && m.k !== 'sup');
const sup = (s: State, f: string, ...q: string[]) => apply(s, resolve(s, { f: sq(f), t: sq(q[0]), k: 'sup', sq: q.map(sq) })!);
/** The first quiet-of-slides move number at which this anomaly is on, for some seed. */
function during(a: Anomaly): { seed: number; ply: number } {
  for (let seed = 1; ; seed++) for (const ply of [5, 6, 7]) if (anomalyOf({ seed, ply })?.id === a && (a === 'quake' || !slideAt(seed, ply))) return { seed, ply };
}

describe('the pieces', () => {
  it('starts with twenty ordinary moves and two superpositions', () => expect(legal(start(7)).length).toBe(22));

  it('collapses a superposition on an update, on a move, and by a king\'s gaze within two squares', () => {
    const s = sup(pos('wke1 bke8 wnd4 bpa7 bpg7'), 'd4', 'b5', 'f5');
    expect(at(s, 'b5')!.g && at(s, 'f5')!.g && !at(s, 'd4')).toBeTruthy();
    const t = mv(s, 'a7', 'a5', 'dbl');
    expect(at(t, 'b5')!.g).toBe(0);
    expect(at(t, 'f5')).toBeNull();
    const u = mv(mv(s, 'e8', 'd8'), 'f5', 'g7');
    expect(at(u, 'g7')!.t).toBe('n');
    expect(at(u, 'b5')).toBeNull();
    expect(at(mv(s, 'e8', 'f7'), 'f5')!.g).toBe(0);
  });

  it('takes three squares at once, but not two of the same or an occupied one', () => {
    const s = pos('wke1 bke8 wnd4 bpb5');
    const ask = (...q: string[]) => resolve(s, { f: sq('d4'), t: sq(q[0]), k: 'sup', sq: q.map(sq) });
    expect(ask('f5', 'c6', 'e6')).not.toBeNull();
    expect(ask('f5', 'f5')).toBeNull();
    expect(ask('b5', 'f5')).toBeNull();
    expect(ask('f5', 'a1')).toBeNull();
  });

  const paradox = () => mv(sup(pos('wka1 bkh8 wnd4 bbh3 wpe4e3 bpg6g7'), 'd4', 'b5', 'f5'), 'h3', 'f5');
  it('turns a captured copy into a paradox that splits the capturer and its neighbours', () => {
    const t = paradox();
    expect(t.b.some((p) => p?.t === 'n')).toBe(false);
    expect([at(t, 'h3')!.h, at(t, 'd7')!.h, at(t, 'e3')!.h, at(t, 'e5')!.h, at(t, 'g7')!.h, at(t, 'g5')!.h]).toEqual(['past', 'future', 'past', 'future', 'past', 'future']);
    expect(t.holes).toEqual([{ a: sq('f5'), left: 10 }]);
  });
  it('obeys the grandfather rule', () => {
    const t = { ...paradox(), turn: 1 as const };
    t.b[sq('d4')] = { ...at(t, 'g7')!, id: id++, t: 'q', h: '', tw: 0 };
    expect(at(mv(t, 'd4', 'e3'), 'e5')).toBeNull();
    expect(at(mv(t, 'd4', 'e5'), 'e3')!.h).toBe('');
  });

  it('drags the twin rook, and lets a lone rook tunnel', () => {
    const t = mv(pos('wke1 bkh8 wra1 wrd4'), 'a1', 'a3');
    expect(at(t, 'd2')!.t).toBe('r');
    expect(can(pos('wke1 bkh8 wra1 wpa3 bpa6'), 'a1', 'a6')).toBe(true);
    expect(can(pos('wke1 bkh8 wra1 wrh1 wpa3 bpa6'), 'a1', 'a6')).toBe(false);
  });

  it('freezes around a long queen move, compounds loans, and passes debts on', () => {
    expect(at(mv(pos('wke1 bkh8 wqd1 bnd7 wpc4'), 'd1', 'd5'), 'c4')!.frz).toBe(1);
    const q = mv(pos('wke1 bkh8 wqd1 bnc6'), 'd1', 'd5');
    expect(can(q, 'c6', 'b4')).toBe(false);
    const t = mv(pos('wke1 bkh8 wpb3 bra8 bba6'), 'b3', 'b5', 'loan');
    expect(at(t, 'b5')!.frz).toBe(2);
    expect(at(mv(t, 'a6', 'b5'), 'b5')!.frz).toBe(2);
    expect(at(mv(set(pos('wke1 bkh8 wpb3'), 'b3', { loans: 1 }), 'b3', 'b5', 'loan'), 'b5')!.frz).toBe(4);
  });

  it('collapses the queen on her third capture', () => {
    const t = mv(set(pos('wkc1 bkh8 wqd1 bnd3 bre4 bpe3 bba8'), 'd1', { mass: 2 }), 'd1', 'd3');
    expect([at(t, 'd3'), at(t, 'e4'), at(t, 'e3')]).toEqual([null, null, null]);
    expect(at(t, 'a8')).not.toBeNull();
  });

  it('swaps the king with a pawn only in check, and only once', () => {
    const t = mv(pos('wke1 bkh8 bre8 wpa4'), 'e1', 'a4', 'swap');
    expect([at(t, 'a4')!.t, at(t, 'e1')!.t, t.used]).toEqual(['k', 'p', [true, false]]);
    expect(can(pos('wke1 bkh8 bra8 wpa4'), 'e1', 'a4')).toBe(false);
    expect(can(pos('wke1 bkh8 bre8 wpa4', { used: [true, false] }), 'e1', 'a4')).toBe(false);
  });

  it('turns knights and bishops into each other on the third move', () =>
    expect(at(mv(set(pos('wke1 bkh8 wnb1'), 'b1', { mc: 2 }), 'b1', 'c3'), 'c3')!.t).toBe('b'));

  it('castles, but not across an attacked square', () => {
    const s = pos('wke1 bkh8 wrh1');
    set(set(s, 'e1', { mv: false }), 'h1', { mv: false });
    const t = mv(s, 'e1', 'g1', 'castle');
    expect([at(t, 'g1')!.t, at(t, 'f1')!.t]).toEqual(['k', 'r']);
    s.b[sq('f8')] = { ...at(s, 'h1')!, id: id++, c: 1 };
    expect(legal(s).some((m) => m.k === 'castle')).toBe(false);
  });
});

describe('the Moebius bishop', () => {
  const from = (txt: string, f: string, t: string) => legal(pos(txt)).find((m) => m.f === sq(f) && m.t === sq(t))!;

  it('walks to the edge first, then comes out of the opposite edge upside down', () => {
    // c4 b5 a6 | off the a-file at rank 7, on at h2 | then g1, still travelling.
    expect(from('wka1 bkd8 wbc4', 'c4', 'h2').path!.map((q) => q)).toEqual(['b5', 'a6', 'h2'].map(sq));
    expect(from('wka1 bkd8 wbc4', 'c4', 'g1').path).toEqual(['b5', 'a6', 'h2', 'g1'].map(sq));
    expect(from('wka1 bkd8 wbc4', 'c4', 'g1').twist).toBe(2);
    // And off the h-file: f3 g4 h5 | a3 b2.
    expect(from('wke1 bkd8 wbf3', 'f3', 'b2').path).toEqual(['g4', 'h5', 'a3', 'b2'].map(sq));
  });
  it('is blocked by anything on the way to the edge', () => {
    expect(can(pos('wka1 bkd8 wbc4 wpb5'), 'c4', 'h2')).toBe(false);
    expect(can(pos('wka1 bkd8 wbc4 bpb5'), 'c4', 'h2')).toBe(false);
    expect(can(pos('wka1 bkd8 wbc4 bph2'), 'c4', 'h2')).toBe(true);
    expect(can(pos('wka1 bkd8 wbc4 bph2'), 'c4', 'g1')).toBe(false);
  });
  it('can always go back the way it came', () => {
    for (let q = 0; q < 64; q++) {
      const s = pos('wka1 bkd8');
      const bishop = { ...s.b[sq('a1')]!, id: 1, t: 'b' as const };
      s.b = Array(64).fill(null);
      s.b[q] = bishop;
      for (const m of gen(s)) {
        const back = { ...s, b: Array(64).fill(null) as State['b'] };
        back.b[m.t] = bishop;
        expect(gen(back).some((x) => x.t === q && x.n === m.n)).toBe(true);
      }
    }
  });
  it('gives check round the strip', () => expect(inCheck(pos('wka8 bkg1 wbc4', { turn: 1 }), 1)).toBe(true));
  it('shoves and splits along the way it was travelling when it arrived', () => {
    // Arrives on h2 heading down and left: g1 is behind it, with no room to be shoved.
    const w = mv(pos('wka1 bkd8 wbb5 bnh2 bpg1'), 'b5', 'h2');
    expect(at(w, 'g1')!.t).toBe('p');
    // g3 h4 | a4 b3: heading down and right, so c2 is behind b3.
    const u = mv(pos('wka8 bkd8 wbg3 bnb3 brc2'), 'g3', 'b3');
    expect(at(u, 'c2')).toBeNull();
    expect(at(u, 'd1')!.t).toBe('r');
  });
});

describe('shared physics', () => {
  it('shoves what stood behind the victim, further when superfluid, never a king', () => {
    expect(at(mv(pos('wke1 bkh8 wra1 wrh2 bpa4 bna5'), 'a1', 'a4'), 'a6')!.t).toBe('n');
    expect(at(mv(pos('wke1 bkh8 wra1 wrh2 bpa4 bna5', { era: 1 }), 'a1', 'a4'), 'a7')!.t).toBe('n');
    expect(at(mv(pos('wke1 bka6 wbc3 bna5'), 'c3', 'a5'), 'a6')!.t).toBe('k');
    expect(at(mv(pos('wkh1 bkh8 wrb3 bnb6 wpb7'), 'b3', 'b6'), 'b8')!.t).toBe('q');
  });

  it('returns the dead as antimatter, once the square is free', () => {
    let t = mv(pos('wke1 bkh8 wra1 bna4'), 'a1', 'a4');
    expect(t.sea[0].left).toBe(16);
    t = mv({ ...t, sea: [{ ...t.sea[0], left: 1 }] }, 'h8', 'g8');
    expect([at(t, 'a4')!.t, t.sea.length]).toEqual(['r', 1]);
    t = mv(t, 'a4', 'b4');
    expect([at(t, 'a4')!.anti, at(t, 'a4')!.c, t.sea.length]).toEqual([true, 1, 0]);
  });

  it('annihilates antimatter with whatever it meets, except a king', () => {
    const t = mv(set(pos('wke1 bkh8 wra1 bna4'), 'a4', { anti: true }), 'a1', 'a4');
    expect([at(t, 'a4'), t.sea.length]).toEqual([null, 0]);
    expect(at(mv(set(pos('wke1 bkh8 bne2'), 'e2', { anti: true }), 'e1', 'e2'), 'e2')!.t).toBe('k');
  });

  it('carries a piece through an open wormhole unless the far mouth is taken', () => {
    const holes = [{ a: sq('a4'), left: 5 }];
    const t = mv(pos('wke1 bkh8 wra1', { holes }), 'a1', 'a4');
    expect([at(t, 'h5')!.t, at(t, 'a4'), t.holes[0].left]).toEqual(['r', null, 4]);
    expect(at(mv(pos('wke1 bkh8 wra1 bph5', { holes }), 'a1', 'a4'), 'a4')!.t).toBe('r');
  });

  it('changes the laws with the era', () => {
    const s = pos('wke1 bkh8 wpd4 bpd5', { era: 2 });
    expect([can(s, 'd4', 'd5'), can(s, 'd4', 'e5')]).toEqual([true, true]);
    expect(can({ ...s, ply: 0 }, 'd4', 'd5')).toBe(false);
    expect(at(mv(pos('wke1 bkh8 wra1 wrd4', { era: 2 }), 'a1', 'a3'), 'd6')!.t).toBe('r');
    expect(at(mv(pos('wke1 bkh8 wpb3', { era: 3 }), 'b3', 'b5', 'loan'), 'b5')!.frz).toBe(3);
    expect([can(pos('wke1 bkh8 wpb3', { era: 4 }), 'b3', 'b2'), can(pos('wke1 bkh8 wpb3'), 'b3', 'b2')]).toEqual([true, false]);
    expect(can(pos('wke1 bkh8 wra1 wrh1 wpa3 bpa6', { era: 1 }), 'a1', 'a6')).toBe(true);
  });

  it('crunches at twelve entropy, sparing kings and sealing holes', () => {
    const t = sup(pos('wka1 bkh8 wra8 wnd4 bpg6', { ent: 11, holes: [{ a: sq('b5'), left: 9 }] }), 'd4', 'c6', 'f5');
    expect([at(t, 'b7')!.t, at(t, 'a1')!.t, at(t, 'h8')!.t, t.ent, t.holes.length]).toEqual(['r', 'k', 'k', 0, 0]);
    expect(t.b.some((p) => p?.g)).toBe(false);
  });
});

describe('strange squares', () => {
  const tiled = (txt: string, n: string, code: number) => { const s = pos(txt); s.tiles[sq(n)] = code; return s; };
  const count = (s: State, code: number) => s.tiles.filter((x) => x === code).length;

  it('blindfolds the opponent on violet for two of their turns', () => {
    let t = mv(tiled('wke1 bkh8 wra1', 'a4', VIOLET), 'a1', 'a4');
    expect(t.blind).toEqual([0, 2]);
    expect(count(t, VIOLET)).toBe(1);
    expect(t.tiles[sq('a4')]).not.toBe(VIOLET);
    t = mv(t, 'h8', 'g8'); expect(t.blind[1]).toBe(1);
    t = mv(t, 'e1', 'e2'); t = mv({ ...t, ply: 0 }, 'g8', 'g7'); expect(t.blind[1]).toBe(0);
  });
  it('bounces on gold and mirrors on blue, unless the way is blocked', () => {
    expect(at(mv(tiled('wke1 bkh8 wra1', 'a4', GOLD), 'a1', 'a4'), 'a5')!.t).toBe('r');
    expect(at(mv(tiled('wke1 bkh8 wra1 bpa5', 'a4', GOLD), 'a1', 'a4'), 'a4')!.t).toBe('r');
    expect(at(mv(tiled('wke1 bkh8 wra1', 'a4', BLUE), 'a1', 'a4'), 'h4')!.t).toBe('r');
    expect(at(mv(tiled('wkh1 bkh8 wpb6', 'b7', GOLD), 'b6', 'b7'), 'b8')!.t).toBe('q');
  });
  it('slides a whole line, colours and passengers and all', () => {
    const seed = 3, ply = 4, slide = slideAt(seed, ply)!;
    const s = pos('wke1 bke8', { seed, ply });
    const cells = lineCells(slide.line);
    s.b[cells[7]] = { ...s.b[sq('e1')]!, id: 77, t: 'n' };
    s.tiles[cells[7]] = GOLD;
    const wait = legal(s).find((m) => m.f !== cells[7] && ![sq('e1'), sq('e8')].some((k) => cells.includes(k)) && m.k !== 'sup');
    if (!wait) return;
    const t = apply(s, wait);
    const to = cells[(7 + slide.dir + 8) % 8];
    expect(t.b[to]!.id).toBe(77);
    expect(t.tiles[to]).toBe(GOLD);
  });
});

describe('a slide nobody can stop', () => {
  it('jams rather than leaving the mover without a legal move', () => {
    // Seed 0 slides the e-file up on move 5: Black's king would wrap round next to White's.
    let g = newGame(0);
    for (const a of [{ f: 8, t: 24, k: 'dbl' }, { f: 57, t: 42 }, { f: 0, t: 16 }, { f: 48, t: 40 }] as QuantumAct[]) g = act(g, a)!;
    expect(g.result).toBeNull();
    g = act(g, { f: 9, t: 17 })!;
    expect([at(g.state, 'e1')!.t, at(g.state, 'e8')!.t]).toEqual(['k', 'k']);
    expect(g.log.at(-1)!.notes.join()).toContain('jammed');
  });
  it('never ends a game in its first moves by stalemate', () => {
    for (let seed = 0; seed < 150; seed++) {
      let g = newGame(seed);
      for (let n = 0; n < 8 && !g.result; n++) { const ms = legal(g.state); g = act(g, actOf(ms[(seed * 7 + n * 13) % ms.length]))!; }
      expect(g.result?.reason).not.toBe('stalemate');
    }
  });
});

describe('anomalies and orbit', () => {
  it('lets a piece off the board only while the airlock is open', () => {
    const out = (s: State) => legal(s).filter((m) => m.k === 'orbit').length;
    expect(out(pos('wke1 bkh8 wra1'))).toBe(0);
    const s = pos('wke1 bkh8 wra1', during('airlock'));
    expect(out(s)).toBeGreaterThan(0);
    const m = legal(s).find((m) => m.k === 'orbit')!;
    const t = apply(s, m);
    expect(t.b.some((p) => p?.t === 'r')).toBe(false);
    expect(t.rim).toMatchObject([{ i: (m.t - 64 + 1) % 36, left: 12 }]);
  });
  it('drifts clockwise, lands with a capture, gives check from orbit, and burns up', () => {
    const p = pos('wke1 bkh8 wra1').b[0]!;
    const i = RIM.findIndex(([x, y]) => x === 2 && y === 8);
    const s = pos('wke1 bkh8 bnc8', { rim: [{ p, i, left: 5 }] });
    const land = legal(s).find((m) => m.k === 'land')!;
    expect(land.t).toBe(sq('c8'));
    const t = apply(s, land);
    expect([at(t, 'c8')!.t, t.rim.length, t.sea.length]).toEqual(['r', 0, 1]);
    expect(inCheck(pos('wke1 bkc8', { turn: 1, rim: [{ p, i, left: 5 }] }), 1)).toBe(true);
    expect(mv(pos('wke1 bkh8', { rim: [{ p, i, left: 1 }] }), 'e1', 'e2').rim.length).toBe(0);
  });
  it('drops every orbit cell onto a square beside it', () => {
    expect(new Set(RIM.map(String)).size).toBe(36);
    RIM.forEach(([x, y], i) => expect(Math.max(Math.abs((inward(i) & 7) - x), Math.abs((inward(i) >> 3) - y))).toBe(1));
  });
  it('copies a pawn step on the mirrored file during the butterfly effect', () => {
    const t = mv(pos('wke1 bke8 wpb2 wpg2', during('butterfly')), 'b2', 'b3');
    expect(at(t, 'g3')!.t).toBe('p');
  });
  it('slides a line every move during a quake', () => expect(slideAt(during('quake').seed, during('quake').ply)).not.toBeNull());
});

describe('games', () => {
  const rand = (seed: number) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };

  const [FROM, GAMES] = (process.env.QUANTUM_GAMES ?? '0,80').split(',').map(Number);
  it('survives random games, and replays them to the same position', () => {
    const laws = new Set<string>();
    for (let i = FROM; i < FROM + GAMES; i++) {
      const rnd = rand(i + 1);
      let g = newGame(i * 7919);
      const acts: QuantumAct[] = [];
      while (!g.result && acts.length < 160) {
        const s = g.state;
        const ms = legal(s);
        const a = actOf(ms[Math.floor(rnd() * ms.length)]);
        const before = i % 25 ? '' : JSON.stringify(s);
        const next = act(g, a)!;
        expect(next).not.toBeNull();
        if (before) expect(JSON.stringify(s)).toBe(before);
        acts.push(a);
        g = next;
        if (g.last!.info.law) laws.add(g.last!.info.law);
        const men = g.state.b.filter((p): p is Piece => p !== null), n = g.state;
        if (men.filter((p) => p.t === 'k').length !== 2) throw new Error(`kings, game ${i} move ${acts.length}`);
        if (new Set([...men, ...n.rim.map((o) => o.p)].map((p) => `${p.id}_${p.o}`)).size !== men.length + n.rim.length) throw new Error(`ids, game ${i} move ${acts.length}`);
        if (n.b.some((p, q) => p?.t === 'p' && (p.c ? q < 8 : q > 55))) throw new Error(`pawn on last rank, game ${i} move ${acts.length}`);
        const groups = men.filter((p) => p.g).map((p) => p.g);
        if (groups.some((x) => groups.filter((y) => y === x).length < 2)) throw new Error(`lonely copy, game ${i} move ${acts.length}`);
        if (new Set(n.rim.map((o) => o.i)).size !== n.rim.length) throw new Error(`orbit clash, game ${i}`);
        if ([VIOLET, GOLD, BLUE].some((c) => n.tiles.filter((x) => x === c).length !== 1)) throw new Error(`tiles, game ${i}`);
        if (inCheck(n, s.turn)) throw new Error(`left the king in check, game ${i} move ${acts.length}`);
      }
      if (i % 10 === 0) expect(JSON.stringify(replay(i * 7919, acts).state)).toBe(JSON.stringify(g.state));
    }
    expect([...laws].sort().join('')).toBe('acdekmnopqrvwx');
  }, 60_000);

  it('refuses junk from the network', () => {
    for (const x of [null, 5, {}, { f: 1.5, t: 2 }, { f: -1, t: 2 }, { f: 1, t: 200 }, { f: 1, t: 2, k: 'god' }, { f: 1, t: 2, k: 'sup' }, { f: 1, t: 2, k: 'sup', sq: [1] }, { f: 1, t: 2, k: 'sup', sq: ['a', 'b'] }]) expect(cleanAct(x)).toBeNull();
    expect(cleanAct({ f: 12, t: 28, k: 'dbl', extra: 1 })).toEqual({ f: 12, t: 28, k: 'dbl' });
    expect(act(newGame(1), { f: 12, t: 36 })).toBeNull();
    expect(act(newGame(1), { f: 52, t: 36, k: 'dbl' })).toBeNull();
  });
});

describe('the bot', () => {
  const find = (s: State, level: string): Move => botMove(s, { ...LEVELS[level], ms: 5000 }, { rnd: () => 0.5 })!;
  it('takes a mate in one', () => expect(find(pos('wkg6 bkh8 wra1'), 'vesper').t).toBe(sq('a8')));
  it('takes a loose queen', () => expect(find(pos('wke1 bkh8 wra1 bqa5'), 'rook').t).toBe(sq('a5')));
  it('follows a hunch when nothing is at stake', () => {
    const s = start(5);
    const m = botMove(s, { ...LEVELS.vesper, noise: 0, ms: 5000 }, { rnd: () => 0.5, hunch: { f: sq('a2'), t: sq('a3') } })!;
    expect([m.f, m.t]).toEqual([sq('a2'), sq('a3')]);
  });
  it('answers in about the time it is given', () => {
    const t0 = performance.now();
    expect(botMove(start(2), { ...LEVELS.storm, ms: 300 })).not.toBeNull();
    expect(performance.now() - t0).toBeLessThan(1500);
  });
  it('only asks Stockfish about positions ordinary chess could hold', () => {
    expect(toFen(start(1))).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1');
    expect(toFen(pos('wke1 bkh8 wpa1'))).toBeNull();
    expect(toFen(pos('wke1 bke8 wre4'))).toBeNull();
  });
});
