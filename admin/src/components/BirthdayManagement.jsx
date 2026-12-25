import { useState, useEffect } from "react";
import { Loader2, AlertCircle, Cake, PartyPopper, Send, Gift, Search, Mail, X, Smartphone, Bell, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import api from "@/lib/api";
import { CheckCircle, Clock, Download } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { csvCell } from "@/lib/csv";

// Wish templates: {name} becomes the customer's first name (the backend fills it in)
const WISH_TEMPLATES = [
  { id: "warm", label: "Warm wishes", title: "Happy Birthday, {name}! 🎂", message: "Wishing you a wonderful birthday and a year full of joy! Thank you for being a part of the Sri Krishna Digital World family." },
  { id: "tamil", label: "தமிழ்", title: "இனிய பிறந்தநாள் வாழ்த்துகள், {name}! 🎂", message: "உங்கள் பிறந்தநாள் மகிழ்ச்சியும் வெற்றியும் நிறைந்ததாக அமையட்டும்! - ஸ்ரீ கிருஷ்ணா டிஜிட்டல் வேர்ல்ட்" },
  { id: "surprise", label: "Surprise inside", title: "Happy Birthday, {name}! 🎁", message: "Celebrate your special day with us! A birthday surprise is waiting for you in the app." },
  { id: "short", label: "Short & sweet", title: "Happy Birthday {name}! 🎉", message: "Have a fantastic day! Best wishes from Sri Krishna Digital World." },
];
const WISH_TITLE_MAX = 100;
const WISH_MESSAGE_MAX = 500;
const OFFER_DISCOUNTS = [10, 15, 20];
const firstNameOf = (name) => String(name || "").trim().split(/\s+/)[0] || "Customer";
const fillName = (text, name) => String(text || "").replace(/\{name\}/gi, firstNameOf(name));

export const BirthdayManagement = () => {
  const { toast } = useToast();
  const [customers, setCustomers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [filterPeriod] = useState("today");
  const [filterRole] = useState("all");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [wishesDialogOpen, setWishesDialogOpen] = useState(false);
  const [offerDialogOpen, setOfferDialogOpen] = useState(false);
  const [customMessage, setCustomMessage] = useState(WISH_TEMPLATES[0].message);
  const [wishTitle, setWishTitle] = useState(WISH_TEMPLATES[0].title);
  const [wishTemplate, setWishTemplate] = useState(WISH_TEMPLATES[0].id);
  const [bulkTemplate, setBulkTemplate] = useState(WISH_TEMPLATES[0].id);
  const [offerDiscount, setOfferDiscount] = useState(15);
  const [sendingOffer, setSendingOffer] = useState(false);
  const [autoWish, setAutoWish] = useState(null); // backend: daily job also sends the wish
  const [loading, setLoading] = useState(true);
  const [sendingWishes, setSendingWishes] = useState(false);
  const [bulkWishDialogOpen, setBulkWishDialogOpen] = useState(false);
  const [bulkWishNames, setBulkWishNames] = useState([]);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [exporting, setExporting] = useState(false);

  // Get today's date for debugging
  const getTodayString = () => {
    const today = new Date();
    return {
      month: today.getMonth() + 1,
      day: today.getDate(),
      string: `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    };
  };
  // Fetch today's birthdays from backend
  const fetchBirthdays = async () => {
    try {
      setLoading(true);
      setError(null);
      console.log("Fetching birthdays with role:", filterRole);
      console.log("Today's date:", getTodayString());
      const response = await api.get("/birthdays/today", {
        params: {
          role: filterRole
        }
      });
      console.log("API Response:", response.data);
      if (response.data.success) {
        const apiData = response.data.data || [];
        console.log("Raw API data:", apiData);
        const transformedData = apiData.map((user) => {
          const dob = user.dateOfBirth ? new Date(user.dateOfBirth) : null;
          const age = dob ? calculateAge(user.dateOfBirth) : 0;
          const dobString = dob ? dob.toISOString().split('T')[0] : "Unknown";
          return {
            id: `CUS-${user.id}`,
            userId: user.id,
            name: user.name || "Unknown",
            email: user.email || "No email",
            phone: user.phone || "No phone",
            dob: dobString,
            dateOfBirth: user.dateOfBirth,
            age: age,
            totalOrders: 0,
            totalSpent: 0,
            wishesSent: Boolean(user.wishesSent),
            offerSent: Boolean(user.offerSent),
            couponCode: user.couponCode || null,
            couponDiscount: user.couponDiscount ?? null,
            canPush: Boolean(user.canPush),
            giftReceived: user.giftReceived || false,
            role: user.role || "customer"
          };
        });
        console.log("Transformed data:", transformedData);
        setCustomers(transformedData);
        setAutoWish(response.data.meta?.autoWish ?? null);
        // Prepare names for bulk wish toast
        const unsentNames = transformedData
          .filter(c => !c.wishesSent)
          .map(c => c.name);
        setBulkWishNames(unsentNames);
        if (transformedData.length === 0) {
          console.log("No birthdays found for today. Check if users have date_of_birth set in database.");
        }
      }
      else {
        setError(response.data.message || "Failed to fetch birthdays");
      }
    }
    catch (error) {
      console.error("Failed to fetch birthdays:", error);
      const errorMessage = error.response?.data?.message || "Failed to fetch birthdays";
      setError(errorMessage);
      // Check if it's an authentication error
      if (error.response?.status === 401) {
        toast({
          title: "Authentication Error",
          description: "Please login again to access birthday management",
          variant: "destructive"
        });
      }
      else {
        toast({
          title: "Error",
          description: errorMessage,
          variant: "destructive"
        });
      }
      // Fallback to empty array if API fails
      setCustomers([]);
    }
    finally {
      setLoading(false);
    }
  };
  // Calculate age from date of birth
  const calculateAge = (dob) => {
    try {
      const birthDate = new Date(dob);
      const today = new Date();
      let age = today.getFullYear() - birthDate.getFullYear();
      const monthDiff = today.getMonth() - birthDate.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
        age--;
      }
      return age;
    }
    catch (e) {
      console.error("Error calculating age:", e);
      return 0;
    }
  };
  // Fetch data on component mount and when filterRole changes
  useEffect(() => {
    fetchBirthdays();
  }, [filterRole]);
  const todayBirthdays = customers.filter(c => {
    if (!c.dateOfBirth)
      return false;
    try {
      const dob = new Date(c.dateOfBirth);
      const today = new Date();
      return dob.getMonth() === today.getMonth() && dob.getDate() === today.getDate();
    }
    catch (e) {
      return false;
    }
  });
  const getFilteredCustomers = () => {
    let filtered = customers;
    if (filterPeriod === "today") {
      filtered = todayBirthdays;
    }
    else if (filterPeriod === "week") {
      // For week filter, you might want to fetch from backend with date range
      // For now, we'll just show all since we only fetch today's birthdays
      filtered = customers;
    }
    else if (filterPeriod === "month") {
      filtered = customers;
    }
    return filtered.filter(c => c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.toLowerCase().includes(searchTerm.toLowerCase()));
  };
  const handleSendWishes = async (customer) => {
    try {
      setSendingWishes(true);
      const response = await api.post(`/birthdays/${customer.userId}/wish`, { title: wishTitle.trim(), message: customMessage.trim() });
      if (response.data.success) {
        // Update local state
        setCustomers(customers.map(c => c.userId === customer.userId ? { ...c, wishesSent: true } : c));
        setWishesDialogOpen(false);
        setSelectedCustomer(null);
        toast({
          title: "Birthday wishes sent! 🎂",
          description: response.data.message || `Birthday message sent to ${customer.name}`,
        });
        // Refresh the list
        fetchBirthdays();
      }
    }
    catch (error) {
      console.error("Failed to send wishes:", error);
      if (error.response?.status === 409) fetchBirthdays(); // already sent: show the real status
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to send birthday wishes",
        variant: "destructive"
      });
    }
    finally {
      setSendingWishes(false);
    }
  };
  const handleSendOffer = async (customer) => {
    try {
      setSendingOffer(true);
      const response = await api.post(`/birthdays/${customer.userId}/offer`, { discountValue: offerDiscount });
      if (response.data.success) {
        const d = response.data.data || {};
        setCustomers(customers.map(c => c.userId === customer.userId ? { ...c, offerSent: true, couponCode: d.couponCode || c.couponCode, couponDiscount: d.discountValue ?? c.couponDiscount } : c));
        setOfferDialogOpen(false);
        setSelectedCustomer(null);
        toast({
          title: "Birthday offer sent! 🎁",
          description: response.data.message || `Special birthday offer sent to ${customer.name}`,
        });
      }
    }
    catch (error) {
      console.error("Failed to send offer:", error);
      if (error.response?.status === 409) fetchBirthdays();
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to send birthday offer",
        variant: "destructive"
      });
    }
    finally {
      setSendingOffer(false);
    }
  };
  const handleBulkSendWishes = async () => {
    try {
      setSendingWishes(true);
      const unsentCustomers = todayBirthdays.filter(c => !c.wishesSent);
      if (unsentCustomers.length === 0) {
        toast({
          title: "No pending wishes",
          description: "All birthday wishes have already been sent today.",
        });
        setBulkWishDialogOpen(false);
        return;
      }
      // Send wishes to all unsent customers (one failure does not stop the others)
      const tpl = WISH_TEMPLATES.find(t => t.id === bulkTemplate) || WISH_TEMPLATES[0];
      const results = await Promise.allSettled(unsentCustomers.map(customer => api.post(`/birthdays/${customer.userId}/wish`, { title: tpl.title, message: tpl.message })));
      const sentIds = new Set(unsentCustomers.filter((_, i) => results[i].status === "fulfilled").map(c => c.userId));
      const failed = results.length - sentIds.size;
      // Update local state for all successful sends
      setCustomers(customers.map(c => (sentIds.has(c.userId) ? { ...c, wishesSent: true } : c)));
      if (failed > 0) {
        toast({ title: `${failed} wish(es) could not be sent`, description: "The list was refreshed with the real status.", variant: "destructive" });
      }
      // Show toast with all names
      if (sentIds.size > 0) {
        toast({
          title: "Bulk wishes sent successfully! 🎉",
          description: (<div className="mt-2">
            <p className="font-medium">Birthday wishes sent to:</p>
            <div className="mt-1 text-sm text-muted-foreground max-h-32 overflow-y-auto">
              {unsentCustomers.filter(c => sentIds.has(c.userId)).map((customer, index) => (<div key={customer.id} className="py-1">
                {index + 1}. {customer.name} ({customer.email})
              </div>))}
            </div>
          </div>),
          duration: 8000, // Longer duration to read all names
        });
      }
      setBulkWishDialogOpen(false);
      // Refresh the list
      fetchBirthdays();
    }
    catch (error) {
      console.error("Failed to send bulk wishes:", error);
      toast({
        title: "Error",
        description: error.response?.data?.message || "Failed to send bulk wishes",
        variant: "destructive"
      });
    }
    finally {
      setSendingWishes(false);
    }
  };
  const handleBulkWishClick = () => {
    const unsentCustomers = todayBirthdays.filter(c => !c.wishesSent);
    if (unsentCustomers.length === 0) {
      toast({
        title: "No pending wishes",
        description: "All birthday wishes have already been sent today.",
      });
      return;
    }
    setBulkWishNames(unsentCustomers.map(c => c.name));
    setBulkWishDialogOpen(true);
  };
  const handleExportBirthdays = () => {
    const dataToExport = getFilteredCustomers();
    if (!dataToExport.length) {
      toast({ title: "No data", description: "There are no birthdays to export." });
      return;
    }
    
    setExporting(true);
    try {
      const esc = csvCell; // SEC-024: formula-safe CSV cell
      const headers = ["Customer ID", "Name", "Email", "Phone", "Birthday", "Age", "Role", "Wishes Sent", "Offer Sent"].join(",");
      const rows = dataToExport.map(c => {
        return [
          c.id, c.name, c.email, c.phone, c.dob, c.age, c.role,
          c.wishesSent ? "Yes" : "No", c.offerSent ? "Yes" : "No"
        ].map(esc).join(",");
      });
      const blob = new Blob([[headers, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
      const link = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(blob),
        download: `birthdays_${new Date().toISOString().slice(0,10)}.csv`,
      });
      document.body.appendChild(link); link.click(); document.body.removeChild(link);
      toast({ title: "Export successful", description: `${dataToExport.length} records exported.` });
    } catch (err) {
      toast({ title: "Export failed", description: err.message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };
  // Check if user is authenticated
  useEffect(() => {
    const token = localStorage.getItem("authToken");
    if (!token) {
      setError("No authentication token found. Please login first.");
    }
  }, []);
  if (loading) {
    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        {/* Skeleton Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="w-10 h-10 rounded-full" />
                  <div className="space-y-2">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-6 w-12" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Skeleton Quick Actions */}
        <Card className="border-primary/30">
          <CardContent className="p-4 flex justify-between items-center">
            <div className="flex items-center gap-3">
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-64" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
            <Skeleton className="h-9 w-32" />
          </CardContent>
        </Card>

        {/* Skeleton Table */}
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-9 w-64" />
            </div>
          </CardHeader>
          <CardContent>
            <TableSkeleton rowCount={10} columnCount={7} showHeader={true} />
          </CardContent>
        </Card>
      </div>
    );
  }
  return (<div className="space-y-6">


    {/* Error display */}
    {error && (<Card className="border-red-200 bg-red-50">
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-red-600" />
          <div>
            <p className="font-medium text-red-700">Error fetching birthdays</p>
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" size="sm" onClick={fetchBirthdays} className="mt-2">
              Retry
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>)}

    {/* Stats */}
<div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
  {[
    {
      label: "Today's Birthdays",
      value: todayBirthdays.length,
      icon: Cake,
      color: "text-primary",
      bg: "bg-primary/20"
    },
    {
      label: "Wishes Sent",
      value: todayBirthdays.filter(c => c.wishesSent).length,
      icon: CheckCircle,
      color: "text-green-600",
      bg: "bg-green-100"
    },
    {
      label: "Offers Sent",
      value: todayBirthdays.filter(c => c.offerSent).length,
      icon: Gift,
      color: "text-blue-600",
      bg: "bg-blue-100"
    },
    {
      label: "Pending",
      value: todayBirthdays.filter(c => !c.wishesSent).length,
      icon: Clock,
      color: "text-orange-600",
      bg: "bg-orange-100"
    }
  ].map((stat, index) => (
    <Card key={index}>
      <CardContent className="p-3 sm:p-6">
        <div className="flex items-center gap-2 sm:gap-4">
          <div className={`w-9 h-9 sm:w-12 sm:h-12 rounded-lg flex items-center justify-center shrink-0 ${stat.bg} ${stat.color}`}>
            <stat.icon className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div>
            <p className="text-xs sm:text-sm text-muted-foreground">{stat.label}</p>
            <p className={`text-xl sm:text-2xl font-bold ${index === 0 ? "" : stat.color}`}>
              {stat.value}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  ))}
</div>

    {/* Quick Actions */}
    {todayBirthdays.length > 0 && todayBirthdays.some(c => !c.wishesSent) && (<Card className="border-primary/30 bg-gradient-to-r from-primary/5 to-transparent">
      <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <PartyPopper className="h-8 w-8 text-primary" />
          <div>
            <p className="font-medium">
              {todayBirthdays.filter(c => !c.wishesSent).length} customers have birthdays today!
            </p>
            <p className="text-sm text-muted-foreground">
              Send them birthday wishes and special offers
            </p>
          </div>
        </div>
        <Button onClick={handleBulkWishClick} disabled={sendingWishes}>
          {sendingWishes ? (<>
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Sending...
          </>) : (<>
            <Send className="h-4 w-4 mr-2" />
            Send All Wishes
          </>)}
        </Button>
      </CardContent>
    </Card>)}

    {autoWish !== null && (<div className="flex items-start gap-2 rounded-md border bg-card p-3 text-sm text-muted-foreground">
      <Sparkles className="h-4 w-4 mt-0.5 shrink-0 text-primary" />
      <span>
        {autoWish
          ? <>Automatic: every day at 9 AM each birthday customer gets a <b>15% birthday coupon</b> and a <b>birthday wish</b> (app notification + phone alert). Use the buttons below to send a personal wish or a different offer before that.</>
          : <>Automatic wishes are off (BIRTHDAY_AUTO_WISH=false): the 9 AM job only creates the 15% birthday coupon. Send wishes from here.</>}
      </span>
    </div>)}

    {/* Birthday List */}
    <Card>
      <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center justify-between space-y-0 p-4 sm:p-6 pb-4 sm:pb-4">
        <div className="w-full md:w-auto">
          <CardTitle className="flex items-center gap-2 text-xl sm:text-2xl">
            <Gift className="h-5 w-5" />
            Birthday Calendar
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Showing {getFilteredCustomers().length} birthdays
          </p>
        </div>
        
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <div className="flex w-full sm:w-auto sm:flex-1 md:w-[250px] gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { setSearchTerm(searchInput); setPage(1); } }}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              <Button onClick={() => { setSearchTerm(searchInput); setPage(1); }} className="h-9 px-3">
                Search
              </Button>
            </div>

          <div className="flex items-center gap-2 sm:border-l sm:pl-3 sm:ml-1">
            <span className="text-xs text-muted-foreground whitespace-nowrap">Show:</span>
            <Select value={pageSize.toString()} onValueChange={v => { setPageSize(v === "all" ? "all" : parseInt(v)); setPage(1); }} disabled={loading}>
              <SelectTrigger className="w-[80px] h-9 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                {[15, 30, 45, 100, "all"].map(s => <SelectItem key={s} value={s.toString()}>{s === "all" ? "All" : s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          
          <Button onClick={handleExportBirthdays} variant="outline" title="Export to CSV" className="h-9 px-3" disabled={exporting}>
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
            <span className="text-sm">Export</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {getFilteredCustomers().length === 0 ? (<div className="text-center py-8">
          <Cake className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium">No birthdays found</h3>
          <p className="text-muted-foreground">
            {searchTerm ? "Try a different search term" : "No birthdays for the selected filters"}
          </p>
          <p className="text-sm text-muted-foreground mt-2">
            Check if users have their birth dates set in the database.
          </p>
        </div>) : (<div className="overflow-x-auto">
          <Table className="min-w-[800px]">
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Birthday</TableHead>
                <TableHead>Age</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(() => {
                const filtered = getFilteredCustomers();
                const currentSize = pageSize === "all" ? filtered.length : parseInt(pageSize);
                const paginated = filtered.slice((page - 1) * currentSize, page * currentSize);
                return paginated.map((customer) => {
                  const isToday = customer.dateOfBirth ?
                  new Date(customer.dateOfBirth).getMonth() === new Date().getMonth() &&
                  new Date(customer.dateOfBirth).getDate() === new Date().getDate() :
                  false;
                return (<TableRow key={customer.id} className={isToday ? "bg-primary/5" : ""}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {isToday && <span className="text-lg"><Cake/></span>}
                      <div>
                        <p className="font-medium">{customer.name}</p>
                        <p className="text-xs text-muted-foreground">{customer.id}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">
                      <p>{customer.email}</p>
                      <p className="text-muted-foreground">{customer.phone}</p>
                    </div>
                  </TableCell>
                  <TableCell>{customer.dob}</TableCell>
                  <TableCell>{customer.age} years</TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {customer.role}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {customer.wishesSent && (<Badge variant="outline" className="bg-green-50 text-green-700 text-xs">
                        Wishes ✓
                      </Badge>)}
                      {customer.offerSent && (<Badge variant="outline" className="bg-blue-50 text-blue-700 text-xs" title={customer.couponCode || ""}>
                        Offer ✓{customer.couponDiscount ? ` ${customer.couponDiscount}%` : ""}
                      </Badge>)}
                      {!customer.wishesSent && !customer.offerSent && (<Badge variant="outline" className="text-muted-foreground text-xs">
                        Pending
                      </Badge>)}
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground" title={customer.canPush ? "The app is installed: the wish also shows as a phone alert" : "No app token: the wish shows in the app's notification list only"}>
                      {customer.canPush ? <><Smartphone className="h-3 w-3 text-green-600" /> Phone alert</> : <><Bell className="h-3 w-3" /> In-app only</>}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button size="sm" variant={customer.wishesSent ? "outline" : "default"} disabled={customer.wishesSent || sendingWishes} onClick={() => {
                        setSelectedCustomer(customer);
                        const tpl = WISH_TEMPLATES.find(t => t.id === wishTemplate) || WISH_TEMPLATES[0];
                        setWishTitle(tpl.title);
                        setCustomMessage(tpl.message);
                        setWishesDialogOpen(true);
                      }}>
                        {sendingWishes ? (<Loader2 className="h-3 w-3 animate-spin" />) : ("🎂 Wish")}
                      </Button>
                      <Button size="sm" variant="outline" disabled={customer.offerSent || sendingWishes} onClick={() => {
                        setSelectedCustomer(customer);
                        setOfferDiscount(15);
                        setOfferDialogOpen(true);
                      }}>
                        🎁 Offer
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>);
                });
              })()}
            </TableBody>
          </Table>
        </div>)}

        {/* Pagination */}
        {(() => {
          const filtered = getFilteredCustomers();
          const currentSize = pageSize === "all" ? filtered.length : parseInt(pageSize);
          const totalPages = Math.ceil(filtered.length / currentSize) || 1;
          if (totalPages <= 1) return null;
          
          return (
            <div className="flex items-center justify-center gap-2 mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(page - 1)}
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
                onClick={() => setPage(page + 1)}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          );
        })()}
      </CardContent>
    </Card>

    {/* Bulk Wish Confirmation Dialog - Custom Implementation */}
    {bulkWishDialogOpen && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-lg max-w-md w-full max-h-[85vh] overflow-hidden flex flex-col">
        <div className="flex items-start justify-between gap-2 p-4 sm:p-6 border-b">
          <div>
            <h3 className="text-lg font-semibold">Send Birthday Wishes to All</h3>
            <p className="text-sm text-muted-foreground mt-1">
              This will send birthday wishes to {bulkWishNames.length} people
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setBulkWishDialogOpen(false)} disabled={sendingWishes}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto max-h-[40vh]">
          <p className="font-medium mb-2">Message:</p>
          <Select value={bulkTemplate} onValueChange={setBulkTemplate}>
            <SelectTrigger className="mb-2"><SelectValue /></SelectTrigger>
            <SelectContent>
              {WISH_TEMPLATES.map(t => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground mb-4">
            {(WISH_TEMPLATES.find(t => t.id === bulkTemplate) || WISH_TEMPLATES[0]).message}
          </p>
          <p className="font-medium mb-3">Recipients:</p>
          <div className="space-y-2">
            {bulkWishNames.map((name, index) => (<div key={index} className="flex items-center gap-3 p-2 bg-muted/50 rounded">
              <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs">
                {index + 1}
              </div>
              <span className="text-sm">{name}</span>
            </div>))}
          </div>
        </div>

        <div className="p-4 sm:p-6 border-t flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:gap-3">
          <Button variant="outline" onClick={() => setBulkWishDialogOpen(false)} disabled={sendingWishes}>
            Cancel
          </Button>
          <Button onClick={handleBulkSendWishes} disabled={sendingWishes}>
            {sendingWishes ? (<>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Sending...
            </>) : ("Send All Wishes")}
          </Button>
        </div>
      </div>
    </div>)}

    {/* Send Wishes Dialog */}
    <Dialog open={wishesDialogOpen} onOpenChange={setWishesDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            🎂 Send Birthday Wishes
          </DialogTitle>
          <DialogDescription>
            Send a birthday message to {selectedCustomer?.name}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="p-4 bg-muted rounded-lg">
            <p className="text-sm font-medium">{selectedCustomer?.name}</p>
            <p className="text-xs text-muted-foreground">{selectedCustomer?.email}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {WISH_TEMPLATES.map(t => (
              <Button key={t.id} type="button" size="sm" variant={wishTemplate === t.id ? "default" : "outline"}
                onClick={() => { setWishTemplate(t.id); setWishTitle(t.title); setCustomMessage(t.message); }}>
                {t.label}
              </Button>
            ))}
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground"><span>Title</span><span>{wishTitle.length}/{WISH_TITLE_MAX}</span></div>
            <Input value={wishTitle} maxLength={WISH_TITLE_MAX} onChange={(e) => setWishTitle(e.target.value)} placeholder="Happy Birthday, {name}! 🎂" />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground"><span>Message</span><span>{customMessage.length}/{WISH_MESSAGE_MAX}</span></div>
            <Textarea value={customMessage} maxLength={WISH_MESSAGE_MAX} onChange={(e) => setCustomMessage(e.target.value)} rows={4} />
          </div>
          <div className="rounded-xl bg-gray-900 p-3">
            <div className="rounded-lg bg-white p-3 shadow">
              <div className="flex items-center gap-2 text-[11px] text-gray-500"><Bell className="h-3 w-3 text-amber-500" /> Sri Krishna Digital · now</div>
              <p className="mt-1 text-sm font-semibold text-gray-900 break-words">{fillName(wishTitle, selectedCustomer?.name) || "Happy Birthday!"}</p>
              <p className="text-xs text-gray-600 break-words whitespace-pre-line">{fillName(customMessage, selectedCustomer?.name) || "Wishing you a wonderful birthday!"}</p>
              {selectedCustomer?.couponCode && (
                <p className="mt-1 text-xs text-gray-600">+ their birthday coupon {selectedCustomer.couponCode}</p>
              )}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {"{name}"} is replaced with the first name. Goes to the app&apos;s notification list{selectedCustomer?.canPush ? " and as a phone alert" : " (no phone alert: the customer has not installed the latest app)"}.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setWishesDialogOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => selectedCustomer && handleSendWishes(selectedCustomer)} disabled={sendingWishes || !wishTitle.trim() || !customMessage.trim()}>
            {sendingWishes ? (<>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Sending...
            </>) : (<>
              <Mail className="h-4 w-4 mr-2" />
              Send Wishes
            </>)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Send Offer Dialog */}
    <Dialog open={offerDialogOpen} onOpenChange={setOfferDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            🎁 Send Birthday Offer
          </DialogTitle>
          <DialogDescription>
            Send a special birthday offer to {selectedCustomer?.name}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="p-4 bg-muted rounded-lg">
            <p className="text-sm font-medium">{selectedCustomer?.name}</p>
            <p className="text-xs text-muted-foreground">
              {selectedCustomer?.role} | Birthday: {selectedCustomer?.dob}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {OFFER_DISCOUNTS.map(d => (
              <Button key={d} type="button" variant={offerDiscount === d ? "default" : "outline"} className="h-auto py-4 flex flex-col" onClick={() => setOfferDiscount(d)}>
                <span className="text-lg">{d}%</span>
                <span className={`text-xs ${offerDiscount === d ? "text-primary-foreground/80" : "text-muted-foreground"}`}>Discount</span>
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Personal coupon (only this customer, one use): {offerDiscount}% off up to ₹1,000 on orders above ₹500, valid 7 days.
            It appears in their coupons and they get a notification{selectedCustomer?.canPush ? " + phone alert" : ""}.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOfferDialogOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => selectedCustomer && handleSendOffer(selectedCustomer)} disabled={sendingOffer}>
            {sendingOffer ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Gift className="h-4 w-4 mr-2" />}
            Send {offerDiscount}% Offer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>);
};
