// Quantum Chess artwork (smooth SVG, on purpose: everything else here is
// pixels) and the laws, as the info menu tells them.

import type { Law, Piece, T } from '../../quantum/engine';
import { h } from '../ui/dom';

const BASE = '<path d="M11 40h23l-2-6H13z"/>';
const ART: Record<Law, string> = {
  p: BASE + '<path d="M17 34l3-12h5l3 12z"/><circle cx="22.5" cy="15" r="8"/><path class="n" d="M22.5 10v5l3.5 2"/>',
  n: BASE + '<path d="M13 34c0-9 7-11 7-16-3 1-5 4-8 4-2 0-4-3-3-5l7-8 1-5 5 3c9 1 13 10 11 27z"/><circle class="s" cx="19" cy="12.5" r="1.7"/><path class="n" d="M26 12c4 5 4 11 3 17"/>',
  b: BASE + '<path d="M22.5 4c-8 6-11 14-6 20l-2 10h16l-2-10c5-6 2-14-6-20z"/><path class="n" d="M22.5 18c-2-3.5-6-3.5-6 0s4 3.5 6 0 6-3.5 6 0-4 3.5-6 0z"/>',
  r: BASE + '<path d="M13 34l2-17h15l2 17z"/><path d="M11 17V7h5v4h4V7h5v4h4V7h5v10z"/><path class="n" d="M18 26q4.5-6 9 0"/><circle class="s" cx="18" cy="26.5" r="2.3"/><circle class="s" cx="27" cy="26.5" r="2.3"/>',
  q: BASE + '<path d="M8 11l7 8 3.5-12 4 11 4-11L30 19l7-8-5 23H13z"/><circle class="s" cx="22.5" cy="27" r="3.5"/><ellipse class="n" cx="22.5" cy="27" rx="7.5" ry="2.5"/>',
  k: BASE + '<path d="M20.5 3h4v4h4v4h-4v5h-4v-5h-4V7h4z"/><path d="M13 34c-7-9 0-19 9.5-15C32 15 39 25 32 34z"/><path class="n" d="M15 27q7.5-7 15 0-7.5 7-15 0z"/><circle class="s" cx="22.5" cy="27" r="2.3"/>',
  w: '<ellipse class="n" cx="22.5" cy="22.5" rx="18" ry="13"/><ellipse class="n" cx="22.5" cy="22.5" rx="12" ry="8.5"/><ellipse class="s" cx="22.5" cy="22.5" rx="6.5" ry="4.5"/>',
  t: '<circle cx="22.5" cy="22.5" r="17"/><path class="n" d="M22.5 5.5v34M5.5 22.5h34M10.5 10.5l24 24M34.5 10.5l-24 24"/><path class="s" d="M22.5 22.5V5.5a17 17 0 0 1 12 5z"/>',
  e: '<path class="n" d="M9 9l9 5M36 9l-9 5M9 36l9-5M36 36l-9-5M13 15l6 2-3-6M32 15l-6 2 3-6M13 30l6-2-3 6M32 30l-6-2 3 6"/><circle class="s" cx="22.5" cy="22.5" r="5"/>',
  a: '<path d="M22.5 5a17.5 17.5 0 0 1 0 35z"/><path class="s" d="M22.5 5a17.5 17.5 0 0 0 0 35z"/><path class="n" d="M27 22.5h8"/>',
  m: '<circle cx="11" cy="22.5" r="7"/><circle cx="25" cy="22.5" r="7"/><path class="n" d="M34 22.5h8M38.5 18l4 4.5-4 4.5"/>',
  o: '<path class="n" d="M8 17c4-10 22-12 28-2M37 7l-1 8.5-8-1.5M37 28c-4 10-22 12-28 2M8 38l1-8.5 8 1.5"/><circle class="s" cx="22.5" cy="22.5" r="4"/>',
  d: '<rect x="5" y="6" width="35" height="9" rx="3"/><rect class="s" x="12" y="18" width="30" height="9" rx="3"/><rect x="5" y="30" width="35" height="9" rx="3"/>',
  c: '<rect x="6" y="6" width="15" height="15" rx="4"/><rect class="s" x="24" y="24" width="15" height="15" rx="4"/><path class="n" d="M27 10q9 0 9 9M32 15l4 4 4-4"/>',
  x: '<path d="M22.5 5l4 11 12-3-8 9.5 9 8-12-.5-3.5 11-5-10.5-11 5 5-11-9-7 11-1z"/><circle class="s" cx="22.5" cy="23" r="3"/>',
  v: '<rect x="14" y="14" width="17" height="17" rx="3"/><ellipse class="n" cx="22.5" cy="22.5" rx="19" ry="19"/><circle class="s" cx="36" cy="9" r="4.5"/>',
};
const DOT = '<circle cx="22.5" cy="22.5" r="10"/>';
export const svg = (art: string) => `<svg viewBox="0 0 45 45" aria-hidden="true">${art}</svg>`;
export const lawArt = (law: Law) => svg(ART[law]);

/** What a piece looks like, badges included. A blindfolded player gets a dot. */
export function pieceHtml(p: Piece, blind: boolean): string {
  if (blind) return svg(DOT);
  const dots = p.t === 'q' ? p.mass : p.t === 'n' || p.t === 'b' ? p.mc % 3 : 0;
  return svg(ART[p.t as T]) + (p.frz ? `<b>${p.frz}</b>` : '') + (dots ? `<em>${'•'.repeat(dots)}</em>` : '');
}

/** The strange squares, by colour code. */
export const TILE_ART: Record<number, string> = {
  2: svg('<path class="n" d="M6 22.5q16.5-15 33 0-16.5 15-33 0zM10 36L35 9"/>'),
  3: svg('<path class="n" d="M8 32q7-22 14 0 6-15 12 0M29 27l5 5 5-5"/>'),
  4: svg('<path class="n" d="M22.5 6v33M16 15l-8 7.5 8 7.5M29 15l8 7.5-8 7.5"/>'),
};

export const LAWS: Record<Law, [string, string, string]> = {
  n: ["Schrödinger's knight", 'Superpose puts it on two or three empty squares at once. The first of those squares to be updated, meaning a piece arrives on or leaves a neighbouring square, is where it always was. A king that moves updates everything within two squares.', 'Move any copy and that one becomes real. Capture a copy before any update and the knight was never anywhere: it evaporates and tears open a wormhole.'],
  b: ['Möbius bishop', 'For bishops the board is a Möbius strip. A bishop that reaches the a-file or h-file can carry on over the edge: it comes back on the opposite file with the ranks upside down, still travelling. One twist per move, and anything in the way blocks it.', 'Each trip through the twist changes the colour of square it lives on. So does turning into a knight, which it does.'],
  r: ['Entangled rooks', 'Move one rook and its twin slides the same distance in the opposite direction until something blocks it. In the Mirror era it slides the same way instead. Castling is exempt.', 'A rook with no twin left can tunnel through one piece on its line. In the Superfluid era every rook can.'],
  q: ['Relativistic queen', 'Travel four squares or more and every piece beside her landing square, yours included, is frozen for its next turn. Kings are immune.', 'She keeps the mass of what she eats, shown as dots. Her third capture makes her a black hole: she and every neighbour except kings are gone for good.'],
  p: ['Borrowed-time pawn', 'Away from its starting rank it can still step two squares, on credit, then freezes: two turns for its first loan, four for its second, six for its third. Frozen pieces cannot move, capture or give check.', 'Debt outlives the debtor. Whatever captures a frozen piece, except a king, inherits the time it had left.'],
  k: ['Immortal king', 'Once per game, while in check, the king can insist it was standing somewhere else. It trades places with any of your unfrozen pawns.', 'Impossible from the far rank. Kings ignore freezing, splitting, shoving, annihilation, black holes and the Crunch, but they do fall through wormholes and ride sliding lines.'],
  w: ['Wormhole', 'A paradox splits the capturer, and every neighbour that has moved, into a past self where it came from and a future self where it was heading. Capture the past self and the future one never happens. Capture the future self and the past one is whole again.', 'The hole stays open for ten moves, with a second mouth on the point-symmetric square. Move onto one mouth and you come out of the other, unless it is occupied. A pawn can promote that way.'],
  t: ['Eras', 'The laws of physics change every eight moves, for both sides. Classical: as written. Superfluid: every rook tunnels, and impacts shove two squares.', 'Mirror: pawns step diagonally, capture straight ahead and cannot double-step; rook twins move together. Absolute zero: loans and time stops last a turn longer, and queens stop time from three squares. Time reversal: pawns can also step back, and the dead return twice as fast.'],
  e: ['Entropy', 'Every strange event adds one: a collapse, a twin sliding, a debt, a shove, a split, a return. It never goes down by itself.', 'At twelve comes the Big Crunch. Superpositions collapse, wormholes seal, orbiting pieces fall back, and every piece except the kings moves one square toward the centre if there is room. Then entropy starts again from zero.'],
  a: ['Antimatter', 'Captured pieces are not dead, except pawns and split selves. The number on a square is the moves left until one returns there to its own side, as antimatter. If the square is taken, it waits.', 'When antimatter captures or is captured, both pieces vanish for good. Only a king can take it safely. Each piece returns once.'],
  m: ['Momentum', 'A capture along a straight line or diagonal shoves the piece standing directly behind the victim one square further, if there is room. Either colour, even your own.', 'A shoved pawn that reaches its last rank promotes. Knights hit from above, so they shove nothing.'],
  o: ['Oscillation', 'Knights and bishops are the same particle. On every third move it makes, a knight becomes a bishop and a bishop becomes a knight. The dots count its moves so far.', 'Superposing does not count as a move. Being dragged, shoved, slid or crunched does not either.'],
  d: ['Tectonics', 'Every fifth move a whole file or rank slides one square, taking its colours and everything standing on it. Whatever falls off one end comes back at the other. The arrow outside the board shows which line is next, which way, and in how many moves.', 'A pawn that rides onto its last rank promotes. A slide that would put the king of whoever just moved in check jams instead. After a few slides the board no longer looks like a chessboard. The squares still work the same.'],
  c: ['Strange squares', 'Three coloured squares act on whatever moves onto them. Violet blindfolds the opponent: for two turns they see every piece as a dot. Gold bounces the piece one more square in the direction it was going.', 'Blue swaps the piece to the mirrored square on the other side of the board. Gold and blue do nothing if the way is blocked. A square that fires jumps somewhere else. Castling is exempt.'],
  x: ['Anomalies', 'From the fifth to the tenth of every twelve moves, something is wrong. Airlock: rooks, bishops, queens and knights can leave the board. Vertigo: the board turns a quarter after every move.', 'Butterfly effect: when a pawn moves without capturing, your pawn on the mirrored file steps too, if it can. Boardquake: a line slides after every move, not every fifth.'],
  v: ['Orbit', 'While the airlock is open, a piece whose path runs off the board can keep going. It then circles the board, one step clockwise per move, where nothing can touch it.', 'On your turn it can drop onto the square beside it, capturing what is there, and it attacks that square until it does. After twelve moves it burns up.'],
};

export const rings = () => {
  const el = h('div.q-rings', { 'aria-hidden': 'true' });
  el.innerHTML = '<svg preserveAspectRatio="xMaxYMin slice" viewBox="0 0 1200 900"><g fill="none" stroke="#b93418" stroke-width="26"><ellipse cx="1010" cy="120" rx="90" ry="60"/><ellipse cx="985" cy="160" rx="190" ry="135"/><ellipse cx="945" cy="215" rx="310" ry="230"/><ellipse cx="890" cy="290" rx="450" ry="345"/><ellipse cx="820" cy="385" rx="610" ry="480"/><ellipse cx="730" cy="500" rx="800" ry="640"/></g></svg>';
  return el;
};
