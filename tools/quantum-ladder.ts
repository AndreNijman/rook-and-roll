// Quantum Chess bots against each other: `npx tsx tools/quantum-ladder.ts pip rook 10`.
import { LEVELS, botMove } from '../src/quantum/bot';
import { act, actOf, newGame } from '../src/quantum/game';

const [a, b, n] = [process.argv[2] ?? 'pip', process.argv[3] ?? 'rook', Number(process.argv[4] ?? 6)];
const score = { [a]: 0, [b]: 0 };
let plies = 0, slow = 0;
for (let i = 0; i < n; i++) {
  const seats = i % 2 ? [b, a] : [a, b];
  let g = newGame(i * 104729 + 1);
  while (!g.result && g.state.ply < 160) {
    const t = performance.now();
    const m = botMove(g.state, { ...LEVELS[seats[g.state.turn]], ms: Math.min(LEVELS[seats[g.state.turn]].ms, Number(process.env.MS ?? 250)) }, { seen: g.seen })!;
    slow = Math.max(slow, performance.now() - t);
    g = act(g, actOf(m))!;
  }
  plies += g.state.ply;
  if (g.result?.winner) score[seats[g.result.winner === 'w' ? 0 : 1]]++;
}
console.log(JSON.stringify(score), `of ${n}, average ${Math.round(plies / n)} moves, slowest ${Math.round(slow)} ms`);
