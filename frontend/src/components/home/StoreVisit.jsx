/**
 * StoreVisit — closing section: the showroom (address, directions, call)
 * and a help card (WhatsApp, call, app). Every line comes from shop info;
 * anything the admin has not filled in is simply left out.
 */

import { MapPin, Phone, MessageCircle, Navigation, Smartphone, ArrowRight } from "lucide-react";
import { useShopInfo } from "@/contexts/ShopInfoContext";

const toIntl = (phone) => {
  const digits = String(phone || "").replace(/[^\d+]/g, "");
  if (!digits) return "";
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("0")) return `+91${digits.slice(1)}`;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
};

export function StoreVisit() {
  const { shopInfo } = useShopInfo();
  if (!shopInfo) return null;

  const name = shopInfo.shopName || "Our store";
  const phone = shopInfo.phone || shopInfo.supportPhone;
  const whatsapp = shopInfo.whatsappNumber || shopInfo.phone;
  const cityLine = [shopInfo.city, shopInfo.state, shopInfo.pincode].filter(Boolean).join(", ");
  const address = shopInfo.address;
  const mapsUrl = address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
    : null;

  if (!address && !phone && !whatsapp) return null;

  return (
    <section className="container py-8 md:py-12">
      <div className="grid gap-3 md:gap-4 lg:grid-cols-5">
        {/* Showroom */}
        <div className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/15 via-accent/5 to-transparent p-6 md:p-10 lg:col-span-3">
          <MapPin
            className="pointer-events-none absolute -right-6 -bottom-8 w-48 h-48 text-accent/15"
            strokeWidth={1}
            aria-hidden="true"
          />
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600">
            <span className="inline-block w-5 h-px bg-current" aria-hidden="true" />
            Visit our showroom
          </p>
          <h2 className="mt-2 font-heading text-2xl md:text-4xl font-bold leading-tight max-w-lg">
            See it, touch it, take it home — at {name}.
          </h2>
          {address && (
            <p className="relative mt-4 max-w-md text-sm md:text-base text-foreground/70">
              {address}
              {cityLine && !(shopInfo.pincode && address.includes(shopInfo.pincode)) && <>, {cityLine}</>}
            </p>
          )}
          <div className="relative mt-6 flex flex-wrap gap-2">
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Navigation className="w-4 h-4" /> Get directions
              </a>
            )}
            {phone && (
              <a
                href={`tel:${toIntl(phone)}`}
                className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary"
              >
                <Phone className="w-4 h-4" /> {phone}
              </a>
            )}
          </div>
        </div>

        {/* Help */}
        <div className="relative overflow-hidden rounded-3xl bg-primary p-6 md:p-10 text-primary-foreground lg:col-span-2 flex flex-col">
          <div className="pointer-events-none absolute -right-16 -top-16 w-56 h-56 rounded-full bg-accent/20 blur-3xl" aria-hidden="true" />
          <h2 className="relative font-heading text-2xl md:text-3xl font-bold leading-tight">
            Need help choosing?
          </h2>
          <p className="relative mt-2 text-sm text-white/60">
            Tell us what you need and our team will suggest the right product for your home and budget.
          </p>

          <div className="relative mt-6 flex flex-col gap-2">
            {whatsapp && (
              <a
                href={`https://wa.me/${toIntl(whatsapp).replace("+", "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10 transition-colors hover:bg-white/10"
              >
                <span className="flex w-10 h-10 items-center justify-center rounded-full bg-[#25D366] text-white">
                  <MessageCircle className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold">Chat on WhatsApp</span>
                  <span className="block text-xs text-white/50">{whatsapp}</span>
                </span>
                <ArrowRight className="w-4 h-4 text-white/50 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
              </a>
            )}
            {shopInfo.playStoreUrl && (
              <a
                href={shopInfo.playStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center gap-3 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10 transition-colors hover:bg-white/10"
              >
                <span className="flex w-10 h-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <Smartphone className="w-5 h-5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold">Get our Android app</span>
                  <span className="block text-xs text-white/50">Shop and track orders on the go</span>
                </span>
                <ArrowRight className="w-4 h-4 text-white/50 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
