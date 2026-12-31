// The Quantum Chess search, off the page's own thread so the board never stalls.
import { botMove, type Level } from '../../quantum/bot';
import type { State } from '../../quantum/engine';

export interface Job { s: State; level: Level; seen: Record<string, number>; hunch: { f: number; t: number } | null }

self.onmessage = (e: MessageEvent<Job>) => {
  const { s, level, seen, hunch } = e.data;
  self.postMessage(botMove(s, level, { seen, hunch }));
};
