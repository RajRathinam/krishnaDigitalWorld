import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared heading row for home sections: eyebrow, title, optional subtitle,
 * an optional "view all" link and optional prev/next scroll buttons.
 */
export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
  onPrev,
  onNext,
  tone = "light",
  className,
}) {
  const dark = tone === "dark";

  return (
    <div className={cn("flex items-end justify-between gap-4 mb-5 md:mb-7", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <p
            className={cn(
              "flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] mb-1.5",
              dark ? "text-accent" : "text-amber-600"
            )}
          >
            <span className="inline-block w-5 h-px bg-current" aria-hidden="true" />
            {eyebrow}
          </p>
        )}
        <h2
          className={cn(
            "font-heading text-2xl md:text-[2rem] font-bold tracking-tight leading-tight",
            dark ? "text-white" : "text-foreground"
          )}
        >
          {title}
        </h2>
        {subtitle && (
          <p className={cn("mt-1 text-sm", dark ? "text-white/60" : "text-muted-foreground")}>
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {action && (
          <Link
            to={action.to}
            className={cn(
              "group inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap transition-colors",
              dark ? "text-white/80 hover:text-accent" : "text-foreground/70 hover:text-foreground"
            )}
          >
            {action.label}
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
        {onPrev && onNext && (
          <div className="hidden md:flex items-center gap-1.5 ml-3">
            <ScrollButton onClick={onPrev} label="Scroll left" dark={dark}>
              <ChevronLeft className="w-4 h-4" />
            </ScrollButton>
            <ScrollButton onClick={onNext} label="Scroll right" dark={dark}>
              <ChevronRight className="w-4 h-4" />
            </ScrollButton>
          </div>
        )}
      </div>
    </div>
  );
}

function ScrollButton({ onClick, label, dark, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "w-9 h-9 rounded-full flex items-center justify-center border transition-colors",
        dark
          ? "border-white/20 text-white hover:bg-white hover:text-primary"
          : "border-border bg-card text-foreground hover:bg-primary hover:text-primary-foreground hover:border-primary"
      )}
    >
      {children}
    </button>
  );
}
