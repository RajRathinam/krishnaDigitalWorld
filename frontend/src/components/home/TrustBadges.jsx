/**
 * TrustBadges — slim service strip under the hero.
 * Scrolls sideways on small screens, sits in one row on desktop.
 */

import { Link } from "react-router-dom";
import { Truck, ShieldCheck, Award, CreditCard, Headphones } from "lucide-react";

const BADGES = [
  { icon: Truck, title: "Free Delivery", text: "On all orders", to: "/shipping-policy" },
  { icon: ShieldCheck, title: "100% Genuine", text: "Authentic products", to: "/our-promise" },
  { icon: Award, title: "Brand Warranty", text: "Manufacturer backed", to: "/warranty-info" },
  { icon: CreditCard, title: "Secure Payment", text: "Multiple options", to: "/help-support" },
  { icon: Headphones, title: "Dedicated Support", text: "We're here to help", to: "/contact" },
];

export function TrustBadges() {
  return (
    <section className="container pt-3 md:pt-4">
      <div className="rounded-2xl border border-border bg-card">
        <ul className="flex overflow-x-auto scrollbar-hide divide-x divide-border lg:grid lg:grid-cols-5">
          {BADGES.map(({ icon: Icon, title, text, to }) => (
            <li key={title} className="shrink-0 min-w-[180px] lg:min-w-0">
              <Link
                to={to}
                className="group flex items-center gap-3 px-4 py-3.5 md:px-5 md:py-4 h-full hover:bg-secondary/60 transition-colors first:rounded-l-2xl"
              >
                <span className="flex w-10 h-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-primary transition-colors group-hover:bg-accent">
                  <Icon className="w-5 h-5" strokeWidth={1.8} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground leading-tight">{title}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">{text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
