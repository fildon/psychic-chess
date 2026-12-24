# Breach Chess

A prototype: chess pieces, played like Into the Breach. Black announces its moves and is bound by them. You shove its pieces instead of taking them, so its moves hit the wrong thing.

```sh
pnpm install
pnpm dev
```

## Rules

- Black announces numbered moves, which happen in that order when you end your turn.
- Each of your pieces can move once per turn, up to the level's limit.
- Moving onto a black piece shoves it one square onward, and its announced move goes with it. A knight shoves along the long leg of its jump.
- A shoved piece with no room crashes. Against the edge, it is destroyed. Into anything else, both are destroyed, including a house or your own piece.
- Rooks, bishops and queens charge until they hit something of any colour, or reach the edge.
- Pawns walk down the board, take diagonally, and become queens on the last row.
- A dashed square is an arrival. Stand on it to keep the piece out.
- You win by surviving every turn with your king and at least one house.

"Tweak the rules" in the sidebar changes the number of moves, or swaps shoving for capturing.

## Code

- `src/rules.ts`: the rules and black's choices, with no browser code
- `src/levels.ts`: levels and the random level generator
- `src/main.ts`: drawing and input

`pnpm test` checks the rules. `pnpm balance` has simple bots play every level, to spot ones that are hopeless or too easy.
