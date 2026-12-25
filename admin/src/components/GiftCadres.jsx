import { useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { AlertTriangle, Download, Eye, Info, Loader2, Pencil, Plus, QrCode, RefreshCw, Save, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { cadreRange, removeRow, rupees, startsAbove } from "@/lib/cadres";

const errorMessage = (err, fallback) => err?.response?.data?.message || fallback;
const toRow = (c) => ({ key: c.code, id: c.id, name: c.name, maxAmount: c.maxAmount === null ? "" : String(c.maxAmount), giftCount: c.giftCount });

/** the QR with the cadre name and range under it, as a PNG ready to print */
const downloadQr = (cadre, qrCanvas) => {
    const out = document.createElement("canvas");
    out.width = 1200;
    out.height = 1500;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrCanvas, 100, 80, 1000, 1000);
    ctx.fillStyle = "#111827";
    ctx.textAlign = "center";
    const line = (text, y, size, weight) => {
        ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
        ctx.fillText(text, 600, y, 1080);
    };
    line(cadre.name, 1230, 110, "bold");
    line(cadreRange(cadre), 1340, 70, "600");
    line("Scan with the Sri Krishna app", 1430, 44, "normal");
    out.toBlob((blob) => {
        const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `gift-qr-${cadre.code}.png` });
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, "image/png");
};

function CadreCard({ cadre, onView }) {
    const qrBox = useRef(null);
    return (
        <Card>
            <CardContent className="p-4 flex flex-col items-center gap-3 text-center">
                <div className="min-w-0 w-full">
                    <p className="font-semibold truncate" title={cadre.name}>{cadre.name}</p>
                    <p className="text-sm text-muted-foreground">{cadreRange(cadre)}</p>
                </div>
                {cadre.qrPayload ? (
                    <button type="button" ref={qrBox} onClick={() => onView(cadre)} className="rounded-md border bg-white p-1" aria-label={`View the ${cadre.name} QR`}>
                        <QRCodeCanvas value={cadre.qrPayload} size={1000} level="M" marginSize={4} style={{ width: 140, height: 140 }} />
                    </button>
                ) : (
                    <div className="h-[150px] w-[150px] rounded-md border border-dashed flex items-center justify-center text-xs text-muted-foreground p-3">QR not available</div>
                )}
                <p className={`text-xs ${cadre.activeGiftCount ? "text-muted-foreground" : "text-amber-700 font-medium"}`}>
                    {cadre.activeGiftCount ? `${cadre.activeGiftCount} active gift${cadre.activeGiftCount === 1 ? "" : "s"}` : "No active gift: customers win nothing"}
                </p>
                <div className="flex gap-2 w-full">
                    <Button variant="outline" size="sm" className="flex-1 px-2" disabled={!cadre.qrPayload} onClick={() => onView(cadre)}><Eye className="h-4 w-4 mr-1" /> View</Button>
                    <Button size="sm" className="flex-1 px-2" disabled={!cadre.qrPayload} onClick={() => downloadQr(cadre, qrBox.current.querySelector("canvas"))}><Download className="h-4 w-4 mr-1" /> Download</Button>
                </div>
            </CardContent>
        </Card>
    );
}

export const GiftCadres = () => {
    const { toast } = useToast();
    const [cadres, setCadres] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [rows, setRows] = useState(null); // the list being edited, null = not editing
    const [removed, setRemoved] = useState([]);
    const [saving, setSaving] = useState(false);
    const newKey = useRef(0);

    const load = async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const res = await api.get("/gifts/cadres");
            setCadres(res.data.data);
        } catch (err) {
            setLoadError(errorMessage(err, "Could not load the gift cadres."));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const startEdit = () => { setRows(cadres.map(toRow)); setRemoved([]); };
    const stopEdit = () => { setRows(null); setRemoved([]); };
    const setRow = (key, field, value) => setRows((list) => list.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
    // a new cadre goes just before the open-ended one
    const addRow = () => setRows((list) => {
        const row = { key: `new-${++newKey.current}`, id: null, name: "", maxAmount: "", giftCount: 0, isNew: true };
        const open = list.findIndex((r) => String(r.maxAmount).trim() === "");
        return open < 0 ? [...list, row] : [...list.slice(0, open), row, ...list.slice(open)];
    });
    const remove = (row) => {
        setRows((list) => removeRow(list, row.key));
        if (row.id !== null) setRemoved((list) => [...list, { ...row, moveTo: "" }]);
        setRemoved((list) => list.map((r) => (r.moveTo === row.key ? { ...r, moveTo: "" } : r)));
    };

    const save = async () => {
        const waiting = removed.find((r) => r.giftCount > 0 && !r.moveTo);
        if (waiting) {
            toast({ title: "Choose a cadre", description: `Choose where the ${waiting.giftCount} gift(s) of ${waiting.name} should move.`, variant: "destructive" });
            return;
        }
        setSaving(true);
        try {
            const res = await api.put("/gifts/cadres", {
                cadres: rows.map(({ key, id, name, maxAmount }) => ({ key, id, name, maxAmount: String(maxAmount).trim() === "" ? null : Number(maxAmount) })),
                removed: removed.map(({ id, moveTo }) => ({ id, moveTo: moveTo || null })),
            });
            setCadres(res.data.data);
            stopEdit();
            toast({ title: "Saved", description: "The new cadres are used from the next scan and the next order." });
        } catch (err) {
            toast({ title: "Could not save", description: errorMessage(err, "Please try again."), variant: "destructive" });
        } finally {
            setSaving(false);
        }
    };

    if (loading && !cadres.length) {
        return <div className="flex items-center justify-center py-24 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin mr-2" /> Loading gift cadres...</div>;
    }
    if (loadError) {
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
        <div className="space-y-6 animate-in fade-in duration-500">
            <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0 p-4 sm:p-6 pb-4 sm:pb-4">
                    <div>
                        <CardTitle>Gift Cadres</CardTitle>
                        <CardDescription>The bill amount decides the cadre, in the shop and for online orders.</CardDescription>
                    </div>
                    {rows ? (
                        <div className="flex gap-2">
                            <Button variant="outline" onClick={stopEdit} disabled={saving}>Cancel</Button>
                            <Button onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />} Save</Button>
                        </div>
                    ) : (
                        <Button onClick={startEdit}><Pencil className="h-4 w-4 mr-2" /> Edit cadres</Button>
                    )}
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="rounded-md border">
                        <Table className="min-w-[560px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Cadre</TableHead>
                                    <TableHead className="w-[150px]">Above</TableHead>
                                    <TableHead className="w-[190px]">Up to</TableHead>
                                    <TableHead className="w-[90px]">Gifts</TableHead>
                                    {rows && <TableHead className="w-[70px]" />}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {rows ? rows.map((r) => (
                                    <TableRow key={r.key}>
                                        <TableCell><Input value={r.name} maxLength={60} placeholder="Cadre name" aria-label="Cadre name" onChange={(e) => setRow(r.key, "name", e.target.value)} /></TableCell>
                                        <TableCell className="text-muted-foreground">{r.isNew && String(r.maxAmount).trim() === "" ? "-" : rupees(startsAbove(rows, r))}</TableCell>
                                        <TableCell><Input type="number" min={1} step="any" value={r.maxAmount} placeholder={r.isNew ? "Amount" : "No limit"} aria-label={`Upper limit of ${r.name || "the new cadre"}`} onChange={(e) => setRow(r.key, "maxAmount", e.target.value)} /></TableCell>
                                        <TableCell>{r.giftCount}</TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="icon" className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50" disabled={rows.length === 1} onClick={() => remove(r)} title="Remove cadre"><Trash2 className="h-4 w-4" /></Button>
                                        </TableCell>
                                    </TableRow>
                                )) : cadres.map((c) => (
                                    <TableRow key={c.code}>
                                        <TableCell className="font-semibold">{c.name}</TableCell>
                                        <TableCell>{rupees(c.minAmount)}</TableCell>
                                        <TableCell>{c.maxAmount === null ? "No limit" : rupees(c.maxAmount)}</TableCell>
                                        <TableCell>{c.giftCount}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>

                    {rows && (
                        <>
                            <Button variant="outline" size="sm" onClick={addRow}><Plus className="h-4 w-4 mr-1" /> Add cadre</Button>
                            {removed.length > 0 && (
                                <div className="rounded-md border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm text-amber-900">
                                    <p className="font-medium">Removed when you save. Their printed QRs stop working.</p>
                                    {removed.map((r) => (
                                        <div key={r.id} className="flex flex-wrap items-center gap-2">
                                            <span className="font-semibold">{r.name}</span>
                                            {r.giftCount > 0 ? (
                                                <>
                                                    <span>move {r.giftCount} gift{r.giftCount === 1 ? "" : "s"} to</span>
                                                    <Select value={r.moveTo} onValueChange={(v) => setRemoved((list) => list.map((x) => (x.id === r.id ? { ...x, moveTo: v } : x)))}>
                                                        <SelectTrigger className="w-[180px] h-9 bg-white" aria-label={`Move the gifts of ${r.name} to`}><SelectValue placeholder="Choose cadre" /></SelectTrigger>
                                                        <SelectContent>{rows.map((x) => <SelectItem key={x.key} value={x.key}>{x.name || "New cadre"}</SelectItem>)}</SelectContent>
                                                    </Select>
                                                </>
                                            ) : <span>(no gifts)</span>}
                                        </div>
                                    ))}
                                </div>
                            )}
                            <p className="text-xs text-muted-foreground flex items-start gap-1.5">
                                <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                Leave &quot;Up to&quot; empty for the highest cadre. Gifts already won or claimed do not change.
                            </p>
                        </>
                    )}
                </CardContent>
            </Card>

            <div className="space-y-3">
                <div>
                    <h2 className="text-lg font-semibold flex items-center gap-2"><QrCode className="h-5 w-5" /> Store QR codes</h2>
                    <p className="text-sm text-muted-foreground">
                        One QR per cadre for the shop counter. A new name or amount does not change the QR itself; print it again only so that the text below it is right.
                    </p>
                </div>
                {cadres.some((c) => !c.qrPayload) && (
                    <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">The server has no valid GIFT_QR_SECRET (at least 16 characters), so no QR can be made or scanned.</p>
                )}
                <div className="grid gap-4 grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                    {cadres.map((c) => <CadreCard key={c.code} cadre={c} onView={setViewing} />)}
                </div>
            </div>

            <Dialog open={Boolean(viewing)} onOpenChange={(open) => { if (!open) setViewing(null); }}>
                <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                        <DialogTitle>{viewing?.name}</DialogTitle>
                        <DialogDescription>{viewing && cadreRange(viewing)}</DialogDescription>
                    </DialogHeader>
                    {viewing?.qrPayload && <QRCodeCanvas value={viewing.qrPayload} size={1000} level="M" marginSize={4} style={{ width: "100%", height: "auto" }} />}
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default GiftCadres;
