"use client";
import { Users, UserCheck, UserX, Search, Filter, Download, Mail, MoreVertical, Eye, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableSkeleton } from "@/components/skeletons/TableSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useState, useEffect } from "react";
import api from "@/lib/api";
import { ADMIN_PAGE_SIZE } from "@/lib/pagination";
import { toast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import { getImageUrl } from "@/lib/utils";
import { csvCell } from "@/lib/csv";

// Page size options
const PAGE_SIZE_OPTIONS = [15, 30, 45, 100];

export const CustomerAnalytics = () => {
  const [searchTerm, setSearchTerm] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [analyticsData, setAnalyticsData] = useState({
    totalCustomers: 0,
    orderedCustomers: 0,
    signupOnlyCustomers: 0,
    customers: [],
  });

  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  const navigate = useNavigate();

  useEffect(() => {
    fetchCustomerData();
  }, [currentPage, pageSize, searchTerm, filterStatus]);

  const fetchCustomerData = async () => {
    try {
      setLoading(true);
      const limitParam = pageSize === "all" ? ADMIN_PAGE_SIZE : pageSize; // PERF-001: server max per request
      // Use the customer analytics API endpoint with pagination params
      const response = await api.get(`/admin/users/analytics/customers?page=${currentPage}&limit=${limitParam}&search=${encodeURIComponent(searchTerm)}&status=${filterStatus}`);

      if (response.data.success && response.data.data) {
        const apiData = response.data.data;

        // Transform the data to match our interface
        const transformedData = {
          totalCustomers: apiData.totalCustomers || 0,
          orderedCustomers: apiData.orderedCustomers || 0,
          signupOnlyCustomers: apiData.signupOnlyCustomers || 0,
          customers: (apiData.customers || []).map((customer) => ({
            id: customer.id?.toString() || "",
            customerCode: customer.customerCode || `CUST-${customer.id}`,
            name: customer.name || "Unknown",
            email: customer.email || "No email",
            phone: customer.phone || "No phone",
            dateOfBirth: customer.dateOfBirth,
            orders: customer.orders || 0,
            totalSpent: customer.totalSpent || "0.00",
            status: customer.status || "signup-only",
            joinDate: customer.joinDate ||
              new Date(customer.createdAt || customer.created_at || Date.now())
                .toISOString()
                .split("T")[0],
            isVerified: customer.isVerified || false,
            isActive: customer.isActive !== undefined ? customer.isActive : true,
            profileImage: customer.profileImage || null,
          })),
        };

        setAnalyticsData(transformedData);
        if (apiData.pagination) {
          setPagination(apiData.pagination);
        } else {
          setPagination({ total: transformedData.customers.length, totalPages: 1 });
        }
      } else {
        toast({
          title: "Error",
          description: response.data.message || "Failed to load customer data",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Error fetching customer data:", error);
      toast({
        title: "Error",
        description: error.message || "Failed to load customer data",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handlePageSizeChange = (newSize) => {
    setPageSize(newSize === "all" ? "all" : parseInt(newSize));
    setCurrentPage(1); // Reset to first page
  };

  const handleExportCustomers = async () => {
    try {
      setExporting(true);

      if (filteredCustomers.length === 0) {
        toast({
          title: "Export Failed",
          description: "No customers to export",
          variant: "destructive",
        });
        return;
      }

      // Define CSV headers
      const headers = [
        "Customer Code",
        "Name",
        "Email",
        "Phone",
        "Date of Birth",
        "Orders",
        "Total Spent",
        "Status",
        "Joined Date",
        "Verified",
        "Active"
      ].join(",");

      // Map customers to CSV rows
      const rows = filteredCustomers.map(customer => {
        const safeName = customer.name || "Unknown";
        const safeEmail = customer.email || "";
        const date = customer.joinDate ? new Date(customer.joinDate).toLocaleDateString() : "N/A";
        const dob = customer.dateOfBirth ? new Date(customer.dateOfBirth).toLocaleDateString() : "N/A";

        return [
          customer.customerCode,
          safeName,
          safeEmail,
          customer.phone || "N/A",
          dob,
          customer.orders,
          customer.totalSpent,
          customer.status === "ordered" ? "Ordered" : "Signup Only",
          date,
          customer.isVerified ? "Yes" : "No",
          customer.isActive ? "Yes" : "No"
        ].map(csvCell).join(","); // SEC-024: every cell quoted/neutralised the same way
      });

      const csvString = [headers, ...rows].join("\n");
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `customers_export_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast({
        title: "Success",
        description: `Exported ${filteredCustomers.length} customers successfully`,
      });
    } catch (error) {
      console.error("Export error:", error);
      toast({
        title: "Error",
        description: "Failed to export customers",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  const handleViewCustomer = (customerId) => {
    navigate(`/analytics/customers/${customerId}`);
  };

  // Filter is now handled by the backend
  const filteredCustomers = analyticsData.customers;

  // Pagination is also handled by the backend
  const totalPages = pagination.totalPages || 1;
  const paginatedCustomers = filteredCustomers;

  const handlePageChange = (page) => {
    setCurrentPage(page);
    // Scroll to top of table
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const customerStats = [
    {
      title: "Total Customers",
      value: analyticsData.totalCustomers.toLocaleString(),
      icon: Users,
      color: "bg-blue-100 text-blue-600",
    },
    {
      title: "Ordered Customers",
      value: analyticsData.orderedCustomers.toLocaleString(),
      icon: UserCheck,
      color: "bg-green-100 text-green-600",
    },
    {
      title: "Signup Only",
      value: analyticsData.signupOnlyCustomers.toLocaleString(),
      icon: UserX,
      color: "bg-orange-100 text-orange-600",
    },
  ];

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const formatDateDisplay = (dateString) => {
    if (!dateString || dateString === "Not set") return "Not set";
    try {
      return new Date(dateString).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      });
    } catch {
      return "Not set";
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-in fade-in duration-500">
        {/* Skeleton Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-6">
                <div className="flex items-center gap-4">
                  <Skeleton className="w-12 h-12 rounded-lg" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-8 w-16" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Skeleton Table */}
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <Skeleton className="h-8 w-48" />
              <div className="flex gap-2">
                <Skeleton className="h-10 w-[200px]" />
                <Skeleton className="h-10 w-[150px]" />
                <Skeleton className="h-10 w-10" />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <TableSkeleton rowCount={10} columnCount={9} showHeader={true} />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {customerStats.map((stat) => (
          <Card key={stat.title}>
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${stat.color}`}>
                  <stat.icon className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">{stat.title}</p>
                  <p className="text-xl sm:text-2xl font-bold break-words">{stat.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters & Actions */}
      <Card>
        <CardHeader>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <CardTitle className="text-lg sm:text-2xl">
              Customer List ({filteredCustomers.length} of {analyticsData.totalCustomers} total)
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <div className="flex w-full sm:w-auto sm:flex-1 sm:min-w-[300px] gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by name, email, phone, code..."
                    className="pl-9 h-10"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setSearchTerm(searchInput);
                        setCurrentPage(1);
                      }
                    }}
                  />
                </div>
                <Button onClick={() => { setSearchTerm(searchInput); setCurrentPage(1); }} className="px-3">
                  Search
                </Button>
              </div>

              <Select value={filterStatus} onValueChange={(value) => {
                setFilterStatus(value);
                setCurrentPage(1); // Reset to first page on filter change
              }}>
                <SelectTrigger className="flex-1 sm:flex-none sm:w-[150px]">
                  <Filter className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="Filter" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Customers</SelectItem>
                  <SelectItem value="ordered">Ordered</SelectItem>
                  <SelectItem value="signup-only">Signup Only</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={pageSize.toString()}
                onValueChange={handlePageSizeChange}
              >
                <SelectTrigger className="w-[80px] sm:w-[100px]">
                  <SelectValue placeholder="15" />
                </SelectTrigger>
                <SelectContent>
                  {[15, 30, 45, 100, "all"].map((size) => (
                    <SelectItem key={size} value={size.toString()}>
                      {size === "all" ? "All" : size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button variant="outline" size="icon" onClick={handleExportCustomers} disabled={exporting || filteredCustomers.length === 0}>
                {exporting ? (<Loader2 className="h-4 w-4 animate-spin" />) : (<Download className="h-4 w-4" />)}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {filteredCustomers.length === 0 ? (
            <div className="text-center py-12">
              <Users className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium">No customers found</h3>
              <p className="text-sm text-muted-foreground mt-2">
                {searchTerm || filterStatus !== "all"
                  ? "Try adjusting your search or filter criteria"
                  : "No customers have been added yet"}
              </p>
              {(searchTerm || filterStatus !== "all") && (
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => {
                    setSearchTerm("");
                    setFilterStatus("all");
                    setCurrentPage(1);
                  }}
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Table with Horizontal Scroll */}
              <div className="overflow-x-auto w-full">
                <Table className="min-w-[900px]">
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      <TableHead className="w-[200px] text-xs font-semibold">Customer</TableHead>
                      <TableHead className="w-[180px] text-xs font-semibold">Contact</TableHead>
                      <TableHead className="w-[90px] text-xs font-semibold">DOB</TableHead>
                      <TableHead className="w-[70px] text-xs font-semibold">Orders</TableHead>
                      <TableHead className="w-[110px] text-xs font-semibold">Total Spent</TableHead>
                      <TableHead className="w-[110px] text-xs font-semibold">Status</TableHead>
                      <TableHead className="w-[110px] text-xs font-semibold">Joined</TableHead>
                      <TableHead className="w-[100px] text-xs font-semibold">Verified</TableHead>
                      <TableHead className="w-[100px] text-xs font-semibold text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedCustomers.map((customer) => (
                      <TableRow key={customer.id} className="hover:bg-muted/50 text-sm">

                        {/* Customer name + code + Avatar */}
                        <TableCell className="align-middle py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full overflow-hidden bg-muted flex items-center justify-center flex-shrink-0">
                              {customer.profileImage ? (
                                <img 
                                  src={getImageUrl(customer.profileImage)} 
                                  alt={customer.name} 
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Users className="h-4 w-4 text-muted-foreground" />
                              )}
                            </div>
                            <div>
                              <p className="font-medium truncate max-w-[120px]" title={customer.name}>{customer.name}</p>
                              <p className="text-[11px] text-muted-foreground font-mono mt-0.5">{customer.customerCode}</p>
                            </div>
                          </div>
                        </TableCell>

                        {/* Email + Phone */}
                        <TableCell className="align-middle py-3">
                          <p className="text-sm truncate max-w-[150px]" title={customer.email}>{customer.email}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5">{customer.phone}</p>
                        </TableCell>

                        {/* DOB */}
                        <TableCell className="align-middle py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateDisplay(customer.dateOfBirth)}
                        </TableCell>

                        {/* Orders */}
                        <TableCell className="align-middle py-3 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${customer.orders > 0
                              ? 'bg-primary/10 text-primary'
                              : 'bg-muted text-muted-foreground'
                            }`}>
                            {customer.orders}
                          </span>
                        </TableCell>

                        {/* Total Spent */}
                        <TableCell className="align-middle py-3 font-semibold">
                          {formatCurrency(parseFloat(customer.totalSpent))}
                        </TableCell>

                        {/* Status */}
                        <TableCell className="align-middle py-3">
                          <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${customer.status === 'ordered'
                              ? 'bg-green-100 text-green-700'
                              : 'bg-orange-100 text-orange-700'
                            }`}>
                            {customer.status === 'ordered' ? 'Ordered' : 'Signup Only'}
                          </span>
                        </TableCell>

                        {/* Joined */}
                        <TableCell className="align-middle py-3 text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateDisplay(customer.joinDate)}
                        </TableCell>

                        {/* Verified */}
                        <TableCell className="align-middle py-3">
                          <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${customer.isVerified
                              ? 'bg-green-100 text-green-700'
                              : 'bg-gray-100 text-gray-500'
                            }`}>
                            {customer.isVerified ? 'Verified' : 'Not Verified'}
                          </span>
                        </TableCell>

                        {/* Actions */}
                        <TableCell className="align-middle py-3 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50 transition-colors"
                            onClick={() => handleViewCustomer(customer.id)}
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {totalPages > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-6">
                  <div className="text-sm text-muted-foreground text-center sm:text-left">
                    Showing {pageSize === "all" ? 1 : Math.min((currentPage - 1) * pageSize + 1, pagination.total || 0)} to{" "}
                    {pageSize === "all" ? (pagination.total || filteredCustomers.length) : Math.min(currentPage * pageSize, pagination.total || filteredCustomers.length)} of{" "}
                    {pagination.total || filteredCustomers.length} customers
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
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};