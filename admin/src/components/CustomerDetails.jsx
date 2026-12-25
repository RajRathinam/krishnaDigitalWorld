import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft, User, Mail, Phone, Calendar, MapPin, ShoppingBag,
  Package, Tag, Clock, Eye, Truck, Loader2, CreditCard,
  CalendarDays, UserCheck, UserX, Home, Award, Hash,
  XCircle, CheckCircle, BadgePercent, Ticket,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { getImageUrl } from "@/lib/utils";

/* ═══════════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════════ */
const fmt = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR",
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(typeof amount === "string" ? parseFloat(amount) : amount || 0);

const fmtDate = (d, includeTime = true) => {
  if (!d) return "N/A";
  try {
    const date = new Date(d);
    const opts = { year: "numeric", month: "short", day: "numeric" };
    if (includeTime) { opts.hour = "2-digit"; opts.minute = "2-digit"; }
    return new Intl.DateTimeFormat("en-IN", opts).format(date);
  } catch { return "N/A"; }
};

const ORDER_STATUS_STYLES = {
  pending:    "bg-yellow-100 text-yellow-800",
  confirmed:  "bg-blue-100 text-blue-800",
  processing: "bg-blue-100 text-blue-800",
  shipped:    "bg-purple-100 text-purple-800",
  delivered:  "bg-green-100 text-green-800",
  cancelled:  "bg-red-100 text-red-800",
};

const OrderStatusBadge = ({ status }) => (
  <span className={`text-xs px-2 py-1 rounded-full font-medium capitalize ${ORDER_STATUS_STYLES[status] || "bg-gray-100 text-gray-800"}`}>
    {status}
  </span>
);

/* ═══════════════════════════════════════════════
   COMPONENT
═══════════════════════════════════════════════ */
export const CustomerDetails = () => {
  const params     = useParams();
  const navigate   = useNavigate();
  const { toast }  = useToast();

  const openMap = (addr) => {
    if (!addr) return;
    if (addr.lat && addr.lng) {
      window.open(`https://www.google.com/maps/search/?api=1&query=${addr.lat},${addr.lng}`, '_blank');
    } else {
      const q = [addr.street, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ');
      window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, '_blank');
    }
  };
  const customerId = params.id;

  const [customer,  setCustomer ] = useState(null);
  const [loading,   setLoading  ] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => { if (customerId) fetchCustomerDetails(); }, [customerId]);

  const fetchCustomerDetails = async () => {
    try {
      setLoading(true);
      const response = await api.get(`/admin/users/${customerId}`);
      if (response.data.success && response.data.data) {
        const d = response.data.data;

        // Compute derived stats from orders
        const orders           = d.orders || [];
        const activeOrders     = orders.filter(o => o.orderStatus !== "cancelled" && (o.paymentStatus === "paid" || o.payment_status === "paid"));
        const cancelledOrders  = orders.filter(o => o.orderStatus === "cancelled");
        const activeTotal      = activeOrders.reduce((s, o) => s + parseFloat(o.totalValue || o.finalAmount || o.totalPrice || 0), 0);
        const cancelledCount   = cancelledOrders.length;

        setCustomer({
          id:                  d.id?.toString() || customerId,
          customerCode:        d.customerCode || `CUST${d.id || customerId}`,
          name:                d.name          || "Unknown Customer",
          email:               d.email         || "",
          phone:               d.phone         || "",
          role:                d.role          || "customer",
          dateOfBirth:         d.dateOfBirth,
          isVerified:          d.isVerified    || false,
          isActive:            d.isActive      !== undefined ? d.isActive : true,
          giftReceived:        d.giftReceived  || false,
          createdAt:           d.created_at    || d.createdAt || new Date().toISOString(),
          updatedAt:           d.updated_at    || d.updatedAt || new Date().toISOString(),
          profileImage:        d.profileImage,
          address: (() => {
            if (!d.address) return null;
            if (typeof d.address === 'object') return d.address;
            try { return JSON.parse(d.address); } catch { return null; }
          })(),
          additionalAddresses: (() => {
            const raw = d.additionalAddresses;
            if (!raw) return [];
            if (Array.isArray(raw)) return raw;
            if (typeof raw === 'string') { try { return JSON.parse(raw) || []; } catch { return []; } }
            return [];
          })(),
          orders,
          reviews:             d.reviews       || [],
          stats: {
            orderCount:      d.stats?.orderCount      ?? orders.length,
            totalSpent:      d.stats?.totalSpent      ?? activeTotal,
            cancelledCount:  d.stats?.cancelledCount   ?? cancelledCount,
            cancelledAmount: d.stats?.cancelledAmount  ?? 0,
          },
        });
      } else {
        toast({ title: "Error", description: response.data.message || "Failed to load customer details", variant: "destructive" });
        navigate("/analytics");
      }
    } catch (error) {
      toast({ title: "Error", description: error.message || "Failed to load customer details", variant: "destructive" });
      navigate("/analytics");
    } finally {
      setLoading(false);
    }
  };

  /* ── Birthday helpers ── */
  const isTodayBirthday = () => {
    if (!customer?.dateOfBirth) return false;
    const today = new Date();
    const b     = new Date(customer.dateOfBirth);
    return today.getMonth() === b.getMonth() && today.getDate() === b.getDate();
  };
  const calculateAge = () => {
    if (!customer?.dateOfBirth) return null;
    const b = new Date(customer.dateOfBirth);
    const t = new Date();
    let age = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) age--;
    return age;
  };

  /* ── Loading ── */
  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
          <p className="mt-4 text-muted-foreground">Loading customer details...</p>
        </div>
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="text-center py-12">
        <UserX className="h-12 w-12 mx-auto text-muted-foreground" />
        <h3 className="mt-4 text-lg font-semibold">Customer not found</h3>
        <p className="mt-2 text-muted-foreground">The customer you're looking for doesn't exist.</p>
        <Button onClick={() => navigate("/analytics")} className="mt-4">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Customers
        </Button>
      </div>
    );
  }

  /* ─────────────────────── render ─────────────────────── */
  return (
    <div className="space-y-6 animate-in fade-in-50">

      {/* ── Page header ── */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <Button variant="outline" size="icon" className="shrink-0" onClick={() => navigate("/analytics")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full overflow-hidden bg-muted border-2 border-border flex items-center justify-center flex-shrink-0 sm:mr-2">
            {customer.profileImage ? (
              <img 
                src={getImageUrl(customer.profileImage)} 
                alt={customer.name} 
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="h-8 w-8 text-muted-foreground" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight break-words">{customer.name}</h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="text-sm text-muted-foreground flex items-center gap-1">
                <Hash className="h-3 w-3" /> {customer.customerCode}
              </span>
              <Badge variant={customer.isActive ? "default" : "destructive"}
                className={customer.isActive ? "bg-green-100 text-green-700 hover:bg-green-100 border border-green-200" : ""}>
                {customer.isActive ? "Active" : "Inactive"}
              </Badge>
              {customer.isVerified && (
                <Badge variant="outline" className="flex items-center gap-1">
                  <UserCheck className="h-3 w-3" /> Verified
                </Badge>
              )}
              {isTodayBirthday() && (
                <Badge className="bg-pink-100 text-pink-700 hover:bg-pink-100 border border-pink-200">
                  <Award className="h-3 w-3 mr-1" /> Birthday Today!
                </Badge>
              )}
              {customer.giftReceived && (
                <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">
                  <Award className="h-3 w-3 mr-1" /> Gift Received
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Stats Cards — 4 cols ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">

        {/* Total Orders */}
        <Card>
          <CardContent className="p-3 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                <ShoppingBag className="h-5 w-5 text-blue-600" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Total Orders</p>
                <p className="text-xl sm:text-2xl font-bold">{customer.stats.orderCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Total Spent — non-cancelled only */}
        <Card>
          <CardContent className="p-3 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
                <CreditCard className="h-5 w-5 text-green-600" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Total Spent</p>
                <p className="text-lg sm:text-xl font-bold leading-tight break-words">{fmt(customer.stats.totalSpent)}</p>
                <p className="text-[11px] text-muted-foreground">paid & non-cancelled</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Cancelled Orders */}
        <Card>
          <CardContent className="p-3 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-red-100 flex items-center justify-center flex-shrink-0">
                <XCircle className="h-5 w-5 text-red-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Cancelled Orders</p>
                <p className="text-xl sm:text-2xl font-bold">{customer.stats.cancelledCount}</p>
                {customer.stats.cancelledCount > 0 && (
                  <p className="text-[11px] text-red-500 font-medium">
                    {fmt(customer.stats.cancelledAmount)}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Member Since */}
        <Card>
          <CardContent className="p-3 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-lg bg-orange-100 flex items-center justify-center flex-shrink-0">
                <CalendarDays className="h-5 w-5 text-orange-600" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Member Since</p>
                <p className="text-xl sm:text-2xl font-bold">{new Date(customer.createdAt).getFullYear()}</p>
                <p className="text-[11px] text-muted-foreground">{fmtDate(customer.createdAt, false)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-3 h-auto">
          <TabsTrigger value="overview" className="text-xs sm:text-sm px-1 sm:px-3">Overview</TabsTrigger>
          <TabsTrigger value="orders" className="text-xs sm:text-sm px-1 sm:px-3">Orders ({customer.orders.length})</TabsTrigger>
          <TabsTrigger value="addresses" className="text-xs sm:text-sm px-1 sm:px-3">
            Addresses ({0 + (customer.additionalAddresses?.length || 0)})
          </TabsTrigger>
        </TabsList>

        {/* ─── Overview ─── */}
        <TabsContent value="overview" className="space-y-6 mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Customer Info */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <User className="h-4 w-4 text-muted-foreground" /> Customer Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm">
                    <Mail className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="font-medium text-foreground min-w-[64px] sm:min-w-[80px] shrink-0">Email</span>
                    <span className="text-muted-foreground truncate min-w-0">{customer.email || "Not provided"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="font-medium text-foreground min-w-[64px] sm:min-w-[80px] shrink-0">Phone</span>
                    <span className="text-muted-foreground">{customer.phone || "Not provided"}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Calendar className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="font-medium text-foreground min-w-[64px] sm:min-w-[80px] shrink-0">Birthday</span>
                    <span className="text-muted-foreground">
                      {customer.dateOfBirth
                        ? `${fmtDate(customer.dateOfBirth, false)}${calculateAge() ? ` (${calculateAge()} yrs)` : ""}`
                        : "Not provided"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Tag className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="font-medium text-foreground min-w-[64px] sm:min-w-[80px] shrink-0">Role</span>
                    <Badge variant="outline" className="capitalize text-xs">{customer.role}</Badge>
                  </div>
                </div>

                <Separator />

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    <Clock className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="font-medium text-foreground min-w-[64px] sm:min-w-[80px] shrink-0">Joined</span>
                    <span className="text-muted-foreground">{fmtDate(customer.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <Clock className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                    <span className="font-medium text-foreground min-w-[64px] sm:min-w-[80px] shrink-0">Updated</span>
                    <span className="text-muted-foreground">{fmtDate(customer.updatedAt)}</span>
                  </div>
                </div>

                {/* Mini spend breakdown */}
                <Separator />
                <div className="rounded-lg bg-muted/30 border border-border/60 px-4 py-3 space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Spend Summary</p>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5 text-green-500" /> Paid orders
                    </span>
                    <span className="font-semibold text-green-700">{fmt(customer.stats.totalSpent)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <XCircle className="w-3.5 h-3.5 text-red-400" /> Cancelled
                    </span>
                    <span className="font-medium text-red-600">
                      {fmt(customer.stats.cancelledAmount)} ({customer.stats.cancelledCount})
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Primary Address */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MapPin className="h-4 w-4 text-muted-foreground" /> Primary Address
                </CardTitle>
              </CardHeader>
              <CardContent>
                {customer.address ? (
                  <div className="bg-muted/30 border border-border/50 rounded-lg p-4 space-y-0.5 text-sm">
                    {customer.address.name   && <p className="font-semibold text-foreground">{customer.address.name}</p>}
                    {customer.address.phone  && (
                      <p className="text-muted-foreground flex items-center gap-1.5">
                        <Phone className="h-3 w-3" />{customer.address.phone}
                      </p>
                    )}
                    {customer.address.street && <p className="text-muted-foreground">{customer.address.street}</p>}
                    <p className="text-muted-foreground">
                      {[customer.address.city, customer.address.state].filter(Boolean).join(", ")}
                      {customer.address.pincode ? ` — ${customer.address.pincode}` : ""}
                    </p>
                    {customer.address.country && <p className="text-muted-foreground">{customer.address.country}</p>}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <MapPin className="h-10 w-10 mx-auto text-muted-foreground" />
                    <p className="mt-2 text-sm text-muted-foreground">No address provided</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Recent Orders preview */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-muted-foreground" /> Recent Orders
                </span>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab("orders")}>
                  View All ({customer.orders.length})
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {customer.orders.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table className="min-w-[640px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="text-xs font-semibold">Order ID</TableHead>
                        <TableHead className="text-xs font-semibold">Date</TableHead>
                        <TableHead className="text-xs font-semibold">Items</TableHead>
                        <TableHead className="text-xs font-semibold">Total</TableHead>
                        <TableHead className="text-xs font-semibold">Status</TableHead>
                        <TableHead className="text-xs font-semibold text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {customer.orders.slice(0, 5).map((order) => (
                        <TableRow key={order.id} className={`text-sm ${order.orderStatus === "cancelled" ? "bg-red-50/30" : ""}`}>
                          <TableCell className="font-mono text-xs font-semibold py-3">
                            {order.orderNumber || `ORD-${order.id}`}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground py-3">
                            {fmtDate(order.createdAt || order.created_at, false)}
                          </TableCell>
                          <TableCell className="py-3">{order.products?.length || 0}</TableCell>
                          <TableCell className="py-3 font-semibold">
                            {fmt(order.totalValue || order.finalAmount || order.totalPrice || 0)}
                          </TableCell>
                          <TableCell className="py-3">
                            <OrderStatusBadge status={order.orderStatus || "pending"} />
                          </TableCell>
                          <TableCell className="text-right py-3">
                            <Button variant="ghost" size="icon" className="h-7 w-7"
                              onClick={(e) => { e.stopPropagation(); navigate(`/orders/${order.id}`); }}>
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center py-10">
                  <ShoppingBag className="h-10 w-10 mx-auto text-muted-foreground" />
                  <p className="mt-2 text-sm text-muted-foreground">No orders yet</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── All Orders ─── */}
        <TabsContent value="orders" className="space-y-6 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Package className="h-4 w-4 text-muted-foreground" />
                All Orders ({customer.orders.length})
              </CardTitle>
              {customer.stats.cancelledCount > 0 && (
                <CardDescription className="flex items-center gap-1.5">
                  <XCircle className="w-3.5 h-3.5 text-red-400" />
                  {fmt(customer.stats.cancelledAmount)} ({customer.stats.cancelledCount} orders) excluded from spend total
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              {customer.orders.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table className="min-w-[760px]">
                    <TableHeader>
                      <TableRow className="bg-muted/40">
                        <TableHead className="text-xs font-semibold">Order ID</TableHead>
                        <TableHead className="text-xs font-semibold">Date</TableHead>
                        <TableHead className="text-xs font-semibold">Items</TableHead>
                        <TableHead className="text-xs font-semibold">Products</TableHead>
                        <TableHead className="text-xs font-semibold">Total</TableHead>
                        <TableHead className="text-xs font-semibold">Status</TableHead>
                        <TableHead className="text-xs font-semibold text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {customer.orders.map((order) => (
                        <TableRow key={order.id}
                          className={`text-sm ${order.orderStatus === "cancelled" ? "bg-red-50/30" : ""}`}>
                          <TableCell className="font-mono text-xs font-semibold py-3">
                            {order.orderNumber || `ORD-${order.id}`}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground py-3">
                            {fmtDate(order.createdAt || order.created_at)}
                          </TableCell>
                          <TableCell className="py-3">{order.products?.length || 0}</TableCell>
                          <TableCell className="max-w-[160px] py-3">
                            <p className="truncate text-xs text-muted-foreground">
                              {order.products?.map((p) => p.productName || p.name).join(", ") || "—"}
                            </p>
                          </TableCell>
                          <TableCell className="py-3">
                            <p className={`font-semibold text-sm ${order.orderStatus === "cancelled" ? "line-through text-muted-foreground" : ""}`}>
                              {fmt(order.totalValue || order.finalAmount || order.totalPrice || 0)}
                            </p>
                            {order.orderStatus === "cancelled" && (
                              <p className="text-[10px] text-red-400 flex items-center gap-0.5 mt-0.5">
                                <XCircle className="w-2.5 h-2.5" /> cancelled
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="py-3">
                            <OrderStatusBadge status={order.orderStatus || "pending"} />
                          </TableCell>
                          <TableCell className="text-right py-3">
                            <div className="flex items-center justify-end gap-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7"
                                onClick={(e) => { e.stopPropagation(); navigate(`/orders/${order.id}`); }}>
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                              {order.trackingId && (
                                <Button variant="ghost" size="icon" className="h-7 w-7"
                                  onClick={() => window.open(`/track/${order.trackingId}`, "_blank")}>
                                  <Truck className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center py-12">
                  <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground" />
                  <h3 className="mt-4 text-base font-semibold">No Orders</h3>
                  <p className="mt-1 text-sm text-muted-foreground">This customer hasn't placed any orders yet.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── Addresses ─── */}
        <TabsContent value="addresses" className="space-y-6 mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* Primary */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  <span className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" /> Primary Address
                  </span>
                  <Badge className="bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-50">Default</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {customer.address ? (
                  <div 
                    onClick={() => openMap(customer.address)}
                    className="bg-muted/30 border border-border/50 rounded-lg p-4 space-y-2 text-sm cursor-pointer hover:bg-muted/50 transition-colors relative"
                  >
                    <div className="flex items-center justify-between">
                      {customer.address.name   && <p className="font-semibold text-foreground">{customer.address.name}</p>}
                      {customer.address.lat && customer.address.lng && (
                        <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium hover:bg-blue-200 transition-colors">
                          <MapPin className="h-3 w-3" /> View on map
                        </span>
                      )}
                    </div>
                    {customer.address.phone  && (
                      <p className="text-muted-foreground flex items-center gap-1.5">
                        <Phone className="h-3 w-3" />{customer.address.phone}
                      </p>
                    )}
                    {customer.address.street && <p className="text-muted-foreground">{customer.address.street}</p>}
                    <p className="text-muted-foreground">
                      {[customer.address.city, customer.address.state].filter(Boolean).join(", ")}
                      {customer.address.pincode ? ` — ${customer.address.pincode}` : ""}
                    </p>
                    {customer.address.country && <p className="text-muted-foreground">{customer.address.country}</p>}
                    <Separator />
                    <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                      {[
                        ["Street",  customer.address.street ],
                        ["City",    customer.address.city   ],
                        ["State",   customer.address.state  ],
                        ["Pincode", customer.address.pincode],
                      ].map(([lbl, val]) => (
                        <div key={lbl}>
                          <p className="font-medium text-foreground">{lbl}</p>
                          <p className="text-muted-foreground">{val || "—"}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <MapPin className="h-10 w-10 mx-auto text-muted-foreground" />
                    <p className="mt-2 text-sm text-muted-foreground">No primary address</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Additional */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <MapPin className="h-4 w-4 text-muted-foreground" /> Additional Addresses
                </CardTitle>
                <CardDescription>{customer.additionalAddresses?.length || 0} saved addresses</CardDescription>
              </CardHeader>
              <CardContent>
                {customer.additionalAddresses?.length > 0 ? (
                  <div className="space-y-3">
                    {customer.additionalAddresses.map((addr, i) => (
                      <div 
                        key={i} 
                        onClick={() => openMap(addr)}
                        className="p-4 border border-border rounded-lg space-y-1 text-sm cursor-pointer hover:bg-muted/30 transition-colors"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{addr.type || "Address"} {i + 1}</p>
                            {addr.isDefault && <Badge variant="outline" className="text-xs">Default</Badge>}
                          </div>
                          <div className="flex items-center gap-2">
                            {addr.lat && addr.lng && (
                              <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium hover:bg-blue-200 transition-colors">
                                <MapPin className="h-3 w-3" /> View on map
                              </span>
                            )}
                            {addr.createdAt && (
                              <span className="text-xs text-muted-foreground">{fmtDate(addr.createdAt, false)}</span>
                            )}
                          </div>
                        </div>
                        <p className="text-muted-foreground">
                          {addr.street}, {addr.city}, {addr.state} — {addr.pincode}
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          <Badge variant="secondary" className="text-xs capitalize">{addr.type || "other"}</Badge>
                          {addr.phone && <span className="text-xs text-muted-foreground">📞 {addr.phone}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <MapPin className="h-10 w-10 mx-auto text-muted-foreground" />
                    <p className="mt-2 text-sm text-muted-foreground">No additional addresses</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

      </Tabs>
    </div>
  );
};