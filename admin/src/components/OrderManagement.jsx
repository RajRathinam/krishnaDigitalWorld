import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, Filter, Eye, MapPin, Phone, Mail, Package, Truck,
  XCircle, CheckCircle, MoreVertical, Download, Clock, RefreshCw,
  ChevronLeft, ChevronRight, Loader2, CreditCard, Tag, Ticket,
  BadgePercent, Receipt, ShoppingCart, X, User, AlertTriangle, Gift
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { getImageUrl } from "@/lib/utils";
import api from "@/lib/api";
import { ADMIN_PAGE_SIZE, fetchAllPages } from "@/lib/pagination";
import { csvCell } from "@/lib/csv";

const PAGE_SIZE_OPTIONS = [15, 30, 45, 100];

/* ── helpers ── */
const fmt = (amount) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR",
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(typeof amount === "string" ? parseFloat(amount) : amount || 0);

const fmtDate = (d) => {
  if (!d) return "N/A";
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return "N/A";
    return date.toLocaleDateString("en-IN", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", hour12: true,
    });
  } catch { return "N/A"; }
};

const countItems = (orderItems) => {
  let items = orderItems;
  if (!items) return 0;
  if (typeof items === "string") { try { items = JSON.parse(items); } catch { return 0; } }
  if (!Array.isArray(items)) return 0;
  return items.reduce((t, i) => t + (i.quantity || 0), 0);
};

const getCustomerName  = (o) => o.customerName  || o.user?.name  || o.shippingAddress?.name  || "Unknown Customer";
const getCustomerPhone = (o) => o.customerPhone || o.user?.phone || o.shippingAddress?.phone || "N/A";
const getCustomerEmail = (o) => o.customerEmail || o.user?.email || "N/A";

const openMap = (addr) => {
  if (!addr) return;
  if (addr.lat && addr.lng) {
    window.open(`https://www.google.com/maps/search/?api=1&query=${addr.lat},${addr.lng}`, '_blank');
  } else {
    const q = [addr.street, addr.city, addr.state, addr.pincode || addr.zipCode].filter(Boolean).join(', ');
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, '_blank');
  }
};

const parseAddress = (addr) => {
  if (!addr) return null;
  if (typeof addr === "string") { try { return JSON.parse(addr); } catch { return null; } }
  return typeof addr === "object" ? addr : null;
};

const buildMapLink = (addr) => {
  if (!addr) return "";
  if (addr.lat && addr.lng) {
    return `https://www.google.com/maps/search/?api=1&query=${addr.lat},${addr.lng}`;
  }
  const q = [addr.street, addr.city, addr.state, addr.pincode || addr.zipCode].filter(Boolean).join(', ');
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : "";
};

const buildDeliveryWhatsAppUrl = (order, deliveryPersonPhone) => {
  const addr = parseAddress(order.shippingAddress);
  const addrLines = addr
    ? [addr.street, [addr.city, addr.state].filter(Boolean).join(", "), addr.pincode || addr.zipCode].filter(Boolean).join("\n")
    : "Address not available";
  const mapLink = buildMapLink(addr);

  const lines = [
    `*New Delivery Assignment*`,
    `Order: ${order.orderNumber}`,
    `Customer: ${getCustomerName(order)}`,
    `Phone: ${getCustomerPhone(order)}`,
    ``,
    `Address:`,
    addrLines,
  ];
  if (mapLink) lines.push(``, `Map Location:`, mapLink);
  lines.push(``, `Amount: ${fmt(order.finalAmount || order.totalPrice || 0)}`, `Payment: ${(order.paymentMethod || "COD").toUpperCase()}${order.paymentMethod === "cod" ? " (Collect on delivery)" : " (Paid)"}`);

  const message = encodeURIComponent(lines.join("\n"));
  const phoneDigits = (deliveryPersonPhone || "").replace(/\D/g, "");
  return `https://wa.me/${phoneDigits}?text=${message}`;
};

/* ── badges ── */
// LOG-008: same transitions as backend/utils/orderStatusFlow.js
const ORDER_NEXT_STATUS = {
  pending: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

const STATUS_STYLES = {
  pending:     { bg: "bg-yellow-50",  text: "text-yellow-700",  border: "border-yellow-200"  },
  processing:  { bg: "bg-blue-50",    text: "text-blue-700",    border: "border-blue-200"    },
  shipped:     { bg: "bg-purple-50",  text: "text-purple-700",  border: "border-purple-200"  },
  delivered:   { bg: "bg-green-50",   text: "text-green-700",   border: "border-green-200"   },
  cancelled:   { bg: "bg-red-50",     text: "text-red-700",     border: "border-red-200"     },
  provided:    { bg: "bg-green-50",   text: "text-green-700",   border: "border-green-200"   },
  notprovided: { bg: "bg-red-50",     text: "text-red-700",     border: "border-red-200"     },
  won:         { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
  lost:        { bg: "bg-gray-100",   text: "text-gray-500",    border: "border-gray-200"    },
};
const PAYMENT_STYLES = {
  paid:     { bg: "bg-green-100",  text: "text-green-800"  },
  pending:  { bg: "bg-yellow-100", text: "text-yellow-800" },
  failed:   { bg: "bg-red-100",    text: "text-red-800"    },
  refunded: { bg: "bg-blue-100",   text: "text-blue-800"   },
  "refund pending": { bg: "bg-orange-100", text: "text-orange-800" },
};

const StatusBadge = ({ status }) => {
  const s = STATUS_STYLES[status] || { bg: "bg-gray-50", text: "text-gray-700", border: "border-gray-200" };
  return (
    <Badge variant="outline" className={`${s.bg} ${s.text} ${s.border} font-medium capitalize`}>
      {status}
    </Badge>
  );
};
// LOG-005: a cancelled order whose payment is still "paid" needs a refund
const PaymentBadge = ({ status, orderStatus }) => {
  const key = orderStatus === "cancelled" && status === "paid" ? "refund pending" : status;
  const s = PAYMENT_STYLES[key] || { bg: "bg-gray-100", text: "text-gray-800" };
  return <Badge variant="secondary" className={`${s.bg} ${s.text} text-xs font-medium capitalize`}>{key}</Badge>;
};

/* ── image resolver ── */
const resolveItemImage = (item) => {
  if (item.image) return getImageUrl(item.image);
  if (item.product?.colorsAndImages && item.colorName) {
    const colorImgs = item.product.colorsAndImages[item.colorName];
    if (Array.isArray(colorImgs) && colorImgs.length > 0) {
      const main = colorImgs.find((i) => i.type === "main");
      const url  = main?.url || colorImgs[0]?.url || null;
      if (url) return getImageUrl(url);
    }
  }
  if (item.product?.images?.length) {
    const first = item.product.images[0];
    const url = typeof first === "string" ? first : first?.url || null;
    if (url) return getImageUrl(url);
  }
  return null;
};

/* ══════════════════════════════════════════════════════
   CANCEL CONFIRM DIALOG
══════════════════════════════════════════════════════ */
function CancelConfirmDialog({ order, onConfirm, onClose, isLoading }) {
  const [inputValue, setInputValue] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 100);
    return () => clearTimeout(t);
  }, []);

  const orderNumber  = order?.orderNumber || "";
  const customerName = getCustomerName(order || {});
  const finalAmt     = parseFloat(order?.finalAmount || order?.totalPrice || 0);
  const isMatch      = inputValue.trim() === orderNumber;

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <DialogTitle className="text-base">Cancel Order?</DialogTitle>
              <DialogDescription className="text-xs mt-0.5">This action cannot be undone.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Order Number</span>
              <span className="text-xs font-mono font-bold text-foreground">{orderNumber}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Customer</span>
              <span className="text-xs font-medium text-foreground">{customerName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Amount</span>
              <span className="text-xs font-bold text-foreground">{fmt(finalAmt)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Status</span>
              <StatusBadge status={order?.orderStatus || "pending"} />
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5">
            <XCircle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-red-700 leading-relaxed">
              Cancelling this order will restore stock and may trigger a refund for online payments.
              This action is permanent and cannot be reversed.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirm-order-id" className="text-sm font-medium">
              Type the order number to confirm
            </Label>
            <p className="text-xs text-muted-foreground">
              Enter{" "}
              <code className="bg-muted px-1.5 py-0.5 rounded text-xs font-mono font-semibold text-foreground">
                {orderNumber}
              </code>{" "}
              below to proceed
            </p>
            <Input
              id="confirm-order-id"
              ref={inputRef}
              placeholder={orderNumber}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && isMatch && !isLoading) onConfirm(); }}
              className={`font-mono transition-colors ${
                inputValue.length > 0
                  ? isMatch
                    ? "border-green-400 focus-visible:ring-green-300 bg-green-50/50"
                    : "border-red-300 focus-visible:ring-red-200"
                  : ""
              }`}
            />
            {inputValue.length > 0 && (
              <p className={`text-xs flex items-center gap-1 ${isMatch ? "text-green-600" : "text-red-500"}`}>
                {isMatch
                  ? <><CheckCircle className="w-3.5 h-3.5" /> Order number matches — you can proceed</>
                  : <><XCircle className="w-3.5 h-3.5" /> Order number does not match</>
                }
              </p>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 mt-2">
          <Button variant="outline" onClick={onClose} disabled={isLoading}>Keep Order</Button>
          <Button variant="destructive" onClick={onConfirm} disabled={!isMatch || isLoading} className="min-w-[130px]">
            {isLoading
              ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Cancelling…</>
              : <><XCircle className="w-4 h-4 mr-2" /> Cancel Order</>
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ══════════════════════════════════════════════════════
   ORDER DETAIL MODAL
══════════════════════════════════════════════════════ */
/* ── LOG-022: PhonePe refunds for an order ── */
function RefundPanel({ order, onPaymentStatusChange }) {
  const { toast }           = useToast();
  const [info,   setInfo  ] = useState(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy,   setBusy  ] = useState(false);
  const online = !!order?.merchantOrderId;

  const load = async (refresh = false) => {
    try {
      const res = await api.get(`/payments/refund/${order.id}${refresh ? "?refresh=1" : ""}`);
      if (res.data?.success) {
        setInfo(res.data.data);
        if (res.data.data.paymentStatus && res.data.data.paymentStatus !== order.paymentStatus) {
          onPaymentStatusChange?.(res.data.data.paymentStatus);
        }
        if (refresh) toast({ title: "Refund status updated" });
      }
    } catch (e) {
      if (refresh) toast({ title: "Error", description: e.response?.data?.message || e.message, variant: "destructive" });
    }
  };

  useEffect(() => {
    if (online && ["paid", "refunded"].includes(order.paymentStatus)) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per order
  }, [order?.id]);

  if (!online || !info) return null;
  if (!info.canRefund && info.refunds.length === 0) return null;

  const submit = async () => {
    const value = amount.trim() === "" ? undefined : Number(amount);
    if (value !== undefined && !(value > 0)) {
      toast({ title: "Invalid amount", description: "Enter a positive amount or leave it empty for the full balance.", variant: "destructive" });
      return;
    }
    const shown = value ?? info.refundable;
    if (!window.confirm(`Refund ${fmt(shown)} to the customer through PhonePe? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const res = await api.post(`/payments/refund/${order.id}`, { amount: value, reason });
      toast({ title: "Refund initiated", description: res.data?.message });
      setAmount("");
      setReason("");
    } catch (e) {
      toast({ title: "Refund failed", description: e.response?.data?.message || e.message, variant: "destructive" });
    } finally {
      setBusy(false);
      await load();
    }
  };

  const stateClass = (s) => (s === "COMPLETED" ? "text-green-700" : s === "FAILED" ? "text-red-700" : "text-orange-700");

  return (
    <div className="space-y-3 pt-3 border-t border-border/60">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-sm font-semibold">Refunds (PhonePe)</p>
        {info.refunds.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => load(true)} disabled={busy}>Check status</Button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div><p className="text-muted-foreground">Refunded</p><p className="font-semibold">{fmt(info.refunded)}</p></div>
        <div><p className="text-muted-foreground">In progress</p><p className="font-semibold">{fmt(info.inProgress)}</p></div>
        <div><p className="text-muted-foreground">Refundable</p><p className="font-semibold">{fmt(info.refundable)}</p></div>
      </div>
      {info.refunds.length > 0 && (
        <div className="space-y-1">
          {info.refunds.map((r) => (
            <div key={r.merchantRefundId} className="flex items-center justify-between gap-2 text-xs p-2 bg-muted/30 rounded border border-border/50 flex-wrap">
              <span className="font-mono break-all">{r.merchantRefundId}</span>
              <span>{fmt(r.amount)}</span>
              <span className={`font-semibold ${stateClass(r.state)}`}>{r.state}</span>
            </div>
          ))}
        </div>
      )}
      {info.canRefund && info.refundable > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <Input type="number" min="0" step="0.01" placeholder={`Amount (max ${info.refundable})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
            <Input placeholder="Reason (optional)" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button onClick={submit} disabled={busy}>{busy ? "Refunding…" : "Refund via PhonePe"}</Button>
          </div>
          <p className="text-xs text-muted-foreground">Leave the amount empty to refund the full remaining balance.</p>
        </>
      )}
    </div>
  );
}

function OrderDetailModal({ orderId, onClose, onUpdateStatus, onRequestCancel }) {
  const [order,   setOrder  ] = useState(null);
  const [loading, setLoading] = useState(true);
  const { toast }             = useToast();

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setOrder(null);
      try {
        const res = await api.get(`/admin/orders/${orderId}`);
        if (!cancelled && res.data?.success) setOrder(res.data.data);
        else if (!cancelled) toast({ title: "Error", description: "Failed to load order details", variant: "destructive" });
      } catch (e) {
        if (!cancelled) toast({ title: "Error", description: e.message || "Failed to load", variant: "destructive" });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [orderId]);

  const parseAddr = (addr) => {
    if (!addr) return null;
    if (typeof addr === "string") { try { return JSON.parse(addr); } catch { return null; } }
    return typeof addr === "object" ? addr : null;
  };

  const addr         = order ? parseAddr(order.shippingAddress) : null;
  const totalPrice   = parseFloat(order?.totalPrice    || 0);
  const shippingCost = parseFloat(order?.shippingCost  || 0);
  const taxAmount    = parseFloat(order?.taxAmount     || 0);
  const discount     = parseFloat(order?.discountAmount|| 0);
  const finalAmt     = parseFloat(order?.finalAmount   || totalPrice + shippingCost + taxAmount - discount);
  const coupon       = order?.coupon || null;
  const hasCoupon    = discount > 0 || !!coupon;
  const isCod        = order?.paymentMethod === "cod";

  let items = order?.orderItems || [];
  if (typeof items === "string") { try { items = JSON.parse(items); } catch { items = []; } }

  const orderStatus   = order?.orderStatus   || "pending";
  const paymentStatus = order?.paymentStatus || "pending";
  const payMethodLabel =
    isCod                             ? "Cash on Delivery"
    : order?.paymentMethod === "upi"  ? "UPI / PhonePe"
    : order?.paymentMethod === "card" ? "Card"
    : (order?.paymentMethod || "—").toUpperCase();

  const ModalSkeleton = () => (
    <div className="space-y-6 p-1">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({length:4}).map((_,i) => <Skeleton key={i} className="h-16 rounded-lg"/>)}
      </div>
      <Skeleton className="h-10 w-full rounded-lg" />
      <Skeleton className="h-48 w-full rounded-lg" />
      <Skeleton className="h-32 w-full rounded-lg" />
    </div>
  );

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 flex-wrap">
            Order Details
            {order && <StatusBadge status={orderStatus} />}
          </DialogTitle>
          <DialogDescription>
            {order?.orderNumber && `Order ID: ${order.orderNumber}`}
            {order?.trackingId  && ` • Tracking: ${order.trackingId}`}
          </DialogDescription>
        </DialogHeader>

        {loading ? <ModalSkeleton /> : order && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
              {[
                { label: "Order Date",     value: fmtDate(order.createdAt || order.created_at) },
                { label: "Payment Method", value: payMethodLabel },
                { label: "Payment Status", value: <PaymentBadge status={paymentStatus} orderStatus={orderStatus} /> },
                { label: "Total Amount",   value: <span className="font-bold text-primary">{fmt(finalAmt)}</span> },
              ].map((item, i) => (
                <div key={i} className="bg-muted/40 rounded-lg p-2.5 sm:p-3 border border-border/60 min-w-0 break-words">
                  <p className="text-xs text-muted-foreground mb-1">{item.label}</p>
                  <div className="font-medium text-sm text-foreground">{item.value}</div>
                </div>
              ))}
            </div>

            <Tabs defaultValue="overview">
              <TabsList className="grid grid-cols-3 w-full">
                <TabsTrigger value="overview" className="text-xs sm:text-sm px-1 sm:px-3">Overview</TabsTrigger>
                <TabsTrigger value="customer" className="text-xs sm:text-sm px-1 sm:px-3">Customer</TabsTrigger>
                <TabsTrigger value="items" className="text-xs sm:text-sm px-1 sm:px-3">Items ({countItems(items)})</TabsTrigger>
              </TabsList>

              {/* Overview */}
              <TabsContent value="overview" className="space-y-4 mt-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-muted-foreground" /> Payment Details
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-muted/30 rounded-lg border border-border/50">
                      <div>
                        <p className="text-sm font-semibold">{payMethodLabel}</p>
                        <p className="text-xs text-muted-foreground">Payment method</p>
                      </div>
                      <PaymentBadge status={paymentStatus} orderStatus={orderStatus} />
                    </div>
                    {(order.merchantOrderId || order.phonePeTransactionId) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {order.merchantOrderId && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Merchant Order ID</p>
                            <code className="text-xs bg-muted w-fit px-2 py-1 rounded block font-mono break-all">{order.merchantOrderId}</code>
                          </div>
                        )}
                        {order.phonePeTransactionId && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">PhonePe Transaction ID</p>
                            <code className="text-xs bg-muted w-fit px-2 py-1 rounded block font-mono break-all">{order.phonePeTransactionId}</code>
                          </div>
                        )}
                      </div>
                    )}
                    <RefundPanel
                      order={order}
                      onPaymentStatusChange={(ps) => setOrder((o) => (o ? { ...o, paymentStatus: ps } : o))}
                    />
                    {order.trackingId && (
                      <div className="flex items-center gap-2 text-sm pt-1">
                        <Truck className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                        <span className="text-muted-foreground">Tracking ID:</span>
                        <span className="font-mono font-medium">{order.trackingId}</span>
                      </div>
                    )}
                    {order.deliveryPersonPhone && (
                      <div className="flex items-center gap-2 text-sm pt-1">
                        <Phone className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                        <span className="text-muted-foreground">Delivery Person:</span>
                        <span className="font-mono font-medium">{order.deliveryPersonPhone}</span>
                        <a
                          href={`https://wa.me/${order.deliveryPersonPhone.replace(/\D/g, "")}`}
                          target="_blank" rel="noopener noreferrer"
                          className="text-xs text-green-600 hover:underline ml-1"
                        >
                          WhatsApp
                        </a>
                      </div>
                    )}
                    {order.notes && (
                      <div className="pt-1">
                        <p className="text-xs text-muted-foreground mb-1">Order Notes</p>
                        <p className="text-sm text-foreground bg-muted/40 rounded-lg p-3 border border-border/40">{order.notes}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-muted-foreground" /> Shipping Address
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {addr ? (
                      <div className="bg-muted/30 p-4 rounded-lg border border-border/50 space-y-1.5 relative">
                        <div className="flex items-center justify-between">
                          {addr.name   && <p className="font-semibold text-sm">{addr.name}</p>}
                          <button 
                            onClick={() => openMap(addr)}
                            className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-md flex items-center gap-1.5 font-semibold hover:bg-blue-700 transition-colors shadow-sm active:scale-95"
                          >
                            <MapPin className="h-3.5 w-3.5" /> View on Map
                          </button>
                        </div>
                        {addr.phone  && <p className="text-sm text-muted-foreground flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" />{addr.phone}</p>}
                        {addr.street && <p className="text-sm text-muted-foreground">{addr.street}</p>}
                        <p className="text-sm text-muted-foreground">
                          {[addr.city, addr.state].filter(Boolean).join(", ")}
                          {(addr.pincode || addr.zipCode) ? ` — ${addr.pincode || addr.zipCode}` : ""}
                        </p>
                        {addr.country && <p className="text-sm text-muted-foreground">{addr.country}</p>}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No address provided</p>
                    )}
                  </CardContent>
                </Card>

                {parseFloat(order.finalAmount) > 5000 && (
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Gift className="w-4 h-4 text-muted-foreground" /> Gift Details
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="bg-muted/30 p-4 rounded-lg border border-border/50 space-y-2">
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-muted-foreground">Gift Eligibility</span>
                          <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Eligible {">"} ₹5000</Badge>
                        </div>
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-muted-foreground">Gift Result</span>
                          {order.giftStatus === 'won' ? (
                            <div className="text-right flex items-center gap-3">
                              {order.gift?.image && (
                                <img 
                                  src={getImageUrl(order.gift.image)} 
                                  alt={order.gift.productName} 
                                  className="w-8 h-8 object-contain rounded bg-white shadow-sm border border-border/50" 
                                />
                              )}
                              {order.gift?.productName && <span className="text-sm font-medium text-foreground">{order.gift.productName}</span>}
                              <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">🎁 Won</Badge>
                            </div>
                          ) : order.giftStatus === 'lost' ? (
                            <Badge variant="outline" className="bg-gray-100 text-gray-500 border-gray-200">No Gift</Badge>
                          ) : (
                            <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">Pending</Badge>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-muted-foreground" /> Price Breakdown
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Subtotal ({countItems(items)} items)</span>
                      <span className="font-medium">{fmt(totalPrice)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" /> Shipping</span>
                      {shippingCost > 0
                        ? <span className="font-medium">{fmt(shippingCost)}</span>
                        : <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 text-xs">FREE</Badge>
                      }
                    </div>
                    {taxAmount > 0 && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Tax / GST</span>
                        <span className="font-medium">{fmt(taxAmount)}</span>
                      </div>
                    )}
                    {hasCoupon && (
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground flex items-center gap-1.5">
                          <BadgePercent className="w-3.5 h-3.5 text-violet-600" />
                          <span className="text-violet-700 font-medium flex items-center gap-1.5">
                            Coupon Discount
                            {coupon?.code && (
                              <span className="font-mono text-xs px-1.5 py-0.5 bg-violet-50 border border-violet-200 rounded text-violet-600">
                                {coupon.code}
                              </span>
                            )}
                            {coupon?.discountType && (
                              <span className="text-[11px] text-violet-500">
                                ({coupon.discountType === "percentage"
                                  ? `${coupon.discountValue}% off`
                                  : coupon.discountType === "fixed"
                                  ? `₹${coupon.discountValue} flat off`
                                  : coupon.discountType})
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="font-semibold text-violet-700">− {fmt(discount)}</span>
                      </div>
                    )}
                    <Separator />
                    <div className="flex justify-between items-center pt-1">
                      <span className="font-bold text-base">Total Paid</span>
                      <span className="font-bold text-lg text-primary">{fmt(finalAmt)}</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="py-3 px-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <Ticket className="w-4 h-4 text-muted-foreground" />
                      <span className="text-sm font-medium">Loyalty Coupon</span>
                      <span className="text-xs text-muted-foreground">(admin-issued after delivery)</span>
                    </div>
                    <StatusBadge status={order.isCouponProvided ? "provided" : "notprovided"} />
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Customer */}
              <TabsContent value="customer" className="space-y-4 mt-4">
                <Card>
                  <CardHeader className="pb-3"><CardTitle className="text-base">Customer Information</CardTitle></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center text-primary font-bold text-lg flex-shrink-0">
                        {getCustomerName(order).charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-semibold">{getCustomerName(order)}</p>
                        <p className="text-sm text-muted-foreground">Customer ID: {order.userId || order.user?.id || "N/A"}</p>
                      </div>
                    </div>
                    <Separator />
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm"><Phone className="w-4 h-4 text-muted-foreground flex-shrink-0" /><span>{getCustomerPhone(order)}</span></div>
                      <div className="flex items-center gap-2 text-sm"><Mail className="w-4 h-4 text-muted-foreground flex-shrink-0" /><span className="break-all">{getCustomerEmail(order)}</span></div>
                    </div>
                    <Separator />
                    <div>
                      <p className="text-sm font-medium mb-2 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-muted-foreground" /> Delivery Address</p>
                      {addr ? (
                          <div className="bg-muted/30 p-4 rounded-lg border border-border/50 space-y-1.5 relative">
                            <div className="flex items-center justify-between">
                              {addr.name   && <p className="font-semibold text-sm">{addr.name}</p>}
                              <button 
                                onClick={() => openMap(addr)}
                                className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-md flex items-center gap-1.5 font-semibold hover:bg-blue-700 transition-colors shadow-sm active:scale-95"
                              >
                                <MapPin className="h-3.5 w-3.5" /> View on Map
                              </button>
                            </div>
                          {addr.street && <p>{addr.street}</p>}
                          <p>{[addr.city, addr.state].filter(Boolean).join(", ")}{(addr.pincode || addr.zipCode) ? ` — ${addr.pincode || addr.zipCode}` : ""}</p>
                          {addr.country && <p>{addr.country}</p>}
                        </div>
                      ) : <p className="text-sm text-muted-foreground">No address provided</p>}
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Items */}
              <TabsContent value="items" className="space-y-4 mt-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">
                      Order Items ({countItems(items)} items · {items.length} product{items.length !== 1 ? "s" : ""})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {items.map((item, index) => {
                        const imgSrc    = resolveItemImage(item);
                        const itemPrice = parseFloat(item.price || 0);
                        const itemQty   = item.quantity || 1;
                        const itemTotal = parseFloat(item.totalPrice || item.total || itemPrice * itemQty || 0);
                        return (
                          <div key={index} className="flex items-start justify-between p-3 sm:p-4 border border-border rounded-lg gap-3 hover:bg-muted/20 transition-colors">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-12 h-12 sm:w-16 sm:h-16 bg-muted rounded-lg flex items-center justify-center overflow-hidden flex-shrink-0 border border-border/40">
                                {imgSrc
                                  ? <img src={imgSrc} alt={item.name || "Product"} className="w-full h-full object-cover" onError={(e) => { e.target.style.display = "none"; }} />
                                  : <Package className="h-6 w-6 text-muted-foreground" />
                                }
                              </div>
                              <div className="space-y-1 min-w-0">
                                <h4 className="font-medium text-sm leading-snug break-words">{item.name || item.productName || `Product #${item.productId}`}</h4>
                                <div className="text-xs text-muted-foreground space-y-0.5">
                                  {item.code      && <div className="flex items-center gap-1"><Tag className="h-3 w-3" /> Code: {item.code}</div>}
                                  {item.colorName && <div>Color: {item.colorName}</div>}
                                  {item.variant   && <div>Variant: {item.variant}</div>}
                                  <div>Quantity: {itemQty}</div>
                                  <div>Price: {fmt(itemPrice)} each</div>
                                  {item.tax && <div>Tax: {item.tax}%</div>}
                                  {item.product?.sku && <div className="font-mono">SKU: {item.product.sku}</div>}
                                </div>
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="font-semibold text-sm">{fmt(itemTotal)}</p>
                              <p className="text-xs text-muted-foreground mt-1">{itemQty} × {fmt(itemPrice)}</p>
                            </div>
                          </div>
                        );
                      })}
                      <Separator />
                      <div className="space-y-2 pt-1">
                        <div className="flex justify-between text-sm"><span className="text-muted-foreground">Subtotal</span><span>{fmt(totalPrice)}</span></div>
                        <div className="flex justify-between text-sm">
                          <span className="text-muted-foreground">Shipping</span>
                          {shippingCost > 0 ? <span>{fmt(shippingCost)}</span> : <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 text-xs">FREE</Badge>}
                        </div>
                        {taxAmount > 0 && <div className="flex justify-between text-sm"><span className="text-muted-foreground">Tax / GST</span><span>{fmt(taxAmount)}</span></div>}
                        {hasCoupon && (
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground flex items-center gap-1.5">
                              <BadgePercent className="w-3.5 h-3.5 text-violet-600" />
                              <span className="text-violet-700 font-medium">Coupon{coupon?.code && ` (${coupon.code})`}</span>
                            </span>
                            <span className="text-violet-700 font-semibold">− {fmt(discount)}</span>
                          </div>
                        )}
                        <Separator />
                        <div className="flex justify-between items-center pt-1">
                          <span className="font-bold">Total Paid</span>
                          <span className="font-bold text-lg text-primary">{fmt(finalAmt)}</span>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <Button variant="outline" onClick={onClose}>Close</Button>
              {["pending", "processing"].includes(order.orderStatus) && (
                <Button variant="outline" className="text-destructive border-destructive/30 hover:bg-destructive/5" onClick={() => onRequestCancel(order)}>
                  <XCircle className="w-4 h-4 mr-2" /> Cancel Order
                </Button>
              )}
              <Button onClick={() => onUpdateStatus(order)}>
                <RefreshCw className="w-4 h-4 mr-2" /> Update Status
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ══════════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════════ */
export const OrderManagement = () => {
  const navigate = useNavigate();

  const [orders, setOrders]                           = useState([]);
  const [loading, setLoading]                       = useState(true);
  const [searchTerm, setSearchTerm]                   = useState("");
  const [searchInput, setSearchInput]                 = useState("");
  const [filterStatus, setFilterStatus]               = useState("all");
  const [filterPaymentMethod, setFilterPaymentMethod] = useState("all");
  
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo]     = useState("");
  
  const [selectedOrderId, setSelectedOrderId]         = useState(null);
  const [orderToUpdate, setOrderToUpdate]             = useState(null);
  const [isUpdateDialogOpen, setIsUpdateDialogOpen]   = useState(false);
  const [updateStatus, setUpdateStatus]               = useState("");
  const [deliveryPersonPhone, setDeliveryPersonPhone] = useState("");
  const [isUpdatingStatus, setIsUpdatingStatus]       = useState(false);
  const [pageSize, setPageSize]                       = useState(15);
  const [exporting, setExporting]                     = useState(false);
  const [pagination, setPagination]                   = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [stats, setStats]                             = useState({
    total: 0, pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0,
    revenue: 0, monthlyRevenue: 0, weeklyRevenue: 0,
    cancelledRevenue: 0, cancelledMonthlyRevenue: 0, cancelledWeeklyRevenue: 0,
  });
  const [cancelTarget, setCancelTarget] = useState(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const { toast } = useToast();

  /* ── fetch orders ── */
  const fetchOrders = async (page = 1, limit = pageSize) => {
    try {
      setLoading(true);
      const limitParam = limit === "all" ? ADMIN_PAGE_SIZE : limit; // PERF-001: server max per request
      const params = new URLSearchParams({
        page: page.toString(), limit: limitParam.toString(),
        sortBy: "created_at", sortOrder: "desc",
      });
      if (filterStatus !== "all")        params.append("status",        filterStatus);
      if (filterPaymentMethod !== "all") params.append("paymentMethod", filterPaymentMethod);
      if (searchTerm)                    params.append("search",        searchTerm);
      if (dateFrom)                      params.append("dateFrom",      dateFrom);
      if (dateTo)                        params.append("dateTo",        dateTo);

      const response = await api.get(`/admin/orders?${params}`);
      if (!response.data.success) throw new Error(response.data.data?.message || "Failed to fetch orders");

      const ordersData     = response.data.data.orders     || [];
      const paginationData = response.data.data.pagination || { page, limit, total: 0, totalPages: 1 };
      const serverCounts   = response.data.data.statusCounts || {};
      
      setOrders(ordersData);
      setPagination(paginationData);

      setStats({
        total:      paginationData.total,
        pending:    serverCounts.pending    || 0,
        processing: serverCounts.processing || 0,
        shipped:    serverCounts.shipped    || 0,
        delivered:  serverCounts.delivered  || 0,
        cancelled:  serverCounts.cancelled  || 0,
        revenue:                 response.data.data.totalRevenue || 0,
        monthlyRevenue:          response.data.data.monthlyRev || 0,
        weeklyRevenue:           response.data.data.weeklyRev || 0,
        cancelledRevenue:        response.data.data.cancelledRevenue || 0,
        cancelledMonthlyRevenue: response.data.data.cancelledMonthlyRev || 0,
        cancelledWeeklyRevenue:  response.data.data.cancelledWeeklyRev || 0,
      });
    } catch (error) {
      toast({ title: "Error", description: error.message || "Failed to fetch orders", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  // ── Fetch on Filter Changes ──
  useEffect(() => { 
    fetchOrders(1, pageSize); 
  }, [filterStatus, filterPaymentMethod, searchTerm, dateFrom, dateTo]);

  const handlePageSizeChange = (newSize) => { setPageSize(newSize === "all" ? "all" : parseInt(newSize)); fetchOrders(1, newSize); };

  const updateOrderStatusApi = async (orderId, statusData) => {
    const response = await api.put(`/admin/orders/${orderId}/status`, statusData);
    if (response.data.success) return { success: true, data: response.data.data };
    throw new Error(response.data.message || "Failed to update order status");
  };

  const requestCancel = (order) => {
    setSelectedOrderId(null);
    setCancelTarget(order);
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      setIsCancelling(true);
      const result = await updateOrderStatusApi(cancelTarget.id, { status: "cancelled" });
      if (result.success) {
        toast({ title: "Order Cancelled", description: `${cancelTarget.orderNumber} has been cancelled.` });
        await fetchOrders(pagination.page, pageSize);
        setCancelTarget(null);
      }
    } catch (error) {
      toast({ title: "Error", description: error.message || "Failed to cancel", variant: "destructive" });
    } finally {
      setIsCancelling(false);
    }
  };

  // LOG-007: online orders cannot move past "pending" until paid (also enforced by the backend)
  const awaitingPayment = !!orderToUpdate && orderToUpdate.paymentMethod !== "cod" && orderToUpdate.paymentStatus !== "paid";
  const isStatusAllowed = (target) => {
    const from = orderToUpdate?.orderStatus || "pending";
    return target === from || (ORDER_NEXT_STATUS[from] || []).includes(target);
  };

  const handleUpdateStatus = async () => {
    if (!orderToUpdate || !updateStatus) return;
    if (updateStatus === "shipped" && !deliveryPersonPhone.trim()) {
      toast({ title: "Delivery person required", description: "Enter the delivery person's WhatsApp number to mark as shipped", variant: "destructive" });
      return;
    }
    try {
      setIsUpdatingStatus(true);
      const payload = { status: updateStatus };
      if (updateStatus === "shipped") payload.deliveryPersonPhone = deliveryPersonPhone.trim();

      const result = await updateOrderStatusApi(orderToUpdate.id, payload);
      if (result.success) {
        toast({ title: "Success", description: "Order status updated successfully" });

        if (updateStatus === "shipped") {
          const waUrl = buildDeliveryWhatsAppUrl(orderToUpdate, deliveryPersonPhone.trim());
          window.open(waUrl, "_blank");
        }

        await fetchOrders(pagination.page, pageSize);
        setIsUpdateDialogOpen(false);
        setUpdateStatus("");
        setDeliveryPersonPhone("");
        setOrderToUpdate(null);
      }
    } catch (error) {
      toast({ title: "Error", description: error.response?.data?.message || error.message || "Failed to update", variant: "destructive" });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const updateCodPaymentStatus = async (orderId, newStatus) => {
    try {
      const res = await api.put(`/admin/orders/${orderId}/payment`, { status: newStatus });
      if (res.data.success) {
        setOrders(prev => prev.map(o => o.id === orderId ? { ...o, paymentStatus: newStatus } : o));
        toast({ title: "Success", description: `Payment marked as ${newStatus}` });
        await fetchOrders(pagination.page, pageSize);
      } else throw new Error(res.data.message);
    } catch (error) {
      toast({ title: "Error", description: error.message || "Failed to update payment", variant: "destructive" });
    }
  };

  const handleExportOrders = async () => {
    try {
      setExporting(true);
      // PERF-001: page through all matching orders (was a single request capped at 2000)
      const exportData = await fetchAllPages(async (page, limit) => {
        const params = new URLSearchParams({
          page: String(page), limit: String(limit),
          sortBy: "created_at", sortOrder: "desc",
        });
        if (filterStatus !== "all")        params.append("status",        filterStatus);
        if (filterPaymentMethod !== "all") params.append("paymentMethod", filterPaymentMethod);
        if (searchTerm)                    params.append("search",        searchTerm); // was an undefined variable: export always failed
        if (dateFrom)                      params.append("dateFrom",      dateFrom);
        if (dateTo)                        params.append("dateTo",        dateTo);

        const response = await api.get(`/admin/orders?${params}`);
        if (!response.data.success) throw new Error("Failed to fetch orders");
        return response.data.data.orders || [];
      });

      if (!exportData.length) { toast({ title: "No orders to export", variant: "destructive" }); return; }
      const esc = csvCell; // SEC-024: formula-safe CSV cell
      const headers = ["Order Number","Customer","Phone","Email","Date","Status","Amount","Payment Method","Payment Status","Items","Tracking ID"].join(",");
      const rows = exportData.map(o => [
        o.orderNumber, getCustomerName(o), getCustomerPhone(o), getCustomerEmail(o),
        fmtDate(o.createdAt), o.orderStatus, o.finalAmount || o.totalPrice || 0,
        o.paymentMethod || "COD", o.paymentStatus || "pending",
        countItems(o.orderItems), o.trackingId || "",
      ].map(esc).join(","));
      const blob = new Blob([[headers, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
      const link = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: `orders_${new Date().toISOString().slice(0,10)}.csv`,
      });
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      toast({ title: "Exported", description: `${exportData.length} orders exported` });
    } catch (e) {
      toast({ title: "Export Error", description: e.message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  /* ── stat card config with optional "cancelled sub-line" ── */
  const statCards = loading ? [] : [
    {
      label: "Total Revenue",
      value: fmt(stats.revenue),
      icon: CreditCard, color: "text-green-600", bg: "bg-green-100",
      // show cancelled amount below only if there's any
      cancelledAmt: stats.cancelledRevenue,
    },
    {
      label: "Monthly Revenue",
      value: fmt(stats.monthlyRevenue),
      icon: CreditCard, color: "text-blue-600", bg: "bg-blue-100",
      cancelledAmt: stats.cancelledMonthlyRevenue,
    },
    {
      label: "Weekly Revenue",
      value: fmt(stats.weeklyRevenue),
      icon: CreditCard, color: "text-purple-600", bg: "bg-purple-100",
      cancelledAmt: stats.cancelledWeeklyRevenue,
    },
    { label: "Total Orders",  value: pagination.total,   icon: Package,     color: "text-primary",     bg: "bg-primary/10"  },
    { label: "Pending",       value: stats.pending,      icon: Clock,       color: "text-yellow-600",  bg: "bg-yellow-100"  },
    { label: "Processing",    value: stats.processing,   icon: RefreshCw,   color: "text-indigo-600",  bg: "bg-indigo-100"  },
    { label: "Shipped",       value: stats.shipped,      icon: Truck,       color: "text-orange-600",  bg: "bg-orange-100"  },
    { label: "Delivered",     value: stats.delivered,    icon: CheckCircle, color: "text-emerald-600", bg: "bg-emerald-100" },
  ];

  /* ── render ── */
  return (
    <div className="space-y-6">

    {/* Header */}
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Order Management</h1>
        <p className="text-sm sm:text-base text-muted-foreground">Manage and track all customer orders</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={handleExportOrders} disabled={loading || !orders.length}>
            <Download className="h-4 w-4 mr-2" /> Export
        </Button>
          <Button variant="outline" onClick={() => fetchOrders(pagination.page, pageSize)} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>
    </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {loading
          ? Array.from({length:8}).map((_,i) => (
              <Card key={i}><CardContent className="p-4">
        <div className="flex items-center gap-3">
                  <Skeleton className="w-10 h-10 rounded-lg" />
                  <div className="space-y-2 flex-1"><Skeleton className="h-3 w-20"/><Skeleton className="h-6 w-16"/></div>
          </div>
              </CardContent></Card>
            ))
          : statCards.map((s, i) => (
              <Card key={i}><CardContent className="p-3 sm:p-4">
                <div className="flex items-center gap-2 sm:gap-3">
                  <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${s.bg} ${s.color}`}>
                    <s.icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{s.label}</p>
                    <p className="text-sm font-bold break-words">{s.value}</p>
                    {/* ── Cancelled sub-line — only on revenue cards ── */}
                    {s.cancelledAmt > 0 && (
                      <p className="text-[10px] text-red-400 flex items-center gap-0.5 mt-0.5 leading-tight">
                        <XCircle className="w-2.5 h-2.5 flex-shrink-0" />
                        {fmt(s.cancelledAmt)} cancelled
                      </p>
                    )}
          </div>
        </div>
              </CardContent></Card>
            ))
        }
</div>

      {/* Filters */}
    <Card>
        <CardContent className="p-3 sm:p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border/50">
            <Button 
              variant={dateFrom === new Date().toISOString().split('T')[0] && dateTo === new Date().toISOString().split('T')[0] ? "default" : "outline"} 
              size="sm" 
              onClick={() => {
                const today = new Date().toISOString().split('T')[0];
                if (dateFrom === today && dateTo === today) {
                  setDateFrom("");
                  setDateTo("");
                } else {
                  setDateFrom(today);
                  setDateTo(today);
                }
              }}
              className={`rounded-full px-4 h-9 ${dateFrom === new Date().toISOString().split('T')[0] && dateTo === new Date().toISOString().split('T')[0] ? "bg-primary shadow-md" : "hover:bg-muted"}`}
            >
              <Clock className="w-4 h-4 mr-2" />
              Today's Orders
              {(dateFrom === new Date().toISOString().split('T')[0] && dateTo === new Date().toISOString().split('T')[0]) && <XCircle className="w-3.5 h-3.5 ml-2 opacity-70 hover:opacity-100" />}
            </Button>
            
            {(dateFrom === new Date().toISOString().split('T')[0] && dateTo === new Date().toISOString().split('T')[0]) && (
              <Badge variant="secondary" className="h-6 px-2 text-[10px] bg-primary/10 text-primary border-primary/20">
                Showing today's orders
              </Badge>
            )}
          </div>

          <div className="flex flex-col lg:flex-row items-center gap-3">
            <div className="flex flex-1 relative w-full lg:w-[350px] gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search order ID, customer, phone..." className="pl-9 h-10"
                  value={searchInput} onChange={e => setSearchInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') setSearchTerm(searchInput); }} />
              </div>
              <Button onClick={() => setSearchTerm(searchInput)} className="px-3 h-10">Search</Button>
            </div>
            
            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
              <div className="flex flex-1 sm:flex-none min-w-[140px] items-center gap-2 bg-background border border-input rounded-md px-2">
                <span className="text-xs text-muted-foreground">From</span>
                <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-full sm:w-[120px] min-w-0 border-0 h-9 p-0 focus-visible:ring-0 shadow-none text-sm" />
              </div>
              <div className="flex flex-1 sm:flex-none min-w-[140px] items-center gap-2 bg-background border border-input rounded-md px-2">
                <span className="text-xs text-muted-foreground">To</span>
                <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-full sm:w-[120px] min-w-0 border-0 h-9 p-0 focus-visible:ring-0 shadow-none text-sm" />
              </div>

              <Select value={filterPaymentMethod} onValueChange={setFilterPaymentMethod}>
                <SelectTrigger className="flex-1 sm:flex-none min-w-[140px] sm:w-[160px]">
                  <CreditCard className="h-4 w-4 mr-2" /><SelectValue placeholder="Payment Method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Payments</SelectItem>
                  <SelectItem value="cod">COD</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                </SelectContent>
              </Select>

              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="flex-1 sm:flex-none min-w-[140px] sm:w-[160px]">
                  <Filter className="h-4 w-4 mr-2" /><SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="shipped">Shipped</SelectItem>
                  <SelectItem value="delivered">Delivered</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>

              <Button onClick={handleExportOrders} variant="outline" title="Export to CSV" className="px-3 h-10" disabled={exporting}>
                {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                <span className="ml-2">Export</span>
              </Button>
            </div>
          </div>
      </CardContent>
    </Card>

      {/* Table */}
    <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4 sm:p-6">
          <div>
        <CardTitle className="text-xl sm:text-2xl">Orders</CardTitle>
            <CardDescription>Showing {orders.length} of {pagination.total} orders</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground whitespace-nowrap">Show:</span>
            <Select value={pageSize.toString()} onValueChange={handlePageSizeChange} disabled={loading}>
              <SelectTrigger className="w-[80px] sm:w-[100px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[15, 30, 45, 100, "all"].map(s => <SelectItem key={s} value={s.toString()}>{s === "all" ? "All" : s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
      </CardHeader>
        <CardContent className="p-0">
          {loading ? <TableSkeleton rowCount={10} columnCount={9} /> : orders.length === 0 ? (
            <div className="text-center py-12">
          <Package className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium">No orders found</h3>
          <p className="text-sm text-muted-foreground mt-2">
                {searchTerm || filterStatus !== "all" || filterPaymentMethod !== "all" || dateFrom || dateTo ? "Try adjusting your search or filters" : "No orders yet"}
              </p>
              {(searchTerm || filterStatus !== "all" || filterPaymentMethod !== "all" || dateFrom || dateTo) && (
                <Button variant="outline" className="mt-4"
                  onClick={() => { setSearchTerm(""); setFilterStatus("all"); setFilterPaymentMethod("all"); setDateFrom(""); setDateTo(""); fetchOrders(1, pageSize); }}>
            Clear filters
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto w-full">
                <Table className="min-w-[1100px]">
              <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="w-[170px] text-xs font-semibold">Order ID</TableHead>
                      <TableHead className="w-[180px] text-xs font-semibold">Customer</TableHead>
                      <TableHead className="w-[80px]  text-xs font-semibold">Items</TableHead>
                      <TableHead className="w-[120px] text-xs font-semibold">Amount</TableHead>
                      <TableHead className="w-[160px] text-xs font-semibold">Date</TableHead>
                      <TableHead className="w-[110px] text-xs font-semibold">Delivery</TableHead>
                      <TableHead className="w-[140px] text-xs font-semibold">Payment</TableHead>
                      <TableHead className="w-[110px] text-xs font-semibold">Coupon</TableHead>
                      <TableHead className="w-[90px] text-xs font-semibold">Gift</TableHead>
                      <TableHead className="w-[80px]  text-xs font-semibold text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                    {orders.map((order) => {
                      const isCod = order.paymentMethod === "cod";
                      const disc  = parseFloat(order.discountAmount || 0);
                      return (
                        <TableRow key={order.id} className={`text-sm ${order.orderStatus === "cancelled" ? "bg-red-50/30" : ""}`}>
                          <TableCell className="align-middle py-3">
                            <p className="font-mono text-xs font-semibold truncate max-w-[150px]" title={order.orderNumber}>{order.orderNumber}</p>
                            {order.trackingId && (
                              <p className="flex items-center gap-1 text-[10px] text-muted-foreground mt-0.5">
                                <Truck className="h-2.5 w-2.5" /><span className="truncate max-w-[130px]">{order.trackingId}</span>
                              </p>
                            )}
                  </TableCell>
                          <TableCell className="align-middle py-3">
                            <p className="font-medium truncate max-w-[160px] text-sm">{getCustomerName(order)}</p>
                            <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5"><Phone className="h-2.5 w-2.5" />{getCustomerPhone(order)}</p>
                  </TableCell>
                          <TableCell className="align-middle py-3">
                            <span className="font-semibold">{countItems(order.orderItems)}</span>
                            <span className="text-muted-foreground text-[11px]"> items</span>
                  </TableCell>
                          <TableCell className="align-middle py-3">
                            <p className={`font-semibold text-sm ${order.orderStatus === "cancelled" ? "line-through text-muted-foreground" : ""}`}>
                              {fmt(order.finalAmount || order.totalPrice || 0)}
                            </p>
                            {order.orderStatus === "cancelled" && (
                              <p className="text-[10px] text-red-400 flex items-center gap-0.5 mt-0.5">
                                <XCircle className="w-2.5 h-2.5" /> cancelled
                              </p>
                            )}
                            {order.orderStatus !== "cancelled" && disc > 0 && (
                              <p className="text-[10px] text-violet-600 flex items-center gap-0.5 mt-0.5">
                                <BadgePercent className="w-2.5 h-2.5" />−{fmt(disc)}
                              </p>
                            )}
                  </TableCell>
                          <TableCell className="align-middle py-3">
                            <p className="text-xs text-muted-foreground whitespace-nowrap">{fmtDate(order.createdAt)}</p>
                  </TableCell>
                          <TableCell className="align-middle py-3"><StatusBadge status={order.orderStatus} /></TableCell>
                          <TableCell className="align-middle py-3">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide ${isCod ? "bg-orange-100 text-orange-700" : "bg-blue-100 text-blue-700"}`}>
                                  {isCod ? "COD" : (order.paymentMethod || "").toUpperCase()}
                      </span>
                                <PaymentBadge status={order.paymentStatus} orderStatus={order.orderStatus} />
                              </div>
                              {(order.phonePeTransactionId || order.merchantOrderId) && (
                                <p className="text-[10px] text-muted-foreground font-mono truncate max-w-[120px]">
                                  {order.phonePeTransactionId || order.merchantOrderId}
                                </p>
                              )}
                    </div>
                  </TableCell>
                          <TableCell className="align-middle py-3">
                            <StatusBadge status={order.isCouponProvided ? "provided" : "notprovided"} />
                          </TableCell>
                          <TableCell className="align-middle py-3">
                            {parseFloat(order.finalAmount) <= 5000 ? (
                              <Badge variant="outline" className="bg-gray-100 text-gray-400 border-gray-200 text-[10px]">Below ₹5K</Badge>
                            ) : order.giftStatus === 'won' ? (
                              <div className="flex flex-col gap-0.5">
                                <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px]">🎁 Gift Won</Badge>
                              </div>
                            ) : order.giftStatus === 'lost' ? (
                              <Badge variant="outline" className="bg-gray-100 text-gray-500 border-gray-200 text-[10px]">No Gift</Badge>
                            ) : (
                              <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200 text-[10px]">Pending</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right align-middle py-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8"><MoreVertical className="h-4 w-4" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => setSelectedOrderId(order.id)}>
                                  <Eye className="h-4 w-4 mr-2" /> View Details
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => {
                                  setOrderToUpdate(order);
                            setUpdateStatus(order.orderStatus);
                            setDeliveryPersonPhone(order.deliveryPersonPhone || "");
                            setIsUpdateDialogOpen(true);
                          }}>
                                  <RefreshCw className="h-4 w-4 mr-2" /> Update Delivery Status
                          </DropdownMenuItem>
                                {order.paymentMethod === "cod" && (
                                  order.paymentStatus !== "paid" ? (
                                    <DropdownMenuItem onClick={() => updateCodPaymentStatus(order.id, "paid")} className="text-green-600 focus:text-green-700">
                                      <CheckCircle className="h-4 w-4 mr-2" /> Mark Payment as Paid
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem onClick={() => updateCodPaymentStatus(order.id, "pending")} className="text-yellow-600 focus:text-yellow-700">
                                      <Clock className="h-4 w-4 mr-2" /> Mark Payment as Unpaid
                                    </DropdownMenuItem>
                                  )
                                )}
                                {["pending", "processing"].includes(order.orderStatus) && (
                                  <DropdownMenuItem onClick={() => requestCancel(order)} className="text-destructive focus:text-destructive">
                                    <XCircle className="h-4 w-4 mr-2" /> Cancel Order
                                  </DropdownMenuItem>
                                )}
                                {!order.isCouponProvided && order.paymentStatus === "paid" && (
                                  <DropdownMenuItem onClick={() => navigate(`/user-coupons?userId=${order.userId}&orderId=${order.id}`)}>
                                    <Ticket className="h-4 w-4 mr-2" /> Provide Coupon
                                  </DropdownMenuItem>
                                )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                  </TableCell>
                        </TableRow>
                      );
                    })}
              </TableBody>
            </Table>
          </div>

              {pagination.totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6 px-4 sm:px-6 pb-4 sm:pb-6">
            <div className="text-sm text-muted-foreground text-center sm:text-left">
                    Showing {pageSize === "all" ? 1 : (pagination.page-1)*pagination.limit+1} to{" "}
                    {pageSize === "all" ? pagination.total : Math.min(pagination.page*pagination.limit, pagination.total)} of {pagination.total} orders
            </div>
            <div className="flex items-center gap-1 sm:gap-2">
                    <Button variant="outline" size="sm" onClick={() => fetchOrders(pagination.page-1, pageSize)} disabled={pagination.page===1||loading}>
                      <ChevronLeft className="h-4 w-4 sm:mr-1" /> <span className="hidden sm:inline">Previous</span>
              </Button>
              <div className="flex items-center gap-1">
                      {Array.from({length: Math.min(5, pagination.totalPages)}, (_, i) => {
                        let p;
                        if      (pagination.totalPages <= 5)                 p = i + 1;
                        else if (pagination.page <= 3)                       p = i + 1;
                        else if (pagination.page >= pagination.totalPages-2) p = pagination.totalPages-4+i;
                        else                                                 p = pagination.page-2+i;
                        return (
                          <Button key={p} variant={pagination.page===p?"default":"outline"} size="sm"
                            className="h-8 w-8" onClick={() => fetchOrders(p, pageSize)} disabled={loading}>{p}</Button>
                        );
                })}
              </div>
                    <Button variant="outline" size="sm" onClick={() => fetchOrders(pagination.page+1, pageSize)} disabled={pagination.page===pagination.totalPages||loading}>
                      <span className="hidden sm:inline">Next</span> <ChevronRight className="h-4 w-4 sm:ml-1" />
              </Button>
            </div>
                    </div>
              )}
            </>
          )}
                </CardContent>
              </Card>

      {selectedOrderId && (
        <OrderDetailModal
          orderId={selectedOrderId}
          onClose={() => setSelectedOrderId(null)}
          onRequestCancel={(order) => requestCancel(order)}
          onUpdateStatus={(order) => {
            setOrderToUpdate(order);
            setUpdateStatus(order.orderStatus);
            setDeliveryPersonPhone(order.deliveryPersonPhone || "");
            setSelectedOrderId(null);
              setIsUpdateDialogOpen(true);
          }}
        />
      )}

      {cancelTarget && (
        <CancelConfirmDialog
          order={cancelTarget}
          isLoading={isCancelling}
          onConfirm={confirmCancel}
          onClose={() => { if (!isCancelling) setCancelTarget(null); }}
        />
      )}

    <Dialog open={isUpdateDialogOpen} onOpenChange={setIsUpdateDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update Order Status</DialogTitle>
          <DialogDescription>
              Update status for: <span className="font-mono font-semibold">{orderToUpdate?.orderNumber}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
              <Label>Order Status *</Label>
            <Select value={updateStatus} onValueChange={setUpdateStatus}>
                <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
              <SelectContent>
                {/* LOG-008: only the current status and the allowed next steps can be chosen (same flow as the server) */}
                <SelectItem value="pending" disabled={!isStatusAllowed("pending")}>Pending</SelectItem>
                <SelectItem value="processing" disabled={awaitingPayment || !isStatusAllowed("processing")}>Processing</SelectItem>
                <SelectItem value="shipped" disabled={awaitingPayment || !isStatusAllowed("shipped")}>Shipped</SelectItem>
                <SelectItem value="delivered" disabled={awaitingPayment || !isStatusAllowed("delivered")}>Delivered</SelectItem>
              </SelectContent>
            </Select>
            {awaitingPayment && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5">
                Awaiting payment: this {(orderToUpdate?.paymentMethod || "online").toUpperCase()} order's payment is
                "{orderToUpdate?.paymentStatus || "pending"}". It can be processed only after the payment is confirmed.
              </p>
            )}
          </div>
          {updateStatus === "shipped" && (
            <div className="space-y-2">
              <Label>Delivery Person WhatsApp Number *</Label>
              <Input
                placeholder="e.g. 9876543210"
                value={deliveryPersonPhone}
                onChange={(e) => setDeliveryPersonPhone(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                After updating, WhatsApp will open with the order & location details pre-filled to send to this number.
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
            <Button variant="outline" onClick={() => { setIsUpdateDialogOpen(false); setUpdateStatus(""); setDeliveryPersonPhone(""); }}>Cancel</Button>
            <Button
              onClick={handleUpdateStatus}
              disabled={!updateStatus || isUpdatingStatus || (updateStatus === "shipped" && !deliveryPersonPhone.trim())}
            >
              {isUpdatingStatus ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Updating…</> : "Update Status"}
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </div>
  );
};

export default OrderManagement;