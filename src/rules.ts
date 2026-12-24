// Pure game rules: no DOM, no global state. Every function returns a new State.

export type Side = "white" | "black" | "house";
export type Kind = "K" | "Q" | "R" | "B" | "N" | "P" | "H";
export type HitMode = "shove" | "capture";

export type Square = { x: number; y: number };
export type Piece = Square & { id: number; side: Side; kind: Kind; moved: boolean };

/**
 * An announced black move, stored relative to the piece, so it still applies
 * after the piece has been shoved.
 * - charge: slide in a direction until something is hit, or the edge
 * - leap:   land on one square and take whatever is there
 * - step:   pawn walking forward; blocked by anything
 */
export type Intent = { id: number; type: "charge" | "leap" | "step"; dx: number; dy: number };
export type Arrival = Square & { kind: Kind };
export type Settings = { moves: number; announce: number; hit: HitMode };

export type State = {
  size: number;
  pieces: Piece[];
  intents: Intent[];
  arrival: Arrival | null;
  queue: Kind[];
  turn: number;
  turns: number;
  movesLeft: number;
  settings: Settings;
  seed: number;
  nextId: number;
  friendlyFire: number;
  status: "playing" | "won" | "lost";
};

export type Level = {
  name: string;
  hint: string;
  board: string[];
  queue: string;
  turns: number;
  moves: number;
  announce: number;
  seed: number;
};

export type WhiteMove = { id: number; to: Square; shoves: { id: number; to: Square; crash: boolean } | null };
export type Outcome = { intent: Intent; from: Square; to: Square; victim: Piece | null } | null;

const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL_DIRECTIONS = [...ORTHOGONAL, ...DIAGONAL];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

const SLIDES: Partial<Record<Kind, number[][]>> = { R: ORTHOGONAL, B: DIAGONAL, Q: ALL_DIRECTIONS };
const LEAPS: Partial<Record<Kind, number[][]>> = { N: KNIGHT, K: ALL_DIRECTIONS };

const VALUE: Record<Kind, number> = { K: 9, H: 7, Q: 5, R: 4, B: 3, N: 3, P: 1 };

export const inside = (s: { size: number }, x: number, y: number) =>
  x >= 0 && y >= 0 && x < s.size && y < s.size;
export const at = (s: { pieces: Piece[] }, x: number, y: number) =>
  s.pieces.find((p) => p.x === x && p.y === y);

/** Deterministic random numbers, so restarting a level replays the same level. */
function random(s: State): number {
  s.seed = (s.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function clone(s: State): State {
  return { ...s, pieces: s.pieces.map((p) => ({ ...p })), intents: [...s.intents], queue: [...s.queue] };
}

export function start(level: Level, overrides: Partial<Settings> = {}): State {
  const pieces: Piece[] = [];
  level.board.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === ".") return;
      const kind = c.toUpperCase() as Kind;
      const side: Side = kind === "H" ? "house" : c === kind ? "white" : "black";
      pieces.push({ id: pieces.length + 1, side, kind, x, y, moved: false });
    }),
  );
  const settings: Settings = { moves: level.moves, announce: level.announce, hit: "shove", ...overrides };
  const s: State = {
    size: level.board.length,
    pieces,
    intents: [],
    arrival: null,
    queue: [...level.queue.toUpperCase()] as Kind[],
    turn: 1,
    turns: level.turns,
    movesLeft: settings.moves,
    settings,
    seed: level.seed,
    nextId: pieces.length + 1,
    friendlyFire: 0,
    status: "playing",
  };
  announce(s);
  return s;
}

// --- White -----------------------------------------------------------------

export function whiteMoves(s: State, piece: Piece): WhiteMove[] {
  if (s.status !== "playing" || s.movesLeft < 1 || piece.moved || piece.side !== "white") return [];
  const moves: WhiteMove[] = [];

  /** Adds the move if allowed. (sx, sy) is the direction a black piece would be shoved. */
  const consider = (x: number, y: number, sx: number, sy: number) => {
    const target = at(s, x, y);
    if (!target) moves.push({ id: piece.id, to: { x, y }, shoves: null });
    if (target?.side !== "black") return;
    if (s.settings.hit === "capture") {
      moves.push({ id: piece.id, to: { x, y }, shoves: null });
    } else if (inside(s, x + sx, y + sy)) {
      const behind = at(s, x + sx, y + sy);
      if (behind && behind.side !== "black") return;
      const shoves = { id: target.id, to: { x: x + sx, y: y + sy }, crash: !!behind };
      moves.push({ id: piece.id, to: { x, y }, shoves });
    }
  };

  for (const [dx, dy] of SLIDES[piece.kind] ?? []) {
    for (let x = piece.x + dx, y = piece.y + dy; inside(s, x, y); x += dx, y += dy) {
      consider(x, y, dx, dy);
      if (at(s, x, y)) break;
    }
  }
  for (const [dx, dy] of LEAPS[piece.kind] ?? []) {
    const x = piece.x + dx;
    const y = piece.y + dy;
    // A knight shoves along the long leg of its jump.
    const [sx, sy] = piece.kind === "N" ? [Math.trunc(dx / 2), Math.trunc(dy / 2)] : [dx, dy];
    if (inside(s, x, y)) consider(x, y, sx, sy);
  }
  return moves;
}

export function playWhite(before: State, move: WhiteMove): State {
  const s = clone(before);
  const target = at(s, move.to.x, move.to.y);
  if (target && move.shoves?.crash) {
    // Shoved into another black piece: both are destroyed.
    const behind = at(s, move.shoves.to.x, move.shoves.to.y);
    s.pieces = s.pieces.filter((p) => p !== target && p !== behind);
  } else if (target && move.shoves) Object.assign(target, move.shoves.to);
  else if (target) s.pieces = s.pieces.filter((p) => p !== target);
  const piece = s.pieces.find((p) => p.id === move.id)!;
  Object.assign(piece, move.to, { moved: true });
  s.movesLeft--;
  return s;
}

// --- Black -----------------------------------------------------------------

/** Carries out one announced move, changing s. Null when nothing can happen. */
function execute(s: State, intent: Intent): Outcome {
  const piece = s.pieces.find((p) => p.id === intent.id);
  if (!piece) return null;
  const from = { x: piece.x, y: piece.y };
  let { x, y } = piece;
  let victim: Piece | undefined;
  do {
    const nx = x + intent.dx;
    const ny = y + intent.dy;
    if (!inside(s, nx, ny)) break;
    victim = at(s, nx, ny);
    if (victim && intent.type === "step") {
      victim = undefined;
      break;
    }
    x = nx;
    y = ny;
  } while (intent.type === "charge" && !victim);
  if (x === from.x && y === from.y) return null;

  if (victim) {
    s.pieces = s.pieces.filter((p) => p !== victim);
    if (victim.side === "black") s.friendlyFire++;
  }
  Object.assign(piece, { x, y });
  if (piece.kind === "P" && y === s.size - 1) piece.kind = "Q";
  return { intent, from, to: { x, y }, victim: victim ? { ...victim } : null };
}

/** What will happen, in order, if white does nothing more this turn. */
export function forecast(before: State): Outcome[] {
  const s = clone(before);
  return s.intents.map((intent) => execute(s, intent));
}

function intentsFor(s: State, piece: Piece): Intent[] {
  const { id } = piece;
  if (piece.kind === "P") {
    const lunges = [-1, 1]
      .filter((dx) => {
        const target = at(s, piece.x + dx, piece.y + 1);
        return target && target.side !== "black";
      })
      .map((dx): Intent => ({ id, type: "leap", dx, dy: 1 }));
    return [...lunges, { id, type: "step", dx: 0, dy: 1 }];
  }
  return [
    ...(SLIDES[piece.kind] ?? []).map(([dx, dy]): Intent => ({ id, type: "charge", dx, dy })),
    ...(LEAPS[piece.kind] ?? []).map(([dx, dy]): Intent => ({ id, type: "leap", dx, dy })),
  ];
}

/** The best thing this piece could hit from where it stands. */
function bestTarget(s: State, piece: Piece): number {
  let best = 0;
  for (const intent of intentsFor(s, piece)) {
    const victim = execute(clone(s), intent)?.victim;
    if (victim && victim.side !== "black") best = Math.max(best, VALUE[victim.kind]);
  }
  return best;
}

/**
 * Black picks its moves one after another on an imagined board, so left alone
 * they never hit each other. Any friendly fire is white's doing.
 */
function announce(s: State): void {
  s.intents = [];
  let imagined = clone(s);
  while (s.intents.length < s.settings.announce) {
    let best: { score: number; intent: Intent; after: State } | null = null;
    for (const piece of imagined.pieces) {
      if (piece.side !== "black" || s.intents.some((i) => i.id === piece.id)) continue;
      for (const intent of intentsFor(imagined, piece)) {
        const after = clone(imagined);
        const outcome = execute(after, intent);
        if (!outcome || outcome.victim?.side === "black") continue;
        const landed = after.pieces.find((p) => p.id === piece.id)!;
        const score =
          (outcome.victim ? 4 + VALUE[outcome.victim.kind] : 0) + bestTarget(after, landed) * 0.4 + random(s) * 3;
        if (!best || score > best.score) best = { score, intent, after };
      }
    }
    if (!best) break;
    s.intents.push(best.intent);
    imagined = best.after;
  }
}

function planArrival(s: State): void {
  s.arrival = null;
  if (s.turn >= s.turns) return;
  const free = Array.from({ length: s.size }, (_, x) => x).filter((x) => !at(s, x, 0));
  const kind = s.queue[0];
  if (!kind || !free.length) return;
  s.queue.shift();
  s.arrival = { kind, x: free[Math.floor(random(s) * free.length)], y: 0 };
}

/** Each step of black's turn, for animation; the last entry is the new white turn. */
export function endTurn(before: State): { state: State; outcome: Outcome }[] {
  const frames: { state: State; outcome: Outcome }[] = [];
  const s = clone(before);
  while (s.intents.length) {
    const outcome = execute(s, s.intents.shift()!);
    if (outcome) frames.push({ state: clone(s), outcome });
  }

  // Standing on an arrival square keeps the new piece out.
  if (s.arrival && !at(s, s.arrival.x, s.arrival.y)) {
    s.pieces.push({ ...s.arrival, id: s.nextId++, side: "black", moved: false });
  }
  s.arrival = null;

  const alive = (kind: Kind, side: Side) => s.pieces.some((p) => p.kind === kind && p.side === side);
  if (!alive("K", "white") || !alive("H", "house")) s.status = "lost";
  else if (s.turn >= s.turns) s.status = "won";
  else {
    s.turn++;
    s.movesLeft = s.settings.moves;
    for (const p of s.pieces) p.moved = false;
    planArrival(s);
    announce(s);
  }
  frames.push({ state: s, outcome: null });
  return frames;
}
