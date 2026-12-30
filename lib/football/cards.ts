/**
 * Which side a card belongs to.
 *
 * The engine writes a foul as `team: other(s)`: the side that won the free kick, which is the side
 * the commentary and the fouls column are about. The booking itself belongs to the other side - the
 * man who made the foul - so every screen that draws the card has to flip it. Without the flip the
 * card is drawn on the wrong team, next to a player who is not in that team's eleven.
 */
export type CardSide = "home" | "away";

export const cardedSide = (fouled: CardSide | undefined): CardSide => (fouled === "home" ? "away" : "home");
