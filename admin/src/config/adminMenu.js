import { LayoutDashboard, Settings, Package, ShoppingCart, Cake, BarChart3, Blocks, Tag, Image as ImageIcon, Video, Ticket, Gift, BellRing, PartyPopper, QrCode } from "lucide-react";

// Admin pages: one list for the sidebar and the header search (keywords only help the search find a page)
export const MAIN_MENU = [
  { id: "overview", title: "Dashboard", icon: LayoutDashboard, badge: null, path: "/overview", description: "Sales, orders and stock at a glance", keywords: ["home", "overview", "stats", "revenue", "sales"] },
  { id: "analytics", title: "Customer Analytics", icon: BarChart3, badge: null, path: "/analytics", description: "Customers, signups and exports", keywords: ["customers", "users", "reports", "export"] },
  { id: "products", title: "Products", icon: Package, badge: null, path: "/products", description: "Add, edit and manage products", keywords: ["items", "stock", "inventory", "catalog", "price"] },
  { id: "orders", title: "Orders", icon: ShoppingCart, badge: null, path: "/orders", description: "Order list, status and payments", keywords: ["sales", "invoice", "payment", "cod", "delivery", "shipping"] },
  { id: "user-coupons", title: "User Coupons", icon: Ticket, path: "/user-coupons", description: "Coupons given to customers", keywords: ["discount", "offer", "code"] },
  { id: "push-notifications", title: "Push Notifications", icon: BellRing, path: "/push-notifications", description: "Send notifications to the app", keywords: ["firebase", "fcm", "message", "alert", "campaign"] },
  { id: "birthdays", title: "Birthdays", icon: Cake, badge: null, path: "/birthdays", description: "Customer birthdays and wishes", keywords: ["wishes", "dob"] },
];

export const MANAGEMENT_MENU = [
  { id: "brands", title: "Brands", icon: Tag, path: "/brands", description: "Product brands and logos", keywords: ["logo", "company"] },
  { id: "categories", title: "Categories", icon: Blocks, path: "/categories", description: "Categories and subcategories", keywords: ["subcategory", "group"] },
  { id: "hero-slider", title: "Hero Slider", icon: ImageIcon, path: "/hero-slider", description: "Home page banners", keywords: ["banner", "slides", "home"] },
  { id: "festival-themes", title: "Festival Themes", icon: PartyPopper, path: "/festival-themes", description: "Pongal, Deepavali... themes in the mobile app", keywords: ["festival", "pongal", "deepavali", "diwali", "christmas", "theme", "lottie", "animation", "aadi", "sale"] },
  { id: "advertisements", title: "Advertisements", icon: Video, path: "/advertisements", description: "Ads, videos and popups", keywords: ["ads", "video", "popup", "promotion"] },
  { id: "gifts", title: "Gifts", icon: Gift, path: "/gifts", description: "Gift items by cadre", keywords: ["cadre", "reward"] },
  { id: "gift-cadres", title: "Gift Cadres & QR", icon: QrCode, path: "/gift-cadres", description: "Cadre amount ranges and store QR codes", keywords: ["cadre", "range", "amount", "qr", "download", "print"] },
  { id: "offline-claims", title: "Gift Claims", icon: Gift, path: "/offline-claims", description: "In-store QR gift claims", keywords: ["offline", "qr", "scan", "bill", "won"] },
  { id: "settings", title: "Settings", icon: Settings, path: "/settings", description: "Shop info, app version and settings", keywords: ["shop", "store", "config", "app version", "force update"] },
];
