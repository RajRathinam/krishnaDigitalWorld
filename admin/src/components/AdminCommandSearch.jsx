import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Search, CornerDownLeft } from "lucide-react";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { MAIN_MENU, MANAGEMENT_MENU } from "@/config/adminMenu";
import { cn } from "@/lib/utils";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");

// True while the user is typing somewhere, so the "/" shortcut does not steal the key
const isTypingTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
};

const isCurrent = (pathname, path) => pathname === path || (path !== "/" && pathname.startsWith(path));

/**
 * Header search: a search box that opens a popup listing every admin page.
 * Type to filter (title, description, keywords), click or Enter to open the page.
 * Shortcuts: Ctrl+K / Cmd+K anywhere, "/" when not typing in a field.
 */
export function AdminCommandSearch() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(document.activeElement)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const openPage = (path) => {
    setOpen(false);
    navigate(path);
  };

  const renderItems = (items) => items.map((item) => {
    const current = isCurrent(location.pathname, item.path);
    return (
      <CommandItem
        key={item.id}
        value={`${item.title} ${item.id}`}
        keywords={[item.description, ...(item.keywords || [])].filter(Boolean)}
        onSelect={() => openPage(item.path)}
        className="gap-3 cursor-pointer"
      >
        <div className={cn(
          "h-8 w-8 shrink-0 rounded-md flex items-center justify-center",
          current ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
        )}>
          <item.icon className="!h-4 !w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-medium truncate">{item.title}</p>
          {item.description && <p className="text-xs text-muted-foreground truncate">{item.description}</p>}
        </div>
        {current && <span className="text-[10px] font-semibold uppercase tracking-wide text-primary">Current</span>}
      </CommandItem>
    );
  });

  return (
    <>
      {/* Trigger: full search box from sm up, icon button on phones */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search pages"
        className={cn(
          "group flex items-center gap-2 rounded-lg border border-input bg-background text-sm text-muted-foreground",
          "h-9 w-9 justify-center sm:w-64 lg:w-80 sm:justify-start sm:px-3",
          "hover:border-primary/40 hover:bg-accent/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        )}
      >
        <Search className="h-4 w-4 shrink-0 group-hover:text-primary" />
        <span className="hidden sm:inline flex-1 text-left truncate">Search pages...</span>
        <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
          {isMac ? "⌘" : "Ctrl"} K
        </kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search pages... (orders, products, gifts)" />
        <CommandList className="max-h-[60vh]">
          <CommandEmpty>No page found.</CommandEmpty>
          <CommandGroup heading="Main">{renderItems(MAIN_MENU)}</CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Management">{renderItems(MANAGEMENT_MENU)}</CommandGroup>
        </CommandList>
        <div className="flex items-center justify-between border-t px-3 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <kbd className="rounded border bg-muted px-1 font-mono">↑</kbd>
            <kbd className="rounded border bg-muted px-1 font-mono">↓</kbd> to move
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded border bg-muted px-1 font-mono inline-flex items-center"><CornerDownLeft className="h-3 w-3" /></kbd> to open
          </span>
          <span><kbd className="rounded border bg-muted px-1 font-mono">Esc</kbd> to close</span>
        </div>
      </CommandDialog>
    </>
  );
}

export default AdminCommandSearch;
