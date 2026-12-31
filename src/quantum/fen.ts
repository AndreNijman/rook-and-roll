// The nearest ordinary chess position, for Stockfish. Null when there is no
// sane one: Stockfish may crash on a position that could never be reached.

import { Chess, validateFen } from 'chess.js';
import type { State } from './engine';

export function toFen(s: State): string | null {
  const rows: string[] = [];
  const men = [0, 0], pawns = [0, 0];
  for (let r = 7; r >= 0; r--) {
    let row = '', gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = s.b[r * 8 + f];
      // Of a superposed knight, the first copy stands for all of them.
      if (!p || (p.g && p.o)) { gap++; continue; }
      men[p.c]++;
      if (p.t === 'p') pawns[p.c]++;
      row += (gap || '') + (p.c ? p.t : p.t.toUpperCase());
      gap = 0;
    }
    rows.push(row + (gap || ''));
  }
  const turn = s.turn ? 'b' : 'w', them = s.turn ? 'w' : 'b';
  const fen = `${rows.join('/')} ${turn} - - 0 1`;
  if (men.some((n) => n > 16) || pawns.some((n) => n > 8) || !validateFen(fen).ok) return null;
  const chess = new Chess(fen);
  const king = chess.findPiece({ type: 'k', color: them })[0];
  if (chess.isAttacked(king, turn) || !chess.moves().length) return null;
  return fen;
}
