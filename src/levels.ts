import type { Level } from "./rules.ts";

// Capitals are yours, lower case is black, H is a house. Black advances down the board.
// From level 3, the only way to lose nothing on turn one is to make black hit its own piece.
// A test checks this, so a new position or seed has to keep it true.
export const LEVELS: Level[] = [
  {
    name: "Shove",
    hint: "The rook will charge down at a house. Jump your knight onto the rook: it shoves the rook one square along the long leg of the jump, and the charge goes down the wrong column.",
    board: ["......", "..r...", "N.....", "......", "..H...", "K....H"],
    queue: "", turns: 3, moves: 1, announce: 1, seed: 3,
  },
  {
    name: "Friendly fire",
    hint: "Black can take its own pieces. A charge hits the first thing in its way, black or white.",
    board: ["......", ".r..b.", "......", "N.n.R.", ".H..H.", "..K..H"],
    queue: "p", turns: 4, moves: 1, announce: 2, seed: 5,
  },
  {
    name: "Arrivals",
    hint: "A dashed square shows where a black piece arrives after this turn. Stand on it to keep the piece out. Shove a black piece into another and both are destroyed; shove it against the edge and it is destroyed alone.",
    board: ["......", "nr.b..", "..B...", "N.....", ".H..HH", ".....K"],
    queue: "bp", turns: 4, moves: 2, announce: 2, seed: 439,
  },
  {
    name: "Three at once",
    hint: "Moves happen in numbered order, so an early one can walk into the path of a later one.",
    board: ["......", "p...r.", "b.Rr..", ".....B", "HHN...", "K...HH"],
    queue: "nb", turns: 4, moves: 2, announce: 3, seed: 681,
  },
  {
    name: "Cavalry",
    hint: "Knights leap to a fixed spot relative to where they stand. Shove one and it lands somewhere else.",
    board: ["......", "....nn", "N..bn.", "...N..", "..H..H", "..HRHK"],
    queue: "nbn", turns: 5, moves: 2, announce: 3, seed: 460,
  },
  {
    name: "Queen's court",
    hint: "On the first turn you can still save everything. After that, you may have to choose what to lose.",
    board: ["......", "...pq.", "R.r.b.", "....N.", "HH..HH", ".K..HB"],
    queue: "bnr", turns: 5, moves: 2, announce: 3, seed: 121,
  },
];

export function randomLevel(seed: number): Level {
  let state = seed;
  const pick = (n: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >>> 8) % n;
  };
  const rows = Array.from({ length: 6 }, () => [..."......"]);
  const place = (chars: string, from: number, to: number) => {
    for (const c of chars) {
      let x: number, y: number;
      do {
        x = pick(6);
        y = from + pick(to - from + 1);
      } while (rows[y][x] !== ".");
      rows[y][x] = c;
    }
  };
  const draw = (pool: string, n: number) => Array.from({ length: n }, () => pool[pick(pool.length)]).join("");
  place("HHHH", 4, 5);
  place("K", 4, 5);
  place(draw("NBR", 3), 2, 4);
  place(draw("rbnrbnq", 3) + "p", 1, 2);
  return {
    name: `Random ${seed}`,
    hint: "A generated position. It isn't checked for fairness.",
    board: rows.map((r) => r.join("")),
    queue: draw("rbnp", 3), turns: 5, moves: 2, announce: 3, seed,
  };
}
