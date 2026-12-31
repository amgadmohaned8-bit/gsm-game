/** The card's metal, from the overall. */
export function cardTier(rating: number): "gold" | "silver" | "bronze" {
  return rating >= 76 ? "gold" : rating >= 70 ? "silver" : "bronze";
}
