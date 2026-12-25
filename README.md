# Psychic Chess

Chess where black shows its next move in advance. How few pieces can you win with?

Play it at https://rupertmckay.com/psychic-chess/

```sh
pnpm install
pnpm dev
```

- Before starting, click your own pieces to leave them out.
- Black's red arrow is its next move. You move first, then it happens.
- The arrow is cancelled if its piece is taken or the move is no longer possible.
- Black's pieces guard each other. Each piece guards at most one other, and black covers its most valuable threatened pieces first. Take one with a shield and its guard takes back, on top of black's arrow. Green lines run from each guard to the piece it protects. The piece with the arrow is busy and can't guard, and no piece will take back if it would expose black's king.
- Giving check cancels the arrow. Black answers the check instead, then shows a new arrow. Taking your king counts as an answer, so check only saves your king if it also stops the attack on it.
- You win by checkmate, or by taking the king if black leaves it open. You lose if your king is taken.
- Easy black takes the best-looking moves without thinking about your answer. Hard black picks its arrow assuming you answer as well as you can.
- There is no castling or en passant, and pawns always become queens.

The history panel records the game, with the start and current positions as FEN. Copy puts it all on the clipboard.

`src/rules.ts` holds the rules and how black chooses. `pnpm test` checks them.
