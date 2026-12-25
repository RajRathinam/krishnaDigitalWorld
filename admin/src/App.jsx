import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/contexts/AuthContext";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import AdminGuard from "./components/auth/AdminGuard";
import Admin from "./pages/Admin";
import AdminLogin from "./pages/AdminLogin";
import NotFound from "./pages/NotFound";
// Import admin components (they're in /components not /components/admin)

import "./index.css";

// PERF-009: every admin screen is loaded the first time it is opened, not with the first page
const AdminOverview = lazy(() => import("@/components/AdminOverview").then((m) => ({ default: m.AdminOverview })));
const CustomerAnalytics = lazy(() => import("@/components/CustomerAnalytics").then((m) => ({ default: m.CustomerAnalytics })));
const CustomerDetails = lazy(() => import("@/components/CustomerDetails").then((m) => ({ default: m.CustomerDetails })));
const ProductManagement = lazy(() => import("@/components/ProductManagement").then((m) => ({ default: m.ProductManagement })));
const OrderManagement = lazy(() => import("@/components/OrderManagement").then((m) => ({ default: m.OrderManagement })));
const OrderDetails = lazy(() => import("@/components/OrderDetails").then((m) => ({ default: m.OrderDetails })));
const BirthdayManagement = lazy(() => import("@/components/BirthdayManagement").then((m) => ({ default: m.BirthdayManagement })));
const AdminSettings = lazy(() => import("@/components/AdminSettings").then((m) => ({ default: m.AdminSettings })));
const HeroSliderManagement = lazy(() => import("@/components/HeroSliderManagement").then((m) => ({ default: m.HeroSliderManagement })));
const UserCouponManagement = lazy(() => import("@/components/UserCouponManagement").then((m) => ({ default: m.UserCouponManagement })));
const AddBrand = lazy(() => import("@/components/AddBrand"));
const AddCategory = lazy(() => import("@/components/AddCategory"));
const AddAdvertisement = lazy(() => import("@/components/AddAdvertisement"));
const GiftManagement = lazy(() => import("@/components/GiftManagement"));
const GiftCadres = lazy(() => import("@/components/GiftCadres"));
const OfflineGiftClaims = lazy(() => import("@/components/OfflineGiftClaims"));
const PushNotifications = lazy(() => import("@/components/PushNotifications"));
const FestivalThemes = lazy(() => import("@/components/FestivalThemes"));

const queryClient = new QueryClient();

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <AuthProvider>
            <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "40vh" }}><div className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent opacity-60" role="status" aria-label="Loading" /></div>}>
            <Routes>
              <Route path="/login" element={<AdminLogin />} />

              <Route path="/" element={<AdminGuard />}>
                <Route element={<Admin />}>
                  <Route index element={<Navigate to="overview" replace />} />
                  <Route path="overview" element={<AdminOverview />} />
                  <Route path="analytics" element={<CustomerAnalytics />} />
                  <Route path="analytics/customers/:id" element={<CustomerDetails />} />
                  <Route path="products" element={<ProductManagement />} />
                  <Route path="orders" element={<OrderManagement />} />
                  <Route path="orders/:id" element={<OrderDetails />} />
                  <Route path="birthdays" element={<BirthdayManagement />} />
                  <Route path="user-coupons" element={<UserCouponManagement />} />
                  <Route path="settings" element={<AdminSettings />} />
                  <Route path="hero-slider" element={<HeroSliderManagement />} />
                  <Route path="brands" element={<AddBrand />} />
                  <Route path="categories" element={<AddCategory />} />
                  <Route path="advertisements" element={<AddAdvertisement />} /> {/* New Advertisement route */}
                  <Route path="gifts" element={<GiftManagement />} />
                  <Route path="gift-cadres" element={<GiftCadres />} />
                  <Route path="offline-claims" element={<OfflineGiftClaims />} />
                  <Route path="push-notifications" element={<PushNotifications />} />
                  <Route path="festival-themes" element={<FestivalThemes />} />
                </Route>
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
            </Suspense>
          </AuthProvider>
        </BrowserRouter>
        <Toaster />
        <Sonner />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;