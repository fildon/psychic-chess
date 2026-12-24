// Chess where black announces its moves in advance. No browser code here.
// Left out: castling and en passant. Pawns always promote to a queen.

export type Kind = "K" | "Q" | "R" | "B" | "N" | "P";
export type Piece = { id: number; white: boolean; kind: Kind; x: number; y: number };
export type Move = { id: number; x: number; y: number };
export type Outcome = "playing" | "checkmate" | "king taken" | "lost" | "draw";
export type State = { pieces: Piece[]; arrows: Move[]; arrowCount: number; hard: boolean; outcome: Outcome };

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

/** Where a piece can go, ignoring whether that exposes its own king. */
export function movesFor(pieces: Piece[], piece: Piece): Move[] {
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
    for (const dx of [-1, 1]) if (at(pieces, x + dx, y + dy)) add(x + dx, y + dy);
  } else if (kind === "N" || kind === "K") {
    for (const [dx, dy] of kind === "N" ? KNIGHT : [...STRAIGHT, ...DIAGONAL]) add(x + dx, y + dy);
  } else {
    const lines = [...(kind === "B" ? [] : STRAIGHT), ...(kind === "R" ? [] : DIAGONAL)];
    for (const [dx, dy] of lines) for (let n = 1; add(x + n * dx, y + n * dy); n++);
  }
  return moves;
}

const allMoves = (pieces: Piece[], white: boolean) =>
  pieces.filter((p) => p.white === white).flatMap((p) => movesFor(pieces, p));

/** Plays moves for one side, all at the same moment. */
export function play(pieces: Piece[], moves: Move[]): Piece[] {
  const movers = new Set(moves.map((m) => m.id));
  return pieces
    .filter((p) => movers.has(p.id) || !moves.some((m) => m.x === p.x && m.y === p.y))
    .map((p) => {
      const move = moves.find((m) => m.id === p.id);
      if (!move) return p;
      const promotes = p.kind === "P" && (move.y === 0 || move.y === 7);
      return { ...p, x: move.x, y: move.y, kind: promotes ? "Q" : p.kind };
    });
}

const hasKing = (pieces: Piece[], white: boolean) => pieces.some((p) => p.kind === "K" && p.white === white);

export function inCheck(pieces: Piece[], white: boolean): boolean {
  const king = pieces.find((p) => p.kind === "K" && p.white === white);
  return !!king && allMoves(pieces, !white).some((m) => m.x === king.x && m.y === king.y);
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
  if (!at(before, move.x, move.y)) return; // nothing was taken
  const black = after.filter((p) => !p.white).sort((a, b) => VALUE[a.kind] - VALUE[b.kind]);
  for (const p of black) {
    const back = movesFor(after, p).find((m) => m.x === move.x && m.y === move.y);
    if (!back) continue;
    const result = play(after, [back]);
    if (!hasKing(result, true) || !inCheck(result, false)) yield back;
  }
}

/** The piece that takes back, for free. Pieces with an arrow are busy and can't guard. */
function guard(before: Piece[], after: Piece[], move: Move, arrows: Move[]): Move | null {
  for (const back of takeBacks(before, after, move)) if (!arrows.some((a) => a.id === back.id)) return back;
  return null;
}

/** Black's side of a turn without check. */
const respond = (after: Piece[], arrows: Move[], takeBack: Move | null) => [
  ...liveArrows(after, arrows),
  ...(takeBack ? [takeBack] : []),
];

/** Black pieces that would be avenged. Uses white's real captures where there are any. */
export function guarded(pieces: Piece[], arrows: Move[]): Piece[] {
  const captures = allMoves(pieces, true);
  return pieces.filter((p) => {
    if (p.white || p.kind === "K") return false;
    const real = captures.filter((m) => m.x === p.x && m.y === p.y);
    if (real.length) return real.some((m) => guard(pieces, play(pieces, [m]), m, arrows));
    const asWhite = pieces.map((q) => (q === p ? { ...p, white: true } : q));
    return !!guard(pieces, asWhite, { id: p.id, x: p.x, y: p.y }, arrows);
  });
}

/** What white wins by a capture, allowing for black taking back if its guards aren't busy. */
function gain(pieces: Piece[], move: Move): number {
  const target = at(pieces, move.x, move.y);
  if (!target) return 0;
  const taker = pieces.find((p) => p.id === move.id)!;
  if (target.kind === "K") return VALUE.K;
  return VALUE[target.kind] - (guard(pieces, play(pieces, [move]), move, []) ? VALUE[taker.kind] : 0);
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
    const target = at(pieces, m.x, m.y);
    return target ? VALUE[target.kind] : 0;
  }));

function score(pieces: Piece[], move: Move): number {
  const piece = pieces.find((p) => p.id === move.id)!;
  const target = at(pieces, move.x, move.y);
  const after = play(pieces, [move]);
  const loss = Math.max(0, ...allMoves(after, true).filter((m) => m.x === move.x && m.y === move.y).map((m) => gain(after, m)));
  const centre = 3.5 - Math.max(Math.abs(move.x - 3.5), Math.abs(move.y - 3.5));
  return (
    (target ? VALUE[target.kind] : 0) +
    hits(after, move.id) * 0.3 -
    loss * 0.7 +
    (piece.kind === "K" ? -1 : centre * 0.15) +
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
        !arrows.some((a) => a.id === m.id || (a.x === m.x && a.y === m.y)) &&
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

  let whiteTakes = 0;
  const whiteMoves = allMoves(pieces, true);
  for (const m of whiteMoves) {
    const target = at(pieces, m.x, m.y);
    if (target?.kind === "K") return -WIN;
    // Skip the slower guard check when the capture couldn't change the answer.
    if (target && VALUE[target.kind] > whiteTakes) whiteTakes = Math.max(whiteTakes, gain(pieces, m));
  }
  const blackMoves = allMoves(pieces, false);
  const threatened = new Map<number, number>();
  for (const m of blackMoves) {
    const target = at(pieces, m.x, m.y);
    if (target) threatened.set(target.id, VALUE[target.kind]);
  }
  // White can usually save one piece, so the threats beyond the first matter most.
  const [first = 0, ...others] = [...threatened.values()].sort((a, b) => b - a).slice(0, arrowCount);
  const threats = first * 0.1 + others.reduce((sum, v) => sum + v * 0.4, 0);
  return value - whiteTakes + threats + (blackMoves.length - whiteMoves.length) * 0.02;
}

/** Every way to pick `count` moves with different pieces and different squares. */
function* combinations(moves: Move[], count: number, from = 0, chosen: Move[] = []): Generator<Move[]> {
  if (chosen.length === count) return void (yield chosen);
  for (let i = from; i < moves.length; i++) {
    const m = moves[i];
    if (!chosen.some((c) => c.id === m.id || (c.x === m.x && c.y === m.y))) yield* combinations(moves, count, i + 1, [...chosen, m]);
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
  const answers: { after: Piece[]; takeBacks: Move[] }[] = [];
  for (const move of allMoves(pieces, true)) {
    const after = play(pieces, [move]);
    if (!hasKing(after, false)) continue; // black's king is already lost, whatever it announces
    if (inCheck(after, false)) {
      const values = replies(after).map((r) => evaluate(play(after, [r]), count));
      afterChecks = Math.min(afterChecks, Math.max(-WIN, ...values));
    } else answers.push({ after, takeBacks: [...takeBacks(pieces, after, move)] });
  }

  const bestSet = (moves: Move[], size: number) => {
    let top: Move[] | undefined;
    let topValue = -Infinity;
    for (const arrows of combinations(moves, size)) {
      if (inCheck(play(pieces, arrows), false)) continue;
      const luck = Math.random() * 0.4;
      let value = afterChecks;
      for (const answer of answers) {
        const takeBack = answer.takeBacks.find((b) => !arrows.some((a) => a.id === b.id)) ?? null;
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
  if (!hasKing(pieces, true)) return { pieces, arrows: [], arrowCount, hard, outcome: "lost" };
  const outcome = allMoves(pieces, true).length ? "playing" : "draw";
  const arrows = outcome === "draw" ? [] : (hard ? announceHard : announce)(pieces, arrowCount);
  return { pieces, arrows, arrowCount, hard, outcome };
}

export function takeTurn(state: State, move: Move): Turn {
  const afterWhite = play(state.pieces, [move]);
  const over = (outcome: Outcome): State => ({ ...state, pieces: afterWhite, arrows: [], outcome });
  if (!hasKing(afterWhite, false)) return { afterWhite, check: false, blackMoves: [], takeBack: null, next: over("king taken") };

  const check = inCheck(afterWhite, false);
  const takeBack = check ? null : guard(state.pieces, afterWhite, move, state.arrows);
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
  const takeBack = check || !hasKing(pieces, false) ? null : guard(state.pieces, pieces, move, state.arrows);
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
