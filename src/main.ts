import { record, type Played } from "./notation.ts";
import { at, movesFor, preview, setup, start, takeTurn, victim, type Kind, type Move, type Piece, type State } from "./rules.ts";

const GLYPH: Record<Kind, string> = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" };
const NAME: Record<Kind, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const allPieces = setup();
const removed = new Set<number>(); // white pieces left out, by id
let state: State | null = null; // null while choosing pieces
let first: State | null = null; // the position this game started from
let played: Played[] = [];
let selected: number | null = null;
let hovered: Move | null = null;
let busy = false;
let game = 0; // changes on restart, so a turn still being shown knows to stop

$("board").innerHTML =
  Array.from({ length: 64 }, (_, i) => {
    const [x, y] = [i % 8, Math.floor(i / 8)];
    return `<rect class="${(x + y) % 2 ? "dark" : "light"}" data-x="${x}" data-y="${y}" x="${x * 100}" y="${y * 100}" width="100" height="100"/>`;
  }).join("") + `<g id="marks"></g><g id="pieces"></g><g id="arrows"></g>`;

// --- Drawing --------------------------------------------------------------------

function drawPieces(pieces: Piece[]) {
  const layer = $<SVGGElement>("pieces");
  for (const el of layer.children) if (!pieces.some((p) => `p${p.id}` === el.id)) el.classList.add("gone");
  for (const p of pieces) {
    let el = document.getElementById(`p${p.id}`) as unknown as SVGGElement | null;
    if (!el) {
      el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      el.id = `p${p.id}`;
      layer.append(el);
    }
    el.innerHTML = `<text x="50" y="78">${GLYPH[p.kind]}\uFE0E</text>`;
    el.setAttribute("class", `piece ${p.white ? "white" : "black"}${!state && removed.has(p.id) ? " off" : ""}`);
    el.style.transform = `translate(${p.x * 100}px, ${p.y * 100}px)`;
  }
}

function arrow(from: { x: number; y: number }, to: Move, style = ""): string {
  const [x1, y1, x2, y2] = [from.x, from.y, to.x, to.y].map((n) => n * 100 + 50);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const point = (x: number, y: number, a: number, d: number) => `${x + Math.cos(a) * d} ${y + Math.sin(a) * d}`;
  const [ex, ey] = [x2 - Math.cos(angle) * 12, y2 - Math.sin(angle) * 12];
  return `<g class="arrow ${style}"><path d="M${point(x1, y1, angle, 30)} L${ex} ${ey} M${point(ex, ey, angle + 2.55, 30)} L${ex} ${ey} L${point(ex, ey, angle - 2.55, 30)}"/></g>`;
}

/** Arrows struck out by a check, with anything that can still take white's king drawn in full. */
function checkArrows(before: State, look: ReturnType<typeof preview>): string {
  const same = (a: Move, b: Move) => a.id === b.id && a.x === b.x && a.y === b.y;
  const cancelled = before.arrows.filter((a) => !look.kingThreats.some((t) => same(a, t)));
  return (
    cancelled.map((a) => arrow(before.pieces.find((p) => p.id === a.id)!, a, "cancelled")).join("") +
    look.kingThreats.map((t) => arrow(look.pieces.find((p) => p.id === t.id)!, t)).join("")
  );
}

/** A quiet arrow from a guard to the piece it protects, with a shield on that piece's far side. */
function guardLine(from: Piece, to: Piece): string {
  const [x1, y1, x2, y2] = [from.x, from.y, to.x, to.y].map((n) => n * 100 + 50);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const point = (x: number, y: number, a: number, d: number) => `${x + Math.cos(a) * d} ${y + Math.sin(a) * d}`;
  const [ex, ey] = [x2 - Math.cos(angle) * 28, y2 - Math.sin(angle) * 28];
  const head = `M${point(ex, ey, angle + 2.6, 17)} L${ex} ${ey} L${point(ex, ey, angle - 2.6, 17)}`;
  const [sx, sy] = [x2 + Math.cos(angle) * 36 - 12, y2 + Math.sin(angle) * 34 - 15];
  return `<path class="guardline" d="M${point(x1, y1, angle, 32)} L${ex} ${ey} ${head}"/>
    <path class="shield" transform="translate(${sx} ${sy})" d="M12 0 L24 5 V14 C24 22 18 27 12 30 C6 27 0 22 0 14 V5 Z"/>`;
}

const kingSquare = (pieces: Piece[]) => {
  const king = pieces.find((p) => p.kind === "K" && !p.white);
  return king ? `<rect class="kingcheck" x="${king.x * 100}" y="${king.y * 100}" width="100" height="100"/>` : "";
};

function say(text: string, mode: "" | "check" | "danger" = "") {
  $("status").textContent = text;
  $("game").className = mode;
}

function render() {
  $("start").hidden = !!state;
  $("again").hidden = $("change").hidden = $("history").hidden = !state;
  if (!state) {
    drawPieces(allPieces);
    $("marks").innerHTML = $("arrows").innerHTML = "";
    return say(`Click your pieces to leave them out. Starting with ${16 - removed.size}.`);
  }

  const { pieces, arrows, outcome } = state;
  const look = hovered && preview(state, hovered);
  drawPieces(look ? look.pieces : pieces);

  const piece = pieces.find((p) => p.id === selected);
  let marks = look?.check ? kingSquare(look.pieces) : "";
  if (piece) {
    marks += `<rect class="selected" x="${piece.x * 100 + 3}" y="${piece.y * 100 + 3}" width="94" height="94"/>`;
    for (const m of movesFor(pieces, piece))
      marks += victim(pieces, m)
        ? `<circle class="ring" cx="${m.x * 100 + 50}" cy="${m.y * 100 + 50}" r="45"/>`
        : `<circle class="dot" cx="${m.x * 100 + 50}" cy="${m.y * 100 + 50}" r="13"/>`;
  }
  $("marks").innerHTML = marks;
  const visible = look?.pieces ?? pieces;
  const guards = state.guards.flatMap(({ guard, target }) => {
    const [from, to] = [guard, target].map((id) => visible.find((p) => p.id === id));
    return from && to ? guardLine(from, to) : [];
  });
  $("arrows").innerHTML =
    guards.join("") +
    (look?.check
      ? checkArrows(state, look)
      : arrows
          .map((a) => arrow(pieces.find((p) => p.id === a.id)!, a, look && !look.blackMoves.includes(a) ? "cancelled" : ""))
          .join(""));
  const avenger = look?.takeBack && pieces.find((p) => p.id === look.takeBack!.id);
  if (avenger) $("arrows").innerHTML += arrow(avenger, look.takeBack!, "takeback");

  if (outcome === "checkmate") say("Checkmate. You win.", "check");
  else if (outcome === "king taken") say("You took the king. You win.", "check");
  else if (outcome === "lost") say("Your king was taken. You lose.", "danger");
  else if (outcome === "draw") say("You have no moves. Draw.");
  else if (look?.takesKing) say("This takes the king and wins.", "check");
  else if (look?.check && look.losesKing) say("Check, but black can answer by taking your king.", "danger");
  else if (look?.losesKing && avenger) say(`That piece is guarded: the ${NAME[avenger.kind]} would take your king.`, "danger");
  else if (look?.losesKing) say("Black would take your king.", "danger");
  else if (look?.mate) say("This is checkmate.", "check");
  else if (look?.check) say(`Check: cancels the arrow. Black must answer it instead.`, "check");
  else if (avenger) say(`That piece is guarded: the ${NAME[avenger.kind]} takes back.`);
  else say(arrows.length ? "Your move. Then black makes its move." : "Your move. Black has no move to make.");
}

// --- Playing --------------------------------------------------------------------

function banner(title = "", detail = "") {
  const el = $("banner");
  el.classList.toggle("on", !!title);
  if (!title) return;
  el.querySelector("strong")!.textContent = title;
  el.querySelector("span")!.textContent = detail;
}

async function commit(move: Move) {
  const before = state!;
  const thisGame = game;
  const stopped = () => thisGame !== game;
  const turn = takeTurn(before, move);
  const find = (id: number) => turn.afterWhite.find((p) => p.id === id)!;
  busy = true;
  selected = hovered = null;
  drawPieces(turn.afterWhite);
  $("marks").innerHTML = "";

  if (turn.check) {
    // 1. Announce check while the arrows are struck out. 2. Show the answer. 3. New arrows.
    const mate = turn.next.outcome === "checkmate";
    const look = preview(before, move);
    const open = look.losesKing;
    const detail = mate ? "Black has no answer" : open ? "But your king is open" : "Black's arrow is cancelled";
    say(mate ? "Checkmate." : `Check. ${detail}.`, open ? "danger" : "check");
    $("marks").innerHTML = kingSquare(turn.afterWhite);
    $("arrows").innerHTML = checkArrows(before, look);
    banner(mate ? "CHECKMATE" : "CHECK", detail);
    await wait(1300);
    if (stopped()) return;
    banner();
    if (!mate) {
      const [reply] = turn.blackMoves;
      const takesKing = turn.next.outcome === "lost";
      say(takesKing ? "Black answers by taking your king." : "Black answers the check.", takesKing ? "danger" : "check");
      $("arrows").innerHTML = arrow(find(reply.id), reply, takesKing ? "" : "reply");
      await wait(900);
      if (stopped()) return;
    }
  } else if (turn.blackMoves.length) {
    const back = turn.takeBack;
    const alsoMoves = turn.blackMoves.length > 1 ? ", and makes its move" : "";
    say(back ? `Black takes back with its ${NAME[find(back.id).kind]}${alsoMoves}.` : "Black makes its move.");
    $("arrows").innerHTML = turn.blackMoves.map((m) => arrow(find(m.id), m, m === back ? "takeback" : "")).join("");
    await wait(back ? 800 : 450);
    if (stopped()) return;
  }

  $("arrows").innerHTML = "";
  drawPieces(turn.next.pieces);
  await wait(500);
  if (stopped()) return;
  played.push({ state: before, move, turn });
  state = turn.next;
  busy = false;
  showRecord();
  render();
}

function showRecord() {
  $("record").textContent = state && first ? record(first, played, state) : "";
  $("record").scrollTop = $("record").scrollHeight;
}

const square = (e: Event) => {
  const { x, y } = (e.target as SVGElement).dataset;
  return x ? { x: Number(x), y: Number(y) } : null;
};
const moveTo = (to: { x: number; y: number } | null) => {
  const piece = state?.pieces.find((p) => p.id === selected);
  return (to && piece && movesFor(state!.pieces, piece).find((m) => m.x === to.x && m.y === to.y)) || null;
};

$("board").addEventListener("click", (e) => {
  const to = square(e);
  if (!to || busy) return;
  const piece = at(state?.pieces ?? allPieces, to.x, to.y);
  if (!state) {
    if (!piece?.white || piece.kind === "K") return;
    if (!removed.delete(piece.id)) removed.add(piece.id);
  } else if (state.outcome === "playing") {
    const move = moveTo(to);
    if (move) return void commit(move);
    selected = piece?.white && piece.id !== selected ? piece.id : null;
    hovered = null;
  }
  render();
});
$("board").addEventListener("pointermove", (e) => {
  if (busy || !state || (e as PointerEvent).pointerType !== "mouse") return;
  const move = moveTo(square(e));
  if (move?.x === hovered?.x && move?.y === hovered?.y) return;
  hovered = move;
  render();
});
$("board").addEventListener("pointerleave", () => {
  if (busy || !hovered) return;
  hovered = null;
  render();
});

function reset(next: State | null) {
  game++;
  busy = false;
  selected = hovered = null;
  banner();
  $("pieces").innerHTML = "";
  state = first = next;
  played = [];
  render();
  showRecord();
}
const begin = () =>
  reset(start(allPieces.filter((p) => !removed.has(p.id)), 1, $<HTMLSelectElement>("skill").value === "Hard"));
$("start").addEventListener("click", begin);
$("again").addEventListener("click", begin);
$("change").addEventListener("click", () => reset(null));
$("skill").addEventListener("change", () => state && begin());
$("copy").addEventListener("click", async () => {
  const copied = await navigator.clipboard.writeText($("record").textContent!).then(() => true, () => false);
  $("copy").textContent = copied ? "Copied" : "Couldn't copy";
  await wait(1500);
  $("copy").textContent = "Copy";
});

render();
