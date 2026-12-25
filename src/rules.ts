// Chess where black announces its moves in advance. No browser code here.
// Pawns always promote to a queen.

export type Kind = "K" | "Q" | "R" | "B" | "N" | "P";
export type Piece = {
  id: number; white: boolean; kind: Kind; x: number; y: number;
  /** Has moved at some point, so can no longer castle. */
  moved?: boolean;
  /** A pawn that went two squares in the move just played, so can be taken en passant. */
  jumped?: boolean;
};
export type Move = { id: number; x: number; y: number };
export type Outcome = "playing" | "checkmate" | "king taken" | "lost" | "draw";
/** Which black piece takes back if white takes the target. */
export type Guard = { guard: number; target: number };
export type State = { pieces: Piece[]; arrows: Move[]; guards: Guard[]; arrowCount: number; hard: boolean; outcome: Outcome };

/** What a white move leads to. In check, arrows are cancelled and black plays a reply instead. */
export type Turn = {
  afterWhite: Piece[];
  check: boolean;
  /** Everything black does, including the take-back. */
  blackMoves: Move[];
  takeBack: Move | null;
  next: State;
};

const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const VALUE: Record<Kind, number> = { K: 12, Q: 9, R: 5, B: 3, N: 3, P: 1 };

export const at = (pieces: Piece[], x: number, y: number) => pieces.find((p) => p.x === x && p.y === y);
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < 8 && y < 8;

export function setup(): Piece[] {
  const back: Kind[] = ["R", "N", "B", "Q", "K", "B", "N", "R"];
  return [0, 1, 6, 7].flatMap((y) =>
    back.map((kind, x) => ({ id: y * 8 + x, white: y > 3, kind: y === 0 || y === 7 ? kind : ("P" as const), x, y })),
  );
}

/** The piece a move takes, if any. En passant takes a pawn beside the mover, not on the square it lands on. */
export function victim(pieces: Piece[], move: Move): Piece | undefined {
  const there = at(pieces, move.x, move.y);
  const mover = pieces.find((p) => p.id === move.id);
  if (there || mover?.kind !== "P" || mover.x === move.x) return there;
  return at(pieces, move.x, mover.y);
}

export const isCastling = (piece: Piece, move: Move) => piece.kind === "K" && Math.abs(move.x - piece.x) === 2;

/** Everything that moves as part of a move: the piece itself, and the rook when castling. */
function steps(pieces: Piece[], move: Move): Move[] {
  const piece = pieces.find((p) => p.id === move.id);
  if (!piece || !isCastling(piece, move)) return [move];
  const rook = at(pieces, move.x > piece.x ? 7 : 0, piece.y);
  return rook ? [move, { id: rook.id, x: (piece.x + move.x) / 2, y: piece.y }] : [move];
}

/** Whether two moves need the same piece or end on the same square. */
const clash = (pieces: Piece[], a: Move, b: Move) =>
  steps(pieces, a).some((s) => steps(pieces, b).some((t) => s.id === t.id || (s.x === t.x && s.y === t.y)));

/**
 * King and rook unmoved, with nothing between them. Black's king also can't be attacked at the start,
 * on the way or at the end. White only has to mind the arrow: see `whiteMoves`.
 */
function castlingMoves(pieces: Piece[], king: Piece): Move[] {
  if (king.moved || king.x !== 4 || king.y !== (king.white ? 7 : 0)) return [];
  return [0, 7].flatMap((corner) => {
    const rook = at(pieces, corner, king.y);
    if (rook?.kind !== "R" || rook.white !== king.white || rook.moved) return [];
    const between = corner ? [5, 6] : [1, 2, 3];
    if (between.some((x) => at(pieces, x, king.y))) return [];
    const way = corner ? [4, 5, 6] : [4, 3, 2];
    if (!king.white && way.some((x) => inCheck(pieces.map((p) => (p.id === king.id ? { ...king, x } : p)), king.white))) return [];
    return [{ id: king.id, x: way[2], y: king.y }];
  });
}

/** Where a piece can go, ignoring whether that exposes its own king. */
export function movesFor(pieces: Piece[], piece: Piece, castling = true): Move[] {
  const moves: Move[] = [];
  /** Returns whether a sliding piece could carry on past this square. */
  const add = (x: number, y: number) => {
    const target = at(pieces, x, y);
    if (inside(x, y) && target?.white !== piece.white) moves.push({ id: piece.id, x, y });
    return inside(x, y) && !target;
  };
  const { kind, x, y } = piece;
  if (kind === "P") {
    const dy = piece.white ? -1 : 1;
    const free = (row: number) => inside(x, row) && !at(pieces, x, row);
    if (free(y + dy)) {
      add(x, y + dy);
      if (y === (piece.white ? 6 : 1) && free(y + 2 * dy)) add(x, y + 2 * dy);
    }
    for (const dx of [-1, 1]) {
      const beside = at(pieces, x + dx, y);
      if (at(pieces, x + dx, y + dy) || (beside?.jumped && beside.white !== piece.white)) add(x + dx, y + dy);
    }
  } else if (kind === "N" || kind === "K") {
    for (const [dx, dy] of kind === "N" ? KNIGHT : [...STRAIGHT, ...DIAGONAL]) add(x + dx, y + dy);
    if (kind === "K" && castling) moves.push(...castlingMoves(pieces, piece));
  } else {
    const lines = [...(kind === "B" ? [] : STRAIGHT), ...(kind === "R" ? [] : DIAGONAL)];
    for (const [dx, dy] of lines) for (let n = 1; add(x + n * dx, y + n * dy); n++);
  }
  return moves;
}

/** White can't castle while an arrow points at the king, the rook or a square between them. */
const stopsCastling = (pieces: Piece[], move: Move, arrows: Move[]) => {
  const king = pieces.find((p) => p.id === move.id)!;
  if (!isCastling(king, move)) return false;
  return arrows.some((a) => a.y === king.y && (move.x > king.x ? a.x >= king.x : a.x <= king.x));
};

/** Where a white piece can go, given what black has announced. */
export const whiteMoves = ({ pieces, arrows }: State, piece: Piece) =>
  movesFor(pieces, piece).filter((m) => !stopsCastling(pieces, m, arrows));

const allMoves = (pieces: Piece[], white: boolean, castling = true) =>
  pieces.filter((p) => p.white === white).flatMap((p) => movesFor(pieces, p, castling));

/** Plays moves for one side, all at the same moment. */
export function play(pieces: Piece[], moves: Move[]): Piece[] {
  const all = moves.flatMap((m) => steps(pieces, m));
  const movers = new Set(all.map((m) => m.id));
  const taken = new Set(all.map((m) => victim(pieces, m)?.id));
  return pieces
    .filter((p) => movers.has(p.id) || !taken.has(p.id))
    .map((p) => {
      const move = all.find((m) => m.id === p.id);
      if (!move) return p.jumped ? { ...p, jumped: false } : p;
      const promotes = p.kind === "P" && (move.y === 0 || move.y === 7);
      const jumped = p.kind === "P" && Math.abs(move.y - p.y) === 2;
      return { ...p, x: move.x, y: move.y, kind: promotes ? "Q" : p.kind, moved: true, jumped };
    });
}

const hasKing = (pieces: Piece[], white: boolean) => pieces.some((p) => p.kind === "K" && p.white === white);

export function inCheck(pieces: Piece[], white: boolean): boolean {
  const king = pieces.find((p) => p.kind === "K" && p.white === white);
  return !!king && allMoves(pieces, !white, false).some((m) => m.x === king.x && m.y === king.y);
}

/** Arrows that can still happen: the piece is alive and the move is still possible. */
export const liveArrows = (pieces: Piece[], arrows: Move[]) =>
  arrows.filter((a) => {
    const piece = pieces.find((p) => p.id === a.id);
    return piece && movesFor(pieces, piece).some((m) => m.x === a.x && m.y === a.y);
  });

/** Black's possible answers to check, including simply taking white's king. */
const replies = (pieces: Piece[]) =>
  allMoves(pieces, false).filter((m) => {
    const after = play(pieces, [m]);
    return !hasKing(after, true) || !inCheck(after, false);
  });

/**
 * Moves that could take back after white's capture, least valuable piece first.
 * A piece won't take back if that would expose black's king.
 */
function* takeBacks(before: Piece[], after: Piece[], move: Move): Generator<Move> {
  if (!victim(before, move)) return; // nothing was taken
  const black = after.filter((p) => !p.white).sort((a, b) => VALUE[a.kind] - VALUE[b.kind]);
  for (const p of black) {
    const back = movesFor(after, p).find((m) => m.x === move.x && m.y === move.y);
    if (!back) continue;
    const result = play(after, [back]);
    if (!hasKing(result, true) || !inCheck(result, false)) yield back;
  }
}

/** A black piece white could take now, and which pieces could take back after which captures. */
type Threatened = { target: Piece; captures: Move[]; options: { id: number; answers: Move[] }[] };

function threatenedPieces(pieces: Piece[]): Threatened[] {
  const found = new Map<number, Threatened>();
  for (const move of allMoves(pieces, true)) {
    const target = victim(pieces, move);
    if (!target || target.kind === "K") continue;
    const entry = found.get(target.id) ?? { target, captures: [], options: [] };
    found.set(target.id, entry);
    entry.captures.push(move);
    for (const back of takeBacks(pieces, play(pieces, [move]), move)) {
      const option = entry.options.find((o) => o.id === back.id);
      if (option) option.answers.push(move);
      else entry.options.push({ id: back.id, answers: [move] });
    }
  }
  // Most valuable first. For each, prefer the guard that answers the most captures.
  for (const t of found.values()) t.options.sort((a, b) => b.answers.length - a.answers.length);
  return [...found.values()].sort((a, b) => VALUE[b.target.kind] - VALUE[a.target.kind]);
}

/**
 * Gives each threatened piece its own guard where possible, most valuable first.
 * A piece guards one other at most, and not at all if it has an arrow or is about to castle.
 */
function assign(pieces: Piece[], threatened: Threatened[], arrows: Move[]): Guard[] {
  const busy = new Set(arrows.flatMap((a) => steps(pieces, a)).map((s) => s.id));
  const guarding = new Map<number, Threatened>();
  const cover = (t: Threatened, tried: Set<number>): boolean =>
    t.options.some(({ id }) => {
      if (tried.has(id) || busy.has(id)) return false;
      tried.add(id);
      const current = guarding.get(id);
      // Already guarding something: only free it if that piece can find another guard.
      if (current && !cover(current, tried)) return false;
      guarding.set(id, t);
      return true;
    });
  for (const t of threatened) cover(t, new Set());
  return [...guarding].map(([guard, t]) => ({ guard, target: t.target.id }));
}

export const assignGuards = (pieces: Piece[], arrows: Move[]) => assign(pieces, threatenedPieces(pieces), arrows);

/** The take-back by the assigned guard, if it can still make it. */
function takeBackFor(before: Piece[], after: Piece[], move: Move, guards: Guard[]): Move | null {
  const target = victim(before, move);
  const guard = guards.find((g) => g.target === target?.id)?.guard;
  if (guard === undefined) return null;
  return [...takeBacks(before, after, move)].find((b) => b.id === guard) ?? null;
}

/** The most white could win with one capture, if black's guards were free to choose. */
function exposure(pieces: Piece[]): number {
  const threatened = threatenedPieces(pieces);
  const guards = assign(pieces, threatened, []);
  let most = 0;
  for (const { target, captures, options } of threatened) {
    const guard = guards.find((g) => g.target === target.id)?.guard;
    const answered = options.find((o) => o.id === guard)?.answers ?? [];
    for (const m of captures) {
      const cost = answered.includes(m) ? VALUE[pieces.find((p) => p.id === m.id)!.kind] : 0;
      most = Math.max(most, VALUE[target.kind] - cost);
    }
  }
  return most;
}

/** Black's side of a turn without check. */
const respond = (after: Piece[], arrows: Move[], takeBack: Move | null) => [
  ...liveArrows(after, arrows),
  ...(takeBack ? [takeBack] : []),
];

/** What white wins by one capture, if any piece is free to take back. */
function gain(pieces: Piece[], move: Move): number {
  const target = victim(pieces, move);
  if (!target) return 0;
  const taker = pieces.find((p) => p.id === move.id)!;
  if (target.kind === "K") return VALUE.K;
  return VALUE[target.kind] - (!takeBacks(pieces, play(pieces, [move]), move).next().done ? VALUE[taker.kind] : 0);
}

// --- How black chooses: easy --------------------------------------------------------

function best<T>(items: T[], score: (item: T) => number): T | undefined {
  let top: T | undefined;
  let topScore = -Infinity;
  for (const item of items) {
    const s = score(item);
    if (s > topScore) [top, topScore] = [item, s];
  }
  return top;
}

const hits = (pieces: Piece[], id: number) =>
  Math.max(0, ...movesFor(pieces, pieces.find((p) => p.id === id)!).map((m) => {
    const target = victim(pieces, m);
    return target ? VALUE[target.kind] : 0;
  }));

function score(pieces: Piece[], move: Move): number {
  const piece = pieces.find((p) => p.id === move.id)!;
  const target = victim(pieces, move);
  const after = play(pieces, [move]);
  const loss = Math.max(0, ...allMoves(after, true).filter((m) => victim(after, m)?.id === move.id).map((m) => gain(after, m)));
  const centre = 3.5 - Math.max(Math.abs(move.x - 3.5), Math.abs(move.y - 3.5));
  return (
    (target ? VALUE[target.kind] : 0) +
    hits(after, move.id) * 0.3 -
    loss * 0.7 +
    (isCastling(piece, move) ? 0.5 : piece.kind === "K" ? -1 : centre * 0.15) +
    Math.random() * 0.6
  );
}

/** Different pieces, different squares, and together they don't expose black's king. */
function announce(pieces: Piece[], count: number): Move[] {
  const arrows: Move[] = [];
  const king = pieces.find((p) => p.kind === "K" && p.white);
  while (arrows.length < count) {
    const options = allMoves(pieces, false).filter(
      (m) =>
        !arrows.some((a) => clash(pieces, a, m)) &&
        !inCheck(play(pieces, [...arrows, m]), false),
    );
    const kingHunted = king && arrows.some((a) => a.x === king.x && a.y === king.y);
    const next = best(options, (m) => {
      const cutsOffKing = kingHunted && Math.max(Math.abs(m.x - king.x), Math.abs(m.y - king.y)) === 1;
      return score(pieces, m) + (cutsOffKing ? 3 : 0);
    });
    if (!next) break;
    arrows.push(next);
  }
  return arrows;
}

// --- How black chooses: hard ----------------------------------------------------

const WIN = 1000;

/** How good a position is for black, with white about to move. */
export function evaluate(pieces: Piece[], arrowCount: number): number {
  if (!hasKing(pieces, true)) return WIN;
  if (!hasKing(pieces, false)) return -WIN;
  let value = 0;
  for (const p of pieces) if (p.kind !== "K") value += p.white ? -VALUE[p.kind] : VALUE[p.kind];

  if (inCheck(pieces, false)) return -WIN;
  const whiteMoves = allMoves(pieces, true);
  const blackMoves = allMoves(pieces, false);
  const threatened = new Map<number, number>();
  for (const m of blackMoves) {
    const target = victim(pieces, m);
    if (target) threatened.set(target.id, VALUE[target.kind]);
  }
  // White can usually save one piece, so the threats beyond the first matter most.
  const [first = 0, ...others] = [...threatened.values()].sort((a, b) => b - a).slice(0, arrowCount);
  const threats = first * 0.1 + others.reduce((sum, v) => sum + v * 0.4, 0);
  return value - exposure(pieces) + threats + (blackMoves.length - whiteMoves.length) * 0.02;
}

/** Every way to pick `count` moves with different pieces and different squares. */
function* combinations(pieces: Piece[], moves: Move[], count: number, from = 0, chosen: Move[] = []): Generator<Move[]> {
  if (chosen.length === count) return void (yield chosen);
  for (let i = from; i < moves.length; i++) {
    const m = moves[i];
    if (!chosen.some((c) => clash(pieces, c, m))) yield* combinations(pieces, moves, count, i + 1, [...chosen, m]);
  }
}

/** Picks the set of arrows that leaves black best off after white's best answer to it. */
function announceHard(pieces: Piece[], count: number): Move[] {
  const allowed = allMoves(pieces, false)
    .filter((m) => !inCheck(play(pieces, [m]), false))
    .map((m) => ({ m, score: score(pieces, m) }))
    .sort((a, b) => b.score - a.score)
    .map(({ m }) => m);
  // The most promising moves, the best move of several different pieces (so one busy
  // piece can't crowd out the rest), and a few for the king, which may need to run.
  const isKing = (m: Move) => pieces.find((p) => p.id === m.id)!.kind === "K";
  const bestOfEach = allowed.filter((m, i) => allowed.findIndex((o) => o.id === m.id) === i);
  const shortlist = [...new Set([...allowed.slice(0, 12), ...bestOfEach.slice(0, 6), ...allowed.filter(isKing).slice(0, 3)])];

  // A check plays out the same whatever the arrows are, so work those answers out once.
  let afterChecks = Infinity;
  const threatened = threatenedPieces(pieces);
  const answers: { move: Move; after: Piece[]; target?: number; takeBacks: Move[] }[] = [];
  for (const move of allMoves(pieces, true)) {
    const after = play(pieces, [move]);
    if (!hasKing(after, false)) continue; // black's king is already lost, whatever it announces
    if (inCheck(after, false)) {
      const values = replies(after).map((r) => evaluate(play(after, [r]), count));
      afterChecks = Math.min(afterChecks, Math.max(-WIN, ...values));
    } else answers.push({ move, after, target: victim(pieces, move)?.id, takeBacks: [...takeBacks(pieces, after, move)] });
  }

  const bestSet = (moves: Move[], size: number) => {
    let top: Move[] | undefined;
    let topValue = -Infinity;
    for (const arrows of combinations(pieces, moves, size)) {
      if (inCheck(play(pieces, arrows), false)) continue;
      const guards = assign(pieces, threatened, arrows);
      const luck = Math.random() * 0.4;
      let value = afterChecks;
      for (const answer of answers) {
        if (stopsCastling(pieces, answer.move, arrows)) continue;
        const takeBack = answer.takeBacks.find((b) => guards.some((g) => g.guard === b.id && g.target === answer.target)) ?? null;
        value = Math.min(value, evaluate(play(answer.after, respond(answer.after, arrows, takeBack)), count));
        if (value + luck <= topValue) {
          // Try the answer that spoiled this set first against the next one.
          answers.splice(answers.indexOf(answer), 1);
          answers.unshift(answer);
          break;
        }
      }
      if (value + luck > topValue) [top, topValue] = [arrows, value + luck];
    }
    return top;
  };

  // Announce as many moves as black can, looking past the shortlist if it has to.
  for (let size = Math.min(count, bestOfEach.length); size > 0; size--) {
    const arrows = bestSet(shortlist, size) ?? bestSet(allowed, size);
    if (arrows) return arrows;
  }
  return [];
}

// --- Turns --------------------------------------------------------------------

export function start(pieces: Piece[], arrowCount: number, hard = false): State {
  if (!hasKing(pieces, true)) return { pieces, arrows: [], guards: [], arrowCount, hard, outcome: "lost" };
  const outcome = allMoves(pieces, true).length ? "playing" : "draw";
  const arrows = outcome === "draw" ? [] : (hard ? announceHard : announce)(pieces, arrowCount);
  const guards = outcome === "playing" ? assignGuards(pieces, arrows) : [];
  return { pieces, arrows, guards, arrowCount, hard, outcome };
}

export function takeTurn(state: State, move: Move): Turn {
  const afterWhite = play(state.pieces, [move]);
  const over = (outcome: Outcome): State => ({ ...state, pieces: afterWhite, arrows: [], guards: [], outcome });
  if (!hasKing(afterWhite, false)) return { afterWhite, check: false, blackMoves: [], takeBack: null, next: over("king taken") };

  const check = inCheck(afterWhite, false);
  const takeBack = check ? null : takeBackFor(state.pieces, afterWhite, move, state.guards);
  let blackMoves = respond(afterWhite, state.arrows, takeBack);
  if (check) {
    const reply = best(replies(afterWhite), (m) =>
      state.hard ? evaluate(play(afterWhite, [m]), state.arrowCount) : score(afterWhite, m),
    );
    if (!reply) return { afterWhite, check, blackMoves: [], takeBack, next: over("checkmate") };
    blackMoves = [reply];
  }
  return { afterWhite, check, blackMoves, takeBack, next: start(play(afterWhite, blackMoves), state.arrowCount, state.hard) };
}

/** What a player should know before committing to a move. */
export function preview(state: State, move: Move) {
  const pieces = play(state.pieces, [move]);
  const check = inCheck(pieces, false);
  const takeBack = check || !hasKing(pieces, false) ? null : takeBackFor(state.pieces, pieces, move, state.guards);
  const blackMoves = check ? [] : respond(pieces, state.arrows, takeBack);
  // Check cancels black's arrows, but taking white's king is still an answer to it.
  const king = pieces.find((p) => p.kind === "K" && p.white);
  const kingThreats = check ? allMoves(pieces, false).filter((m) => m.x === king?.x && m.y === king.y) : [];
  return {
    pieces,
    check,
    blackMoves,
    takeBack,
    mate: check && !replies(pieces).length,
    takesKing: !hasKing(pieces, false),
    kingThreats,
    losesKing: check ? kingThreats.length > 0 : !hasKing(play(pieces, blackMoves), true),
  };
}
