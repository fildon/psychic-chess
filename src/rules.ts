// Chess where black announces its moves in advance. No browser code here.
// Left out: castling and en passant. Pawns always promote to a queen.

export type Kind = "K" | "Q" | "R" | "B" | "N" | "P";
export type Piece = { id: number; white: boolean; kind: Kind; x: number; y: number };
export type Move = { id: number; x: number; y: number };
export type Outcome = "playing" | "checkmate" | "king taken" | "lost" | "draw";
export type State = { pieces: Piece[]; arrows: Move[]; arrowCount: number; outcome: Outcome };

/** What a white move leads to. In check, arrows are cancelled and black plays a reply instead. */
export type Turn = {
  afterWhite: Piece[];
  check: boolean;
  blackMoves: Move[];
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

// --- How black chooses --------------------------------------------------------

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
  const inDanger = allMoves(after, true).some((m) => m.x === move.x && m.y === move.y);
  const centre = 3.5 - Math.max(Math.abs(move.x - 3.5), Math.abs(move.y - 3.5));
  return (
    (target ? VALUE[target.kind] : 0) +
    hits(after, move.id) * 0.3 -
    (inDanger ? VALUE[piece.kind] * 0.7 : 0) +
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

// --- Turns --------------------------------------------------------------------

function newTurn(pieces: Piece[], arrowCount: number): State {
  if (!hasKing(pieces, true)) return { pieces, arrows: [], arrowCount, outcome: "lost" };
  const outcome = allMoves(pieces, true).length ? "playing" : "draw";
  return { pieces, arrows: outcome === "playing" ? announce(pieces, arrowCount) : [], arrowCount, outcome };
}

export const start = (pieces: Piece[], arrowCount: number) => newTurn(pieces, arrowCount);

export function takeTurn(state: State, move: Move): Turn {
  const afterWhite = play(state.pieces, [move]);
  const over = (outcome: Outcome): State => ({ ...state, pieces: afterWhite, arrows: [], outcome });
  if (!hasKing(afterWhite, false)) return { afterWhite, check: false, blackMoves: [], next: over("king taken") };

  const check = inCheck(afterWhite, false);
  let blackMoves = liveArrows(afterWhite, state.arrows);
  if (check) {
    const reply = best(replies(afterWhite), (m) => score(afterWhite, m));
    if (!reply) return { afterWhite, check, blackMoves: [], next: over("checkmate") };
    blackMoves = [reply];
  }
  return { afterWhite, check, blackMoves, next: newTurn(play(afterWhite, blackMoves), state.arrowCount) };
}

/** What a player should know before committing to a move. */
export function preview(state: State, move: Move) {
  const pieces = play(state.pieces, [move]);
  const check = inCheck(pieces, false);
  const live = check ? [] : liveArrows(pieces, state.arrows);
  return {
    pieces,
    check,
    live,
    mate: check && !replies(pieces).length,
    takesKing: !hasKing(pieces, false),
    losesKing: check ? inCheck(pieces, true) : !hasKing(play(pieces, live), true),
  };
}
