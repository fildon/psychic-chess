import assert from "node:assert/strict";
import { test } from "node:test";
import { fen, record, type Played } from "./notation.ts";
import { assignGuards, inCheck, liveArrows, movesFor, play, preview, setup, start, takeTurn, whiteMoves, type Kind, type Piece, type State } from "./rules.ts";

/** Upper case is white, lower case is black: "Ke1 kd8". */
const place = (text: string): Piece[] =>
  text.split(" ").map(([k, file, rank], id) => ({
    id, white: k === k.toUpperCase(), kind: k.toUpperCase() as Kind, x: file.charCodeAt(0) - 97, y: 8 - Number(rank),
  }));
const to = (id: number, square: string) => ({ id, x: square.charCodeAt(0) - 97, y: 8 - Number(square[1]) });
const game = (text: string, arrows: State["arrows"]): State => ({
  pieces: place(text), arrows, guards: assignGuards(place(text), arrows), arrowCount: 2, hard: false, outcome: "playing",
});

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
  assert.deepEqual(preview(state, to(4, "h1")).blackMoves, []);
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
      const moves = s.pieces.filter((p) => p.white).flatMap((p) => whiteMoves(s, p));
      const move = moves[Math.floor(Math.random() * moves.length)];
      const expected = preview(s, move);
      const turn = takeTurn(s, move);
      assert.equal(expected.check, turn.check);
      assert.equal(expected.losesKing, turn.next.outcome === "lost");
      if (!turn.check && turn.next.outcome === "playing") assert.deepEqual(turn.blackMoves, expected.blackMoves);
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

test("taking a guarded piece is answered by the least valuable guard, on top of the arrows", () => {
  // The knight on d5 is guarded by a pawn and a queen.
  const state = game("Ka1 kh8 nd5 pe6 qd8 ph7 Rd1", [to(4, "g8"), to(5, "h6")]);
  assert.ok(state.guards.some((g) => g.target === 2));
  const turn = takeTurn(state, to(6, "d5"));
  assert.deepEqual(turn.takeBack, to(3, "d5"));
  assert.equal(turn.blackMoves.length, 3);
  assert.ok(!turn.next.pieces.some((p) => p.id === 6));
});

test("a piece with an arrow can't guard", () => {
  const alone = game("Ka1 kh8 nd5 pe6 Rd1", [to(3, "e5")]);
  assert.deepEqual(alone.guards, []);
  assert.deepEqual(takeTurn(alone, to(4, "d5")).blackMoves, [to(3, "e5")]);
  // With the pawn busy, the queen guards instead.
  const helped = game("Ka1 kh8 nd5 pe6 Rd1 qd8", [to(3, "e5")]);
  assert.deepEqual(takeTurn(helped, to(4, "d5")).takeBack, to(5, "d5"));
});

test("your king can take an unguarded piece but not a guarded one", () => {
  const open = game("Ka1 kh8 nb2", []);
  assert.equal(preview(open, to(0, "b2")).losesKing, false);
  const covered = game("Ka1 kh8 nb2 rb8", []);
  assert.ok(preview(covered, to(0, "b2")).losesKing);
  assert.equal(takeTurn(covered, to(0, "b2")).next.outcome, "lost");
});

test("black doesn't take back if that exposes its king", () => {
  // The rook on e7 is pinned to its king by the rook on e1.
  const state = game("Ka1 ke8 re7 nc7 Re1 Bg3", []);
  assert.ok(!state.guards.some((g) => g.target === 3));
  assert.equal(preview(state, to(5, "c7")).takeBack, null);
});

test("a piece guards only one other, choosing the most valuable", () => {
  // The queen covers both the rook on b5 and the pawn on h5; each is attacked.
  const state = game("Ka1 kg8 qe5 rb5 ph5 Rb1 Rh1", []);
  assert.deepEqual(state.guards, [{ guard: 2, target: 3 }]);
  assert.deepEqual(preview(state, to(5, "b5")).takeBack, to(2, "b5"));
  assert.equal(preview(state, to(6, "h5")).takeBack, null);
});

test("guards are shared out so that as much as possible is covered", () => {
  // The queen could guard either piece, the pawn on c6 only the rook, so both get cover.
  const state = game("Ka1 kg8 qe5 rb5 ph5 Rb1 Rh1 pc6", []);
  assert.deepEqual(new Set(state.guards.map((g) => `${g.guard}>${g.target}`)), new Set(["7>3", "2>4"]));
});

test("the start position is written as standard FEN", () => {
  assert.equal(fen(setup()), "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
});

test("the record says what black showed, what white did and what followed", () => {
  const first = game("Ka1 kh8 nd5 pe6 Rd1 pa7", [to(5, "a6")]);
  const turn = takeTurn(first, to(4, "d5"));
  const played: Played[] = [{ state: first, move: to(4, "d5"), turn }];
  const lines = record(first, played, { ...turn.next, arrows: [], guards: [] }).split("\n");
  assert.equal(lines[1], "Start: 7k/p7/4p3/3n4/8/8/8/K2R4 w - - 0 1");
  assert.equal(lines[2], "1. Black shows a7-a6; e6 guards d5. White Rd1xd5. Black plays a7-a6, takes back e6xd5.");
  assert.equal(lines[4], "Now: 7k/8/p7/3p4/8/8/8/K7 w - - 0 2");
});

const goes = (text: string, id: number) => movesFor(place(text), place(text)[id]).map((m) => "abcdefgh"[m.x] + (8 - m.y));

test("castling moves both pieces, on either side", () => {
  assert.ok(["g1", "c1"].every((s) => goes("Ke1 Rh1 Ra1 kh8", 0).includes(s)));
  const short = play(place("Ke1 Rh1 kh8"), [to(0, "g1")]);
  assert.deepEqual([short[0].x, short[1].x], [6, 5]);
  const long = play(place("Ke1 Ra1 kh8"), [to(0, "c1")]);
  assert.deepEqual([long[0].x, long[1].x], [2, 3]);
});

test("castling needs unmoved pieces and a clear path", () => {
  const short = (text: string) => goes(text, 0).includes("g1");
  assert.ok(short("Ke1 Rh1 kh8"));
  assert.equal(short("Ke1 kh8"), false);
  assert.equal(short("Ke1 Rh1 kh8 Bf1"), false);
  for (const [id, out, back] of [[0, "e2", "e1"], [1, "h2", "h1"]] as const) {
    const returned = play(play(place("Ke1 Rh1 kh8"), [to(id, out)]), [to(id, back)]);
    assert.ok(!movesFor(returned, returned[0]).some((m) => m.x === 6));
  }
});

test("white can castle through attacks, but not when the arrow is on the king, the rook or in between", () => {
  const castles = (file: string, target?: string) => {
    // A black queen that can reach the whole back rank, with an arrow on one square of it.
    const state = game(`Ke1 Rh1 Ra1 kh8 q${file}8`, target ? [to(4, target)] : []);
    return whiteMoves(state, state.pieces[0]).filter((m) => m.x === 6 || m.x === 2).map((m) => (m.x === 6 ? "short" : "long"));
  };
  for (const file of "abcdefg") assert.deepEqual(castles(file), ["long", "short"], file);
  assert.deepEqual(castles("e", "e1"), []);
  for (const file of "fgh") assert.deepEqual(castles(file, `${file}1`), ["long"], file);
  for (const file of "abcd") assert.deepEqual(castles(file, `${file}1`), ["short"], file);
  assert.deepEqual(castles("e", "e4"), ["long", "short"]);
});

test("black can't castle out of, through or into an attack", () => {
  const short = (text: string) => goes(text, 0).includes("g8");
  for (const attacker of ["Re1", "Rf1", "Rg1", "Pg7"]) assert.equal(short(`ke8 rh8 Ka1 ${attacker}`), false, attacker);
  assert.ok(short("ke8 rh8 Ka1 Rh1"), "the rook itself may be attacked");
  assert.ok(goes("ke8 ra8 Kh1 Rb1", 0).includes("c8"), "only the rook crosses b8");
});

test("black's castling arrow can be stopped, and its rook is too busy to guard", () => {
  const castle = to(0, "g8");
  const from = "ke8 rh8 Ka1";
  const live = (text: string, move: State["arrows"][0]) => liveArrows(play(place(text), [move]), [castle]).length;
  assert.equal(live(from, to(2, "b1")), 1);
  assert.equal(live(`${from} Bh3`, to(3, "c8")), 1);
  assert.equal(live(`${from} Bh6`, to(3, "f8")), 0, "blocked");
  assert.equal(live(`${from} Rh1`, to(3, "h8")), 0, "rook taken");
  assert.equal(live(`${from} Ra2`, to(3, "f2")), 0, "crosses an attacked square");
  const guarded = `${from} nh5 Rh1`;
  assert.deepEqual(game(guarded, []).guards, [{ guard: 1, target: 3 }]);
  assert.deepEqual(game(guarded, [castle]).guards, []);
});

test("en passant works only straight after the pawn goes two squares, and can be guarded", () => {
  const before = game("Ka1 kh8 pd7 Pe5 qd8", [to(2, "d5")]);
  const after = takeTurn(before, to(0, "b1")).next;
  const pawn = after.pieces.find((p) => p.id === 3)!;
  const take = movesFor(after.pieces, pawn).find((m) => m.x === 3)!;
  assert.deepEqual(take, to(3, "d6"));
  assert.equal(play(after.pieces, [take]).some((p) => p.id === 2), false);
  assert.match(fen(after.pieces), / w - d6 0 1$/);
  const state = { ...after, arrows: [], guards: assignGuards(after.pieces, []) };
  assert.deepEqual(state.guards, [{ guard: 4, target: 2 }]);
  assert.deepEqual(preview(state, take).takeBack, to(4, "d6"));
  // A pawn that went one square, or waited a turn, is safe.
  assert.equal(movesFor(play(after.pieces, []), pawn).some((m) => m.x === 3), false);
  const single = play(place("Ka1 kh8 pd6 Pe5"), [to(2, "d5")]);
  assert.equal(movesFor(single, single[3]).some((m) => m.x === 3), false);
});

test("black can answer check en passant", () => {
  // The pawn's double step gives check from e4 to the king on d5.
  const turn = takeTurn(game("Ka1 kd5 pf4 Pe2", []), to(3, "e4"));
  assert.ok(turn.check);
  const options = movesFor(turn.afterWhite, turn.afterWhite[2]);
  assert.ok(options.some((m) => m.x === 4 && m.y === 5));
  assert.equal(play(turn.afterWhite, [to(2, "e3")]).some((p) => p.id === 3), false);
});
