import assert from "node:assert/strict";
import { test } from "node:test";
import { LEVELS, randomLevel } from "./levels.ts";
import { at, endTurn, forecast, playWhite, start, whiteMoves, type Intent, type State } from "./rules.ts";

function position(board: string[], intents: (s: State) => Intent[] = () => []): State {
  const s = start({ name: "", hint: "", board, queue: "", turns: 9, moves: 3, announce: 0, seed: 1 });
  s.intents = intents(s);
  return s;
}
const move = (s: State, from: [number, number], to: [number, number]) => {
  const m = whiteMoves(s, at(s, ...from)!).find((m) => m.to.x === to[0] && m.to.y === to[1]);
  assert.ok(m, `no move to ${to}`);
  return playWhite(s, m);
};
const down = (s: State, x: number, y: number): Intent => ({ id: at(s, x, y)!.id, type: "charge", dx: 0, dy: 1 });

test("a shoved rook charges down its new column", () => {
  let s = position(["....", "..r.", "N...", "K.H."].map((r) => r), (s) => [down(s, 2, 1)]);
  assert.equal(forecast(s)[0]?.victim?.kind, "H");
  s = move(s, [0, 2], [2, 1]);
  assert.equal(at(s, 3, 1)?.kind, "R");
  assert.deepEqual(forecast(s)[0]?.to, { x: 3, y: 3 });
  assert.equal(forecast(s)[0]?.victim, null);
});

test("a charge that misses carries on into a black piece", () => {
  const s = position(["r...", "R...", "n...", "K.H."], (s) => [down(s, 0, 0)]);
  const after = endTurn(move(s, [0, 1], [3, 1])).at(-1)!.state;
  assert.equal(after.friendlyFire, 1);
  assert.equal(at(after, 0, 2)?.kind, "R");
});

test("a piece shoved against the edge is destroyed", () => {
  const s = move(position(["r...", "R...", "....", "K.H."]), [0, 1], [0, 0]);
  assert.equal(at(s, 0, 0)?.side, "white");
  assert.ok(!s.pieces.some((p) => p.side === "black"));
});

test("a piece shoved into a house or your own piece destroys both", () => {
  for (const board of [["....", "R.rH", "....", "K.H."], ["....", "R.rN", "....", "K.H."]]) {
    const s = move(position(board), [0, 1], [2, 1]);
    assert.equal(at(s, 2, 1)?.side, "white");
    assert.equal(at(s, 3, 1), undefined);
    assert.equal(s.pieces.length, 3);
  }
});

test("each piece moves once per turn", () => {
  const s = move(position(["....", "R...", "....", "K.H."]), [0, 1], [3, 1]);
  assert.equal(whiteMoves(s, at(s, 3, 1)!).length, 0);
});

test("losing the king or the last house loses", () => {
  for (const board of [["r...", "....", "....", "K.H."], ["r...", "....", "....", "H.K."]]) {
    assert.equal(endTurn(position(board, (s) => [down(s, 0, 0)])).at(-1)!.state.status, "lost");
  }
});

test("standing on an arrival square blocks it", () => {
  const s = position(["R...", "....", "....", "K.H."]);
  s.arrival = { kind: "Q", x: 0, y: 0 };
  assert.ok(!endTurn(s).at(-1)!.state.pieces.some((p) => p.side === "black"));
});

test("forecast matches what happens; black never announces friendly fire", () => {
  for (let seed = 1; seed <= 200; seed++) {
    let s = start(randomLevel(seed));
    while (s.status === "playing") {
      const expected = forecast(s).filter(Boolean);
      assert.ok(expected.every((o) => o!.victim?.side !== "black"));
      const frames = endTurn(s);
      assert.deepEqual(frames.slice(0, -1).map((f) => f.outcome), expected);
      s = frames.at(-1)!.state;
      assert.equal(new Set(s.pieces.map((p) => `${p.x},${p.y}`)).size, s.pieces.length);
    }
  }
});

test("shoving one black piece into another destroys both", () => {
  const s = move(position(["....", "R.rn", "....", "K.H."]), [0, 1], [2, 1]);
  assert.ok(!s.pieces.some((p) => p.side === "black"));
});

test("arriving pieces are real pieces that black can move", () => {
  const level = { name: "", hint: "", board: ["....", "p...", "....", "K.HH"], queue: "r", turns: 9, moves: 1, announce: 2, seed: 1 };
  let s = endTurn(start(level)).at(-1)!.state;
  assert.equal(s.arrival?.kind, "R");
  s = endTurn(s).at(-1)!.state;
  const rook = s.pieces.find((p) => p.side === "black" && p.kind === "R");
  assert.ok(rook && s.intents.some((i) => i.id === rook.id));
});

test("from level 3, only friendly fire gets through turn one without a loss", () => {
  const ours = (s: State) => s.pieces.filter((p) => p.side !== "black").length;
  for (const level of LEVELS.slice(2)) {
    const opening = start(level);
    let clever = 0;
    let plain = 0;
    const search = (s: State) => {
      const victims = forecast(s).flatMap((o) => (o?.victim ? [o.victim.side] : []));
      if (ours(s) === ours(opening) && victims.every((side) => side === "black")) victims.length ? clever++ : plain++;
      for (const p of s.pieces) for (const m of whiteMoves(s, p)) search(playWhite(s, m));
    };
    search(opening);
    assert.ok(clever > 0, `${level.name} has no clean opening`);
    assert.equal(plain, 0, `${level.name} has a clean opening without friendly fire`);
  }
});
