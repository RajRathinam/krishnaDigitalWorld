import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, AlertCircle, Trash2, Gift, Search, X, Plus, ChevronRight, Ticket, CheckCircle, Clock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import api from "@/lib/api";
import { ADMIN_PAGE_SIZE, fetchAllPages } from "@/lib/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { csvCell } from "@/lib/csv";

export const UserCouponManagement = () => {
  const [searchParams] = useSearchParams();
  const userIdFromParams = searchParams.get("userId");
  const orderIdFromParams = searchParams.get("orderId");
  
  console.log("UserCouponManagement mounted, userIdFromParams:", userIdFromParams, "orderId:", orderIdFromParams);
  
  const [userCoupons, setUserCoupons] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [filterUsed, setFilterUsed] = useState("all");
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState(null);
  const [assignDialogOpen, setAssignDialogOpen] = useState(!!userIdFromParams);
  const [selectedUserId, setSelectedUserId] = useState(userIdFromParams || "");
  const [selectedUserData, setSelectedUserData] = useState(null);
  const [discountValue, setDiscountValue] = useState("");
  const [discountType, setDiscountType] = useState("percentage");
  const [maxAmount, setMaxAmount] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalPages, setTotalPages] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [stats, setStats] = useState({
    total: 0,
    available: 0,
    used: 0,
    expired: 0
  });

  const fetchUserCoupons = async (pageNum = 1, showInitialLoading = false) => {
    try {
      if (showInitialLoading) {
        setLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);
      
      const params = {
        page: pageNum,
        limit: pageSize === "all" ? ADMIN_PAGE_SIZE : pageSize,
      };
      
      if (filterUsed !== "all") {
        params.isUsed = filterUsed === "used";
      }
      
      if (searchTerm.trim()) {
        params.couponCode = searchTerm;
      }
      
      const response = await api.get("/coupons/admin/user-coupons", { params });
      
      if (response.data.success) {
        setUserCoupons(response.data.data.userCoupons);
        setTotalPages(response.data.data.pagination.totalPages);
        setPage(pageNum);
        
        // Update stats from the response
        if (response.data.data.stats) {
          setStats(response.data.data.stats);
        } else {
          // Calculate stats from the fetched data if not provided by API
          const coupons = response.data.data.userCoupons;
          const now = new Date();
          const calculatedStats = {
            total: response.data.data.pagination.total || coupons.length,
            available: coupons.filter(uc => !uc.isUsed && new Date(uc.coupon.validUntil) > now).length,
            used: coupons.filter(uc => uc.isUsed).length,
            expired: coupons.filter(uc => !uc.isUsed && new Date(uc.coupon.validUntil) <= now).length
          };
          setStats(calculatedStats);
        }
      } else {
        setError(response.data.message || "Failed to fetch user coupons");
      }
    } catch (error) {
      console.error("Failed to fetch user coupons:", error);
      const errorMessage = error.response?.data?.message || "Failed to fetch user coupons";
      setError(errorMessage);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  const fetchUsers = async (searchQuery = "") => {
    try {
      setLoadingUsers(true);
      const response = await api.get("/admin/users/search", {
        params: { q: searchQuery, limit: 10 }
      });
      
      if (response.data.success) {
        setUsers(response.data.data || []);
      }
    } catch (error) {
      console.error("Failed to fetch users:", error);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    fetchUserCoupons(1, userCoupons.length === 0);
  }, [filterUsed, searchTerm, pageSize]);

  const handlePageSizeChange = (newSize) => {
    setPageSize(newSize === "all" ? "all" : parseInt(newSize));
  };

  const handleExportCoupons = async () => {
    try {
      setExporting(true);
      const filters = {};
      if (filterUsed !== "all") filters.isUsed = filterUsed === "used";
      if (searchTerm.trim()) filters.couponCode = searchTerm;

      // PERF-001: page through all user coupons (server returns max 2000 per request)
      const exportData = await fetchAllPages(async (page, limit) => {
        const response = await api.get("/coupons/admin/user-coupons", { params: { ...filters, page, limit } });
        if (!response.data.success) throw new Error("Failed to fetch coupons");
        return response.data.data.userCoupons || [];
      });

      if (!exportData.length) { toast.error("No coupons to export"); return; }
      const esc = csvCell; // SEC-024: formula-safe CSV cell
      const headers = ["User Name", "User Email", "Coupon Code", "Discount Type", "Discount Value", "Status", "Valid Until"].join(",");
      const rows = exportData.map(uc => {
        const isUsed = uc.isUsed;
        const isExpired = new Date(uc.coupon.validUntil) < new Date() && !isUsed;
        const status = isExpired ? "Expired" : (isUsed ? "Used" : "Available");
        return [
          uc.user?.name || "", uc.user?.email || "", uc.coupon?.code || "",
          uc.coupon?.discountType || "", uc.coupon?.discountValue || "",
          status, formatDate(uc.coupon?.validUntil || "")
        ].map(esc).join(",");
      });
      const blob = new Blob([[headers, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
      const link = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: `user_coupons_${new Date().toISOString().slice(0,10)}.csv`,
      });
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      toast.success(`${exportData.length} coupons exported`);
    } catch (e) {
      toast.error(e.message || "Failed to export");
    } finally {
      setExporting(false);
    }
  };

  // Handle userId from query params - open dialog and pre-select user
  useEffect(() => {
    console.log("userId effect running, userIdFromParams:", userIdFromParams);
    if (userIdFromParams) {
      console.log("useEffect triggered - userIdFromParams:", userIdFromParams);
      // Parse and set the user ID
      const parsedUserId = parseInt(userIdFromParams);
      if (!isNaN(parsedUserId)) {
        console.log("Setting selectedUserId to:", String(parsedUserId));
        setSelectedUserId(String(parsedUserId));
        setAssignDialogOpen(true);
        console.log("Dialog should open now");
      }
    }
  }, [userIdFromParams]);

  // Fetch user data when selectedUserId changes
  useEffect(() => {
    if (selectedUserId && !selectedUserData) {
      const fetchUserData = async () => {
        try {
          const response = await api.get(`/admin/users/${selectedUserId}`);
          if (response.data && response.data.data) {
            setSelectedUserData(response.data.data);
            console.log("User data fetched:", response.data.data);
          }
        } catch (err) {
          console.error("Error fetching user data:", err);
          // Still show user ID even if fetch fails
        }
      };
      fetchUserData();
    }
  }, [selectedUserId, selectedUserData]);

  const handleDeleteCoupon = async (userId, userCouponId) => {
    const confirmed = window.confirm(
      "Are you sure you want to remove this coupon from the user?"
    );
    if (!confirmed) return;

    try {
      setDeleting(userCouponId);
      const response = await api.delete(
        `/coupons/admin/users/${userId}/coupons/${userCouponId}`
      );
      
      if (response.data.success) {
        toast.success("Coupon removed successfully");
        fetchUserCoupons(page);
      } else {
        toast.error(response.data.message || "Failed to remove coupon");
      }
    } catch (error) {
      console.error("Failed to delete coupon:", error);
      toast.error(error.response?.data?.message || "Failed to remove coupon");
    } finally {
      setDeleting(null);
    }
  };

  const handleAssignCoupon = async () => {
    if (!selectedUserId || !discountValue) {
      toast.error("Please fill in all required fields");
      return;
    }

    try {
      setAssigning(true);
      const response = await api.post(
        `/coupons/admin/users/${selectedUserId}/assign-coupon`,
        {
          discountValue: parseFloat(discountValue),
          discountType,
          maxAmount: maxAmount ? parseFloat(maxAmount) : null,
          orderId: orderIdFromParams ? parseInt(orderIdFromParams) : null
        }
      );
      
      if (response.data.success) {
        toast.success(response.data.message || "Coupon assigned successfully");
        setAssignDialogOpen(false);
        setSelectedUserId("");
        setSelectedUserData(null);
        setDiscountValue("");
        setDiscountType("percentage");
        setMaxAmount("");
        fetchUserCoupons(1);
      } else {
        toast.error(response.data.message || "Failed to assign coupon");
      }
    } catch (error) {
      console.error("Failed to assign coupon:", error);
      toast.error(error.response?.data?.message || "Failed to assign coupon");
    } finally {
      setAssigning(false);
    }
  };

  const formatPrice = (price) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(typeof price === "string" ? parseFloat(price) : price || 0);

  const formatDate = (d) =>
    new Date(d).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

  if (loading) return <TableSkeleton />;

  return (
    <div className="space-y-4">
      {/* Header with action buttons */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl sm:text-2xl font-bold">User Coupon Management</h2>
        <Button
          onClick={() => {
            setSelectedUserId("");
            setSelectedUserData(null);
            setDiscountValue("");
            setDiscountType("percentage");
            setAssignDialogOpen(true);
            setUsers([]);
          }}
          className="gap-2 hidden"
        >
          <Plus className="w-4 h-4" />
          Assign Coupon
        </Button>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs sm:text-sm font-medium text-muted-foreground">Total Coupons</p>
                <p className="text-xl sm:text-2xl font-bold">{stats.total}</p>
              </div>
              <div className="h-9 w-9 sm:h-12 sm:w-12 shrink-0 bg-primary/10 rounded-full flex items-center justify-center">
                <Ticket className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs sm:text-sm font-medium text-muted-foreground">Available</p>
                <p className="text-xl sm:text-2xl font-bold text-green-600">{stats.available}</p>
              </div>
              <div className="h-9 w-9 sm:h-12 sm:w-12 shrink-0 bg-green-500/10 rounded-full flex items-center justify-center">
                <CheckCircle className="h-5 w-5 sm:h-6 sm:w-6 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs sm:text-sm font-medium text-muted-foreground">Used</p>
                <p className="text-xl sm:text-2xl font-bold text-blue-600">{stats.used}</p>
              </div>
              <div className="h-9 w-9 sm:h-12 sm:w-12 shrink-0 bg-blue-500/10 rounded-full flex items-center justify-center">
                <CheckCircle className="h-5 w-5 sm:h-6 sm:w-6 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs sm:text-sm font-medium text-muted-foreground">Expired</p>
                <p className="text-xl sm:text-2xl font-bold text-orange-600">{stats.expired}</p>
              </div>
              <div className="h-9 w-9 sm:h-12 sm:w-12 shrink-0 bg-orange-500/10 rounded-full flex items-center justify-center">
                <Clock className="h-5 w-5 sm:h-6 sm:w-6 text-orange-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters (Merged into Table Card below, this standalone card is removed) */}

      {/* Error message */}
      {error && (
        <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-destructive">Error</h3>
            <p className="text-sm text-destructive/80">{error}</p>
          </div>
        </div>
      )}

      {/* Assign Coupon Dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Coupon to User</DialogTitle>
            <DialogDescription>
              Create and assign a custom discount coupon to a user
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="flex flex-col">
              <label className="text-sm font-medium mb-2 block">
                Selected User
              </label>
              <Input
                placeholder="Search user by name..."
                onChange={(e) => {
                  if (e.target.value.length > 0) {
                    fetchUsers(e.target.value);
                  } else {
                    setUsers([]);
                  }
                }}
                className="mb-2 hidden"
              />
              {loadingUsers && (
                <div className="text-center py-2">
                  <Loader2 className="w-4 h-4 animate-spin inline" />
                </div>
              )}
              {users.length > 0 && (
                <div className="border rounded-md max-h-48 overflow-y-auto mb-2">
                  {users.map((user) => (
                    <div
                      key={user.id}
                      onClick={() => {
                        setSelectedUserId(String(user.id));
                        setSelectedUserData(user);
                        setUsers([]);
                      }}
                      className="p-2 hover:bg-muted cursor-pointer border-b last:border-b-0 flex items-center justify-between"
                    >
                      <div>
                        <p className="font-medium text-sm">{user.name}</p>
                        <p className="text-xs text-muted-foreground">{user.email || user.phone}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* Selected User Display */}
              {selectedUserId && selectedUserData && (
                <div className="flex items-center gap-2 p-3 border rounded-md bg-muted/30">
                  <div className="flex-1 flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                      <span className="text-sm font-medium text-primary">
                        {selectedUserData.name?.charAt(0).toUpperCase()}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-medium">{selectedUserData.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {selectedUserData.email || selectedUserData.phone}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 hidden"
                    onClick={() => {
                      setSelectedUserId("");
                      setSelectedUserData(null);
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {selectedUserId && !selectedUserData && (
                <div className="flex items-center gap-2 p-3 border rounded-md bg-muted/30">
                  <div className="flex-1">
                    <p className="text-sm text-muted-foreground">User #{selectedUserId}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => setSelectedUserId("")}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">
                Discount Type
              </label>
              <Select value={discountType} onValueChange={setDiscountType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">Percentage (%)</SelectItem>
                  <SelectItem value="fixed">Fixed Amount (₹)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">
                Discount Value
              </label>
              <Input
                type="number"
                placeholder="Enter discount value"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value)}
              />
            </div>
            {discountType === "percentage" && (
              <div>
                <label className="text-sm font-medium mb-2 block">
                  Maximum Discount Amount (₹)
                </label>
                <Input
                  type="number"
                  placeholder="Enter max discount cap (optional)"
                  value={maxAmount}
                  onChange={(e) => setMaxAmount(e.target.value)}
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Limits the discount to this amount even if the percentage calculation is higher.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setAssignDialogOpen(false);
                setSelectedUserId("");
                setSelectedUserData(null);
                setDiscountValue("");
                setDiscountType("percentage");
                setMaxAmount("");
              }}
              disabled={assigning}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAssignCoupon}
              disabled={assigning}
              className="gap-2"
            >
              {assigning && <Loader2 className="w-4 h-4 animate-spin" />}
              Assign Coupon
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Table */}
      <Card>
        <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center justify-between space-y-0 p-4 sm:p-6 pb-4 sm:pb-4">
          <div>
            <CardTitle>User Coupons</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Showing {userCoupons.length} of {stats.total} coupons
            </p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="flex w-full sm:w-auto sm:flex-1 md:w-[250px] gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search code..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSearchTerm(searchInput); }}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              <Button onClick={() => setSearchTerm(searchInput)} className="h-9 px-3">
                Search
              </Button>
            </div>
            
            <Select value={filterUsed} onValueChange={setFilterUsed}>
              <SelectTrigger className="flex-1 sm:flex-none sm:w-[140px] h-9 text-sm">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="available">Available</SelectItem>
                <SelectItem value="used">Used</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2 sm:border-l sm:pl-3 sm:ml-1">
              <span className="text-xs text-muted-foreground whitespace-nowrap">Show:</span>
              <Select value={pageSize.toString()} onValueChange={handlePageSizeChange} disabled={loading}>
                <SelectTrigger className="w-[80px] h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[15, 30, 45, 100, "all"].map(s => <SelectItem key={s} value={s.toString()}>{s === "all" ? "All" : s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            
            <Button onClick={handleExportCoupons} variant="outline" title="Export to CSV" className="h-9 px-3" disabled={exporting}>
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4 mr-2" />}
              <span className="text-sm">Export</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="relative">
          {isRefreshing && (
            <div className="absolute inset-0 bg-background/50 backdrop-blur-[1px] z-10 flex items-center justify-center rounded-lg">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          )}
          {userCoupons.length === 0 ? (
            <div className="text-center py-8">
              <Gift className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No user coupons found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Coupon Code</TableHead>
                    <TableHead>Discount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Valid Until</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {userCoupons.map((uc) => (
                    <TableRow key={uc.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium text-sm">{uc.user.name}</p>
                          <p className="text-xs text-muted-foreground">{uc.user.email}</p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{uc.coupon.code}</Badge>
                      </TableCell>
                      <TableCell>
                        <span className="font-medium">
                          {uc.coupon.discountType === "percentage"
                            ? `${uc.coupon.discountValue}%`
                            : formatPrice(uc.coupon.discountValue)}
                        </span>
                        {(uc.maxAmount || uc.coupon.maxDiscount) && uc.coupon.discountType === "percentage" && (
                          <p className="text-[10px] text-muted-foreground">
                            Max: {formatPrice(uc.maxAmount || uc.coupon.maxDiscount)}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        {new Date(uc.coupon.validUntil) < new Date() && !uc.isUsed ? (
                          <Badge variant="secondary" className="bg-orange-500/10 text-orange-600">
                            Expired
                          </Badge>
                        ) : (
                          <Badge
                            variant={uc.isUsed ? "secondary" : "outline"}
                            className={uc.isUsed ? "bg-blue-500/10 text-blue-600" : ""}
                          >
                            {uc.isUsed ? "Used" : "Available"}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="text-sm">
                          {formatDate(uc.coupon.validUntil)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteCoupon(uc.userId, uc.id)}
                          disabled={deleting === uc.id || uc.isUsed}
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        >
                          {deleting === uc.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchUserCoupons(page - 1)}
                disabled={page === 1}
              >
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fetchUserCoupons(page + 1)}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};