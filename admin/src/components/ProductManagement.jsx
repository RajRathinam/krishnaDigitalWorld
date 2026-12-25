import { useState, useEffect, useRef } from "react";
import {
  Plus, Search, Filter, Edit, Trash2, MoreVertical, Upload, Loader2,
  Package, CheckCircle, XCircle, AlertTriangle, Star, Image as ImageIcon,
  Tag, Layers, DollarSign, BarChart3, Settings, RefreshCw, Trophy, Zap,
  ChevronLeft, ChevronRight, Download
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { ADMIN_PAGE_SIZE, fetchAllPages } from "@/lib/pagination";
import { getImageUrl } from "@/lib/utils";

export const ProductManagement = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [exporting, setExporting] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRefs = useRef([]);
  const { toast } = useToast();

  // Delete confirmation state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [productToDelete, setProductToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form State
  const [form, setForm] = useState({
    code: "",
    name: "",
    variant: "",
    sku: "",
    price: "",
    discountPrice: "",
    tax: "",
    categoryId: "",
    subcategory: "",
    brandId: "",
    modelCode: "",
    modelName: "",
    description: "",
    rating: "0",
    isFeatured: false,
    isBestSeller: false,
    isDealOfTheDay: false,
    isActive: true,
  });

  const [colorsList, setColorsList] = useState([
    { name: "", files: [], existingImages: [], stock: 0 },
  ]);
  const [attributes, setAttributes] = useState("{}");
  const [formErrors, setFormErrors] = useState({});
  const [colorErrors, setColorErrors] = useState([]);

  // Metadata
  const [brands, setBrands] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);

  // Auth User
  const currentUserId = localStorage.getItem("userId") || "1";

  const resetForm = () => {
    setForm({
      code: "",
      name: "",
      variant: "",
      sku: "",
      price: "",
      discountPrice: "",
      tax: "",
      categoryId: "",
      subcategory: "",
      brandId: "",
      modelCode: "",
      modelName: "",
      description: "",
      rating: "0",
      isFeatured: false,
      isBestSeller: false,
      isDealOfTheDay: false,
      isActive: true,
    });
    setColorsList([{ name: "", files: [], existingImages: [], stock: 0 }]);
    setAttributes("{}");
    setEditingProductId(null);
    setIsEditing(false);
    setIsSubmitting(false);
    setUploadProgress(0);
    fileInputRefs.current = [];
    setFormErrors({});
    setColorErrors([]);
  };

  const [pagination, setPagination] = useState({ currentPage: 1, totalPages: 1, totalItems: 0, itemsPerPage: 15 });
  const [stats, setStats] = useState({ total: 0, active: 0, featured: 0, bestSellers: 0, dealOfDay: 0, outOfStock: 0 });

  useEffect(() => {
    fetchData();
  }, [currentPage, pageSize, searchTerm, filterCategory]);

  const fetchData = async () => {
    try {
      setLoading(true);
      // Fetch Products, Brands, and Categories concurrently
      const [prodRes, brandRes, catRes] = await Promise.all([
        api.get("/products", { 
          params: { 
            page: currentPage, 
            limit: pageSize === "all" ? ADMIN_PAGE_SIZE : pageSize, 
            search: searchTerm,
            categoryId: filterCategory !== "all" ? filterCategory : undefined,
            includeInactive: true,
            includeStats: true
          } 
        }),
        api.get("/brands"),
        api.get("/categories")
      ]);

      // Process Products
      const responseData = prodRes.data?.data || prodRes.data;
      const prods = Array.isArray(responseData) ? responseData : (responseData?.products || []);

      const safeParse = (val, defaultVal) => {
        if (!val) return defaultVal;
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch { return defaultVal; }
      };

      setProducts(prods.map(p => ({
        ...p,
        colorsAndImages: safeParse(p.colorsAndImages, {}),
        stock: safeParse(p.stock, {}),
        attributes: safeParse(p.attributes, {}),
      })));

      if (responseData?.pagination) {
        setPagination(responseData.pagination);
      }
      if (responseData?.adminStats) {
        setStats(responseData.adminStats);
      }

      // Process Brands & Categories
      setBrands(brandRes.data?.data || brandRes.data || []);

      const rawCats = catRes.data?.data || catRes.data || [];
      setCategoriesList(rawCats.map(c => ({
        ...c,
        subcategories: Array.isArray(c.subcategories) ? c.subcategories : safeParse(c.subcategories, [])
      })));

    } catch (err) {
      console.error("Data load error:", err);
      toast({
        title: "Error",
        description: "Failed to load product data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  // SKU Generation Logic
  useEffect(() => {
    if (isEditing || !form.code || !form.brandId || !form.categoryId) return;

    const brand = brands.find(b => String(b.id) === form.brandId);
    const category = categoriesList.find(c => String(c.id) === form.categoryId);

    if (brand && category) {
      const timestamp = Date.now().toString().slice(-6);
      const brandCode = brand.name.substring(0, 3).toUpperCase().replace(/\s/g, "");
      const catCode = category.name.substring(0, 3).toUpperCase().replace(/\s/g, "");
      const subCode = form.subcategory ? form.subcategory.substring(0, 3).toUpperCase().replace(/\s/g, "") : "GEN";
      const prodCode = form.code.toUpperCase().replace(/\s/g, "");

      setForm(prev => ({
        ...prev,
        sku: `${brandCode}-${prodCode}-${catCode}-${subCode}-${timestamp}`
      }));
    }
  }, [form.code, form.brandId, form.categoryId, form.subcategory]);

  // Filtering is now handled by the backend
  const filteredProducts = products;

  // Pagination is handled by backend
  const totalPages = pagination.totalPages || 1;

  const handlePageChange = (page) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      // PERF-001: page through all products (server returns max 2000 per request)
      const exportData = await fetchAllPages(async (page, limit) => {
        const res = await api.get("/products", {
          params: {
            page,
            limit,
            search: searchTerm,
            categoryId: filterCategory !== "all" ? filterCategory : undefined,
            includeInactive: true
          }
        });
        const responseData = res.data?.data || res.data;
        return Array.isArray(responseData) ? responseData : (responseData?.products || []);
      });
      
      if (exportData.length === 0) {
        toast({ title: "No data", description: "No products found to export.", variant: "destructive" });
        return;
      }

      const headers = ["Product Code", "Name", "Category", "Color", "Base Price", "Selling Price", "Stock", "Status"];
      const csvRows = [headers.join(",")];
      
      const safeParse = (val, defaultVal) => {
        if (!val) return defaultVal;
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch { return defaultVal; }
      };

      exportData.forEach(p => {
        const stockObj = safeParse(p.stock, {});
        const colorsObj = safeParse(p.colorsAndImages, {});
        
        const stock = Object.keys(stockObj).length > 0 ? Object.values(stockObj).reduce((a, b) => a + Number(b), 0) : Number(p.stock || 0);
        const colors = Object.keys(colorsObj).join(" | ") || p.variant || "";
        
        const basePrice = p.price || 0;
        const sellingPrice = p.discountPrice || p.price || 0;

        csvRows.push([
          p.code,
          `"${(p.name || '').replace(/"/g, '""')}"`,
          `"${(p.category?.name || p.subcategory || '').replace(/"/g, '""')}"`,
          `"${colors}"`,
          basePrice,
          sellingPrice,
          stock,
          p.isActive ? "Active" : "Inactive"
        ].join(","));
      });

      const csvString = csvRows.join("\n");
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `products_export_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error("Export error:", error);
      toast({ title: "Export failed", description: "Could not export products data.", variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  // Handlers
  const handleOpenAdd = () => {
    resetForm();
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (product) => {
    setIsEditing(true);
    setEditingProductId(String(product.id));

    // Parse Colors
    const colors = [];
    if (product.colorsAndImages) {
      Object.entries(product.colorsAndImages).forEach(([name, images]) => {
        colors.push({
          name,
          existingImages: Array.isArray(images) ? images : [],
          files: [],
          stock: product.stock?.[name] ? Number(product.stock[name]) : 0
        });
      });
    }
    if (colors.length === 0) colors.push({ name: "", files: [], existingImages: [], stock: 0 });

    setForm({
      code: product.code || "",
      name: product.name || "",
      variant: product.variant || "",
      sku: product.sku || "",
      price: String(product.price || ""),
      discountPrice: String(product.discountPrice || ""),
      tax: String(product.tax || ""),
      categoryId: product.category?.id ? String(product.category.id) : "",
      subcategory: product.subcategory || "",
      brandId: product.brand?.id ? String(product.brand.id) : "",
      modelCode: product.modelCode || "",
      modelName: product.modelName || "",
      description: product.description || "",
      rating: product.rating ? String(product.rating) : "0",
      isFeatured: product.isFeatured || false,
      isBestSeller: product.isBestSeller || false,
      isDealOfTheDay: product.isDealOfTheDay || false,
      isActive: product.isActive ?? true,
    });

    setColorsList(colors);
    setAttributes(product.attributes ? JSON.stringify(product.attributes, null, 2) : "{}");
    setIsDialogOpen(true);
  };

  const handleSubmit = async () => {
    // Validation
    const errors = {};
    if (!form.name) errors.name = "Product Name is required";
    if (!form.code) errors.code = "Product Code is required";
    if (!form.brandId) errors.brandId = "Brand is required";
    if (!form.categoryId) errors.categoryId = "Category is required";
    if (!form.subcategory) errors.subcategory = "Subcategory is required";
    if (!form.modelCode) errors.modelCode = "Model Code is required";
    if (!form.modelName) errors.modelName = "Model Name is required";
    if (!form.description) errors.description = "Description is required";
    if (!form.price) errors.price = "Base Price is required";
    if (!form.discountPrice) errors.discountPrice = "Selling Price is required";

    setFormErrors(errors);

    if (Object.keys(errors).length > 0) {
      toast({ title: "Validation Error", description: "Please check the highlighted fields", variant: "destructive" });
      return;
    }

    const cErrors = colorsList.map(c => ({
      name: !c.name ? "Color Name is required" : "",
      stock: (c.stock === undefined || c.stock === null || c.stock === "") ? "Stock is required" : ""
    }));

    setColorErrors(cErrors);

    if (cErrors.some(e => e.name || e.stock)) {
      toast({ title: "Color Variant Error", description: "Please check color variant details", variant: "destructive" });
      return;
    }

    if (colorsList.every(c => (c.files?.length || 0) + (c.existingImages?.length || 0) === 0)) {
      setFormErrors(prev => ({ ...prev, images: "At least one image is required for the product" }));
      toast({ title: "Images Missing", description: "At least one image is required for the product", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      Object.entries(form).forEach(([key, val]) => {
        // Convert rating to number if it's a valid number string
        if (key === 'rating' && val !== undefined && val !== null && val !== '') {
          const ratingValue = parseFloat(val);
          if (!isNaN(ratingValue) && ratingValue >= 0 && ratingValue <= 5) {
            formData.append(key, ratingValue);
          } else {
            formData.append(key, 0);
          }
        } else {
          formData.append(key, val);
        }
      });
      formData.append("sellerId", currentUserId);

      // Complex Data Structures
      const stockObj = {};
      const fileColorMapping = {};
      let fileIndex = 0;

      colorsList.forEach(color => {
        if (!color.name) return;
        stockObj[color.name] = color.stock || 0;

        if (color.files?.length) {
          const indices = [];
          color.files.forEach(file => {
            formData.append("images", file);
            indices.push(fileIndex++);
          });
          fileColorMapping[color.name] = indices;
        }
      });

      formData.append("stock", JSON.stringify(stockObj));
      if (Object.keys(fileColorMapping).length) {
        formData.append("fileColorMapping", JSON.stringify(fileColorMapping));
      }

      // Existing Images (for edit)
      const existingImages = {};
      colorsList.forEach(c => {
        if (c.name && c.existingImages?.length) {
          existingImages[c.name] = c.existingImages;
        }
      });
      formData.append("colorsAndImages", JSON.stringify(existingImages));

      try {
        formData.append("attributes", JSON.stringify(JSON.parse(attributes)));
      } catch {
        formData.append("attributes", "{}");
      }

      const safeParse = (val, defaultVal) => {
        if (!val) return defaultVal;
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch { return defaultVal; }
      };

      if (isEditing && editingProductId) {
        const res = await api.put(`/products/${editingProductId}`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: (progressEvent) => {
            const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(percentCompleted);
          }
        });
        setProducts(prev => prev.map(p => {
          if (String(p.id) === String(editingProductId)) {
            const updated = res.data.data;
            return {
              ...p,
              ...updated,
              colorsAndImages: safeParse(updated.colorsAndImages, {}),
              stock: safeParse(updated.stock, {}),
              attributes: safeParse(updated.attributes, {}),
            };
          }
          return p;
        }));
        toast({ title: "Success", description: "Product updated successfully" });
        window.location.reload();
      } else {
        const res = await api.post("/products", formData, {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: (progressEvent) => {
            const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(percentCompleted);
          }
        });
        const newProd = res.data.data;
        const parsedProd = {
          ...newProd,
          colorsAndImages: safeParse(newProd.colorsAndImages, {}),
          stock: safeParse(newProd.stock, {}),
          attributes: safeParse(newProd.attributes, {}),
        };
        setProducts(prev => [parsedProd, ...prev]);
        toast({ title: "Success", description: "Product created successfully" });
        window.location.reload();
      }
      setIsDialogOpen(false);
    } catch (err) {
      console.error(err);
      toast({ title: "Error", description: err.response?.data?.message || "Operation failed", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Handler
  const handleDeleteProduct = async () => {
    if (!productToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/products/${productToDelete.id}?hardDelete=true`);
      setProducts(prev => prev.filter(p => p.id !== productToDelete.id));
      toast({ title: "Product Deleted", description: `"${productToDelete.name}" has been permanently deleted.` });
      setDeleteConfirmOpen(false);
      setProductToDelete(null);
    } catch (err) {
      toast({
        title: "Delete Failed",
        description: err.response?.data?.message || "Failed to delete product. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Color & File Handlers
  const updatedColors = (idx, field, val) => {
    const newColors = [...colorsList];
    newColors[idx] = { ...newColors[idx], [field]: val };
    setColorsList(newColors);
  };

  const handleFileSelect = (idx, files) => {
    if (!files) return;
    const current = colorsList[idx].files || [];
    updatedColors(idx, 'files', [...current, ...Array.from(files)]);
  };

  const removeFile = (cIdx, fIdx) => {
    const newColors = [...colorsList];
    const files = [...newColors[cIdx].files];
    files.splice(fIdx, 1);
    newColors[cIdx].files = files;
    setColorsList(newColors);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Stats Overview - Updated to include new flags */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {loading ? (
          // Skeleton Stats Cards
          Array.from({ length: 6 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="flex items-center gap-4">
                  <Skeleton className="w-12 h-12 rounded-lg" />
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-8 w-16" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          [
            { label: "Total Products", val: stats.total, icon: Package, color: "text-primary", bg: "bg-primary/10" },
            { label: "Active", val: stats.active, icon: CheckCircle, color: "text-green-600", bg: "bg-green-100" },
            { label: "Featured", val: stats.featured, icon: Star, color: "text-amber-500", bg: "bg-amber-100" },
            { label: "Best Sellers", val: stats.bestSellers, icon: Trophy, color: "text-purple-600", bg: "bg-purple-100" },
            { label: "Deal of Day", val: stats.dealOfDay, icon: Zap, color: "text-orange-600", bg: "bg-orange-100" },
            { label: "Out of Stock", val: stats.outOfStock, icon: AlertTriangle, color: "text-red-600", bg: "bg-red-100" },
          ].map((s, i) => (
            <Card key={i}>
              <CardContent className="p-3 sm:p-6">
                <div className="flex items-center gap-2 sm:gap-4">
                  <div className={`w-9 h-9 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center shrink-0 ${s.bg} ${s.color}`}>
                    <s.icon className="h-5 w-5 sm:h-6 sm:w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm text-muted-foreground truncate">{s.label}</p>
                    <p className="text-xl sm:text-2xl font-bold">{s.val}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Main Content */}
      <Card>
        <CardHeader className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 space-y-0 p-4 sm:p-6 pb-4 sm:pb-4">
          {loading ? (
            // Skeleton for header
            <>
              <div className="space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-64" />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Skeleton className="h-10 w-full sm:w-[250px]" />
                <Skeleton className="h-10 w-full sm:w-[180px]" />
                <Skeleton className="h-10 w-full sm:w-[140px]" />
              </div>
            </>
          ) : (
            <>
              <div>
                <CardTitle className="text-xl sm:text-2xl">Product Inventory</CardTitle>
                <CardDescription>Manage your catalog, prices, and stock levels</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="flex gap-2 w-full sm:w-[250px]">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search products..."
                      className="pl-8 w-full"
                      value={searchInput}
                      onChange={e => setSearchInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { setSearchTerm(searchInput); setCurrentPage(1); } }}
                    />
                  </div>
                  <Button onClick={() => { setSearchTerm(searchInput); setCurrentPage(1); }} className="px-3">
                    Search
                  </Button>
                </div>
                <Select value={filterCategory} onValueChange={setFilterCategory}>
                  <SelectTrigger className="flex-1 min-w-0 sm:flex-none sm:w-[180px]">
                    <Filter className="h-4 w-4 mr-2" />
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {categoriesList.map(c => (
                      <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={String(pageSize)} onValueChange={(val) => { setPageSize(val === "all" ? "all" : Number(val)); setCurrentPage(1); }}>
                  <SelectTrigger className="w-[80px]">
                    <SelectValue placeholder="15" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="15">15</SelectItem>
                    <SelectItem value="30">30</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                    <SelectItem value="all">All</SelectItem>
                  </SelectContent>
                </Select>
                <Button onClick={handleExport} variant="outline" title="Export to CSV" className="px-3" disabled={exporting}>
                  {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                </Button>
                <Button onClick={handleOpenAdd} className="w-full sm:w-auto">
                  <Plus className="h-4 w-4 mr-2" /> Add Product
                </Button>
              </div>
            </>
          )}
        </CardHeader>
        <CardContent>
          {/* Styles for sticky columns and scrollbar hiding */}
          <style>{`
  .product-table-container {
    position: relative;
    overflow-x: auto;
    border: 1px solid hsl(var(--border));
    border-radius: var(--radius);
  }
  
  /* Custom Scrollbar Styles */
  .product-table-container::-webkit-scrollbar {
    width: 8px;
    height: 8px;
  }
  
  .product-table-container::-webkit-scrollbar-track {
    background: transparent;
  }
  
  .product-table-container::-webkit-scrollbar-thumb {
    background: hsl(var(--border));
    border-radius: 4px;
  }
  
  .product-table-container::-webkit-scrollbar-thumb:hover {
    background: hsl(var(--muted-foreground) / 0.5);
  }
  
  .product-table {
    min-width: 1400px;
    border-collapse: separate;
    border-spacing: 0;
  }
  
  .sticky-header {
    position: sticky;
    top: 0;
    z-index: 30;
    background-color: hsl(var(--muted));
    backdrop-filter: blur(4px);
  }
  
  .sticky-header th {
    background-color: hsl(var(--muted));
    backdrop-filter: blur(4px);
    font-weight: 600;
  }
  
  .sticky-col {
    position: sticky;
    left: 0;
    z-index: 25;
    background-color: hsl(var(--background));
    border-right: 1px solid hsl(var(--border));
  }
  
  .sticky-col-2 {
    position: sticky;
    left: 80px;
    z-index: 20;
    background-color: hsl(var(--background));
    border-right: 1px solid hsl(var(--border));
  }
  
  /* Ensure sticky cells have proper background when row is hovered */
  .product-table tr:hover .sticky-col,
  .product-table tr:hover .sticky-col-2 {
    background-color: white;
  }
  
  /* Ensure header sticky cells have proper background */
  .sticky-header .sticky-col,
  .sticky-header .sticky-col-2 {
    background-color: hsl(var(--muted));
    backdrop-filter: blur(4px);
    z-index: 35;
  }
  
  /* Add box shadow to indicate sticky columns */
  .sticky-col::after,
  .sticky-col-2::after {
    content: '';
    position: absolute;
    top: 0;
    right: -1px;
    bottom: 0;
    width: 1px;
    background: hsl(var(--border));
  }

  /* Phones: only the image column stays pinned, so the rest of the row has room to scroll */
  @media (max-width: 639px) {
    .sticky-col-2 {
      position: static;
    }
    .sticky-col-2::after {
      display: none;
    }
  }
`}</style>

          <div className="product-table-container">
            <table className="product-table w-full">
              <thead className="sticky-header">
                <tr>
                  <th className="sticky-col p-3 text-left font-medium w-[80px]">Image</th>
                  <th className="sticky-col-2 p-3 text-left font-medium">Product Info</th>
                  <th className="p-3 text-left font-medium">Category</th>
                  <th className="p-3 text-left font-medium">Product Code</th>
                  <th className="p-3 text-left font-medium">Colors</th>
                  <th className="p-3 text-left font-medium">Price</th>
                  <th className="p-3 text-left font-medium">Stock</th>
                  <th className="p-3 text-left font-medium">Featured</th>
                  <th className="p-3 text-left font-medium">Best Seller</th>
                  <th className="p-3 text-left font-medium">Deal of Day</th>
                  <th className="p-3 text-left font-medium">Status</th>
                  <th className="p-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={12} className="p-0 border-0">
                      <TableSkeleton rowCount={10} columnCount={12} showHeader={false} />
                    </td>
                  </tr>
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="h-24 text-center text-muted-foreground p-4">
                      No products found matching your criteria.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((product) => {
                    const img = getImageUrl(Object.values(product.colorsAndImages || {})[0]?.[0]?.url);
                    const stock = typeof product.stock === 'object'
                      ? Object.values(product.stock || {}).reduce((a, b) => a + Number(b), 0)
                      : Number(product.stock);

                    // Extract colors
                    const availableColors = Object.keys(product.colorsAndImages || {});

                    return (
                      <tr key={product.id} className="hover:bg-muted/50 border-b transition-colors">
                        <td className="sticky-col p-3 align-middle">
                          <div className="h-12 w-12 rounded-md border bg-white flex items-center justify-center overflow-hidden">
                            {img ? (
                              <img src={img} alt="" className="h-full w-full object-contain" />
                            ) : (
                              <ImageIcon className="h-6 w-6 text-muted-foreground opacity-50" />
                            )}
                          </div>
                        </td>
                        <td className="sticky-col-2 p-3 align-middle">
                          <div className="flex flex-col max-w-[250px]">
                            <span className="font-medium truncate" title={product.name}>{product.name}</span>
                            <span className="text-xs text-muted-foreground font-mono truncate">{product.sku}</span>
                          </div>
                        </td>
                        <td className="p-3 align-middle">
                          <Badge variant="outline" className="font-normal whitespace-nowrap">
                            {product.category?.name || "Uncategorized"}
                          </Badge>
                        </td>
                        <td className="p-3 align-middle">
                          <span className="font-mono text-sm whitespace-nowrap">{product.code}</span>
                        </td>
                        <td className="p-3 align-middle">
                          <div className="flex flex-wrap gap-1 max-w-[150px]">
                            {availableColors.length > 0 ? (
                              availableColors.map((color, idx) => (
                                <Badge key={idx} variant="secondary" className="text-[10px] px-1 py-0 h-5 whitespace-nowrap">
                                  {color}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 align-middle">
                          <div className="flex flex-col whitespace-nowrap">
                            <span className="font-medium">₹{product.discountPrice}</span>
                            {product.discountPrice && (
                              <span className="text-xs text-muted-foreground line-through">₹{product.price}</span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 align-middle">
                          {typeof product.stock === 'object' && product.stock !== null ? (
                            <div className="space-y-0.5 min-w-[100px]">
                              {Object.entries(product.stock).map(([color, qty]) => (
                                <div key={color} className="flex items-center gap-1">
                                  <Badge
                                    variant={Number(qty) > 0 ? "secondary" : "destructive"}
                                    className={`text-[10px] px-1.5 py-0 h-4 whitespace-nowrap ${Number(qty) > 0 ? "bg-green-100 text-green-800" : ""
                                      }`}
                                  >
                                    {color}: {qty}
                                  </Badge>
                                </div>
                              ))}
                              <span className="text-[10px] text-muted-foreground">Total: {stock}</span>
                            </div>
                          ) : (
                            <Badge
                              variant={stock > 0 ? "secondary" : "destructive"}
                              className={stock > 0 ? "bg-green-100 text-green-800 hover:bg-green-200 whitespace-nowrap" : "whitespace-nowrap"}
                            >
                              {stock} in stock
                            </Badge>
                          )}
                        </td>
                        <td className="p-3 align-middle">
                          {product.isFeatured ? (
                            <Badge variant="default" className="bg-amber-500 hover:bg-amber-600 whitespace-nowrap">
                              <Star className="h-3 w-3 mr-1 fill-current" /> Yes
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground whitespace-nowrap">No</Badge>
                          )}
                        </td>
                        <td className="p-3 align-middle">
                          {product.isBestSeller ? (
                            <Badge variant="default" className="bg-purple-600 hover:bg-purple-700 whitespace-nowrap">
                              <Trophy className="h-3 w-3 mr-1" /> Yes
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground whitespace-nowrap">No</Badge>
                          )}
                        </td>
                        <td className="p-3 align-middle">
                          {product.isDealOfTheDay ? (
                            <Badge variant="default" className="bg-orange-600 hover:bg-orange-700 whitespace-nowrap">
                              <Zap className="h-3 w-3 mr-1" /> Yes
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground whitespace-nowrap">No</Badge>
                          )}
                        </td>
                        <td className="p-3 align-middle">
                          <div className="flex flex-col gap-1">
                            {product.isActive ? (
                              <Badge variant="default" className="w-fit bg-green-600 hover:bg-green-700 text-[10px] whitespace-nowrap">
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="w-fit text-[10px] whitespace-nowrap">InActive</Badge>
                            )}
                          </div>
                        </td>
                        <td className="p-3 align-middle text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                              onClick={() => handleOpenEdit(product)}
                              title="Edit product"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => {
                                setProductToDelete(product);
                                setDeleteConfirmOpen(true);
                              }}
                              title="Delete product"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6">
              <div className="text-sm text-muted-foreground text-center sm:text-left">
                Showing {pageSize === "all" ? 1 : Math.min((currentPage - 1) * pageSize + 1, pagination.totalItems || 0)} to{" "}
                {pageSize === "all" ? (pagination.totalItems || filteredProducts.length) : Math.min(currentPage * pageSize, pagination.totalItems || filteredProducts.length)} of{" "}
                {pagination.totalItems || filteredProducts.length} products
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(currentPage - 1)}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4 sm:mr-1" />
                  <span className="hidden sm:inline">Previous</span>
                </Button>

                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum;
                    if (totalPages <= 5) {
                      pageNum = i + 1;
                    } else if (currentPage <= 3) {
                      pageNum = i + 1;
                    } else if (currentPage >= totalPages - 2) {
                      pageNum = totalPages - 4 + i;
                    } else {
                      pageNum = currentPage - 2 + i;
                    }

                    return (
                      <Button
                        key={pageNum}
                        variant={currentPage === pageNum ? "default" : "outline"}
                        size="sm"
                        className="h-8 w-8"
                        onClick={() => handlePageChange(pageNum)}
                      >
                        {pageNum}
                      </Button>
                    );
                  })}
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePageChange(currentPage + 1)}
                  disabled={currentPage === totalPages}
                >
                  <span className="hidden sm:inline">Next</span>
                  <ChevronRight className="h-4 w-4 sm:ml-1" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Product Form Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent 
          className="max-w-4xl max-h-[90vh] flex flex-col p-0 gap-0"
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <DialogHeader className="px-4 sm:px-6 py-4 pr-10 border-b">
            <DialogTitle>{isEditing ? "Edit Product" : "Add New Product"}</DialogTitle>
            <DialogDescription>Fill in the details below to {isEditing ? "update" : "create"} a product.</DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto">
            <div className="p-4 sm:p-6">
              <Tabs defaultValue="basic" className="w-full">
                <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto gap-1 mb-4 sm:mb-6">
                  <TabsTrigger value="basic">Basic Info</TabsTrigger>
                  <TabsTrigger value="pricing">Pricing</TabsTrigger>
                  <TabsTrigger value="images">Images & Colors</TabsTrigger>
                  <TabsTrigger value="attributes">Attributes</TabsTrigger>
                </TabsList>

                {/* BASIC INFO TAB */}
                <TabsContent value="basic" className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Product Name *</Label>
                      <Input required value={form.name} onChange={e => { setForm({ ...form, name: e.target.value }); setFormErrors({ ...formErrors, name: "" }); }} placeholder="e.g. Cotton T-Shirt" />
                      {formErrors.name && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.name}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Product Code *</Label>
                      <Input required value={form.code} onChange={e => { setForm({ ...form, code: e.target.value }); setFormErrors({ ...formErrors, code: "" }); }} placeholder="e.g. TSHIRT-001" />
                      {formErrors.code && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.code}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Brand *</Label>
                      <Select required value={form.brandId} onValueChange={v => { setForm({ ...form, brandId: v }); setFormErrors({ ...formErrors, brandId: "" }); }}>
                        <SelectTrigger><SelectValue placeholder="Select Brand" /></SelectTrigger>
                        <SelectContent>
                          {brands.map(b => <SelectItem key={b.id} value={String(b.id)}>{b.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {formErrors.brandId && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.brandId}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Category *</Label>
                      <Select required value={form.categoryId} onValueChange={v => { setForm({ ...form, categoryId: v }); setFormErrors({ ...formErrors, categoryId: "" }); }}>
                        <SelectTrigger><SelectValue placeholder="Select Category" /></SelectTrigger>
                        <SelectContent>
                          {categoriesList.map(c => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {formErrors.categoryId && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.categoryId}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Subcategory *</Label>
                      <Select required value={form.subcategory} onValueChange={v => { setForm({ ...form, subcategory: v }); setFormErrors({ ...formErrors, subcategory: "" }); }}>
                        <SelectTrigger><SelectValue placeholder="Select Subcategory" /></SelectTrigger>
                        <SelectContent>
                          {categoriesList.find(c => String(c.id) === form.categoryId)?.subcategories.map(s => (
                            <SelectItem key={s} value={s}>{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {formErrors.subcategory && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.subcategory}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Model Code *</Label>
                      <Input required value={form.modelCode} onChange={e => { setForm({ ...form, modelCode: e.target.value }); setFormErrors({ ...formErrors, modelCode: "" }); }} placeholder="e.g. MOD-2024" />
                      {formErrors.modelCode && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.modelCode}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Model Name *</Label>
                      <Input required value={form.modelName} onChange={e => { setForm({ ...form, modelName: e.target.value }); setFormErrors({ ...formErrors, modelName: "" }); }} placeholder="e.g. Summer Edition" />
                      {formErrors.modelName && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.modelName}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>SKU (Auto-Generated)</Label>
                      <Input value={form.sku} readOnly className="bg-muted font-mono" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Description *</Label>
                    <Textarea required value={form.description} onChange={e => { setForm({ ...form, description: e.target.value }); setFormErrors({ ...formErrors, description: "" }); }} placeholder="Product details..." rows={4} />
                    {formErrors.description && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.description}</p>}
                  </div>

                  {/* Rating Input */}
                  <div className="space-y-2">
                    <Label htmlFor="rating">Product Rating (0-5) *</Label>
                    <div className="flex items-center gap-3">
                      <Input
                        id="rating"
                        type="number"
                        min="0"
                        max="5"
                        step="0.1"
                        value={form.rating}
                        onChange={e => {
                          const value = e.target.value;
                          // Validate: must be between 0 and 5
                          if (value === "" || (parseFloat(value) >= 0 && parseFloat(value) <= 5)) {
                            setForm({ ...form, rating: value });
                          }
                        }}
                        placeholder="0.0"
                        className="w-32"
                      />
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-5 w-5 transition-colors ${parseFloat(form.rating || 0) >= star
                              ? "text-yellow-500 fill-yellow-500"
                              : parseFloat(form.rating || 0) >= star - 0.5
                                ? "text-yellow-500 fill-yellow-500/50"
                                : "text-gray-300"
                              }`}
                            onClick={() => setForm({ ...form, rating: String(star) })}
                            style={{ cursor: "pointer" }}
                          />
                        ))}
                      </div>
                      <span className="text-sm text-muted-foreground">
                        {form.rating ? `${form.rating} / 5.0` : "Not rated"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Set the initial product rating (0.0 to 5.0). This can be updated based on customer reviews.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-4 pt-4">
                    <div className="flex items-center gap-2">
                      <Switch checked={form.isActive} onCheckedChange={c => setForm({ ...form, isActive: c })} />
                      <Label>Active Product</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch checked={form.isFeatured} onCheckedChange={c => setForm({ ...form, isFeatured: c })} />
                      <Label>Featured Product</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch checked={form.isBestSeller} onCheckedChange={c => setForm({ ...form, isBestSeller: c })} />
                      <Label>Best Seller</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch checked={form.isDealOfTheDay} onCheckedChange={c => setForm({ ...form, isDealOfTheDay: c })} />
                      <Label>Deal of the Day</Label>
                    </div>
                  </div>
                </TabsContent>

                {/* PRICING TAB */}
                <TabsContent value="pricing" className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Base Price (₹) *</Label>
                      <Input required type="number" value={form.price} onChange={e => { setForm({ ...form, price: e.target.value }); setFormErrors({ ...formErrors, price: "" }); }} placeholder="0.00" />
                      {formErrors.price && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.price}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Selling Price (₹) *</Label>
                      <Input required type="number" value={form.discountPrice} onChange={e => { setForm({ ...form, discountPrice: e.target.value }); setFormErrors({ ...formErrors, discountPrice: "" }); }} placeholder="0.00" />
                      {formErrors.discountPrice && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.discountPrice}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label>Tax Rate (%)</Label>
                      <Input type="number" value={form.tax} onChange={e => setForm({ ...form, tax: e.target.value })} placeholder="0" />
                    </div>
                  </div>
                  <div className="bg-muted/50 p-4 rounded-lg mt-4">
                    <h4 className="font-semibold mb-2 flex items-center gap-2"><Tag className="h-4 w-4" /> Pricing Summary</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
                      <div className="flex justify-between"><span>Base Price:</span> <span className="font-mono">₹{form.price || 0}</span></div>
                      <div className="flex justify-between"><span>Selling Price:</span> <span className="font-mono text-green-600">₹{form.discountPrice || 0}</span></div>
                      <div className="flex justify-between border-t pt-1 font-bold"><span>Final Display:</span> <span>₹{form.discountPrice || form.price || 0}</span></div>
                    </div>
                  </div>
                </TabsContent>

                {/* IMAGES TAB */}
                <TabsContent value="images" className="space-y-6">
                  <div className="flex flex-wrap gap-2 justify-between items-center bg-muted/30 p-3 rounded-lg border">
                    <div>
                      <h4 className="font-semibold">Color Variants</h4>
                      <p className="text-xs text-muted-foreground">Manage colors, stock, and images</p>
                      {formErrors.images && <p className="text-[10px] font-medium text-destructive mt-1">{formErrors.images}</p>}
                    </div>
                    <Button size="sm" onClick={() => setColorsList([...colorsList, { name: "", files: [], existingImages: [], stock: 0 }])}>
                      <Plus className="h-4 w-4 mr-1" /> Add Color
                    </Button>
                  </div>

                  {colorsList.map((color, idx) => (
                    <div key={idx} className="border rounded-xl p-3 sm:p-4 pt-10 sm:pt-4 space-y-4 relative bg-card">
                      <Button variant="ghost" size="icon" className="absolute top-2 right-2 text-destructive hover:bg-destructive/10" onClick={() => {
                        const newColors = [...colorsList];
                        newColors.splice(idx, 1);
                        setColorsList(newColors);
                      }}><Trash2 className="h-4 w-4" /></Button>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:pr-10">
                        <div className="space-y-2">
                          <Label>Color Name *</Label>
                          <Input required value={color.name} onChange={e => {
                            updatedColors(idx, 'name', e.target.value);
                            const newErrors = [...colorErrors];
                            if (newErrors[idx]) newErrors[idx].name = "";
                            setColorErrors(newErrors);
                          }} placeholder="e.g. Navy Blue" />
                          {colorErrors[idx]?.name && <p className="text-[10px] font-medium text-destructive mt-1">{colorErrors[idx].name}</p>}
                        </div>
                        <div className="space-y-2">
                          <Label>Stock Quantity *</Label>
                          <Input required type="number" value={color.stock} onChange={e => {
                            updatedColors(idx, 'stock', Number(e.target.value));
                            const newErrors = [...colorErrors];
                            if (newErrors[idx]) newErrors[idx].stock = "";
                            setColorErrors(newErrors);
                          }} placeholder="0" />
                          {colorErrors[idx]?.stock && <p className="text-[10px] font-medium text-destructive mt-1">{colorErrors[idx].stock}</p>}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase text-black">Images *</Label>
                        <div className="flex flex-wrap gap-2">
                          {color.existingImages?.map((img, iIdx) => (
                            <div key={`exist-${iIdx}`} className="relative h-20 w-20 rounded-md border overflow-hidden group">
                              <img src={getImageUrl(img.url)} className="h-full w-full object-cover" />
                              <button className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:bg-black/30 flex items-center justify-center text-white transition-opacity"
                                onClick={() => {
                                  const newColors = [...colorsList];
                                  newColors[idx].existingImages.splice(iIdx, 1);
                                  setColorsList(newColors);
                                }}>
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                          {color.files?.map((file, fIdx) => (
                            <div key={`new-${fIdx}`} className="relative h-20 w-20 rounded-md border overflow-hidden group">
                              <img src={URL.createObjectURL(file)} className="h-full w-full object-cover" />
                              <button className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:bg-black/30 flex items-center justify-center text-white transition-opacity"
                                onClick={() => removeFile(idx, fIdx)}>
                                <Trash2 className="h-4 w-4" />
                              </button>
                              <Badge className="absolute bottom-0 left-0 right-0 rounded-none text-[10px] h-4 px-1">New</Badge>
                            </div>
                          ))}
                          <div className="relative h-20 w-20 rounded-md overflow-hidden p-[2px] group">
                            {/* Rotating Yellow Ring Animation */}
                            <div className="absolute inset-[-100%] bg-[conic-gradient(from_0deg,transparent_0deg,transparent_300deg,#eab308_300deg,#eab308_360deg)] animate-[spin_4s_linear_infinite]" />
                            
                            <label className="relative h-full w-full flex flex-col items-center justify-center rounded-md border border-dashed bg-background hover:bg-muted/80 cursor-pointer transition-colors z-10">
                              <Upload className="h-5 w-5 text-muted-foreground mb-1 group-hover:text-yellow-600 transition-colors" />
                              <span className="text-[10px] text-muted-foreground font-medium group-hover:text-yellow-700 transition-colors">Upload</span>
                              <input type="file" multiple accept="image/*" className="hidden"
                                onChange={e => handleFileSelect(idx, e.target.files)}
                              />
                            </label>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </TabsContent>

                {/* ATTRIBUTES TAB */}
                <TabsContent value="attributes" className="space-y-4">
                  <div className="space-y-2">
                    <Label>Additional Attributes (JSON Format)</Label>
                    <CardDescription className="mb-2">Enter technical specs like Size, Material, Warranty in JSON format.</CardDescription>
                    <Textarea
                      value={attributes}
                      onChange={e => setAttributes(e.target.value)}
                      className="font-mono text-sm"
                      rows={10}
                      placeholder='{
  "Material": "100% Cotton",
  "Fit": "Regular",
  "Care": "Machine wash cold"
}'
                    />
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>

          {isSubmitting && uploadProgress > 0 && (
            <div className="px-4 sm:px-6 py-2 bg-muted/30 border-t">
              <div className="flex justify-between text-xs mb-1">
                <span>Uploading images...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full bg-secondary h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-primary h-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <DialogFooter className="border-t p-4 gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsDialogOpen(false)} disabled={isSubmitting}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {isEditing ? "Save Changes" : "Create Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirmation Dialog ──────────────────────────────────────── */}
      <Dialog open={deleteConfirmOpen} onOpenChange={(open) => {
        if (!isDeleting) {
          setDeleteConfirmOpen(open);
          if (!open) setProductToDelete(null);
        }
      }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-3 mb-1">
              <div className="w-11 h-11 rounded-full bg-destructive/10 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5 text-destructive" />
              </div>
              <div>
                <DialogTitle className="text-lg">Delete Product</DialogTitle>
                <DialogDescription className="text-sm mt-0.5">
                  This action cannot be undone.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="bg-muted/50 border border-border rounded-lg p-4 my-2">
            <p className="text-sm text-muted-foreground">
              You are about to permanently delete:
            </p>
            <p className="font-semibold text-foreground mt-1 truncate">
              {productToDelete?.name}
            </p>
            {productToDelete?.sku && (
              <p className="text-xs text-muted-foreground font-mono mt-0.5">
                SKU: {productToDelete.sku}
              </p>
            )}
          </div>

          <p className="text-sm text-muted-foreground">
            All product images, stock information, and associated data will be permanently removed from the system.
          </p>

          <DialogFooter className="gap-2 mt-2">
            <Button
              variant="outline"
              onClick={() => {
                setDeleteConfirmOpen(false);
                setProductToDelete(null);
              }}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteProduct}
              disabled={isDeleting}
              className="gap-2"
            >
              {isDeleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              {isDeleting ? "Deleting..." : "Yes, Delete Product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};