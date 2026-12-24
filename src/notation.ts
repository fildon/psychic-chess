// Writes a game down as text, so it can be copied and analysed elsewhere.

import { at, type Move, type Piece, type State, type Turn } from "./rules.ts";

export type Played = { state: State; move: Move; turn: Turn };

const square = ({ x, y }: { x: number; y: number }) => "abcdefgh"[x] + (8 - y);
const squareOf = (pieces: Piece[], id: number) => square(pieces.find((p) => p.id === id)!);

/** Standard chess position text. White is always to move, and there is no castling or en passant. */
export function fen(pieces: Piece[], turnNumber = 1): string {
  const rows = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      const p = at(pieces, x, y);
      return p ? (p.white ? p.kind : p.kind.toLowerCase()) : " ";
    })
      .join("")
      .replace(/ +/g, (gap) => String(gap.length)),
  );
  return `${rows.join("/")} w - - 0 ${turnNumber}`;
}

/** Both squares are always written, for example Qd1xd7 or e7-e5. */
function moveText(pieces: Piece[], move: Move): string {
  const piece = pieces.find((p) => p.id === move.id)!;
  const letter = piece.kind === "P" ? "" : piece.kind;
  const promotes = piece.kind === "P" && (move.y === 0 || move.y === 7);
  return `${letter}${square(piece)}${at(pieces, move.x, move.y) ? "x" : "-"}${square(move)}${promotes ? "=Q" : ""}`;
}

function shows({ pieces, arrows, guards }: State): string {
  const arrowText = arrows.map((a) => moveText(pieces, a)).join(", ") || "nothing";
  const guardText = guards.map((g) => `${squareOf(pieces, g.guard)} guards ${squareOf(pieces, g.target)}`).join(", ");
  return `Black shows ${arrowText}${guardText && `; ${guardText}`}.`;
}

function blackDoes({ state, turn }: Played): string {
  if (turn.next.outcome === "checkmate" || turn.next.outcome === "king taken") return "";
  if (turn.check) return ` Black answers ${moveText(turn.afterWhite, turn.blackMoves[0])}.`;
  const parts = turn.blackMoves.map((m) => `${m === turn.takeBack ? "takes back" : "plays"} ${moveText(turn.afterWhite, m)}`);
  if (state.arrows.some((a) => !turn.blackMoves.includes(a))) parts.push("arrow cancelled");
  return parts.length ? ` Black ${parts.join(", ")}.` : "";
}

const RESULT = {
  playing: "still playing",
  checkmate: "white wins by checkmate",
  "king taken": "white wins by taking the king",
  lost: "black wins by taking the king",
  draw: "draw, white has no moves",
};

export function record(first: State, played: Played[], now: State): string {
  const lines = played.map((p, i) => {
    const mark = p.turn.next.outcome === "checkmate" ? "#" : p.turn.check ? "+" : "";
    return `${i + 1}. ${shows(p.state)} White ${moveText(p.state.pieces, p.move)}${mark}.${blackDoes(p)}`;
  });
  if (now.outcome === "playing") lines.push(`${played.length + 1}. ${shows(now)} White to move.`);
  return [
    `Announced Chess, black plays ${first.hard ? "Hard" : "Easy"}`,
    `Start: ${fen(first.pieces)}`,
    ...lines,
    `Now: ${fen(now.pieces, played.length + 1)}`,
    `Result: ${RESULT[now.outcome]}`,
  ].join("\n");
}
