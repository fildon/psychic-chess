import { LEVELS, randomLevel } from "./levels.ts";
import {
  at, endTurn, forecast, playWhite, start, whiteMoves,
  type HitMode, type Kind, type Level, type Outcome, type Piece, type Settings, type State, type WhiteMove,
} from "./rules.ts";

const CELL = 100;
const STEP_MS = 480;
const GLYPH: Record<Kind, string> = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟", H: "" };
const NAME: Record<Kind, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn", H: "house" };

const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const board = $<SVGSVGElement>("board");
const levelSelect = $<HTMLSelectElement>("level");
const rules = { moves: $<HTMLSelectElement>("moves"), announce: $<HTMLSelectElement>("announce"), hit: $<HTMLSelectElement>("hit") };

let level: Level = LEVELS[0];
let state: State;
let history: State[] = [];
let selected: number | null = null;
let hovered: WhiteMove | null = null;
let run = 0; // increases on restart, so a running animation knows to stop
let animating = false;

function overrides(): Partial<Settings> {
  return {
    hit: rules.hit.value as HitMode,
    ...(rules.moves.value && { moves: Number(rules.moves.value) }),
    ...(rules.announce.value && { announce: Number(rules.announce.value) }),
  };
}

function restart() {
  run++;
  animating = false;
  state = start(level, overrides());
  history = [];
  selected = hovered = null;
  const n = state.size * CELL;
  board.setAttribute("viewBox", `0 0 ${n} ${n}`);
  board.innerHTML = `<g id="cells"></g><g id="under"></g><g id="pieces"></g><g id="overlay"></g>`;
  let cells = "";
  for (let y = 0; y < state.size; y++)
    for (let x = 0; x < state.size; x++)
      cells += `<rect class="cell ${(x + y) % 2 ? "dark" : "light"}" data-x="${x}" data-y="${y}" x="${x * CELL}" y="${y * CELL}" width="${CELL}" height="${CELL}"/>`;
  $("cells").innerHTML = cells;
  render();
}

// --- Drawing ----------------------------------------------------------------

function drawPieces(shown: State) {
  const layer = $<SVGGElement>("pieces");
  const live = new Set(shown.pieces.map((p) => `p${p.id}`));
  for (const el of layer.children) if (!live.has(el.id)) el.classList.add("gone");
  for (const p of shown.pieces) {
    let el = document.getElementById(`p${p.id}`) as unknown as SVGGElement | null;
    if (!el) {
      el = document.createElementNS("http://www.w3.org/2000/svg", "g");
      el.id = `p${p.id}`;
      layer.append(el);
    }
    el.innerHTML =
      p.kind === "H"
        ? `<path d="M20 50 L50 22 L80 50 V80 H58 V60 H42 V80 H20 Z"/>`
        : `<text x="50" y="76">${GLYPH[p.kind]}\uFE0E</text>`;
    el.setAttribute("class", `piece ${p.side}${p.side === "white" && (p.moved || !shown.movesLeft) ? " spent" : ""}`);
    el.style.transform = `translate(${p.x * CELL}px, ${p.y * CELL}px)`;
  }
}

const tone = (o: Outcome) => (!o?.victim ? "quiet" : o.victim.side === "black" ? "good" : "threat");
const centre = (n: number) => n * CELL + CELL / 2;

const drawCross = (x: number, y: number, t: string) =>
  `<path class="cross ${t}" d="M${centre(x) - 38} ${centre(y) - 38} l18 18 m0 -18 l-18 18"/>`;

/** A shove that would crash into a house or one of white's own pieces. */
const costly = (m: WhiteMove) => {
  const behind = m.shoves?.crash && at(state, m.shoves.to.x, m.shoves.to.y);
  return !!behind && behind.side !== "black";
};

function drawArrow(o: NonNullable<Outcome>, n: number): string {
  const [x1, y1, x2, y2] = [centre(o.from.x), centre(o.from.y), centre(o.to.x), centre(o.to.y)];
  const length = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / length, (y2 - y1) / length];
  // Small sideways shift keeps overlapping arrows apart.
  const [ox, oy] = [-uy * (n - 1) * 5, ux * (n - 1) * 5];
  const [sx, sy] = [x1 + ux * 34 + ox, y1 + uy * 34 + oy];
  const [ex, ey] = [x2 - ux * 22 + ox, y2 - uy * 22 + oy];
  const head = [2.6, -2.6].map((a) => `M${ex} ${ey} l${20 * (ux * Math.cos(a) - uy * Math.sin(a))} ${20 * (ux * Math.sin(a) + uy * Math.cos(a))}`);
  const t = tone(o);
  const cross = o.victim ? drawCross(o.to.x, o.to.y, t) : "";
  return `<path class="arrow ${t}" d="M${sx} ${sy} L${ex} ${ey}"/><path class="arrow ${t}" style="stroke-dasharray:none" d="${head.join(" ")}"/>${cross}
    <g class="badge ${t}" transform="translate(${sx} ${sy})"><circle r="15"/><text y="7">${n}</text></g>`;
}

function describe(piece: Piece | undefined, o: Outcome): string {
  if (!piece) return `<li class="good">Destroyed before it could move</li>`;
  const name = NAME[piece.kind][0].toUpperCase() + NAME[piece.kind].slice(1);
  if (!o) return `<li class="quiet">${name} can't move</li>`;
  if (!o.victim) return `<li class="quiet">${name} hits nothing</li>`;
  const whose = o.victim.side === "white" ? "your" : o.victim.side === "black" ? "black's own" : "a";
  return `<li class="${tone(o)}">${name} hits ${whose} ${NAME[o.victim.kind]}</li>`;
}

function render() {
  // While hovering a destination, show the board as it would be after that move.
  const shown = hovered ? playWhite(state, hovered) : state;
  drawPieces(shown);

  $("under").innerHTML = shown.arrival
    ? `<g class="arrival" transform="translate(${shown.arrival.x * CELL} ${shown.arrival.y * CELL})"><rect x="8" y="8" width="84" height="84"/><text x="50" y="67">${GLYPH[shown.arrival.kind]}\uFE0E</text></g>`
    : "";

  const outcomes = animating ? [] : forecast(shown);
  let overlay = outcomes.map((o, i) => (o ? drawArrow(o, i + 1) : "")).join("");
  const piece = state.pieces.find((p) => p.id === selected);
  if (piece) {
    overlay += `<rect class="selected" x="${piece.x * CELL + 3}" y="${piece.y * CELL + 3}" width="94" height="94"/>`;
    for (const m of whiteMoves(state, piece))
      overlay += at(state, m.to.x, m.to.y)
        ? `<circle class="ring${costly(m) ? " costly" : ""}" cx="${centre(m.to.x)}" cy="${centre(m.to.y)}" r="44"/>`
        : `<circle class="dot" cx="${centre(m.to.x)}" cy="${centre(m.to.y)}" r="11"/>`;
  }
  // Mark what the hovered move would destroy.
  for (const p of state.pieces)
    if (!shown.pieces.some((q) => q.id === p.id)) overlay += drawCross(p.x, p.y, p.side === "black" ? "good" : "threat");
  $("overlay").innerHTML = overlay;
  if (!animating)
    $("forecast").innerHTML = shown.intents.map((intent, i) => describe(state.pieces.find((p) => p.id === intent.id && shown.pieces.some((q) => q.id === p.id)), outcomes[i])).join("");

  const houses = state.pieces.filter((p) => p.side === "house").length;
  const total = level.board.join("").split("H").length - 1;
  const stats = { Turn: `${state.turn}/${state.turns}`, Moves: state.movesLeft, Houses: `${houses}/${total}`, "Own goals": state.friendlyFire };
  $("stats").innerHTML = Object.entries(stats).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  $("hint").textContent = level.hint;
  const kingAlive = state.pieces.some((p) => p.side === "white" && p.kind === "K");
  $("message").textContent =
    state.status === "won" ? `You held. ${houses} of ${total} houses standing.`
    : state.status === "lost" ? (kingAlive ? "Lost: every house is gone." : "Lost: your king was taken.")
    : "";
  const idle = !animating && state.status === "playing";
  $<HTMLButtonElement>("end").disabled = !idle;
  $<HTMLButtonElement>("undo").disabled = animating || !history.length;
}

// --- Playing ----------------------------------------------------------------

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function finishTurn() {
  if (animating || state.status !== "playing") return;
  const thisRun = run;
  selected = hovered = null;
  history = []; // Undo only reaches back to the start of the turn.
  animating = true;
  for (const frame of endTurn(state)) {
    state = frame.state;
    if (!frame.outcome) animating = false;
    render();
    if (frame.outcome) await wait(STEP_MS);
    if (thisRun !== run) return;
  }
}

function undo() {
  if (animating || !history.length) return;
  state = history.pop()!;
  selected = hovered = null;
  render();
}

const moveAt = (target: EventTarget | null) => {
  const { x, y } = (target as SVGElement).dataset;
  const piece = state.pieces.find((p) => p.id === selected);
  return x && piece ? whiteMoves(state, piece).find((m) => m.to.x === Number(x) && m.to.y === Number(y)) ?? null : null;
};

board.addEventListener("click", (e) => {
  if (animating) return;
  const move = moveAt(e.target);
  if (move) {
    history.push(state);
    state = playWhite(state, move);
    selected = null;
  } else {
    const { x, y } = (e.target as SVGElement).dataset;
    const piece = at(state, Number(x), Number(y));
    selected = piece?.side === "white" && piece.id !== selected && whiteMoves(state, piece).length ? piece.id : null;
  }
  hovered = null;
  render();
});
board.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || animating) return;
  const move = moveAt(e.target);
  if (move?.to.x === hovered?.to.x && move?.to.y === hovered?.to.y) return;
  hovered = move;
  render();
});
board.addEventListener("pointerleave", () => {
  if (!hovered) return;
  hovered = null;
  render();
});

function choose(value: string) {
  if (value === "random") level = randomLevel(1 + Math.floor(Math.random() * 9999));
  else level = LEVELS[Number(value)];
  levelSelect.value = value;
  restart();
}

levelSelect.innerHTML =
  LEVELS.map((l, i) => `<option value="${i}">${i + 1}. ${l.name}</option>`).join("") + `<option value="random">Random</option>`;
for (const [select, max] of [[rules.moves, 3], [rules.announce, 5]] as const)
  select.innerHTML = `<option value="">Level default</option>` + Array.from({ length: max }, (_, i) => `<option>${i + 1}</option>`).join("");

levelSelect.addEventListener("change", () => choose(levelSelect.value));
for (const select of Object.values(rules)) select.addEventListener("change", restart);
$("end").addEventListener("click", finishTurn);
$("undo").addEventListener("click", undo);
$("restart").addEventListener("click", restart);
$("next").addEventListener("click", () => {
  const next = Number(levelSelect.value) + 1;
  choose(next < LEVELS.length ? String(next) : "random");
});
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target instanceof HTMLSelectElement) return;
  if (e.key === " " && !(e.target instanceof HTMLElement && e.target.closest("summary"))) {
    e.preventDefault(); // also stops Space pressing a focused button a second time
    void finishTurn();
  } else if (e.key === "z") undo();
  else if (e.key === "r") restart();
});

choose("0");
