/**
 * BestSellers — scrolling rail of the top-selling products, top three ranked.
 */

import { ProductRail } from "./ProductRail";

export function BestSellers() {
  return (
    <ProductRail
      source="bestSellers"
      eyebrow="Best sellers"
      title="Most loved by our customers"
      action={{ to: "/best-sellers", label: "View all" }}
      ranked
    />
  );
}
