import { useEffect, useState, lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import { AuthProvider } from "@/contexts/AuthContext";
import CustomerGuard from "@/components/auth/CustomerGuard";
import { MobileBottomNav } from "./components/layout/MobileBottomNav";
import { ScrollToTop } from "./components/ScrollToTop";
import { SignupDialog } from "@/components/home/SignupDialog";
import { CartProvider } from '@/contexts/CartContext';
import { ShopInfoProvider } from '@/contexts/ShopInfoContext';
import { FestivalThemeProvider } from '@/contexts/FestivalThemeContext';
import FestivalIntroPopup from '@/components/festival/FestivalIntroPopup';

// Import account layout and tab components
// Import new policy pages

// Import SplashScreen
import SplashScreen from "@/components/SplashScreen";

// Import Coupon Notification
import CouponNotificationPopup from "@/components/coupon/CouponNotificationPopup";

// PERF-009: every page / account tab is loaded the first time it is visited, not with the first page
const ProductListing = lazy(() => import("./pages/ProductListing"));
const ProductDetail = lazy(() => import("./pages/ProductDetail"));
const Cart = lazy(() => import("./pages/Cart"));
const Checkout = lazy(() => import("./pages/Checkout"));
const PaymentReturn = lazy(() => import("./pages/PaymentReturn"));
const Account = lazy(() => import("./pages/Account"));
const Help = lazy(() => import("./pages/Help"));
const TodaysDeals = lazy(() => import("./pages/TodaysDeals"));
const NewArrivals = lazy(() => import("./pages/NewArrivals"));
const AboutUs = lazy(() => import("./pages/AboutUs"));
const BestSellersPage = lazy(() => import("./pages/BestSellers"));
const AccountLayout = lazy(() => import("@/components/account/AccountLayout").then((m) => ({ default: m.AccountLayout })));
const AccountProfile = lazy(() => import("@/components/account/AccountProfile"));
const AccountOrders = lazy(() => import("@/components/account/AccountOrders"));
const AccountCoupons = lazy(() => import("@/components/account/AccountCoupons").then((m) => ({ default: m.AccountCoupons })));
const AccountWishlist = lazy(() => import("@/components/account/AccountWishlist"));
const AccountClaimedGifts = lazy(() => import("@/components/account/AccountClaimedGifts"));
const AccountNotifications = lazy(() => import("@/components/account/AccountNotifications"));
const AccountAddresses = lazy(() => import("@/components/account/AccountAddresses"));
const OrderDetail = lazy(() => import("./components/account/OrderDetail"));
const Careers = lazy(() => import("@/components/contentPages/Careers"));
const OurPromise = lazy(() => import("@/components/contentPages/OurPromise"));
const PrivacyPolicy = lazy(() => import("@/components/contentPages/PrivacyPolicy"));
const Contact = lazy(() => import("@/components/contentPages/Contact"));
const TermsConditions = lazy(() => import("@/components/contentPages/TermsConditions"));
const ShippingPolicy = lazy(() => import("@/components/contentPages/ShippingPolicy"));
const RefundPolicy = lazy(() => import("@/components/contentPages/RefundPolicy"));
const ReturnPolicy = lazy(() => import("@/components/contentPages/ReturnPolicy"));
const HelpSupport = lazy(() => import("@/components/contentPages/HelpSupport"));
const WarrantyInfo = lazy(() => import("@/components/contentPages/WarrantyInfo"));
const InstallationSupport = lazy(() => import("@/components/contentPages/InstallationSupport"));

const queryClient = new QueryClient();

const App = () => {
  const [showSignup, setShowSignup] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    const onOpen = () => setShowSignup(true);
    window.addEventListener('openSignup', onOpen);

    // Check auth status immediately (don't wait for splash)
    const checkAuthStatus = () => {
      const token = localStorage.getItem('authToken');
      const user = localStorage.getItem('user');
      const forceSignup = localStorage.getItem('forceSignup');

      // If forceSignup flag is set, show signup and clear the flag
      if (forceSignup === 'true') {
        localStorage.removeItem('forceSignup');
        setTimeout(() => {
          setShowSignup(true);
        }, 500);
      }
      // If user is already authenticated, don't show signup dialog
      else if (token && user) {
        setShowSignup(false);
      } else {
        // Only show signup if user hasn't signed up before
        const hasSignedUp = localStorage.getItem('hasSignedUp');
        if (!hasSignedUp) {
          // Show signup dialog after a delay
          setTimeout(() => {
            setShowSignup(true);
          }, 3000); // 3 second delay after splash screen
        }
      }

      setIsCheckingAuth(false);
    };

    // Start auth check immediately
    checkAuthStatus();

    return () => window.removeEventListener('openSignup', onOpen);
  }, []);

  const handleSplashFinish = () => {
    setShowSplash(false);
  };

  const handleSignupOpenChange = (open) => {
    setShowSignup(open);
    if (!open) {
      localStorage.setItem('hasSignedUp', 'true');
    }
  };

  // Show splash screen OR main app (not both at the same time)
  if (showSplash) {
    return (
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <SplashScreen onFinish={handleSplashFinish} />
          <Toaster />
          <Sonner />
        </TooltipProvider>
      </QueryClientProvider>
    );
  }

  // Main app (splash screen has finished)
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ScrollToTop />
          <ShopInfoProvider>
            <FestivalThemeProvider>
            <CartProvider>
              <AuthProvider>
                <Suspense fallback={<div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "40vh" }}><div className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent opacity-60" role="status" aria-label="Loading" /></div>}>
                <Routes>
                  <Route element={<CustomerGuard />}>
                    <Route path="/" element={<Index />} />
                    <Route path="/products" element={<ProductListing />} />
                    <Route path="/category/:category" element={<ProductListing />} />
                    <Route path="/product/:slug" element={<ProductDetail />} />
                    <Route path="/cart" element={<Cart />} />
                    <Route path="/checkout" element={<Checkout />} />
                    <Route path="/payment/return" element={<PaymentReturn />} />

                    {/* Account Routes */}
                    <Route path="/account" element={<AccountLayout />}>
                      <Route index element={<AccountProfile />} />
                      <Route path="profile" element={<AccountProfile />} />
                      <Route path="orders" element={<AccountOrders />} />
                      <Route path="/account/orders/:id" element={<OrderDetail />} />
                      <Route path="coupons" element={<AccountCoupons />} />
                      <Route path="wishlist" element={<AccountWishlist />} />
                      <Route path="claimed-gifts" element={<AccountClaimedGifts />} />
                      <Route path="notifications" element={<AccountNotifications />} />
                      <Route path="addresses" element={<AccountAddresses />} />
                    </Route>

                    <Route path="/help" element={<Help />} />
                    <Route path="/deals" element={<TodaysDeals />} />
                    <Route path="/new-arrivals" element={<NewArrivals />} />
                    <Route path="/best-sellers" element={<BestSellersPage />} />
                    <Route path="/about-us" element={<AboutUs />} />

                    <Route path="/careers" element={<Careers />} />
                    <Route path="/our-promise" element={<OurPromise />} />
                    <Route path="/contact" element={<Contact />} />
                    <Route path="/privacy-policy" element={<PrivacyPolicy />} />
                    <Route path="/terms-conditions" element={<TermsConditions />} />
                    <Route path="/shipping-policy" element={<ShippingPolicy />} />
                    <Route path="/refund-policy" element={<RefundPolicy />} />
                    <Route path="/return-policy" element={<ReturnPolicy />} />
                    <Route path="/help-support" element={<HelpSupport />} />
                    <Route path="/warranty-info" element={<WarrantyInfo />} />
                    <Route path="/installation-support" element={<InstallationSupport />} />
                  </Route>

                  <Route path="*" element={<NotFound />} />
                </Routes>
                </Suspense>
                <MobileBottomNav />

                {/* Coupon Notification Popup */}
                <CouponNotificationPopup />

                {/* Festival welcome pop-up (admin > Festival Themes) */}
                <FestivalIntroPopup />

                {/* Only show signup dialog if user is not authenticated */}
                <SignupDialog open={showSignup} onOpenChange={handleSignupOpenChange} />
              </AuthProvider>
            </CartProvider>
            </FestivalThemeProvider>
          </ShopInfoProvider>
        </BrowserRouter>
        <Toaster />
        <Sonner />
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;