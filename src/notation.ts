// Writes a game down as text, so it can be copied and analysed elsewhere.

import { at, isCastling, victim, type Move, type Piece, type State, type Turn } from "./rules.ts";

export type Played = { state: State; move: Move; turn: Turn };

const square = ({ x, y }: { x: number; y: number }) => "abcdefgh"[x] + (8 - y);
const squareOf = (pieces: Piece[], id: number) => square(pieces.find((p) => p.id === id)!);

/** Standard chess position text. White is always to move. */
export function fen(pieces: Piece[], turnNumber = 1): string {
  const rows = Array.from({ length: 8 }, (_, y) =>
    Array.from({ length: 8 }, (_, x) => {
      const p = at(pieces, x, y);
      return p ? (p.white ? p.kind : p.kind.toLowerCase()) : " ";
    })
      .join("")
      .replace(/ +/g, (gap) => String(gap.length)),
  );
  const unmoved = (kind: string, white: boolean, x: number) => {
    const p = at(pieces, x, white ? 7 : 0);
    return p?.kind === kind && p.white === white && !p.moved;
  };
  const castling = [true, false]
    .flatMap((white) => [7, 0].map((x) => (unmoved("K", white, 4) && unmoved("R", white, x) ? (x ? "K" : "Q") : "")).map((c) => (white ? c : c.toLowerCase())))
    .join("");
  const jumped = pieces.find((p) => p.jumped && !p.white);
  return `${rows.join("/")} w ${castling || "-"} ${jumped ? square({ x: jumped.x, y: jumped.y - 1 }) : "-"} 0 ${turnNumber}`;
}

/** Both squares are always written, for example Qd1xd7 or e7-e5. Castling is O-O or O-O-O. */
function moveText(pieces: Piece[], move: Move): string {
  const piece = pieces.find((p) => p.id === move.id)!;
  if (isCastling(piece, move)) return move.x > piece.x ? "O-O" : "O-O-O";
  const letter = piece.kind === "P" ? "" : piece.kind;
  const promotes = piece.kind === "P" && (move.y === 0 || move.y === 7);
  return `${letter}${square(piece)}${victim(pieces, move) ? "x" : "-"}${square(move)}${promotes ? "=Q" : ""}${victim(pieces, move) && !at(pieces, move.x, move.y) ? " ep" : ""}`;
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
    `Psychic Chess, black plays ${first.hard ? "Hard" : "Easy"}`,
    `Start: ${fen(first.pieces)}`,
    ...lines,
    `Now: ${fen(now.pieces, played.length + 1)}`,
    `Result: ${RESULT[now.outcome]}`,
  ].join("\n");
}
