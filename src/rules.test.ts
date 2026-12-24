import assert from "node:assert/strict";
import { test } from "node:test";
import { inCheck, liveArrows, movesFor, play, preview, setup, start, takeTurn, type Kind, type Piece, type State } from "./rules.ts";

/** Upper case is white, lower case is black: "Ke1 kd8". */
const place = (text: string): Piece[] =>
  text.split(" ").map(([k, file, rank], id) => ({
    id, white: k === k.toUpperCase(), kind: k.toUpperCase() as Kind, x: file.charCodeAt(0) - 97, y: 8 - Number(rank),
  }));
const to = (id: number, square: string) => ({ id, x: square.charCodeAt(0) - 97, y: 8 - Number(square[1]) });
const game = (text: string, arrows: State["arrows"]): State => ({ pieces: place(text), arrows, arrowCount: 2, hard: false, outcome: "playing" });

test("the opening position has 20 moves", () => {
  const pieces = setup();
  assert.equal(pieces.filter((p) => p.white).flatMap((p) => movesFor(pieces, p)).length, 20);
});

test("arrows all happen at once", () => {
  const turn = takeTurn(game("Ka1 kh8 rc8 nf6", [to(2, "c2"), to(3, "e4")]), to(0, "b1"));
  assert.equal(turn.check, false);
  assert.equal(turn.blackMoves.length, 2);
});

test("an arrow is cancelled when its piece is taken, its path is blocked, or a pawn has nothing to take", () => {
  assert.equal(liveArrows(play(place("Ka1 kh8 rc8 Rc1"), [to(3, "c8")]), [to(2, "c1")]).length, 0);
  assert.equal(liveArrows(play(place("Ka1 kh8 rc8 Bd4"), [to(3, "c5")]), [to(2, "c1")]).length, 0);
  assert.equal(liveArrows(play(place("Ka1 kh8 pc5 Rd4"), [to(3, "e4")]), [to(2, "d4")]).length, 0);
});

test("check cancels every arrow, and black answers instead", () => {
  const state = game("Ka1 kh8 rc8 pb7 Rg1", [to(2, "c2"), to(3, "b5")]);
  const turn = takeTurn(state, to(4, "h1"));
  assert.ok(turn.check);
  assert.equal(turn.blackMoves.length, 1);
  assert.equal(turn.blackMoves[0].id, 1);
  assert.equal(inCheck(turn.next.pieces, false), false);
  assert.deepEqual(preview(state, to(4, "h1")).live, []);
});

test("checkmate wins, and so does taking the king", () => {
  assert.equal(takeTurn(game("Ka1 kh8 Ra7 Rb1", []), to(3, "b8")).next.outcome, "checkmate");
  assert.equal(takeTurn(game("Ka1 kh8 Rh1", []), to(2, "h8")).next.outcome, "king taken");
});

test("an arrow that reaches your king loses, and the preview warns", () => {
  const state = game("Ka1 kh8 ra8 Pg2", [to(2, "a1")]);
  assert.ok(preview(state, to(3, "g3")).losesKing);
  assert.equal(takeTurn(state, to(3, "g3")).next.outcome, "lost");
});

test("checking while your own king is attacked loses it", () => {
  const state = game("Ka1 kh8 ra8 Rg1", []);
  assert.ok(preview(state, to(3, "h1")).losesKing);
  assert.deepEqual(preview(state, to(3, "h1")).kingThreats, [to(2, "a1")]);
  assert.equal(takeTurn(state, to(3, "h1")).next.outcome, "lost");
});

test("random games stay consistent with the preview", () => {
  const seen = { check: 0, normal: 0 };
  for (let i = 0; i < 60; i++) {
    let s = start(setup(), 1 + (i % 3), i % 10 === 0);
    for (let n = 0; n < 40 && s.outcome === "playing"; n++) {
      assert.equal(new Set(s.arrows.map((a) => a.id)).size, s.arrows.length);
      assert.equal(new Set(s.arrows.map((a) => `${a.x},${a.y}`)).size, s.arrows.length);
      const moves = s.pieces.filter((p) => p.white).flatMap((p) => movesFor(s.pieces, p));
      const move = moves[Math.floor(Math.random() * moves.length)];
      const expected = preview(s, move);
      const turn = takeTurn(s, move);
      assert.equal(expected.check, turn.check);
      assert.equal(expected.losesKing, turn.next.outcome === "lost");
      if (!turn.check && turn.next.outcome === "playing") assert.deepEqual(turn.blackMoves, expected.live);
      seen[turn.check ? "check" : "normal"]++;
      s = turn.next;
      assert.equal(new Set(s.pieces.map((p) => `${p.x},${p.y}`)).size, s.pieces.length);
    }
  }
  assert.ok(seen.check > 0 && seen.normal > 0);
});

test("hard black only walks its king into a trap when it has to", () => {
  // The bishop can reach every square of its colour next to the king, so only some moves are safe.
  const pieces = place("Ka1 kd8 Bc3");
  const trapped = (s: State) =>
    s.pieces.filter((p) => p.white).flatMap((p) => movesFor(s.pieces, p)).some((m) => {
      const turn = takeTurn(s, m);
      return !turn.check && inCheck(turn.next.pieces, false);
    });
  for (let i = 0; i < 20; i++) assert.equal(trapped(start(pieces, 1, true)), false);
  assert.ok(Array.from({ length: 60 }, () => start(pieces, 1)).some(trapped), "easy black does get trapped");
});

test("hard black announces three moves when one piece has most of the good ones", () => {
  const pieces = place("Ka1 Bh1 Rh3 kg8 qd5 pa7 pb7");
  for (let i = 0; i < 20; i++) assert.equal(start(pieces, 3, true).arrows.length, 3);
});
