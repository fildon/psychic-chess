# Announced Chess

Chess where black shows its next moves in advance. How few pieces can you win with?

```sh
pnpm install
pnpm dev
```

- Before starting, click your own pieces to leave them out.
- Black's arrows are its next one, two or three moves. You make one move, then they all happen at once.
- An arrow is cancelled if its piece is taken or the move is no longer possible.
- Giving check cancels every arrow. Black answers the check instead, then shows new arrows.
- You win by checkmate, or by taking the king if black leaves it open. You lose if your king is taken.
- There is no castling or en passant, and pawns always become queens.

`src/rules.ts` holds the rules and how black chooses. `pnpm test` checks them.
