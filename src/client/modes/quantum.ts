// Quantum Chess: the setup screen (#quantum), a bot game (#quantum/play) and
// online games (#online/<id>, handed over by online.ts). The rules live in
// src/quantum; a game is a seed plus a list of moves, as in Spell Chess. It
// has no clock, and it looks nothing like the rest of the app on purpose.

import '../quantum/quantum.css';
import { isMuted, play as sound, setMuted } from '../audio';
import { BOTS, botOptions, pickMove, type Bot } from '../bots';
import { engine } from '../engine/shared';
import { parseUci } from '../game';
import { Relay, type Link } from '../net';
import { QuantumBoard } from '../quantum/board';
import type { Job } from '../quantum/bot-worker';
import { LAWS, lawArt, rings } from '../quantum/laws';
import { LEVELS, botMove, classicalEnough } from '../../quantum/bot';
import { ANOMALIES, CRUNCH, ERA, ERAS, anomalyOf, eraOf, inCheck, type C, type Law, type Move } from '../../quantum/engine';
import { toFen } from '../../quantum/fen';
import { act, actOf, replay, sideOf, type Game, type QuantumAct, type Result } from '../../quantum/game';
import { CLAIM_UNTIMED_MS, UNTIMED_TC, type GameClientMsg, type GameServerMsg, type GameView, type LobbyClientMsg, type LobbyServerMsg, type Side } from '../../shared/online';
import { h } from '../ui/dom';
import { playerPortrait, portrait, youAvatar } from '../ui/parts';
import type { Screen } from '../main';

const SAVE = 'rookroll:quantum', PREFS = 'rookroll:quantum-prefs', SEEN = 'rookroll:quantum-info';
interface Saved { seed: number; acts: QuantumAct[]; side: Side; bot: string; resigned?: boolean }
interface Prefs { bot: string; side: Side | 'random' }

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || 'null') as T | null; } catch { return null; }
}
function write(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
}
function saved(): Saved | null {
  const g = read<Saved>(SAVE);
  return g && typeof g.seed === 'number' && Array.isArray(g.acts) && BOTS.some((b) => b.id === g.bot) ? g : null;
}
const colour = (s: Side) => (s === 'w' ? 'White' : 'Black');
const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
const turns = (n: number) => `${n} move${n === 1 ? '' : 's'}`;

function newBotGame(bot: string, side: Prefs['side']): void {
  write(SAVE, { seed: (Math.random() * 2 ** 32) >>> 0, acts: [], side: side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : side, bot } satisfies Saved);
  if (location.hash === '#quantum/play') window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = '#quantum/play';
}

/** The page every Quantum Chess screen sits on. */
function shell(back: string, ...tools: Node[]): HTMLElement {
  const mute = h('button.q-pill', { type: 'button' });
  const label = () => { mute.textContent = isMuted() ? 'Sound off' : 'Sound on'; };
  mute.onclick = () => { setMuted(!isMuted()); label(); };
  label();
  return h('div#qc', {}, rings(), h('header.q-top', {}, h('a.q-pill', { href: back }, '← Back'), h('h1', {}, 'Quantum Chess'), mute, ...tools));
}

/** A dialog on this screen; Escape and any button close it. */
function dialog(root: HTMLElement, ...children: (Node | string)[]): HTMLDialogElement {
  const el = h('dialog.q-dialog', { onclose: () => el.remove() }, ...children);
  root.append(el);
  el.showModal();
  return el;
}

// ---------- setup ----------

export function quantumScreen(): Screen {
  const prefs: Prefs = { bot: 'rook', side: 'random', ...read<Prefs>(PREFS) };
  if (!BOTS.some((b) => b.id === prefs.bot)) prefs.bot = 'rook';
  const el = shell('#');
  const resume = saved();
  const unfinished = resume && !resume.resigned && !replay(resume.seed, resume.acts).result ? resume : null;

  const faces = h('div.q-faces'), about = h('p.q-about'), sides = h('div.q-row');
  const net = h('p.q-about', { role: 'status' }), netRow = h('div.q-row');
  function draw(): void {
    write(PREFS, prefs);
    faces.replaceChildren(...BOTS.map((b) => h('button.q-face', { type: 'button', 'aria-pressed': String(b.id === prefs.bot), onclick: () => { prefs.bot = b.id; draw(); } }, h('span', {}, portrait(b, 3)), b.name)));
    const b = BOTS.find((x) => x.id === prefs.bot)!;
    about.textContent = `${b.blurb} Rated ${b.rating} at ordinary chess.`;
    sides.replaceChildren(...(['w', 'random', 'b'] as const).map((s) => h('button.q-pill', { type: 'button', 'aria-pressed': String(s === prefs.side), onclick: () => { prefs.side = s; draw(); } }, s === 'random' ? 'Random' : colour(s))));
  }

  // Online is offered once the relay says it can host it.
  const relay = new Relay<LobbyServerMsg, LobbyClientMsg>({ lobby: '1' });
  let link: Link = 'connecting', able: boolean | null = null, waiting = 0, seeking = false;
  const seek = () => relay.send({ t: 'seek', tc: UNTIMED_TC, rated: false, variant: 'quantum' });
  function drawNet(): void {
    const ready = link === 'open' && able === true;
    net.textContent = seeking && ready ? 'Looking for an opponent…'
      : link === 'lost' ? 'Connection lost. Reconnecting…'
        : link === 'connecting' || able === null ? 'Connecting…'
          : !able ? 'Online play is not switched on yet.'
            : waiting ? `${waiting} ${waiting === 1 ? 'player is' : 'players are'} waiting for a game.` : 'No clock. Take as long as you like.';
    netRow.replaceChildren(...(seeking
      ? [h('span.q-spinner', { 'aria-hidden': 'true' }), h('button.q-pill', { type: 'button', onclick: () => { seeking = false; relay.send({ t: 'cancel' }); drawNet(); } }, 'Cancel')]
      : [h('button.q-pill.hot', { type: 'button', disabled: !ready, onclick: () => { seeking = seek(); drawNet(); } }, 'Quick match'),
        h('button.q-pill', { type: 'button', disabled: !ready, onclick: () => relay.send({ t: 'friend', tc: UNTIMED_TC, side: prefs.side, variant: 'quantum' }) }, 'Invite a friend')]));
  }
  relay.onLink = (l) => { link = l; drawNet(); };
  relay.onMessage = (m) => {
    if (m.t === 'hello') {
      able = Boolean(m.variants?.includes('quantum'));
      // A reconnect drops the seek on the server: ask again.
      if (seeking) seek();
    } else if (m.t === 'counts') waiting = Math.max(0, (m.quantum ?? 0) - (seeking ? 1 : 0));
    else if (m.t === 'matched' || m.t === 'created') { seeking = false; location.hash = `#online/${m.id}`; return; }
    else if (m.t === 'error') { seeking = false; drawNet(); net.textContent = m.message; return; }
    drawNet();
  };

  draw();
  drawNet();
  el.append(h('main.q-setup', {},
    unfinished ? h('a.q-pill.hot.q-resume', { href: '#quantum/play' }, `Continue against ${BOTS.find((b) => b.id === unfinished.bot)!.name}`) : null,
    h('section.q-card', {}, h('h2', {}, 'Play a bot'), faces, about,
      h('div.q-row.q-split', {}, sides, h('button.q-pill.hot', { type: 'button', onclick: () => newBotGame(prefs.bot, prefs.side) }, 'Play'))),
    h('section.q-card', {}, h('h2', {}, 'Play online'), net, netRow)));
  return { el, dispose() { if (seeking) relay.send({ t: 'cancel' }); relay.close(); } };
}

// ---------- the game ----------

/** The saved bot game, or null if there is none. */
export function quantumPlayScreen(): Screen | null {
  const g = saved();
  return g && gameScreen(g);
}
export const quantumOnlineScreen = (id: string): Screen => gameScreen(null, id);

function gameScreen(game0: Saved | null, onlineId?: string): Screen {
  const bot: Bot | null = game0 ? BOTS.find((b) => b.id === game0.bot)! : null;
  const relay = onlineId ? new Relay<GameServerMsg, GameClientMsg>({ game: onlineId }) : null;
  let seed = game0?.seed ?? 0;
  let acts = game0?.acts.slice() ?? [];
  let game: Game = replay(seed, acts);
  let resigned = Boolean(game0?.resigned);
  let you: Side | null = game0?.side ?? null;
  let view: GameView | null = null, link: Link = relay ? 'connecting' : 'open', skew = 0, sending = false;
  let hint = '', shown = false, token = 0, law: Law = game.last?.info.law ?? 'n';
  let worker: Worker | null = null;

  const board = new QuantumBoard({ onMove: play, onHint: (t) => { hint = t; say(); } });
  const info = h('button.q-pill.q-info', { type: 'button', 'aria-label': 'The laws of physics', title: 'The laws', onclick: () => laws() }, 'i');
  if (!read(SEEN)) info.classList.add('new');
  const top = h('div.q-who.top'), bottom = h('div.q-who.bottom');
  const era = h('button.q-hud', { type: 'button', onclick: () => laws('t') }), odd = h('button.q-hud.odd', { type: 'button', onclick: () => laws('x') });
  const meter = h('button.q-hud', { type: 'button', onclick: () => laws('e') });
  const status = h('p.q-say', { role: 'status' }), ctl = h('div.q-row.q-ctl'), invite = h('div.q-card.q-invite.hidden');
  const el = shell('#quantum', info);
  el.append(h('main.q-game', {}, top, h('div.q-hudrow', {}, era, odd, meter), board.el, bottom, h('div.q-row.q-talk', {}, status, board.superpose), h('div.q-foot', {}, invite, ctl)));

  // ----- who is who -----

  const mySide = (): Side => you ?? 'w';
  const turn = (): Side => sideOf(game.state.turn);
  // Online the relay decides when the game is over: it also knows about resignations.
  const over = (): Result | null => (relay ? view?.result ?? null : resigned ? { winner: other(mySide()), reason: 'resignation' } : game.result);
  const myTurn = () => !over() && !game.result && turn() === you && (!relay || (view?.status === 'playing' && link === 'open' && !sending));
  const name = (s: Side) => (s === you ? 'You' : bot ? bot.name : view?.players[s]?.name ?? colour(s));

  function describe(o: Result): string {
    if (o.reason === 'aborted') return 'Game aborted.';
    if (!o.winner) return `Draw by ${o.reason}.`;
    return `${name(o.winner)} won by ${o.reason}${o.winner === you ? '!' : '.'}`;
  }

  // ----- moves -----

  function announce(before: Game): void {
    const men = (g: Game) => g.state.b.filter(Boolean).length;
    sound(inCheck(game.state, game.state.turn) ? 'check' : men(game) < men(before) ? 'capture' : 'move');
    law = game.last?.info.law ?? law;
  }

  function play(m: Move): void {
    const before = game, a = actOf(m), next = act(game, a);
    if (!next) return render(false);
    // Shown at once; the relay's answer confirms it or puts the board back.
    if (relay) {
      if (!relay.send({ t: 'act', act: a, n: acts.length })) return render(false);
      sending = true;
    }
    acts.push(a);
    game = next;
    hint = '';
    save();
    announce(before);
    render(true);
    if (!relay) { if (over()) finish(); else void answer(); }
  }

  function save(): void {
    if (!relay) write(SAVE, { seed, acts, side: mySide(), bot: bot!.id, resigned } satisfies Saved);
  }

  /** What the bot would do in ordinary chess, from Stockfish. Null when that means nothing, or takes too long. */
  async function hunch(): Promise<Job['hunch']> {
    const fen = classicalEnough(game.state) ? toFen(game.state) : null;
    if (!fen) return null;
    const found = engine().search(fen, { depth: bot!.depth, multipv: bot!.multipv, options: botOptions(bot!) }).catch(() => null);
    let timer = 0;
    const late = new Promise<null>((r) => { timer = window.setTimeout(() => { engine().stop(); r(null); }, 2000); });
    const r = await Promise.race([found, late]);
    clearTimeout(timer);
    const uci = r && pickMove(bot!, r.lines, r.bestmove);
    if (!uci) return null;
    const { from, to } = parseUci(uci), q = (n: string) => 'abcdefgh'.indexOf(n[0]) + 8 * (Number(n[1]) - 1);
    return { f: q(from), t: q(to) };
  }

  /** The bot's turn: Stockfish has a hunch, the quantum search decides. */
  async function answer(): Promise<void> {
    if (!bot || over() || turn() === you) return;
    const mine = ++token, s = game.state, level = LEVELS[bot.id];
    const pause = new Promise((r) => setTimeout(r, bot.think));
    const idea = await hunch().catch(() => null);
    if (mine !== token) return;
    const m = await new Promise<Move | null>((done) => {
      const here = () => done(botMove(s, { ...level, ms: Math.min(level.ms, 400) }, { seen: game.seen, hunch: idea }));
      try {
        worker ??= new Worker(new URL('../quantum/bot-worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (e: MessageEvent<Move | null>) => done(e.data);
        worker.onerror = () => { worker = null; here(); };
        worker.postMessage({ s, level, seen: game.seen, hunch: idea } satisfies Job);
      } catch { here(); }
    });
    await pause;
    if (mine === token && m) play(m);
  }

  /** Bring this page in line with the relay's move list. */
  function resync(server: QuantumAct[], first: boolean): void {
    const same = acts.length <= server.length && acts.every((a, i) => JSON.stringify(a) === JSON.stringify(server[i]));
    let moved = false;
    if (same && !first) {
      for (const a of server.slice(acts.length)) {
        const before = game, next = act(game, a);
        if (!next) break;
        acts.push(a);
        game = next;
        announce(before);
        moved = true;
      }
    }
    // The first view brings the seed, so the game is always rebuilt from it.
    if (first || acts.length !== server.length || !same) { acts = server.slice(); game = replay(seed, acts); hint = ''; }
    else if (!moved) return refresh(); // an offer, or our own move confirmed: keep the selection
    if (moved) hint = '';
    render(moved);
  }

  // ----- dialogs -----

  function laws(show?: Law): void {
    law = show ?? law;
    info.classList.remove('new');
    write(SEEN, 1);
    const tabs = h('div.q-tabs'), text = h('div.q-law');
    const draw = () => {
      tabs.replaceChildren(...(Object.keys(LAWS) as Law[]).map((t) => {
        const b = h('button.w', { type: 'button', 'aria-label': LAWS[t][0], title: LAWS[t][0], 'aria-pressed': String(t === law), onclick: () => { law = t; draw(); (tabs.children[Object.keys(LAWS).indexOf(t)] as HTMLElement).focus(); } });
        b.innerHTML = lawArt(t);
        return b;
      }));
      const [title, a, b] = LAWS[law];
      text.replaceChildren(h('h2', {}, title), h('p', {}, a), h('p', {}, b));
    };
    draw();
    const list = game.log.length ? h('ol.q-log', { tabIndex: 0, 'aria-label': 'Moves, newest first' }, ...game.log.map((l) => h('li', {}, h('b', {}, `${colour(sideOf(l.by))} ${l.head}. `), l.notes.join(' '))).reverse()) : '';
    const d = dialog(el, tabs, text, list, h('div.q-row.q-end', {}, h('button.q-pill', { type: 'button', onclick: () => d.close() }, 'Close')));
  }

  function resign(): void {
    const d = dialog(el, h('h2', {}, 'Resign?'), h('p', {}, `${bot ? bot.name : 'Your opponent'} takes the win.`),
      h('div.q-row.q-end', {}, h('button.q-pill', { type: 'button', onclick: () => d.close() }, 'Keep playing'), h('button.q-pill.hot', {
        type: 'button', onclick: () => {
          d.close();
          if (over()) return;
          if (relay) { relay.send({ t: 'resign' }); return; }
          token++;
          resigned = true;
          save();
          render(false);
          finish();
        },
      }, 'Resign')));
  }

  function finish(): void {
    const o = over();
    if (!o || shown) return;
    shown = true;
    const res = o.reason === 'aborted' || !you ? null : !o.winner ? 'draw' : o.winner === you ? 'win' : 'lose';
    if (res) setTimeout(() => sound(res), 250);
    const d = dialog(el, h('h2', {}, o.reason === 'aborted' ? 'Aborted' : !o.winner ? 'Draw' : !you ? `${colour(o.winner)} wins` : res === 'win' ? 'You win in this timeline' : 'You lost in this timeline'), h('p', {}, describe(o)),
      h('div.q-row.q-end', {}, h('button.q-pill', { type: 'button', onclick: () => d.close() }, 'Look at the board'),
        bot ? h('button.q-pill.hot', { type: 'button', onclick: () => newBotGame(bot.id, other(mySide())) }, 'Rematch') : h('a.q-pill.hot', { href: '#quantum' }, 'New opponent')));
  }

  // ----- drawing -----

  function render(animate: boolean): void {
    const me: C = mySide() === 'b' ? 1 : 0;
    board.set(game, { me, can: myTurn(), blind: you !== null && !over() && game.state.blind[me] > 0, animate });
    refresh();
  }

  /** Everything around the board. */
  function refresh(): void {
    const s = game.state, o = over(), x = anomalyOf(s), left = ERA - (s.ply % ERA);
    era.textContent = `${ERAS[eraOf(s)]}, ${turns(left)} left`;
    odd.textContent = x ? `${ANOMALIES[x.id]}, ${x.left}` : '';
    odd.classList.toggle('hidden', !x);
    meter.replaceChildren('Entropy', h('span.q-meter', { class: s.ent > 8 ? 'hot' : '' }, ...Array.from({ length: CRUNCH }, (_, i) => h('s', { class: i < s.ent ? 'on' : '' }))));
    meter.setAttribute('aria-label', `Entropy ${s.ent} of ${CRUNCH}`);
    for (const [bar, side] of [[top, other(mySide())], [bottom, mySide()]] as const) {
      const p = view?.players[side];
      const face = bot ? (side === you ? youAvatar() : portrait(bot, 2)) : p ? playerPortrait(p.name, 2) : h('div.you', {}, '?');
      const doing = o || (relay && view?.status !== 'playing') ? '' : view?.gone[side] !== undefined ? 'left' : view?.drawOffer === side ? 'offers a draw' : turn() === side ? (bot && side !== you ? 'thinking…' : 'to move') : '';
      bar.replaceChildren(h('span.q-ava', {}, face), h('b', {}, bot || p ? (relay && side === you ? `${p!.name} (you)` : name(side)) : 'Waiting for a player…'), h('span', {}, doing));
      bar.classList.toggle('on', Boolean(doing));
    }
    const btn = (text: string, on: () => void, hot = false, disabled = false) => h('button.q-pill', { type: 'button', class: hot ? 'hot' : '', disabled, onclick: on }, text);
    const send = (t: 'abort' | 'draw' | 'decline' | 'claim' | 'rematch') => () => { relay?.send({ t }); };
    const opp = you && other(you), row: Node[] = [];
    if (bot) row.push(...(o ? [btn('Rematch', () => newBotGame(bot.id, other(mySide())), true), h('a.q-pill', { href: '#quantum' }, 'Change opponent')] : [btn('Resign', resign)]));
    else if (view && you && view.status === 'playing') {
      if (opp && view.drawOffer === opp) row.push(btn('Accept draw', send('draw'), true), btn('Decline', send('decline')));
      else if (view.running) row.push(btn(view.drawOffer === you ? 'Draw offered' : 'Offer draw', send('draw'), false, view.drawOffer === you));
      row.push(view.running ? btn('Resign', resign) : btn('Abort', send('abort')));
      if (canClaim()) row.unshift(btn('Claim the win', send('claim'), true));
    } else if (view?.status === 'over') {
      if (you && view.players.w && view.players.b) row.push(btn(view.rematchOffer === you ? 'Rematch asked' : view.rematchOffer ? 'Accept rematch' : 'Rematch', send('rematch'), true, view.rematchOffer === you));
      row.push(h('a.q-pill', { href: '#quantum' }, 'New opponent'));
    }
    ctl.replaceChildren(...row);
    invite.classList.toggle('hidden', view?.status !== 'waiting');
    say();
  }

  const goneFor = () => { const at = view && you ? view.gone[other(you)] : undefined; return at === undefined ? -1 : Date.now() - skew - at; };
  const canClaim = () => view?.status === 'playing' && goneFor() >= CLAIM_UNTIMED_MS;

  function say(): void {
    const o = over(), s = game.state, notes = game.last?.info.log ?? [], gone = goneFor();
    const event = notes.slice(0, 2).join(' ') + (notes.length > 2 ? ` And ${notes.length - 2} more.` : '');
    status.textContent = link === 'lost' ? 'Connection lost. Reconnecting…'
      : relay && !view ? 'Connecting…'
        : o ? describe(o)
          : view?.status === 'waiting' ? 'The game starts when your friend opens the link.'
            : hint || (view?.status === 'playing' && gone >= 0 ? (canClaim() ? 'Your opponent left. Claim the win, or wait for them.' : `Your opponent left. You can claim the win in ${Math.ceil((CLAIM_UNTIMED_MS - gone) / 1000)} s.`)
              : `${inCheck(s, s.turn) ? (turn() === you ? 'You are in check. ' : 'Check. ') : ''}${event || (turn() === you ? 'Your move.' : '')}`);
  }

  // Counts down to claiming a game the opponent has left.
  let claimable = false;
  const timer = relay ? window.setInterval(() => { if (goneFor() < 0 && !claimable) return; if (canClaim() !== claimable) { claimable = canClaim(); refresh(); } else say(); }, 1000) : 0;

  if (relay && onlineId) {
    // A query, not a hash: the guard passes it through the hub's frame (see online.ts).
    const url = `${location.origin}${location.pathname}?game=${onlineId}`;
    const box = h('input', { readOnly: true, value: url, 'aria-label': 'Invite link', onfocus: () => box.select() });
    const copy = h('button.q-pill.hot', { type: 'button', onclick: () => { void navigator.clipboard?.writeText(url).then(() => { copy.textContent = 'Copied'; }, () => box.select()); } }, 'Copy link');
    invite.append(box, copy);
    relay.onLink = (l) => { link = l; if (view) render(false); else say(); };
    relay.onFatal = () => {
      el.querySelector('.q-game')!.replaceWith(h('main.q-setup', {}, h('section.q-card', {}, h('h2', {}, 'No such game'),
        h('p', {}, 'It does not exist in this universe, or it ended a while ago.'), h('a.q-pill.hot', { href: '#quantum' }, 'New game'))));
    };
    relay.onMessage = (m) => {
      if (m.t === 'error') {
        sending = false;
        if (view?.quantum) { acts = view.quantum.acts.slice(); game = replay(seed, acts); render(false); }
        status.textContent = m.message;
        return;
      }
      if (!m.game.quantum) return;
      const first = !view, started = view?.status === 'waiting' && m.game.status === 'playing', wasSending = sending;
      view = m.game;
      you = m.you;
      skew = Date.now() - view.now;
      seed = view.quantum!.seed;
      sending = false;
      if (view.rematchId) { location.hash = `#online/${view.rematchId}`; return; }
      resync(view.quantum!.acts, first || started);
      if (wasSending && myTurn()) render(false);
      if (view.status === 'over') { render(false); finish(); }
    };
  }

  render(false);
  if (bot && over()) shown = true; // reopening a finished game: no second fanfare
  void answer();
  return { el, dispose() { token++; clearInterval(timer); worker?.terminate(); if (bot) engine().stop(); relay?.close(); board.dispose(); } };
}
