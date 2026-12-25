import { useState, useEffect } from "react";
import { Plus, Trash2, Edit, ImageIcon, Loader2, Gift as GiftIcon, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import api from "@/lib/api";
import { getImageUrl } from "@/lib/utils"; 
import { cadreRange } from "@/lib/cadres";

const isActiveGift = (g) => g?.status === true || g?.status === 1 || g?.status === "1" || g?.status === "true";

export const GiftManagement = () => {
    const [gifts, setGifts] = useState([]);
    const [cadres, setCadres] = useState([]); // admin > Gift Cadres & QR
    const [loading, setLoading] = useState(true);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [searchTerm, setSearchTerm] = useState("");
    const [cadreFilter, setCadreFilter] = useState("All");
    const [statusFilter, setStatusFilter] = useState("all"); // all | active | inactive
    const { toast } = useToast();

    // Form State
    const [form, setForm] = useState({
        productName: "",
        productCode: "",
        status: true,
        cadre: "",
    });
    const [selectedFile, setSelectedFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);

    const resetForm = () => {
        setForm({
            productName: "",
            productCode: "",
            status: true,
            cadre: cadres[0]?.code || "",
        });
        setSelectedFile(null);
        setPreviewUrl(null);
        setEditingId(null);
        setIsEditing(false);
    };

    useEffect(() => {
        fetchGifts();
    }, []);

    const fetchGifts = async () => {
        try {
            setLoading(true);
            const [res, cadreRes] = await Promise.all([api.get("/gifts", { params: { t: Date.now() } }), api.get("/gifts/cadres")]);
            setCadres(cadreRes.data?.data || []);
            const data = res.data?.data || res.data || [];
            setGifts(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error("Fetch gifts error:", err);
            toast({
                title: "Error",
                description: "Failed to load gifts",
                variant: "destructive",
            });
        } finally {
            setLoading(false);
        }
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            if (file.size > 3 * 1024 * 1024) {
                toast({
                    title: "Error",
                    description: "Image size must be less than 3MB",
                    variant: "destructive",
                });
                return;
            }
            setSelectedFile(file);
            setPreviewUrl(URL.createObjectURL(file));
        }
    };

    const handleSubmit = async () => {
        if (!form.productName.trim()) {
            toast({
                title: "Validation Error",
                description: "Product name is required",
                variant: "destructive",
            });
            return;
        }

        setIsSubmitting(true);
        try {
            const formData = new FormData();
            formData.append("productName", form.productName.trim());
            formData.append("productCode", form.productCode.trim());
            formData.append("status", form.status.toString());
            if (form.cadre) formData.append("cadre", form.cadre);

            if (selectedFile) {
                formData.append("image", selectedFile);
            }

            if (isEditing) {
                await api.put(`/gifts/${editingId}`, formData, {
                    headers: { "Content-Type": "multipart/form-data" }
                });
                toast({ title: "Success", description: "Gift updated successfully" });
            } else {
                await api.post("/gifts", formData, {
                    headers: { "Content-Type": "multipart/form-data" }
                });
                toast({ title: "Success", description: "Gift created successfully" });
            }

            setIsDialogOpen(false);
            resetForm();
            await fetchGifts();
        } catch (err) {
            console.error(err);
            toast({
                title: "Error",
                description: err.response?.data?.message || "Operation failed",
                variant: "destructive"
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleEdit = (gift) => {
        resetForm();
        setForm({
            productName: gift.productName || "",
            productCode: gift.productCode || "",
            status: gift.status ?? true,
            cadre: gift.cadre || "",
        });
        setEditingId(gift.id);
        if (gift.image) {
            setPreviewUrl(getImageUrl(gift.image));
        }
        setIsEditing(true);
        setIsDialogOpen(true);
    };

    const handleDelete = async (id) => {
        if (!confirm("Are you sure you want to delete this gift?")) return;
        try {
            const res = await api.delete(`/gifts/${id}`);
            // FILE-005: a gift used in orders/claims is deactivated, not deleted - show what really happened
            toast({ title: "Success", description: res?.data?.message || "Gift deleted successfully" });
            await fetchGifts();
        } catch (err) {
            toast({ 
                title: "Error", 
                description: "Failed to delete gift", 
                variant: "destructive" 
            });
        }
    };

    const formatDate = (dateStr) => {
        if (!dateStr) return "N/A";
        try {
            return new Date(dateStr).toLocaleDateString();
        } catch (e) {
            return "Invalid Date";
        }
    };

    const filteredGifts = gifts.filter(gift => {
        const q = searchTerm.trim().toLowerCase();
        const matchesSearch = !q
            || String(gift.productName || "").toLowerCase().includes(q)
            || String(gift.productCode || "").toLowerCase().includes(q);
        const matchesCadre = cadreFilter === "All" || gift.cadre === cadreFilter;
        const matchesStatus = statusFilter === "all" || (statusFilter === "active" ? isActiveGift(gift) : !isActiveGift(gift));
        return matchesSearch && matchesCadre && matchesStatus;
    });

    // Stats (all gifts, not the filtered list)
    const activeCount = gifts.filter(isActiveGift).length;
    const inactiveCount = gifts.length - activeCount;
    // A scan in a cadre with no active gift ends as "lost", so these need attention
    const cadresWithoutActive = cadres.filter((c) => !gifts.some((g) => isActiveGift(g) && g.cadre === c.code));
    const cadreName = (code) => cadres.find((c) => c.code === code)?.name || code || "—";
    const hasFilters = Boolean(searchTerm.trim()) || cadreFilter !== "All" || statusFilter !== "all";
    const clearFilters = () => { setSearchTerm(""); setCadreFilter("All"); setStatusFilter("all"); };

    const statCards = [
        { key: "all", label: "Total Gifts", value: gifts.length, icon: GiftIcon, color: "text-blue-600", bg: "bg-blue-50" },
        { key: "active", label: "Active", value: activeCount, icon: CheckCircle2, color: "text-green-600", bg: "bg-green-50" },
        { key: "inactive", label: "Inactive", value: inactiveCount, icon: XCircle, color: "text-gray-500", bg: "bg-gray-100" },
    ];

    return (
        <div className="space-y-6 animate-in fade-in duration-500">
            {/* Stats: click a card to filter the list by status */}
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
                {statCards.map(({ key, label, value, icon: Icon, color, bg }) => (
                    <Card
                        key={key}
                        role="button"
                        tabIndex={0}
                        onClick={() => setStatusFilter(key)}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setStatusFilter(key); } }}
                        className={`cursor-pointer transition-shadow hover:shadow-md ${statusFilter === key ? "ring-2 ring-primary" : ""}`}
                    >
                        <CardContent className="p-4 flex items-center gap-3">
                            <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${bg}`}><Icon className={`h-5 w-5 ${color}`} /></div>
                            <div>
                                <p className="text-xs text-muted-foreground">{label}</p>
                                <p className="text-2xl font-bold">{loading ? "-" : value}</p>
                            </div>
                        </CardContent>
                    </Card>
                ))}
                <Card className={!loading && cadresWithoutActive.length ? "border-amber-300 bg-amber-50/50" : ""}>
                    <CardContent className="p-4 flex items-center gap-3">
                        <div className={`h-10 w-10 shrink-0 rounded-lg flex items-center justify-center ${cadresWithoutActive.length ? "bg-amber-100" : "bg-green-50"}`}>
                            {cadresWithoutActive.length ? <AlertTriangle className="h-5 w-5 text-amber-600" /> : <CheckCircle2 className="h-5 w-5 text-green-600" />}
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs text-muted-foreground">Cadres with active gifts</p>
                            <p className="text-2xl font-bold">{loading ? "-" : `${cadres.length - cadresWithoutActive.length}/${cadres.length}`}</p>
                            {!loading && cadresWithoutActive.length > 0 && (
                                <p className="text-[11px] text-amber-700 leading-tight" title="Customers scanning these counter QRs get no gift">
                                    No gift: {cadresWithoutActive.map((c) => c.name).join(", ")}
                                </p>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader className="flex flex-col sm:flex-row justify-between gap-4 space-y-0 p-4 sm:p-6 pb-4 sm:pb-4">
                    <div className="flex flex-col lg:flex-row lg:items-center gap-4 w-full justify-between">
                        <div>
                            <CardTitle>Gifts Management</CardTitle>
                            <CardDescription>
                                {loading ? "Add and manage gifts" : `Showing ${filteredGifts.length} of ${gifts.length} gifts`}
                            </CardDescription>
                        </div>
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto">
                            <Select value={statusFilter} onValueChange={setStatusFilter}>
                                <SelectTrigger className="flex-1 sm:flex-none sm:w-[130px]">
                                    <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Status</SelectItem>
                                    <SelectItem value="active">Active</SelectItem>
                                    <SelectItem value="inactive">Inactive</SelectItem>
                                </SelectContent>
                            </Select>
                            <Select value={cadreFilter} onValueChange={setCadreFilter}>
                                <SelectTrigger className="flex-1 sm:flex-none sm:w-[140px]">
                                    <SelectValue placeholder="Filter Cadre" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="All">All Cadres</SelectItem>
                                    {cadres.map((c) => <SelectItem key={c.code} value={c.code}>{c.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <Input
                                placeholder="Search gifts..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full sm:w-[200px] order-last sm:order-none"
                            />
                            <Button onClick={() => { resetForm(); setIsDialogOpen(true); }} className="shrink-0">
                                <Plus className="h-4 w-4 mr-2" /> Add Gift
                            </Button>
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border">
                        <Table className="min-w-[800px]">
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[80px]">Image</TableHead>
                                    <TableHead>Product Name</TableHead>
                                    <TableHead>Product Code</TableHead>
                                    <TableHead>Cadre</TableHead>
                                    <TableHead className="w-[100px]">Status</TableHead>
                                    <TableHead className="w-[100px]">Created</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {loading ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="h-24 text-center">
                                            <Loader2 className="h-8 w-8 animate-spin mx-auto text-muted-foreground" />
                                        </TableCell>
                                    </TableRow>
                                ) : filteredGifts.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                                            {hasFilters ? (
                                                <span>
                                                    No gifts match these filters.{" "}
                                                    <Button variant="link" className="h-auto p-0" onClick={clearFilters}>Clear filters</Button>
                                                </span>
                                            ) : "No gifts found. Click \"Add Gift\" to create one."}
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredGifts.map((gift) => (
                                        <TableRow key={gift.id}>
                                            <TableCell>
                                                <div className="h-12 w-12 p-1 rounded-md border overflow-hidden bg-white">
                                                    {gift.image ? (
                                                        <img
                                                            src={getImageUrl(gift.image)}
                                                            alt={gift.productName}
                                                            className="h-full w-full object-contain"
                                                            onError={(e) => {
                                                                e.target.onerror = null;
                                                                e.target.src = "";
                                                                e.target.parentElement.innerHTML = '<div class="h-full w-full flex items-center justify-center bg-gray-100"><svg class="h-6 w-6 text-gray-400" ... /></div>';
                                                            }}
                                                        />
                                                    ) : (
                                                        <div className="h-full w-full flex items-center justify-center bg-gray-100">
                                                            <ImageIcon className="h-4 w-4 text-gray-400" />
                                                        </div>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex flex-col">
                                                    <span className="font-semibold">{gift.productName}</span>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                <span className="text-sm text-muted-foreground">{gift.productCode || "—"}</span>
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline">{cadreName(gift.cadre)}</Badge>
                                            </TableCell>
                                            <TableCell>
                                                <Badge 
                                                    variant={isActiveGift(gift) ? "default" : "secondary"} 
                                                    className={isActiveGift(gift) ? "bg-green-600" : ""}
                                                >
                                                    {isActiveGift(gift) ? "Active" : "Inactive"}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <span className="text-sm text-muted-foreground">
                                                    {formatDate(gift.createdAt || gift.created_at)}
                                                </span>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                    onClick={() => handleEdit(gift)}
                                                    title="Edit Gift"
                                                >
                                                    <Edit className="h-4 w-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                                                    onClick={() => handleDelete(gift.id)}
                                                    title="Delete Gift"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            {/* Add/Edit Gift Dialog */}
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent className="sm:max-w-[500px] max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>{isEditing ? "Edit Gift" : "Add New Gift"}</DialogTitle>
                        <DialogDescription>
                            {isEditing 
                                ? "Update gift information below." 
                                : "Fill in the details to create a new gift."
                            }
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="productName">Product Name *</Label>
                            <Input
                                id="productName"
                                value={form.productName}
                                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                                placeholder="Enter gift name"
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="productCode">Product Code</Label>
                            <Input
                                id="productCode"
                                value={form.productCode}
                                onChange={(e) => setForm({ ...form, productCode: e.target.value })}
                                placeholder="Enter product code (optional)"
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>Cadre *</Label>
                            <Select 
                                value={form.cadre} 
                                onValueChange={(value) => setForm({ ...form, cadre: value })}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="Select a cadre" />
                                </SelectTrigger>
                                <SelectContent>
                                    {cadres.map((c) => <SelectItem key={c.code} value={c.code}>{c.name} ({cadreRange(c)})</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="flex items-center gap-2">
                            <input 
                                type="checkbox" 
                                id="status" 
                                checked={form.status} 
                                onChange={(e) => setForm({...form, status: e.target.checked})}
                            />
                            <Label htmlFor="status" className="cursor-pointer">Active</Label>
                        </div>

                        {/* Image Upload Section */}
                        <div className="space-y-2">
                            <Label>Gift Image</Label>
                            <div className="border-2 border-dashed rounded-lg p-6 flex flex-col items-center justify-center gap-2">
                                {previewUrl ? (
                                    <div className="relative w-full">
                                        <div className="mx-auto h-32 w-32 rounded-md overflow-hidden bg-muted">
                                            <img 
                                                src={previewUrl} 
                                                className="h-full w-full object-contain" 
                                                alt="Gift image preview" 
                                            />
                                        </div>
                                        <Button
                                            variant="destructive"
                                            size="sm"
                                            className="absolute top-2 right-2 h-8 w-8 p-0"
                                            onClick={() => { 
                                                setSelectedFile(null); 
                                                setPreviewUrl(null); 
                                            }}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ) : (
                                    <>
                                        <ImageIcon className="h-10 w-10 text-muted-foreground" />
                                        <p className="text-sm text-muted-foreground text-center">
                                            Upload gift image (optional, max 3MB)
                                        </p>
                                        <Input
                                            type="file"
                                            accept="image/*"
                                            className="w-fit"
                                            onChange={handleFileChange}
                                        />
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={handleSubmit} disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {isEditing ? "Update Gift" : "Create Gift"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default GiftManagement;
