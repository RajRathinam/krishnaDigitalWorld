/**
 * NewArrivals — scrolling rail of the newest products.
 */

import { ProductRail } from "./ProductRail";

export function NewArrivals() {
  return (
    <ProductRail
      source="newArrivals"
      exclude="featured"
      eyebrow="New arrivals"
      title="Fresh in store"
      action={{ to: "/new-arrivals", label: "View all" }}
    />
  );
}
