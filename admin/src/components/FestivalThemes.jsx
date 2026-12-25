import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PartyPopper, CalendarDays, Loader2, RefreshCw, Upload, Trash2, RotateCcw, Save, AlertTriangle, Info, Smartphone, Link2, Palette, Type, MonitorSmartphone, ChevronRight, X, Volume2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Menu, QrCode, ShoppingCart, ShoppingBag, Search, User, Signal, Wifi, BatteryFull, ChevronLeft, SlidersHorizontal, ChevronDown, Percent, Home as HomeIcon } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { getImageUrl } from "@/lib/utils";

// Festival themes of the mobile app. Backend: /api/admin/festival-themes (controllers/festivalThemeController.js)

const STATUS = {
  live: { label: "Live in the app now", cls: "bg-green-600 text-white hover:bg-green-600" },
  waiting: { label: "On, but another festival is showing", cls: "bg-amber-100 text-amber-800 hover:bg-amber-100" },
  scheduled: { label: "Scheduled", cls: "bg-blue-100 text-blue-800 hover:bg-blue-100" },
  ended: { label: "Ended", cls: "bg-gray-200 text-gray-700 hover:bg-gray-200" },
  off: { label: "Off", cls: "bg-gray-100 text-gray-500 hover:bg-gray-100" },
};

const LINK_PRESETS = [
  { value: "/deals", label: "Deals" },
  { value: "/shop", label: "Shop" },
  { value: "/new-arrivals", label: "New arrivals" },
  { value: "/best-sellers", label: "Best sellers" },
  { value: "/account/coupons", label: "My coupons" },
  { value: "custom", label: "Custom (product page or https link)" },
];

const SCREEN_LABELS = {
  home: { label: "Home", hint: "Big festival banner at the top" },
  shop: { label: "Shop", hint: "Garland + offer ribbon above the products" },
  cart: { label: "Cart", hint: "Festival ticket card (and empty-cart greeting)" },
  account: { label: "Account", hint: "Greeting card with the customer's name" },
  intro: { label: "Welcome pop-up", hint: "Once per festival, when the app opens" },
};

const COLOR_LABELS = { primary: "Main colour", secondary: "Second colour (gradient)", accent: "Highlight (offer badge, borders)", background: "Light background", text: "Dark text" };

const errorMessage = (error, fallback) => error?.response?.data?.message || fallback;
const fmtDate = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : null);
const dateRange = (t) => (!t.startDate && !t.endDate ? "No dates: shows while switched on" : `${fmtDate(t.startDate) || "Now"} → ${fmtDate(t.endDate) || "until switched off"}`);

const luminance = (hex) => {
  const n = parseInt(String(hex || "#000000").replace("#", ""), 16);
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const readableOn = (hex, dark = "#1A1A1A") => (luminance(hex) > 0.45 ? dark : "#FFFFFF");
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
// same rule as the app (mobile-app/components/festival/festivalUtils.ts readableColor)
const readableColor = (bg, candidates, min = 3) => candidates.find((c) => contrast(c, bg) >= min) || (luminance(bg) > 0.45 ? "#1A1A1A" : "#FFFFFF");
const isHex = (v) => /^#[0-9A-Fa-f]{6}$/.test(v || "");
/** mixes the colour toward black (0..1), same as the app's shade() */
const shade = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16);
  const k = 1 - Math.min(1, Math.max(0, amount));
  const ch = (v) => Math.round(v * k).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
const alphaHex = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
/** home card outline, same as cardPath() in the app's FestivalHomeHero.tsx */
const heroPath = (w, h, tabW, t = 22, r = 22) => {
  const cx = w / 2, l = cx - tabW / 2, rr = cx + tabW / 2;
  return `M ${r} ${t} L ${l - 18} ${t} C ${l - 2} ${t} ${l} 0 ${l + 16} 0 L ${rr - 16} 0 C ${rr} 0 ${rr + 2} ${t} ${rr + 18} ${t} L ${w - r} ${t} Q ${w} ${t} ${w} ${t + r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${t + r} Q 0 ${t} ${r} ${t} Z`;
};
const heroRays = (cx, cy, len, count = 16) => Array.from({ length: count }, (_, i) => {
  const a = (i * Math.PI * 2) / count, b = a + ((Math.PI * 2) / count) * 0.42;
  return `${cx},${cy} ${cx + Math.cos(a) * len},${cy + Math.sin(a) * len} ${cx + Math.cos(b) * len},${cy + Math.sin(b) * len}`;
});
/** the home card's right-side animation: account, else shop, when it differs from the home one; else the home one mirrored */
const heroRightSlot = (form) => {
  const same = (s) => (form.animations[s] || "none") === (form.animations.home || "none") && (form.customLottie[s] || null) === (form.customLottie.home || null);
  const has = (s) => form.customLottie[s] || (form.animations[s] && form.animations[s] !== "none");
  return ["account", "shop"].find((s) => has(s) && !same(s)) || null;
};

const toForm = (t) => ({
  isEnabled: Boolean(t.isEnabled),
  startDate: t.startDate || "",
  endDate: t.endDate || "",
  priority: String(t.priority ?? 0),
  name: t.name || "",
  tamilName: t.tamilName || "",
  greeting: t.greeting || "",
  headline: t.headline || "",
  subtitle: t.subtitle || "",
  offerText: t.offerText || "",
  ctaText: t.ctaText || "",
  ctaLink: t.ctaLink || "/deals",
  cartMessage: t.cartMessage || "",
  cartGoalAmount: t.cartGoalAmount ? String(t.cartGoalAmount) : "",
  screens: { ...t.screens },
  colors: { ...t.colors },
  animations: { ...t.animations },
  customLottie: { ...(t.customLottie || {}) },
  giftSound: t.giftSound || null,
});

const toPayload = (f) => ({
  isEnabled: f.isEnabled,
  startDate: f.startDate || null,
  endDate: f.endDate || null,
  priority: Number(f.priority || 0),
  name: f.name,
  tamilName: f.tamilName,
  greeting: f.greeting,
  headline: f.headline,
  subtitle: f.subtitle,
  offerText: f.offerText,
  ctaText: f.ctaText,
  ctaLink: f.ctaLink,
  cartMessage: f.cartMessage,
  cartGoalAmount: f.cartGoalAmount === "" ? null : f.cartGoalAmount,
  screens: f.screens,
  colors: f.colors,
  animations: f.animations,
  customLottie: f.customLottie,
  giftSound: f.giftSound,
});

// ─────────────────────────────── page ───────────────────────────────

export const FestivalThemes = () => {
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.get("/admin/festival-themes");
      setData(res.data.data);
    } catch (error) {
      setLoadError(errorMessage(error, "Could not load festival themes."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const active = useMemo(() => data?.themes.find((t) => t.id === data.activeId) || null, [data]);
  const shown = useMemo(() => {
    const list = data?.themes || [];
    if (filter === "on") return list.filter((t) => t.isEnabled);
    if (filter === "off") return list.filter((t) => !t.isEnabled);
    return list;
  }, [data, filter]);

  const quickToggle = async (theme, value) => {
    setBusyId(theme.id);
    try {
      const res = await api.put(`/admin/festival-themes/${theme.id}`, { isEnabled: value });
      setData(res.data.data);
      const t = res.data.theme;
      let description = `${theme.name} is switched off in the app.`;
      if (value) {
        if (t?.status === "live") description = t.endDate ? `${theme.name} is now live in the app until ${fmtDate(t.endDate)}.` : `${theme.name} is now live in the app. It has no end date, so remember to switch it off after the festival.`;
        else if (t?.status === "scheduled") description = `${theme.name} will start on ${fmtDate(t.startDate)}.`;
        else if (t?.status === "ended") description = `${theme.name} is on, but its end date has passed. Change the dates to show it.`;
        else if (t?.status === "waiting") description = `${theme.name} is on, but another festival with a higher priority is showing.`;
      }
      toast({ title: value ? "Festival switched on" : "Festival switched off", description });
    } catch (error) {
      toast({ title: "Could not change the switch", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) {
    return <div className="flex items-center justify-center py-24 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin mr-2" /> Loading festival themes...</div>;
  }

  if (loadError && !data) {
    return (
      <Card className="border-amber-300 bg-amber-50">
        <CardContent className="p-6 flex items-start gap-3 text-amber-900">
          <AlertTriangle className="h-5 w-5 mt-0.5 shrink-0" />
          <div className="space-y-3">
            <p>{loadError}</p>
            <Button variant="outline" size="sm" onClick={load}><RefreshCw className="h-4 w-4 mr-2" /> Try again</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* What the app shows today */}
      <Card className="overflow-hidden">
        <div className="flex flex-col md:flex-row">
          <div className="md:w-72 p-5 text-white flex flex-col justify-center" style={{ background: active ? `linear-gradient(135deg, ${active.colors.primary}, ${active.colors.secondary})` : "linear-gradient(135deg, #475569, #94a3b8)" }}>
            <div className="text-xs uppercase tracking-widest opacity-80">In the app today</div>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-2xl font-black mt-1" style={{ color: active ? readableOn(active.colors.primary) : "#fff" }}>{active ? active.name : "No festival theme"}</div>
                {active?.tamilName && <div className="text-sm mt-1" style={{ color: readableOn(active.colors.primary) }}>{active.tamilName}</div>}
              </div>
              {active && <div className="flex h-24 w-24 shrink-0 items-center justify-center drop-shadow"><FestivalBadge key={active.id} theme={active} size={96} emojiClass="text-5xl" /></div>}
            </div>
          </div>
          <CardContent className="flex-1 p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays className="h-4 w-4" /> Today is {fmtDate(data.today)} ({data.timezone})
            </div>
            {active ? (
              <>
                <p className="text-sm">{dateRange(active)} · priority {active.priority}</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(SCREEN_LABELS).map(([k, v]) => (
                    <Badge key={k} variant="outline" className={active.screens[k] ? "border-green-300 text-green-800" : "text-muted-foreground line-through"}>{v.label}</Badge>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => setEditing(active)}>Edit</Button>
                  <Button size="sm" variant="outline" disabled={busyId === active.id} onClick={() => quickToggle(active, false)}>Switch off</Button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Switch a festival on below. With no dates it shows right away until you switch it off; with dates it starts and stops by itself (shop time zone).
                The app checks for changes every time it is opened and every 30 minutes.
              </p>
            )}
          </CardContent>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[["all", "All festivals"], ["on", "Switched on"], ["off", "Off"]].map(([k, label]) => (
            <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>
              {label}{k === "on" ? ` (${data.themes.filter((t) => t.isEnabled).length})` : ""}
            </Button>
          ))}
        </div>
        <Button size="sm" variant="ghost" onClick={load} disabled={loading}><RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {shown.map((t) => {
          const fg = readableOn(t.colors.primary);
          const st = STATUS[t.status] || STATUS.off;
          return (
            <Card key={t.id} className={`overflow-hidden transition-shadow hover:shadow-md ${t.status === "live" ? "ring-2 ring-green-500" : ""}`}>
              <div className="relative min-h-24 p-3 pb-7" style={{ background: `linear-gradient(135deg, ${t.colors.primary}, ${t.colors.secondary})` }}>
                <div className="absolute right-1.5 top-1.5 flex h-[84px] w-[84px] items-center justify-center drop-shadow"><FestivalBadge theme={t} size={84} emojiClass="text-4xl" /></div>
                <div className="font-bold text-lg leading-tight pr-24" style={{ color: fg }}>{t.tamilName || t.name}</div>
                <div className="text-xs mt-1 opacity-90" style={{ color: fg }}>{t.month}</div>
                <div className="absolute bottom-2 left-3 flex gap-1">
                  {["primary", "secondary", "accent", "background"].map((k) => <span key={k} className="h-3 w-3 rounded-full border border-white/70" style={{ background: t.colors[k] }} />)}
                </div>
              </div>
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold truncate">{t.name}</div>
                  <Switch checked={t.isEnabled} disabled={busyId === t.id} onCheckedChange={(v) => quickToggle(t, v)} aria-label={`Switch ${t.name} on or off`} />
                </div>
                <Badge className={st.cls}>{st.label}</Badge>
                <div className="text-xs text-muted-foreground flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5 shrink-0" /> {dateRange(t)}</div>
                <Button size="sm" variant="outline" className="w-full" onClick={() => setEditing(t)}>Edit design &amp; dates</Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {editing && (
        <FestivalEditor
          theme={editing}
          meta={data}
          onClose={() => setEditing(null)}
          onSaved={(payload) => { setData(payload); setEditing(null); }}
        />
      )}
    </div>
  );
};

// ─────────────────────────────── editor ───────────────────────────────

function FestivalEditor({ theme, meta, onClose, onSaved }) {
  const { toast } = useToast();
  const [form, setForm] = useState(() => toForm(theme));
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState(null);
  const [previewScreen, setPreviewScreen] = useState("home");
  const uploadedRef = useRef(new Set()); // uploaded in this dialog and not saved yet
  const fileInputs = useRef({});
  const soundInput = useRef(null);
  const [uploadingSound, setUploadingSound] = useState(false);
  const L = meta.limits || {};

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setIn = (group, k, v) => setForm((f) => ({ ...f, [group]: { ...f[group], [k]: v } }));
  const linkPreset = LINK_PRESETS.some((p) => p.value === form.ctaLink) ? form.ctaLink : "custom";

  const discardUnsavedUploads = (keep = new Set()) => {
    for (const url of uploadedRef.current) {
      if (!keep.has(url)) api.delete("/admin/festival-themes/lottie", { data: { url } }).catch(() => {});
    }
    uploadedRef.current = new Set();
  };

  const close = () => { discardUnsavedUploads(); onClose(); };

  const save = async () => {
    if (form.startDate && form.endDate && form.endDate < form.startDate) {
      toast({ title: "Check the dates", description: "The end date is before the start date.", variant: "destructive" });
      return;
    }
    for (const [k, v] of Object.entries(form.colors)) {
      if (!isHex(v)) { toast({ title: "Check the colours", description: `${COLOR_LABELS[k] || k} must look like #FF9900.`, variant: "destructive" }); return; }
    }
    setSaving(true);
    try {
      const res = await api.put(`/admin/festival-themes/${theme.id}`, toPayload(form));
      discardUnsavedUploads(new Set([...Object.values(form.customLottie || {}), form.giftSound]));
      toast({ title: "Saved", description: res.data.theme?.status === "live" ? `${form.name} is live in the app (phones pick it up within a few minutes or when the app is reopened).` : `${form.name}: ${STATUS[res.data.theme?.status]?.label || "saved"}.` });
      onSaved(res.data.data);
    } catch (error) {
      toast({ title: "Could not save", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!window.confirm(`Put the texts, colours, animations and gift sound of ${theme.name} back to the defaults? The switch and dates stay as they are.`)) return;
    setResetting(true);
    try {
      const res = await api.post(`/admin/festival-themes/${theme.id}/reset`);
      discardUnsavedUploads();
      toast({ title: "Reset to default", description: `${theme.name} uses the default design again.` });
      onSaved(res.data.data);
    } catch (error) {
      toast({ title: "Could not reset", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setResetting(false);
    }
  };

  const uploadLottie = async (slot, file) => {
    if (!file) return;
    if (!/\.json$/i.test(file.name)) { toast({ title: "Choose a .json file", description: "Lottie animations are .json files (LottieFiles: download as \"Lottie JSON\").", variant: "destructive" }); return; }
    if (file.size > (L.lottieMaxBytes || 1048576)) { toast({ title: "File too large", description: "A Lottie animation can be at most 1 MB.", variant: "destructive" }); return; }
    setUploadingSlot(slot);
    try {
      let parsed;
      try { parsed = JSON.parse(await file.text()); } catch { throw new Error("This file is not valid JSON."); }
      const res = await api.post("/admin/festival-themes/lottie", { fileName: file.name, data: parsed });
      const url = res.data.data.url;
      const previous = form.customLottie[slot];
      if (previous && uploadedRef.current.has(previous)) { api.delete("/admin/festival-themes/lottie", { data: { url: previous } }).catch(() => {}); uploadedRef.current.delete(previous); }
      uploadedRef.current.add(url);
      setIn("customLottie", slot, url);
      toast({ title: "Animation uploaded", description: `${file.name} · ${res.data.data.seconds}s · ${res.data.data.width}×${res.data.data.height}. Save to use it in the app.` });
    } catch (error) {
      toast({ title: "Could not upload", description: error?.response?.data?.message || error.message || "Please try again.", variant: "destructive" });
    } finally {
      setUploadingSlot(null);
      if (fileInputs.current[slot]) fileInputs.current[slot].value = "";
    }
  };

  const removeCustom = (slot) => {
    const url = form.customLottie[slot];
    if (url && uploadedRef.current.has(url)) { api.delete("/admin/festival-themes/lottie", { data: { url } }).catch(() => {}); uploadedRef.current.delete(url); }
    setForm((f) => { const c = { ...f.customLottie }; delete c[slot]; return { ...f, customLottie: c }; });
  };

  const dropSound = () => {
    const url = form.giftSound;
    if (url && uploadedRef.current.has(url)) { api.delete("/admin/festival-themes/lottie", { data: { url } }).catch(() => {}); uploadedRef.current.delete(url); }
  };

  const uploadSound = async (file) => {
    if (!file) return;
    const max = L.soundMaxBytes || 3 * 1024 * 1024;
    if (file.size > max) { toast({ title: "File too large", description: `The sound can be at most ${Math.round(max / 1024 / 1024)} MB.`, variant: "destructive" }); return; }
    setUploadingSound(true);
    try {
      const body = new FormData();
      body.append("sound", file);
      const res = await api.post("/admin/festival-themes/sound", body, { headers: { "Content-Type": "multipart/form-data" } });
      const url = res.data.data.url;
      if (url !== form.giftSound) {
        dropSound();
        if (url !== theme.giftSound) uploadedRef.current.add(url);
        set("giftSound", url);
      }
      toast({ title: "Sound uploaded", description: `${file.name}. Save to use it in the app.` });
    } catch (error) {
      toast({ title: "Could not upload", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setUploadingSound(false);
      if (soundInput.current) soundInput.current.value = "";
    }
  };

  const counter = (k) => <span className="text-xs text-muted-foreground">{(form[k] || "").length}/{L[k]}</span>;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="max-w-6xl w-[96vw] max-h-[94vh] overflow-y-auto p-0">
        <DialogHeader className="p-5 pb-0">
          <DialogTitle className="flex items-center gap-2"><PartyPopper className="h-5 w-5" /> {theme.emoji} {theme.name}{theme.tamilName ? ` · ${theme.tamilName}` : ""}</DialogTitle>
          <DialogDescription>Change when it shows and how it looks in the mobile app. Nothing changes in the app until you save.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 p-5 lg:grid-cols-[1fr_320px]">
          <Tabs defaultValue="schedule" className="min-w-0">
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="schedule" className="gap-1.5"><CalendarDays className="h-4 w-4" /> Schedule</TabsTrigger>
              <TabsTrigger value="texts" className="gap-1.5"><Type className="h-4 w-4" /> Texts</TabsTrigger>
              <TabsTrigger value="look" className="gap-1.5"><Palette className="h-4 w-4" /> Colours &amp; animations</TabsTrigger>
              <TabsTrigger value="sound" className="gap-1.5"><Volume2 className="h-4 w-4" /> Sound</TabsTrigger>
              <TabsTrigger value="screens" className="gap-1.5"><MonitorSmartphone className="h-4 w-4" /> Screens</TabsTrigger>
            </TabsList>

            {/* Schedule */}
            <TabsContent value="schedule" className="space-y-5 pt-2">
              <div className="flex items-center justify-between rounded-lg border p-4">
                <div>
                  <Label className="text-base">Show this festival in the app</Label>
                  <p className="text-xs text-muted-foreground">When switched off, the dates below are kept but nothing shows.</p>
                </div>
                <Switch checked={form.isEnabled} onCheckedChange={(v) => set("isEnabled", v)} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ft-start">Start date</Label>
                  <Input id="ft-start" type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} />
                  <p className="text-xs text-muted-foreground">Empty = starts as soon as it is switched on.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ft-end">End date (last day shown)</Label>
                  <Input id="ft-end" type="date" value={form.endDate} min={form.startDate || undefined} onChange={(e) => set("endDate", e.target.value)} />
                  <p className="text-xs text-muted-foreground">Empty = shows until you switch it off.</p>
                </div>
              </div>
              <div className="space-y-1.5 max-w-xs">
                <Label htmlFor="ft-priority">Priority</Label>
                <Input id="ft-priority" type="number" min={-100} max={100} step={1} value={form.priority} onChange={(e) => set("priority", e.target.value)} />
                <p className="text-xs text-muted-foreground">When two festivals are on for the same day, the higher number shows (same number: the one that started last).</p>
              </div>
              <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                <Info className="h-4 w-4 mt-0.5 shrink-0" />
                <span>Dates follow the shop time zone ({meta.timezone}). Today is {fmtDate(meta.today)}. Phones pick up a change when the app is opened again, or within 30 minutes.</span>
              </div>
            </TabsContent>

            {/* Texts */}
            <TabsContent value="texts" className="space-y-4 pt-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between"><Label htmlFor="ft-name">Festival name *</Label>{counter("name")}</div>
                  <Input id="ft-name" value={form.name} maxLength={L.name} onChange={(e) => set("name", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between"><Label htmlFor="ft-tname">Tamil name</Label>{counter("tamilName")}</div>
                  <Input id="ft-tname" value={form.tamilName} maxLength={L.tamilName} onChange={(e) => set("tamilName", e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between"><Label htmlFor="ft-greet">Greeting (shown in Tamil on every screen)</Label>{counter("greeting")}</div>
                <Input id="ft-greet" value={form.greeting} maxLength={L.greeting} onChange={(e) => set("greeting", e.target.value)} placeholder="இனிய பொங்கல் நல்வாழ்த்துக்கள்" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between"><Label htmlFor="ft-head">Headline</Label>{counter("headline")}</div>
                  <Input id="ft-head" value={form.headline} maxLength={L.headline} onChange={(e) => set("headline", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between"><Label htmlFor="ft-offer">Offer badge</Label>{counter("offerText")}</div>
                  <Input id="ft-offer" value={form.offerText} maxLength={L.offerText} onChange={(e) => set("offerText", e.target.value)} placeholder="Up to 40% OFF" />
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between"><Label htmlFor="ft-sub">Subtitle</Label>{counter("subtitle")}</div>
                <Input id="ft-sub" value={form.subtitle} maxLength={L.subtitle} onChange={(e) => set("subtitle", e.target.value)} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex justify-between"><Label htmlFor="ft-cta">Button text</Label>{counter("ctaText")}</div>
                  <Input id="ft-cta" value={form.ctaText} maxLength={L.ctaText} onChange={(e) => set("ctaText", e.target.value)} placeholder="Shop Now" />
                </div>
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1"><Link2 className="h-3.5 w-3.5" /> Button opens</Label>
                  <Select value={linkPreset} onValueChange={(v) => set("ctaLink", v === "custom" ? "" : v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{LINK_PRESETS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
                  </Select>
                  {linkPreset === "custom" && <Input value={form.ctaLink} onChange={(e) => set("ctaLink", e.target.value)} placeholder="/product/samsung-55-inch-tv  or  https://..." />}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between"><Label htmlFor="ft-cart">Cart message</Label>{counter("cartMessage")}</div>
                <Textarea id="ft-cart" rows={2} value={form.cartMessage} maxLength={L.cartMessage} onChange={(e) => set("cartMessage", e.target.value)} />
              </div>
              <div className="space-y-1.5 max-w-xs">
                <Label htmlFor="ft-goal">Cart goal amount (optional)</Label>
                <Input id="ft-goal" type="number" min={1} step="1" value={form.cartGoalAmount} onChange={(e) => set("cartGoalAmount", e.target.value)} placeholder="e.g. 10000" />
              </div>
              <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>
                  These texts are only shown to customers: they do not change any price. Make sure the offer badge and cart message match your real prices.
                  The cart goal only shows a progress bar (&quot;Add ₹X more&quot;). If you promise something for it, give it yourself (for example with a coupon).
                </span>
              </div>
            </TabsContent>

            {/* Colours & animations */}
            <TabsContent value="look" className="space-y-6 pt-2">
              <div>
                <h4 className="font-semibold mb-3">Colours</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  {Object.keys(COLOR_LABELS).map((k) => (
                    <div key={k} className="flex items-center gap-3 rounded-md border p-2">
                      <input type="color" aria-label={COLOR_LABELS[k]} value={isHex(form.colors[k]) ? form.colors[k] : "#000000"} onChange={(e) => setIn("colors", k, e.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent p-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium">{COLOR_LABELS[k]}</div>
                        <Input className={`h-8 mt-1 font-mono text-xs ${isHex(form.colors[k]) ? "" : "border-red-400"}`} value={form.colors[k] || ""} onChange={(e) => setIn("colors", k, e.target.value)} maxLength={7} />
                      </div>
                    </div>
                  ))}
                </div>
                {luminance(form.colors.primary) > 0.45 && (
                  <p className="mt-2 text-xs text-amber-700">The main colour is light, so the app uses dark text on it.</p>
                )}
              </div>

              <div>
                <h4 className="font-semibold mb-1">Animations</h4>
                <p className="text-xs text-muted-foreground mb-3">
                  Pick one of the built-in animations for each place, or upload your own Lottie animation (.json, at most 1 MB, images embedded) from LottieFiles or After Effects.
                  An uploaded animation replaces the built-in one; if a phone cannot load it, the built-in one is shown.
                </p>
                <div className="space-y-3">
                  {meta.slots.map((slot) => {
                    const custom = form.customLottie[slot.key];
                    return (
                      <div key={slot.key} className="rounded-md border p-3 space-y-2">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <div className="sm:w-48 text-sm font-medium">{slot.label}</div>
                          <Select value={form.animations[slot.key] || "none"} onValueChange={(v) => setIn("animations", slot.key, v)}>
                            <SelectTrigger className="sm:flex-1"><SelectValue /></SelectTrigger>
                            <SelectContent className="max-h-72">
                              {meta.animations.map((a) => <SelectItem key={a.key} value={a.key}>{a.emoji} {a.label}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <input ref={(el) => { fileInputs.current[slot.key] = el; }} type="file" accept=".json,application/json" className="hidden" onChange={(e) => uploadLottie(slot.key, e.target.files?.[0])} />
                          <Button type="button" variant="outline" size="sm" disabled={uploadingSlot === slot.key} onClick={() => fileInputs.current[slot.key]?.click()}>
                            {uploadingSlot === slot.key ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />} {custom ? "Replace" : "Upload"}
                          </Button>
                        </div>
                        {custom && (
                          <div className="flex items-center gap-2 rounded bg-muted px-2 py-1 text-xs">
                            <span className="font-medium text-green-700">Custom animation:</span>
                            <span className="truncate flex-1 font-mono">{custom.split("/").pop()}</span>
                            <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeCustom(slot.key)} aria-label="Remove custom animation"><Trash2 className="h-3.5 w-3.5" /></Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </TabsContent>

            {/* Sound */}
            <TabsContent value="sound" className="space-y-4 pt-2">
              <div>
                <h4 className="font-semibold mb-1">Gift sound</h4>
                <p className="text-xs text-muted-foreground">
                  Plays (and repeats) on the &quot;You&apos;ve won a gift&quot; screen after a store QR scan, while this festival is live. MP3, M4A or WAV, at most 3 MB.
                  Without a sound here, the app plays its own cracker sound.
                </p>
              </div>
              <div className="rounded-md border p-3 space-y-3">
                {form.giftSound
                  ? <audio key={form.giftSound} controls src={getImageUrl(form.giftSound)} className="w-full" />
                  : <p className="text-sm text-muted-foreground">Cracker sound of the app (default)</p>}
                <input ref={soundInput} type="file" accept=".mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav" className="hidden" onChange={(e) => uploadSound(e.target.files?.[0])} />
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={uploadingSound} onClick={() => soundInput.current?.click()}>
                    {uploadingSound ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />} {form.giftSound ? "Replace" : "Upload sound"}
                  </Button>
                  {form.giftSound && <Button type="button" variant="ghost" size="sm" onClick={() => { dropSound(); set("giftSound", null); }}><Trash2 className="h-4 w-4 mr-1" /> Use the default</Button>}
                </div>
              </div>
            </TabsContent>

            {/* Screens */}
            <TabsContent value="screens" className="space-y-3 pt-2">
              <p className="text-sm text-muted-foreground">Each screen has its own festival design. Switch off the ones you do not want.</p>
              {Object.entries(SCREEN_LABELS).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between rounded-lg border p-3">
                  <button type="button" className="text-left" onClick={() => setPreviewScreen(k)}>
                    <div className="font-medium">{v.label}</div>
                    <div className="text-xs text-muted-foreground">{v.hint}</div>
                  </button>
                  <Switch checked={form.screens[k] !== false} onCheckedChange={(val) => setIn("screens", k, val)} aria-label={`Show on ${v.label}`} />
                </div>
              ))}
            </TabsContent>
          </Tabs>

          {/* Preview */}
          <div className="space-y-2 lg:sticky lg:top-4 lg:self-start">
            <div className="flex items-center gap-1.5 text-sm font-semibold"><Smartphone className="h-4 w-4" /> Preview</div>
            <div className="flex flex-wrap gap-1">
              {Object.entries(SCREEN_LABELS).map(([k, v]) => (
                <Button key={k} type="button" size="sm" variant={previewScreen === k ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setPreviewScreen(k)}>{v.label}</Button>
              ))}
            </div>
            <PhonePreview form={form} meta={meta} theme={theme} screen={previewScreen} />
            <p className="text-[11px] text-muted-foreground">Drawn at the app's real size. Uploaded animations play here; a bouncing emoji marks a built-in animation.</p>
          </div>
        </div>

        <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
          <Button type="button" variant="ghost" onClick={reset} disabled={resetting || saving}>
            {resetting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RotateCcw className="h-4 w-4 mr-2" />} Reset to default design
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={close} disabled={saving}>Cancel</Button>
            <Button type="button" onClick={save} disabled={saving || !form.name.trim()}>
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />} Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────── phone preview ───────────────────────────────

// Uploaded animations play for real in the preview. The player (lottie-web "light", MIT, public/vendor) is the same kind the
// phones use: no expressions. It is loaded only when a custom animation is shown, and every file is downloaded once.
let lottiePlayer = null;
const loadLottiePlayer = () => {
  if (!lottiePlayer) {
    lottiePlayer = new Promise((resolve, reject) => {
      if (window.lottie) { resolve(window.lottie); return; }
      const s = document.createElement("script");
      s.src = `${import.meta.env.BASE_URL || "/"}vendor/lottie_light.min.js`;
      s.async = true;
      s.onload = () => (window.lottie ? resolve(window.lottie) : reject(new Error("lottie missing")));
      s.onerror = () => reject(new Error("lottie player could not load"));
      document.head.appendChild(s);
    });
    lottiePlayer.catch(() => { lottiePlayer = null; }); // try again next time
  }
  return lottiePlayer;
};

const lottieFiles = new Map();
const loadLottieFile = (url) => {
  let p = lottieFiles.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => (j && Array.isArray(j.layers) ? j : Promise.reject(new Error("not a Lottie file"))));
    p.catch(() => lottieFiles.delete(url));
    lottieFiles.set(url, p);
  }
  return p;
};

const lottieUrl = (u) => {
  if (!u || typeof u !== "string") return null;
  if (u.startsWith("https://")) return u;
  if (u.startsWith("/uploads/festival/")) return `${import.meta.env.VITE_API_URL || "http://localhost:5000"}${u}`;
  return null;
};

/** the theme's uploaded animation to show on its card: home first, then the pop-up, account, shop, cart */
const cardLottie = (t) => ["home", "intro", "account", "shop", "cart"].map((k) => t.customLottie?.[k]).find(Boolean) || null;

/** card picture: the uploaded animation if the theme has one, else the festival emoji */
function FestivalBadge({ theme, size, emojiClass }) {
  const url = cardLottie(theme);
  const emoji = <span className={emojiClass}>{theme.emoji}</span>;
  if (!url) return emoji;
  return <CustomLottie key={url} url={url} size={size} fallback={emoji} />;
}

/** give it key={url}: a new url mounts a new player, so the failed flag starts fresh */
function CustomLottie({ url, size, fallback }) {
  const box = useRef(null);
  const [failed, setFailed] = useState(false);
  const src = lottieUrl(url);

  useEffect(() => {
    if (!src) return undefined;
    let anim = null;
    let seen = null;
    let alive = true;
    Promise.all([loadLottiePlayer(), loadLottieFile(src)])
      .then(([lottie, data]) => {
        if (!alive || !box.current) return;
        const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        // lottie-web changes the data it is given, so every player gets its own copy
        anim = lottie.loadAnimation({ container: box.current, renderer: "svg", loop: true, autoplay: !still, animationData: structuredClone(data), rendererSettings: { preserveAspectRatio: "xMidYMid meet" } });
        if (still) { anim.goToAndStop(Math.floor((data.op - data.ip) / 2), true); return; }
        // many cards on one page: only the ones on screen play
        if ("IntersectionObserver" in window) {
          seen = new IntersectionObserver(([e]) => (e.isIntersecting ? anim.play() : anim.pause()));
          seen.observe(box.current);
        }
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; seen?.disconnect(); anim?.destroy(); };
  }, [src]);

  if (failed || !src) return fallback;
  return <div ref={box} style={{ width: size, height: size }} />;
}

function AnimSpot({ meta, form, slot, size = 56, className = "" }) {
  const custom = form.customLottie[slot];
  const key = form.animations[slot] || "none";
  if (!custom && key === "none") return null;
  const a = meta.animations.find((x) => x.key === key);
  const emoji = <span className="animate-bounce" style={{ fontSize: size * 0.55, animationDuration: "2.4s" }}>{a?.emoji || "✨"}</span>;
  return (
    <div className={`flex items-center justify-center ${className}`} style={{ width: size, height: size }} title={custom ? "Custom animation" : a?.label}>
      {custom ? <CustomLottie key={custom} url={custom} size={size} fallback={emoji} /> : emoji}
    </div>
  );
}

// The phone is drawn at the app's real size (360 x 740 dp, the same px values as the app's styles) and scaled down to fit, so the
// layout, text sizes and spacing look like the app. Each screen shows its real neighbours (header, slider, cart items, tab bar).
const PHONE_W = 360;
const PHONE_H = 740;
const PHONE_SCALE = 0.78;
const PAGE_BG = "#FAF9F6";
const BRAND = "#FFC107";

/** shrinks the text (like the app's adjustsFontSizeToFit) until it fits in `lines` lines */
function FitText({ children, size, lineHeight, lines = 1, minScale = 0.7, className = "", style }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let s = size;
    const apply = () => { el.style.fontSize = `${s}px`; el.style.lineHeight = `${lineHeight * (s / size)}px`; };
    apply();
    const tooBig = () => (lines === 1 ? el.scrollWidth > el.clientWidth + 1 : el.scrollHeight > lines * lineHeight * (s / size) + 1);
    while (tooBig() && s > size * minScale) { s -= 0.5; apply(); }
  }, [children, size, lineHeight, lines, minScale]);
  return (
    <div ref={ref} className={`${lines === 1 ? "whitespace-nowrap" : ""} overflow-hidden ${className}`} style={{ ...style, maxHeight: lines * lineHeight }}>
      {children}
    </div>
  );
}

function StatusBar({ dark }) {
  const color = dark ? "#FFFFFF" : "#111827";
  return (
    <div className="relative flex h-7 items-center justify-between px-5 text-[12px] font-semibold" style={{ color, background: dark ? "transparent" : "#FFFFFF" }}>
      <span>9:41</span>
      <span className="absolute left-1/2 top-1.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-black" />
      <span className="flex items-center gap-1"><Signal className="h-3.5 w-3.5" /><Wifi className="h-3.5 w-3.5" /><BatteryFull className="h-4 w-4" /></span>
    </div>
  );
}

/** the app's Header.tsx */
function AppHeader() {
  return (
    <div className="flex items-center justify-between border-b border-gray-100 bg-white px-4 pb-3 pt-2 shadow-sm">
      <div className="flex items-center">
        <Menu className="h-6 w-6 text-gray-900" />
        <img src={`${import.meta.env.BASE_URL || "/"}SK_Logo.png`} alt="" className="ml-3 h-8 w-8 rounded-lg object-contain" />
        <div className="ml-2 leading-none">
          <div className="font-serif text-[18px] font-bold tracking-tight text-gray-900"><span style={{ color: BRAND }}>Sri</span> Krishna</div>
          <div className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gray-400">Digital World</div>
        </div>
      </div>
      <div className="flex items-center gap-4 pr-1">
        <QrCode className="h-[22px] w-[22px] text-gray-900" />
        <span className="relative">
          <ShoppingCart className="h-[22px] w-[22px] text-gray-900" />
          <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white text-[8px] font-bold text-white" style={{ background: BRAND }}>2</span>
        </span>
      </div>
    </div>
  );
}

/** the app's bottom tabs ((tabs)/_layout.tsx) */
function TabBar({ active }) {
  const tabs = [["home", "Home", HomeIcon], ["shop", "Shop", ShoppingBag], ["search", "Search", Search], ["account", "Account", User]];
  return (
    <div className="absolute inset-x-0 bottom-0 border-t border-gray-100 bg-white pb-2">
      <div className="flex h-[56px] items-center justify-around">
        {tabs.map(([k, label, Icon]) => (
          <div key={k} className="flex flex-col items-center gap-0.5 text-[10px] font-semibold" style={{ color: active === k ? BRAND : "#ADB5BD" }}>
            <Icon className="h-6 w-6" />{label}
          </div>
        ))}
      </div>
      <div className="mx-auto h-1 w-28 rounded-full bg-gray-300" />
    </div>
  );
}

const Skel = ({ className = "", style }) => <div className={`rounded-md bg-gray-200/80 ${className}`} style={style} />;

/** FestivalHomeHero.tsx */
function HeroCardMock({ form, meta, c }) {
  const ref = useRef(null);
  const [h, setH] = useState(200);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const w = PHONE_W - 24;
  const tabW = Math.min(196, w * 0.58);
  const top = shade(c.primary, 0.12);
  const mid = shade(c.primary, 0.3);
  const fg = readableOn(mid);
  const gold = readableColor(mid, [c.secondary, c.accent, "#FFD54F"], 3);
  const right = heroRightSlot(form);
  const d = heroPath(w, h, tabW);
  const ambient = form.animations.ambient !== "none" || form.customLottie.ambient;
  return (
    <div ref={ref} className="relative mx-3 my-2.5" style={{ minHeight: 200, paddingTop: 22, paddingBottom: 12 }}>
      <svg width={w} height={h} className="absolute inset-0">
        <defs>
          <linearGradient id="fhBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={top} /><stop offset="1" stopColor={shade(c.primary, 0.5)} /></linearGradient>
          <radialGradient id="fhGlow" cx={w / 2} cy={h * 0.42} r={w * 0.42} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={c.secondary} stopOpacity="0.45" /><stop offset="0.55" stopColor={c.secondary} stopOpacity="0.12" /><stop offset="1" stopColor={c.secondary} stopOpacity="0" />
          </radialGradient>
          <clipPath id="fhClip"><path d={d} /></clipPath>
        </defs>
        <path d={d} fill="url(#fhBg)" />
        <g clipPath="url(#fhClip)">
          {heroRays(w / 2, h * 0.42, Math.max(w, h)).map((p) => <polygon key={p} points={p} fill="#FFFFFF" opacity="0.05" />)}
          <rect width={w} height={h} fill="url(#fhGlow)" />
        </g>
        <path d={d} fill="none" stroke={alphaHex(c.secondary, 0.55)} strokeWidth="1.2" />
      </svg>
      {ambient && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden text-[13px]" style={{ top: 22, borderRadius: 22, color: fg }}>
          {[[8, 12], [86, 18], [20, 78], [70, 72], [48, 8], [92, 60]].map(([x, y]) => <span key={`${x}-${y}`} className="absolute animate-pulse opacity-70" style={{ left: `${x}%`, top: `${y}%` }}>✦</span>)}
        </div>
      )}
      <div className="absolute left-1/2 top-0 flex h-[26px] -translate-x-1/2 items-center justify-center px-2.5" style={{ width: tabW }}>
        <FitText size={11} lineHeight={14} minScale={0.75} className="font-black tracking-[0.4px]" style={{ color: readableOn(top) }}>Sri Krishna Digital World</FitText>
      </div>
      <div className="relative flex items-center px-1 pt-3">
        <AnimSpot meta={meta} form={form} slot="home" size={88} />
        <div className="min-w-0 flex-1 px-0.5 text-center">
          {form.greeting && <FitText size={12} lineHeight={16} className="mb-0.5 font-extrabold" style={{ color: fg }}>{form.greeting}</FitText>}
          <FitText size={25} lineHeight={29} lines={2} minScale={0.72} className="font-black tracking-[0.3px]" style={{ color: gold, textShadow: `0 0 12px ${alphaHex(c.secondary, 0.7)}` }}>{form.headline || form.name}</FitText>
          {form.subtitle && <div className="mt-1 line-clamp-2 text-[10.5px] leading-[14px] opacity-85" style={{ color: fg }}>{form.subtitle}</div>}
        </div>
        {right ? <AnimSpot meta={meta} form={form} slot={right} size={88} /> : <AnimSpot meta={meta} form={form} slot="home" size={88} className="-scale-x-100" />}
      </div>
      <div className="relative mx-auto mt-3 flex w-max max-w-[92%] items-center gap-1.5 rounded-full border py-1.5 pl-1.5 pr-3" style={{ background: "rgba(0,0,0,.28)", borderColor: alphaHex(c.secondary, 0.5) }}>
        {form.offerText && (<>
          <span className="flex h-5 w-5 items-center justify-center rounded-full" style={{ background: c.accent, color: readableOn(c.accent, c.text) }}><Percent className="h-3 w-3" strokeWidth={3} /></span>
          <span className="truncate text-[13px] font-black text-white">{form.offerText}</span>
          <span className="h-[3px] w-[3px] rounded-full bg-white/60" />
        </>)}
        <span className="flex items-center whitespace-nowrap text-[12px] font-extrabold" style={{ color: gold }}>{form.ctaText || "Shop Now"}<ChevronRight className="h-3.5 w-3.5" strokeWidth={3} /></span>
      </div>
    </div>
  );
}

function HomeScreenMock({ form, meta, c, hidden }) {
  return (
    <>
      <div className="px-3 py-2">
        <div className="relative h-[200px] overflow-hidden rounded-[18px] bg-gradient-to-br from-gray-200 to-gray-300">
          <div className="absolute left-4 top-6 space-y-2"><Skel className="h-4 w-32 bg-white/60" /><Skel className="h-6 w-44 bg-white/70" /><Skel className="h-7 w-24 rounded-full bg-white/80" /></div>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1"><span className="h-1.5 w-4 rounded-full bg-white" /><span className="h-1.5 w-1.5 rounded-full bg-white/60" /><span className="h-1.5 w-1.5 rounded-full bg-white/60" /></div>
          <span className="absolute right-3 top-3 rounded-full bg-black/20 px-2 py-0.5 text-[10px] font-bold text-white">Hero slider</span>
        </div>
      </div>
      <div className="flex gap-3 overflow-hidden px-4 py-2">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex shrink-0 flex-col items-center gap-1.5"><div className="h-14 w-14 rounded-full bg-gray-200" /><Skel className="h-2 w-12" /></div>)}
      </div>
      <div className={hidden ? "opacity-25 grayscale" : ""}><HeroCardMock form={form} meta={meta} c={c} /></div>
      <div className="bg-white px-5 py-3">
        <div className="text-[24px] font-black leading-tight text-[#1a1a1a]">Shop by <span style={{ color: BRAND }}>Category</span></div>
        <div className="mt-1 text-[13px] text-[#666]">Explore our wide range of collections</div>
        <div className="mt-3 flex gap-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 w-16 shrink-0 rounded-2xl bg-gray-100" />)}</div>
      </div>
    </>
  );
}

function ShopScreenMock({ form, meta, c, hidden }) {
  const fg = readableOn(c.primary);
  const garland = form.animations.garland !== "none" || form.customLottie.garland;
  const lights = form.animations.garland === "string_lights";
  return (
    <>
      <div className="flex items-center justify-between border-b border-gray-100 bg-white px-4 py-2.5">
        <span className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-[13px] font-semibold text-gray-600"><SlidersHorizontal className="h-4 w-4" />Filters</span>
        <span className="flex items-center gap-1 text-[13px] font-semibold text-gray-600">Newest<ChevronDown className="h-4 w-4" /></span>
      </div>
      <div className="p-3">
        <div className={`relative mb-3 ${hidden ? "opacity-25 grayscale" : ""}`} style={{ paddingTop: garland ? 19 : 0 }}>
          <div className="relative flex items-center overflow-hidden rounded-[18px] border-2 px-2.5 pb-2.5" style={{ background: c.primary, borderColor: c.accent, paddingTop: garland ? 30 : 10 }}>
            {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="absolute -bottom-5 -top-5 w-[18px] rotate-[20deg] bg-white/[.06]" style={{ left: 70 + i * 52 }} />)}
            <div className="relative flex h-[62px] w-[62px] shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-white" style={{ borderColor: c.accent }}>
              <AnimSpot meta={meta} form={form} slot="shop" size={58} />
            </div>
            <div className="relative mx-3 min-w-0 flex-1">
              <div className="truncate text-[11px] font-bold opacity-90" style={{ color: fg }}>{form.greeting || form.name}</div>
              <div className="truncate text-[20px] font-black" style={{ color: readableColor(c.primary, [c.accent, c.secondary]), textShadow: "0 1px 2px rgba(0,0,0,.25)" }}>{form.offerText || form.headline || form.name}</div>
              {form.offerText && form.headline && <div className="truncate text-[11px] opacity-85" style={{ color: fg }}>{form.headline}</div>}
            </div>
            <div className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full" style={{ background: c.accent }}><ChevronRight className="h-[18px] w-[18px]" strokeWidth={3} style={{ color: readableOn(c.accent, c.text) }} /></div>
          </div>
          {garland && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[58px] items-start justify-between overflow-hidden px-1 text-[17px] leading-none">
              {Array.from({ length: 11 }, (_, i) => <span key={i} style={{ marginTop: Math.sin((i / 10) * Math.PI) * 14 }}>{lights ? "💡" : i % 2 ? "🌼" : "🥭"}</span>)}
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="overflow-hidden rounded-2xl bg-white shadow-sm"><div className="h-[120px] bg-gray-100" /><div className="space-y-1.5 p-2.5"><Skel className="h-2.5 w-4/5" /><Skel className="h-2.5 w-1/2" /><Skel className="h-3.5 w-1/3" style={{ background: "#FFE08A" }} /></div></div>
          ))}
        </div>
      </div>
    </>
  );
}

function CartScreenMock({ form, meta, c, hidden }) {
  const goal = Number(form.cartGoalAmount) || 0;
  const notch = "absolute -left-[4.5px] h-[18px] w-[18px] rounded-full border-[1.5px]";
  return (
    <div className="p-4">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center"><span className="mr-3 rounded-full bg-white p-2 shadow-sm"><ChevronLeft className="h-5 w-5 text-gray-900" /></span><span className="font-serif text-[20px] font-bold text-gray-900">Shopping Cart</span></div>
        <span className="flex items-center gap-1.5 text-[12px] font-bold text-red-500"><Trash2 className="h-4 w-4" />Clear Cart</span>
      </div>
      <div className={`relative mb-4 flex min-h-[104px] overflow-hidden rounded-[18px] border-[1.5px] bg-white ${hidden ? "opacity-25 grayscale" : ""}`} style={{ borderColor: alphaHex(c.primary, 0.35) }}>
        <div className="flex w-[92px] shrink-0 items-center justify-center" style={{ background: c.background }}><AnimSpot meta={meta} form={form} slot="cart" size={86} /></div>
        <div className="relative flex w-[9px] shrink-0 justify-center">
          <span className={`${notch} -top-[9px]`} style={{ background: PAGE_BG, borderColor: alphaHex(c.primary, 0.35) }} />
          <span className="my-[9px] border-l-[1.5px] border-dashed" style={{ borderColor: alphaHex(c.primary, 0.45) }} />
          <span className={`${notch} -bottom-[9px]`} style={{ background: PAGE_BG, borderColor: alphaHex(c.primary, 0.35) }} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center py-3 pl-1.5 pr-3.5">
          <div className="truncate text-[12px] font-black" style={{ color: c.primary }}>{form.greeting || form.name}</div>
          <div className="mt-0.5 line-clamp-3 text-[13px] font-semibold leading-[18px] text-gray-800">{form.cartMessage || form.headline || form.name}</div>
          {goal > 0 && (
            <div className="mt-2">
              <div className="h-2 overflow-hidden rounded" style={{ background: alphaHex(c.primary, 0.12) }}><div className="h-full w-3/5 rounded" style={{ background: `linear-gradient(90deg, ${c.primary}, ${c.secondary})` }} /></div>
              <div className="mt-1 truncate text-[11px] font-bold text-gray-500">Add ₹{Math.round(goal * 0.4).toLocaleString("en-IN")} more to reach ₹{goal.toLocaleString("en-IN")}</div>
            </div>
          )}
        </div>
      </div>
      {[0, 1].map((i) => (
        <div key={i} className="mb-3 flex gap-3 rounded-2xl bg-white p-3 shadow-sm"><div className="h-20 w-20 rounded-xl bg-gray-100" /><div className="flex-1 space-y-2 pt-1"><Skel className="h-3 w-4/5" /><Skel className="h-3 w-1/2" /><div className="flex items-center justify-between pt-1"><Skel className="h-4 w-16" style={{ background: "#FFE08A" }} /><Skel className="h-7 w-20 rounded-full" /></div></div></div>
      ))}
    </div>
  );
}

function AccountScreenMock({ form, meta, c, hidden }) {
  const fg = readableOn(c.primary);
  return (
    <div className="px-4 pt-4">
      <div className="mb-4 flex flex-col items-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full" style={{ background: BRAND }}><User className="h-10 w-10 text-white" /></div>
        <div className="mt-2 text-[20px] font-bold text-gray-900">Customer</div>
        <div className="text-[13px] text-gray-500">98765 43210</div>
        <span className="mt-3 rounded-full border border-yellow-200 bg-yellow-50 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-yellow-700">Edit Profile</span>
      </div>
      <div className={`mb-5 rounded-[22px] border-2 p-1 ${hidden ? "opacity-25 grayscale" : ""}`} style={{ background: c.background, borderColor: c.primary }}>
        <div className="overflow-hidden rounded-[18px] border" style={{ borderColor: alphaHex(c.accent, 0.9) }}>
          <div className="relative flex h-[78px] justify-end p-2" style={{ background: `linear-gradient(90deg, ${c.primary}, ${c.secondary})` }}>
            <span className="h-fit max-w-[60%] truncate rounded-full px-2.5 py-0.5 text-[11px] font-extrabold" style={{ color: fg, background: "rgba(0,0,0,.18)" }}>{form.emoji} {form.tamilName || form.name}</span>
          </div>
          <div className="relative mx-auto -mt-12 flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-[3px] bg-white shadow-md" style={{ borderColor: c.accent }}>
            <AnimSpot meta={meta} form={form} slot="account" size={86} />
          </div>
          <div className="px-[18px] pb-4 pt-2.5 text-center">
            {form.greeting && <div className="text-[18px] font-black leading-[26px]" style={{ color: c.primary }}>{form.greeting}</div>}
            <div className="mt-2 text-[14px] font-bold" style={{ color: c.text }}>Dear Customer,</div>
            <div className="mt-0.5 text-[12px] leading-[17px]" style={{ color: alphaHex(c.text, 0.75) }}>Warm wishes to you and your family from all of us at Sri Krishna Digital World.</div>
            <div className="my-2.5 flex items-center justify-center gap-1.5">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="rounded-full" style={{ background: i % 2 ? c.accent : c.primary, width: i === 2 ? 8 : 5, height: i === 2 ? 8 : 5 }} />)}</div>
            <div className="text-[13px] font-extrabold" style={{ color: c.primary }}>{form.offerText ? `${form.offerText} · ` : ""}{form.ctaText || "View offers"} →</div>
          </div>
        </div>
      </div>
      {["My Orders", "Addresses", "Coupons"].map((t) => <div key={t} className="mb-2 flex items-center justify-between rounded-xl bg-white px-4 py-3 text-[14px] font-medium text-gray-700 shadow-sm">{t}<ChevronRight className="h-4 w-4 text-gray-300" /></div>)}
    </div>
  );
}

/** FestivalIntroOverlay.tsx, on top of the home screen */
function IntroOverlayMock({ form, meta, c }) {
  const ambient = form.animations.ambient !== "none" || form.customLottie.ambient;
  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6" style={{ background: "rgba(0,0,0,0.78)" }}>
      {ambient && <div className="pointer-events-none absolute inset-0 text-[18px] text-white/50">{[[10, 14], [80, 10], [22, 40], [86, 46], [12, 80], [74, 84], [50, 6]].map(([x, y]) => <span key={`${x}-${y}`} className="absolute animate-pulse" style={{ left: `${x}%`, top: `${y}%` }}>✦</span>)}</div>}
      <span className="absolute right-5 top-[52px] flex h-10 w-10 items-center justify-center rounded-full bg-white/15"><X className="h-[22px] w-[22px] text-white" /></span>
      <AnimSpot meta={meta} form={form} slot="intro" size={288} />
      <div className="-mt-2.5 flex flex-col items-center text-center">
        {form.greeting && <div className="text-[24px] font-black leading-[34px]" style={{ color: readableColor("#1A1A1A", [c.accent, c.secondary], 4.5) }}>{form.greeting}</div>}
        <div className="mt-1.5 text-[16px] font-bold text-white">{form.headline || form.name}</div>
        {form.offerText && <div className="mt-1 text-[28px] font-black text-white">{form.offerText}</div>}
        <span className="mt-[18px] rounded-full px-7 py-3 text-[15px] font-black" style={{ background: c.accent, color: readableOn(c.accent, c.text) }}>{form.ctaText || "Shop Now"} →</span>
      </div>
    </div>
  );
}

function PhonePreview({ form, meta, theme, screen }) {
  const c = isHex(form.colors.primary) && isHex(form.colors.secondary) && isHex(form.colors.accent) && isHex(form.colors.background) && isHex(form.colors.text)
    ? form.colors : theme.colors;
  const hidden = form.screens[screen] === false;
  const f = { ...form, emoji: theme.emoji };
  const props = { form: f, meta, c, hidden };
  const intro = screen === "intro";
  const active = { home: "home", intro: "home", shop: "shop", account: "account" }[screen] || null;

  let content;
  if (screen === "shop") content = <ShopScreenMock {...props} />;
  else if (screen === "cart") content = <CartScreenMock {...props} />;
  else if (screen === "account") content = <AccountScreenMock {...props} />;
  else content = <HomeScreenMock {...props} hidden={intro ? false : hidden} />;

  return (
    <div className="mx-auto w-fit rounded-[44px] bg-gray-900 p-[9px] shadow-2xl ring-1 ring-black/10">
      <div className="relative overflow-hidden rounded-[36px]" style={{ width: PHONE_W * PHONE_SCALE, height: PHONE_H * PHONE_SCALE, background: PAGE_BG }}>
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: PHONE_W, height: PHONE_H, transform: `scale(${PHONE_SCALE})`, background: PAGE_BG }}>
          <StatusBar />
          <AppHeader />
          <div className="overflow-hidden" style={{ height: PHONE_H - 28 - 53 }}>{content}</div>
          <TabBar active={active} />
          {intro && !hidden && <IntroOverlayMock form={f} meta={meta} c={c} />}
          {hidden && (
            <div className="absolute inset-0 z-30 flex items-center justify-center">
              <span className="rounded-full bg-gray-900/85 px-4 py-2 text-[15px] font-semibold text-white shadow-lg">Switched off for this screen</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default FestivalThemes;
