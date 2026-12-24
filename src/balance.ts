// Plays levels with simple bots, to spot settings that are hopeless or trivial.
// The careful bot sees only what a player sees: this turn's announced moves.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { LEVELS, randomLevel } from "./levels.ts";
import { endTurn, playWhite, start, whiteMoves, type HitMode, type Level, type State } from "./rules.ts";

const allMoves = (s: State) => s.pieces.flatMap((p) => whiteMoves(s, p));

function worth(s: State): number {
  let total = Math.random() * 0.5;
  for (const p of s.pieces) {
    if (p.side === "house") total += 7;
    else if (p.side === "white") total += p.kind === "K" ? 100 : 5;
    else total -= p.kind === "Q" ? 5 : p.kind === "P" ? 1.5 : 3;
  }
  return total;
}

const bots = {
  idle: (s: State) => s,
  random: (s: State) => {
    for (let m = allMoves(s); m.length; m = allMoves(s)) s = playWhite(s, m[Math.floor(Math.random() * m.length)]);
    return s;
  },
  careful: (s: State) => {
    let best = s;
    let bestWorth = -Infinity;
    const search = (now: State) => {
      const frames = endTurn({ ...now, turn: now.turns }); // skips planning the next turn
      const w = worth(frames.at(-1)!.state);
      if (w > bestWorth) [best, bestWorth] = [now, w];
      for (const m of allMoves(now)) search(playWhite(now, m));
    };
    search(s);
    return best;
  },
};

function play(levels: Level[], bot: keyof typeof bots, hit: HitMode, moves?: number) {
  let won = 0, houses = 0, startHouses = 0, fire = 0, destroyed = 0;
  for (const level of levels) {
    let s = start(level, moves ? { hit, moves } : { hit });
    startHouses += s.pieces.filter((p) => p.side === "house").length;
    const black = (s: State) => s.pieces.filter((p) => p.side === "black").length;
    while (s.status === "playing") {
      const moved = bots[bot](s);
      destroyed += black(s) - black(moved);
      s = endTurn(moved).at(-1)!.state;
    }
    if (s.status === "won") won++;
    if (s.status === "won") houses += s.pieces.filter((p) => p.side === "house").length;
    fire += s.friendlyFire;
  }
  const n = levels.length;
  return `${bot.padEnd(8)} won ${String(Math.round((100 * won) / n)).padStart(3)}%  houses kept ${(houses / n).toFixed(1)}/${(startHouses / n).toFixed(1)}  friendly fire ${(fire / n).toFixed(1)}  destroyed by you ${(destroyed / n).toFixed(1)}`;
}

const reseeded = (level: Level, n: number) => Array.from({ length: n }, (_, i) => ({ ...level, seed: level.seed + i * 977 }));
const randoms = Array.from({ length: 60 }, (_, i) => randomLevel(i + 1));
const parts: (() => string)[] = [
  ...LEVELS.map((level) => () =>
    [
      level.name,
      ...(["idle", "random", "careful"] as const).map((bot) => play(reseeded(level, 40), bot, "shove")),
      "as shipped: " + play(Array(20).fill(level), "careful", "shove"),
    ].join("\n  "),
  ),
  () => "Random levels, shove\n  " + play(randoms, "careful", "shove"),
  () => "Random levels, capture\n  " + play(randoms, "careful", "capture"),
];

// With no argument, run every part at once in its own process.
const part = process.argv[2];
if (part) console.log(parts[Number(part)]());
else {
  const run = promisify(execFile);
  const results = await Promise.all(
    parts.map((_, i) =>
      run(process.execPath, [import.meta.filename, String(i)], { timeout: 60_000 }).then(
        (r) => r.stdout,
        () => `Part ${i} failed or took over a minute\n`,
      ),
    ),
  );
  console.log(results.join("\n"));
}
