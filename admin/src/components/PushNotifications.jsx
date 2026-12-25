import { useEffect, useRef, useState } from "react";
import { Bell, Send, Loader2, Search, X, Users, Smartphone, AlertTriangle, RefreshCw, ChevronLeft, ChevronRight, Sparkles, Check, ImagePlus, Trash2, Clock, XCircle, Filter } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import api from "@/lib/api";
import { ADMIN_PAGE_SIZE } from "@/lib/pagination";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { getImageUrl } from "@/lib/utils";

const TITLE_MAX = 100;
const BODY_MAX = 500;

// Notification picture: the backend enforces the same rules (config/uploadLimits.js PUSH_IMAGE_*)
const IMAGE_MAX_MB = 1;
const IMAGE_MAX_BYTES = IMAGE_MAX_MB * 1024 * 1024;
const IMAGE_EXTENSIONS = [".jpg", ".jpeg", ".png"];
const IMAGE_ACCEPT = ".jpg,.jpeg,.png,image/jpeg,image/png";
const isUploadedImage = (url) => typeof url === "string" && url.startsWith("/uploads/push/");
const formatBytes = (n) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Screens of the mobile app a notification can open when tapped
const LINK_PRESETS = [
  { value: "none", label: "Just open the app", link: "" },
  { value: "/", label: "Home", link: "/" },
  { value: "/shop", label: "Shop", link: "/shop" },
  { value: "/deals", label: "Deals", link: "/deals" },
  { value: "/new-arrivals", label: "New arrivals", link: "/new-arrivals" },
  { value: "/best-sellers", label: "Best sellers", link: "/best-sellers" },
  { value: "/account/coupons", label: "My coupons", link: "/account/coupons" },
  { value: "custom", label: "Custom (product page or https link)", link: "" },
];

// Ready-made notifications: clicking one fills the form (and so the preview); the admin can still edit before sending
const SAMPLES = [
  { tag: "Festival", title: "Pongal Special Offers 🌾", body: "Celebrate Pongal with up to 40% off on TVs, fridges and washing machines. Visit the store or order in the app today!", linkPreset: "/deals" },
  { tag: "Festival", title: "பொங்கல் சிறப்பு தள்ளுபடி 🎉", body: "டிவி, ஃப்ரிட்ஜ், வாஷிங் மெஷின் - அனைத்திற்கும் 40% வரை தள்ளுபடி. இன்றே வாங்குங்கள்!", linkPreset: "/deals" },
  { tag: "Sale", title: "Weekend Mega Sale 🔥", body: "Big savings this weekend only! Up to 50% off on top brands. Hurry, limited stock.", linkPreset: "/deals" },
  { tag: "Sale", title: "Flash Sale - Today Only ⚡", body: "Prices dropped on mobiles and accessories for the next few hours. Grab yours before it ends!", linkPreset: "/shop" },
  { tag: "New", title: "New Arrivals Just Landed ✨", body: "The latest smart TVs, ACs and kitchen appliances are now in store. Be the first to check them out.", linkPreset: "/new-arrivals" },
  { tag: "Popular", title: "Customers' Favourites ⭐", body: "See the best sellers everyone is buying this month - trusted brands at the best prices.", linkPreset: "/best-sellers" },
  { tag: "Coupon", title: "A Coupon Is Waiting For You 🎁", body: "You have an exclusive discount coupon in your account. Use it on your next purchase before it expires!", linkPreset: "/account/coupons" },
  { tag: "Store", title: "Win a Gift at Our Store 🎊", body: "Shop at Sri Krishna Digital World, scan the gift QR at the counter and win a surprise gift every day!", linkPreset: "none" },
  { tag: "Reminder", title: "Summer Ready? ☀️", body: "Beat the heat with ACs, coolers and fans at special prices. Free installation on selected ACs.", linkPreset: "/shop" },
];

const STATUS_STYLE = {
  sent: "bg-green-100 text-green-800 hover:bg-green-100",
  partial: "bg-amber-100 text-amber-800 hover:bg-amber-100",
  failed: "bg-red-100 text-red-800 hover:bg-red-100",
  sending: "bg-blue-100 text-blue-800 hover:bg-blue-100",
};

const PAGE_SIZES = [10, 20, 50, 100, "all"];
// Local (shop) calendar day as YYYY-MM-DD; toISOString() would give the UTC day
const todayLocal = () => new Date().toLocaleDateString("en-CA");

const formatDate = (d) => {
  try {
    return new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "-";
  }
};

const errorMessage = (error, fallback) => error?.response?.data?.message || fallback;

export const PushNotifications = () => {
  const { toast } = useToast();

  // form
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [imageInfo, setImageInfo] = useState(null); // { name, size, width, height, phoneReady } of the uploaded picture
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef(null);
  const [linkPreset, setLinkPreset] = useState("none");
  const [customLink, setCustomLink] = useState("");
  const [target, setTarget] = useState("all");
  const [selectedUsers, setSelectedUsers] = useState([]);
  const [sending, setSending] = useState(false);

  // customer search (target = selected)
  const [userQuery, setUserQuery] = useState("");
  const [userResults, setUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // history (server-side paging + filters)
  const [campaigns, setCampaigns] = useState([]);
  const [reach, setReach] = useState(null);
  const [pageSize, setPageSize] = useState(20);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [totalSent, setTotalSent] = useState(null); // unfiltered total, for the tab label
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterTarget, setFilterTarget] = useState("any"); // any | all (All customers) | selected
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [activeTab, setActiveTab] = useState("send");
  const [loadingList, setLoadingList] = useState(true);

  const link = linkPreset === "custom" ? customLink.trim() : (LINK_PRESETS.find((p) => p.value === linkPreset)?.link || "");

  const hasFilters = Boolean(searchTerm || filterStatus !== "all" || filterTarget !== "any" || dateFrom || dateTo);

  const fetchCampaigns = async (p = 1, size = pageSize) => {
    setLoadingList(true);
    try {
      const limit = size === "all" ? ADMIN_PAGE_SIZE : size; // PERF-001: server max per request
      const params = { page: p, limit };
      if (searchTerm) params.search = searchTerm;
      if (filterStatus !== "all") params.status = filterStatus;
      if (filterTarget !== "any") params.target = filterTarget;
      if (dateFrom) params.dateFrom = dateFrom;
      if (dateTo) params.dateTo = dateTo;
      const res = await api.get("/admin/push-notifications", { params });
      const data = res.data?.data || {};
      const pg = data.pagination || {};
      setCampaigns(data.campaigns || []);
      setReach(data.reach || null);
      setPagination({ page: pg.currentPage || p, limit: pg.itemsPerPage || limit, total: pg.totalItems || 0, totalPages: pg.totalPages || 1 });
      if (!hasFilters) setTotalSent(pg.totalItems ?? null);
    } catch (error) {
      toast({ title: "Could not load notifications", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setLoadingList(false);
    }
  };

  // Back to page 1 whenever a filter changes
  useEffect(() => {
    fetchCampaigns(1, pageSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, filterStatus, filterTarget, dateFrom, dateTo]);

  const handlePageSizeChange = (value) => {
    const size = value === "all" ? "all" : parseInt(value, 10);
    setPageSize(size);
    fetchCampaigns(1, size);
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearchTerm("");
    setFilterStatus("all");
    setFilterTarget("any");
    setDateFrom("");
    setDateTo("");
  };

  const isTodayOnly = dateFrom !== "" && dateFrom === todayLocal() && dateTo === dateFrom;
  const toggleToday = () => {
    if (isTodayOnly) { setDateFrom(""); setDateTo(""); }
    else { const t = todayLocal(); setDateFrom(t); setDateTo(t); }
  };

  // debounced customer search
  useEffect(() => {
    if (target !== "selected" || userQuery.trim().length < 2) {
      setUserResults([]);
      return undefined;
    }
    const t = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await api.get("/admin/users/search", { params: { search: userQuery.trim(), role: "customer", isActive: true, limit: 10 } });
        setUserResults(res.data?.data?.users || []);
      } catch {
        setUserResults([]);
      } finally {
        setSearchingUsers(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [userQuery, target]);

  const addUser = (u) => {
    if (selectedUsers.some((s) => s.id === u.id)) return;
    setSelectedUsers((prev) => [...prev, { id: u.id, name: u.name, phone: u.phone }]);
  };
  const removeUser = (id) => setSelectedUsers((prev) => prev.filter((u) => u.id !== id));

  const applySample = (sample) => {
    setTitle(sample.title.slice(0, TITLE_MAX));
    setBody(sample.body.slice(0, BODY_MAX));
    setLinkPreset(sample.linkPreset);
    setCustomLink("");
  };
  const isSampleActive = (sample) => title === sample.title && body === sample.body && linkPreset === sample.linkPreset;

  // Uploaded but not sent: remove it from the server (the backend keeps a picture that a sent notification uses)
  const discardUploadedImage = (url) => {
    if (isUploadedImage(url)) api.delete("/admin/push-notifications/image", { data: { url } }).catch(() => {});
  };

  const clearImage = () => {
    discardUploadedImage(imageUrl);
    setImageUrl("");
    setImageInfo(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImageFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!IMAGE_EXTENSIONS.includes(ext)) {
      toast({ title: "Wrong file type", description: "Only JPG or PNG images can be used.", variant: "destructive" });
      return;
    }
    if (file.size > IMAGE_MAX_BYTES) {
      toast({ title: "Image too large", description: `${formatBytes(file.size)} - maximum is ${IMAGE_MAX_MB} MB.`, variant: "destructive" });
      return;
    }
    setUploadingImage(true);
    try {
      const form = new FormData();
      form.append("image", file);
      const res = await api.post("/admin/push-notifications/image", form, { headers: { "Content-Type": "multipart/form-data" } });
      const d = res.data?.data || {};
      discardUploadedImage(imageUrl); // replaced an earlier upload
      setImageUrl(d.url);
      setImageInfo({ name: file.name, size: d.size ?? file.size, width: d.width, height: d.height, phoneReady: d.phoneReady });
      if (!d.phoneReady) {
        toast({ title: "Image uploaded", description: "Note: APP_URL on the server is not a public https address, so phones cannot show this picture yet." });
      }
    } catch (error) {
      toast({ title: "Upload failed", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setUploadingImage(false);
    }
  };

  const resetForm = () => {
    setTitle("");
    setBody("");
    setImageUrl("");
    setImageInfo(null);
    setLinkPreset("none");
    setCustomLink("");
    setSelectedUsers([]);
    setUserQuery("");
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      toast({ title: "Title and message are required", variant: "destructive" });
      return;
    }
    if (target === "selected" && !selectedUsers.length) {
      toast({ title: "Select at least one customer", variant: "destructive" });
      return;
    }
    const who = target === "all" ? `ALL ${reach?.customers ?? ""} active customers` : `${selectedUsers.length} selected customer(s)`;
    if (!window.confirm(`Send "${title.trim()}" to ${who}?`)) return;

    setSending(true);
    try {
      const res = await api.post("/admin/push-notifications", {
        title: title.trim(),
        body: body.trim(),
        imageUrl: imageUrl.trim() || undefined,
        link: link || undefined,
        target,
        userIds: target === "selected" ? selectedUsers.map((u) => u.id) : undefined,
      });
      toast({ title: "Notification sent", description: res.data?.message });
      resetForm();
      setActiveTab("history");
      if (hasFilters) clearFilters(); // the filter effect then reloads page 1
      else fetchCampaigns(1, pageSize);
    } catch (error) {
      toast({ title: "Send failed", description: errorMessage(error, "Please try again."), variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Reach */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Users className="h-8 w-8 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Active customers</p>
              <p className="text-2xl font-bold">{reach ? reach.customers : "-"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Smartphone className="h-8 w-8 text-green-600" />
            <div>
              <p className="text-xs text-muted-foreground">Can receive phone alerts</p>
              <p className="text-2xl font-bold">{reach ? reach.withToken : "-"}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Bell className={`h-8 w-8 ${reach?.pushConfigured ? "text-green-600" : "text-amber-500"}`} />
            <div>
              <p className="text-xs text-muted-foreground">Firebase push</p>
              <p className="text-sm font-semibold">{reach ? (reach.pushConfigured ? "Connected" : "Not configured") : "-"}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {reach && !reach.pushConfigured && (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>Firebase is not configured on the server. Notifications will still appear in the app&apos;s notification list, but phones will not get an alert.</span>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="send" className="gap-2"><Send className="h-4 w-4" /> Send notification</TabsTrigger>
          <TabsTrigger value="history" className="gap-2"><Bell className="h-4 w-4" /> Sent notifications{totalSent !== null ? ` (${totalSent})` : ""}</TabsTrigger>
        </TabsList>

        <TabsContent value="send" className="mt-0">
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Send form */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Send className="h-5 w-5" /> Send custom notification</CardTitle>
            <CardDescription>Goes to the customers&apos; phones (Firebase) and to their in-app notification list.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSend} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <Label htmlFor="pn-title">Title *</Label>
                  <span className="text-xs text-muted-foreground">{title.length}/{TITLE_MAX}</span>
                </div>
                <Input id="pn-title" value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Diwali Mega Sale 🎆" />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <Label htmlFor="pn-body">Message *</Label>
                  <span className="text-xs text-muted-foreground">{body.length}/{BODY_MAX}</span>
                </div>
                <Textarea id="pn-body" rows={4} value={body} maxLength={BODY_MAX} onChange={(e) => setBody(e.target.value)} placeholder="Up to 50% off on TVs and refrigerators. Today only!" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pn-image-file">Image (optional)</Label>
                <input ref={fileInputRef} id="pn-image-file" type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={handleImageFile} />
                {isUploadedImage(imageUrl) ? (
                  <div className="flex items-center gap-3 rounded-md border p-2">
                    <img src={getImageUrl(imageUrl)} alt="" className="h-14 w-24 rounded object-cover bg-muted" />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="font-medium truncate">{imageInfo?.name || imageUrl.split("/").pop()}</p>
                      <p className="text-muted-foreground">
                        {imageInfo?.size ? formatBytes(imageInfo.size) : ""}
                        {imageInfo?.width && imageInfo?.height ? ` · ${imageInfo.width} × ${imageInfo.height} px` : ""}
                      </p>
                      {imageInfo && imageInfo.phoneReady === false && (
                        <p className="text-amber-600">Phones cannot load it until APP_URL is a public https address.</p>
                      )}
                    </div>
                    <Button type="button" variant="outline" size="sm" disabled={uploadingImage} onClick={() => fileInputRef.current?.click()}>Change</Button>
                    <Button type="button" variant="ghost" size="icon" onClick={clearImage} aria-label="Remove image"><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button type="button" variant="outline" disabled={uploadingImage} onClick={() => fileInputRef.current?.click()} className="sm:w-auto">
                      {uploadingImage ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Uploading...</> : <><ImagePlus className="h-4 w-4 mr-2" /> Upload image</>}
                    </Button>
                    <Input id="pn-image" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="or paste an https:// image link" />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  JPG or PNG · max {IMAGE_MAX_MB} MB · best size 1024 × 512 px (2:1). Shown as a big picture in the phone notification.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label>When tapped, open</Label>
                <Select value={linkPreset} onValueChange={setLinkPreset}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LINK_PRESETS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                {linkPreset === "custom" && (
                  <Input value={customLink} onChange={(e) => setCustomLink(e.target.value)} placeholder="/product/samsung-55-inch-tv  or  https://..." />
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Send to</Label>
                <div className="flex gap-2">
                  <Button type="button" variant={target === "all" ? "default" : "outline"} size="sm" onClick={() => setTarget("all")}>
                    All customers{reach ? ` (${reach.customers})` : ""}
                  </Button>
                  <Button type="button" variant={target === "selected" ? "default" : "outline"} size="sm" onClick={() => setTarget("selected")}>
                    Selected customers
                  </Button>
                </div>
              </div>

              {target === "selected" && (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input className="pl-8" value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search by name, phone or customer code" />
                  </div>
                  {searchingUsers && <p className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Searching...</p>}
                  {userResults.length > 0 && (
                    <div className="max-h-48 overflow-y-auto divide-y rounded border">
                      {userResults.map((u) => {
                        const added = selectedUsers.some((s) => s.id === u.id);
                        return (
                          <button type="button" key={u.id} disabled={added} onClick={() => addUser(u)}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-muted disabled:opacity-50 flex justify-between">
                            <span>{u.name || "Customer"} <span className="text-muted-foreground">{u.phone}</span></span>
                            <span className="text-xs">{added ? "Added" : "+ Add"}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {selectedUsers.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedUsers.map((u) => (
                        <Badge key={u.id} variant="secondary" className="gap-1">
                          {u.name || u.phone}
                          <button type="button" onClick={() => removeUser(u.id)} aria-label="Remove"><X className="h-3 w-3" /></button>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <Button type="submit" disabled={sending} className="w-full sm:w-auto">
                {sending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Sending...</> : <><Send className="h-4 w-4 mr-2" /> Send notification</>}
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="lg:col-span-2 space-y-6">
        {/* Preview */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Preview</CardTitle>
            <CardDescription>Roughly how it looks on an Android phone.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl bg-gray-900 p-3">
              <div className="rounded-lg bg-white p-3 shadow">
                <div className="flex items-center gap-2 text-[11px] text-gray-500">
                  <Bell className="h-3 w-3 text-amber-500" /> Sri Krishna Digital · now
                </div>
                <p className="mt-1 text-sm font-semibold text-gray-900 break-words">{title || "Notification title"}</p>
                <p className="text-xs text-gray-600 break-words whitespace-pre-line">{body || "Your message appears here."}</p>
                {(imageUrl.trim().startsWith("https://") || isUploadedImage(imageUrl)) && (
                  <img src={getImageUrl(imageUrl.trim())} alt="" className="mt-2 w-full max-h-40 object-cover rounded" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                )}
              </div>
            </div>
            {link && <p className="mt-2 text-xs text-muted-foreground">Tap opens: <span className="font-mono">{link}</span></p>}
          </CardContent>
        </Card>

        {/* Samples */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Sparkles className="h-4 w-4 text-amber-500" /> Sample notifications</CardTitle>
            <CardDescription>Click one to use it: it fills the form and the preview. Edit if you like, then press Send.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
              {SAMPLES.map((sample) => {
                const active = isSampleActive(sample);
                const opens = LINK_PRESETS.find((p) => p.value === sample.linkPreset)?.label;
                return (
                  <button
                    type="button"
                    key={sample.title}
                    onClick={() => applySample(sample)}
                    aria-pressed={active}
                    className={`w-full text-left rounded-lg border p-3 transition-colors hover:bg-muted ${active ? "border-primary bg-muted ring-1 ring-primary" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold break-words">{sample.title}</p>
                      {active ? <Check className="h-4 w-4 shrink-0 text-primary" /> : <Badge variant="outline" className="shrink-0 text-[10px]">{sample.tag}</Badge>}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{sample.body}</p>
                    {opens && <p className="mt-1 text-[11px] text-muted-foreground">Opens: {opens}</p>}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
        </div>
      </div>
        </TabsContent>

        <TabsContent value="history" className="mt-0">
      {/* History: filters */}
      <Card className="mb-4">
        <CardContent className="p-3 sm:p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border/50">
            <Button variant={isTodayOnly ? "default" : "outline"} size="sm" onClick={toggleToday} className="rounded-full px-4 h-9">
              <Clock className="w-4 h-4 mr-2" /> Sent today
              {isTodayOnly && <XCircle className="w-3.5 h-3.5 ml-2 opacity-70" />}
            </Button>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
                <X className="w-4 h-4 mr-1" /> Clear filters
              </Button>
            )}
          </div>

          <div className="flex flex-col lg:flex-row items-center gap-3">
            <div className="flex flex-1 w-full gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search title or message..." className="pl-9 h-10" value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") setSearchTerm(searchInput.trim()); }} />
              </div>
              <Button onClick={() => setSearchTerm(searchInput.trim())} className="px-3 h-10">Search</Button>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
              <div className="flex flex-1 sm:flex-none min-w-[140px] items-center gap-2 bg-background border border-input rounded-md px-2">
                <span className="text-xs text-muted-foreground">From</span>
                <Input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="w-full sm:w-[120px] min-w-0 border-0 h-9 p-0 focus-visible:ring-0 shadow-none text-sm" />
              </div>
              <div className="flex flex-1 sm:flex-none min-w-[140px] items-center gap-2 bg-background border border-input rounded-md px-2">
                <span className="text-xs text-muted-foreground">To</span>
                <Input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="w-full sm:w-[120px] min-w-0 border-0 h-9 p-0 focus-visible:ring-0 shadow-none text-sm" />
              </div>

              <Select value={filterTarget} onValueChange={setFilterTarget}>
                <SelectTrigger className="flex-1 sm:flex-none min-w-[140px] sm:w-[170px]">
                  <Users className="h-4 w-4 mr-2" /><SelectValue placeholder="Sent to" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any recipients</SelectItem>
                  <SelectItem value="all">All customers</SelectItem>
                  <SelectItem value="selected">Selected customers</SelectItem>
                </SelectContent>
              </Select>

              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="flex-1 sm:flex-none min-w-[140px] sm:w-[150px]">
                  <Filter className="h-4 w-4 mr-2" /><SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="sent">Sent</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                  <SelectItem value="sending">Sending</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* History: table */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 sm:p-6">
          <div>
            <CardTitle>Sent notifications</CardTitle>
            <CardDescription>Showing {campaigns.length} of {pagination.total} notifications</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground whitespace-nowrap">Show:</span>
            <Select value={pageSize.toString()} onValueChange={handlePageSizeChange} disabled={loadingList}>
              <SelectTrigger className="w-[80px] sm:w-[100px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PAGE_SIZES.map((n) => <SelectItem key={n} value={n.toString()}>{n === "all" ? "All" : n}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" onClick={() => fetchCampaigns(pagination.page, pageSize)} disabled={loadingList} aria-label="Refresh">
              <RefreshCw className={`h-4 w-4 ${loadingList ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loadingList ? <TableSkeleton rowCount={8} columnCount={7} /> : campaigns.length === 0 ? (
            <div className="text-center py-12">
              <Bell className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium">No notifications found</h3>
              <p className="text-sm text-muted-foreground mt-2">{hasFilters ? "Try adjusting your search or filters" : "No notifications sent yet"}</p>
              {hasFilters && <Button variant="outline" className="mt-4" onClick={clearFilters}>Clear filters</Button>}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto w-full">
                <Table className="min-w-[900px]">
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="w-[160px] text-xs font-semibold">Date</TableHead>
                      <TableHead className="text-xs font-semibold">Notification</TableHead>
                      <TableHead className="w-[130px] text-xs font-semibold">Sent to</TableHead>
                      <TableHead className="w-[80px] text-xs font-semibold text-right">In-app</TableHead>
                      <TableHead className="w-[120px] text-xs font-semibold text-right">Phone alerts</TableHead>
                      <TableHead className="w-[90px] text-xs font-semibold">Status</TableHead>
                      <TableHead className="w-[130px] text-xs font-semibold">By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {campaigns.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="whitespace-nowrap text-xs">{formatDate(c.createdAt || c.created_at)}</TableCell>
                        <TableCell>
                          <div className="flex items-start gap-3 max-w-md">
                            {c.imageUrl && (
                              <img src={getImageUrl(c.imageUrl)} alt="" className="h-10 w-16 shrink-0 rounded object-cover bg-muted" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                            )}
                            <div className="min-w-0">
                              <p className="font-medium truncate">{c.title}</p>
                              <p className="text-xs text-muted-foreground line-clamp-2">{c.body}</p>
                              {c.link && <p className="text-[11px] font-mono text-muted-foreground truncate">{c.link}</p>}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{c.target === "all" ? "All customers" : "Selected"}</TableCell>
                        <TableCell className="text-right">{c.totalUsers}</TableCell>
                        <TableCell className="text-right text-xs whitespace-nowrap">
                          {c.successCount}/{c.tokenCount}
                          {c.failureCount > 0 && <span className="text-red-600"> ({c.failureCount} failed)</span>}
                        </TableCell>
                        <TableCell>
                          <Badge className={STATUS_STYLE[c.status] || ""} title={c.errorMessage || ""}>{c.status}</Badge>
                        </TableCell>
                        <TableCell className="text-xs">{c.sender?.name || "-"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {pagination.totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-4 sm:px-6 pb-4 sm:pb-6">
                  <div className="text-sm text-muted-foreground text-center sm:text-left">
                    Showing {(pagination.page - 1) * pagination.limit + 1} to {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} notifications
                  </div>
                  <div className="flex items-center gap-1 sm:gap-2">
                    <Button variant="outline" size="sm" onClick={() => fetchCampaigns(pagination.page - 1, pageSize)} disabled={pagination.page === 1 || loadingList}>
                      <ChevronLeft className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Previous</span>
                    </Button>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                        let p;
                        if (pagination.totalPages <= 5) p = i + 1;
                        else if (pagination.page <= 3) p = i + 1;
                        else if (pagination.page >= pagination.totalPages - 2) p = pagination.totalPages - 4 + i;
                        else p = pagination.page - 2 + i;
                        return (
                          <Button key={p} variant={pagination.page === p ? "default" : "outline"} size="sm"
                            className="h-8 w-8" onClick={() => fetchCampaigns(p, pageSize)} disabled={loadingList}>{p}</Button>
                        );
                      })}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => fetchCampaigns(pagination.page + 1, pageSize)} disabled={pagination.page === pagination.totalPages || loadingList}>
                      <span className="hidden sm:inline">Next</span> <ChevronRight className="h-4 w-4 sm:ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default PushNotifications;
