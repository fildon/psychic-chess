# Announced Chess

Chess where black shows its next moves in advance. How few pieces can you win with?

```sh
pnpm install
pnpm dev
```

- Before starting, click your own pieces to leave them out.
- Black's arrows are its next one, two or three moves. You make one move, then they all happen at once.
- An arrow is cancelled if its piece is taken or the move is no longer possible.
- Black's pieces guard each other. Each piece guards at most one other, and black covers its most valuable threatened pieces first. Take one with a shield and its guard takes back, on top of black's arrows. Pieces with an arrow are busy and can't guard, and none will take back if it would expose black's king.
- Giving check cancels every arrow. Black answers the check instead, then shows new arrows. Taking your king counts as an answer, so check only saves your king if it also stops the attack on it.
- You win by checkmate, or by taking the king if black leaves it open. You lose if your king is taken.
- Easy black takes the best-looking moves without thinking about your answer. Hard black picks its arrows as a set, assuming you answer as well as you can.
- There is no castling or en passant, and pawns always become queens.

`src/rules.ts` holds the rules and how black chooses. `pnpm test` checks them.
