# Project Memory – Sri Krishna Digital World (KrishnaDigitalWorld)

An electronics / home-appliance eCommerce platform (Infygrid Solutions). Three clients share one Node.js backend.

## Monorepo layout
| Folder | What | Stack |
|---|---|---|
| `backend/` | REST API (`krishna_stores_backend`) | Node (ESM), Express 5, Sequelize 6 + MySQL (mysql2), JWT, Multer + Sharp, Helmet, rate-limit, Cloudinary config, expo-server-sdk (push), pg-sdk-node (PhonePe) |
| `frontend/` | Customer website | Vite + React (JS), Tailwind, shadcn/ui, react-router, Axios |
| `admin/` | Admin / sub-admin panel | Vite + React (JS), Tailwind, shadcn/ui |
| `mobile-app/` | Customer mobile app "Sri Krishna Digital" (v2.0.2, Android versionCode 6, pkg `com.srikrishnadigital.app`) | Expo 54, Expo Router, React Native 0.81, NativeWind, React Query |
| `docs/` | All root-level documentation/reports (this folder) | – |

## Brand
Primary dark gray `#212529`, accent golden yellow `#FFC107`, bg `#F8F9FA`; fonts Inter / Outfit.

## Backend
- Entry: `backend/server.js`, default port 5000. Static `/uploads`. JSON body limit 100mb.
- CORS allow-list from env: `FRONTEND_URL`, `ADMIN_URL`, `FRONTEND_URL_1`, `ADMIN_URL_1`. Rate limiter only meant for production (currently commented out).
- Route mounts: `/api/auth`, `/users`, `/admin`, `/products`, `/cart`, `/orders`, `/admin/orders`, `/reviews`, `/coupons`, `/categories`, `/advertisements`, `/brands`, `/models`, `/birthdays`, `/gifts`, `/notifications`, `/admin/settings`, `/hero-slider`, `/payments` (PhonePe PG v2), `/api/shop-info` (public), `/api/health`, `/api/cors-test`.
- Models: User, Otp, Category (self-parent for subcategories), Brand, Model, Product, Cart, Order, Review, Coupon, UserCoupon, Gift, OfflineGiftClaim, Notification, Advertisement, HeroSlider, ShopInfo. Associations in `models/index.js`.
- Auth: OTP (phone) login → JWT (Bearer header or cookie). Roles: customer, subadmin, admin. Middleware: auth, admin, customer, ownerOrAdmin, validation, upload/categoryUpload, rateLimiter.
- Order: payment methods cod/card/upi/emi (EMI tenure 3/6/9/12), paymentStatus pending/paid/failed/refunded, orderStatus pending/processing/shipped/delivered/cancelled; auto orderNumber `ORD…`, trackingId `TRK…` on ship; supports coupon + gift.
- Product: per-color stock and `colorsAndImages` JSON; images converted to webp by `utils/imageProcessor.js` (Sharp).
- Services: authService, otpService, smsService, emailService, notificationService (Expo push), phonePeService.
- Utils: birthdayWish (auto birthday wishes + coupons), giftHelper, jwt, slugGenerator, validators, helpers.
- Features beyond basics: birthday rewards, gifts & offline gift claims (QR scan in mobile app), coupons per user, push notifications, force-update (app version migration), delivery person / cadre migrations.
- npm scripts: `dev` (nodemon), `seed:test-user`. No test framework.

## Frontend (customer web)
Pages: Index, ProductListing, ProductDetail, Cart, Checkout, Account (+ components/account/*: orders, addresses, coupons, wishlist, notifications, claimed gifts, profile), BestSellers, NewArrivals, TodaysDeals, PaymentReturn, AboutUs, Help, content pages (policies, warranty, careers…). Contexts: Auth, Cart, ShopInfo. API layer: `src/services/api.js`.

## Admin panel
Components: AdminOverview (stats), ProductManagement, OrderManagement/OrderDetails, AddCategory/AddBrand, CustomerAnalytics/CustomerDetails, BirthdayManagement, GiftManagement, OfflineGiftClaims, UserCouponManagement, HeroSliderManagement, AddAdvertisement, AdminSettings (shop info, sub-admins). Guard: AdminGuard (admin/subadmin). API: `src/services/api.js` → `adminApi`.

## Mobile app
Expo Router screens: tabs (index, shop, search, cart, checkout, account), product/[id], category/products, best-sellers, deals, new-arrivals, account/* (orders, addresses, coupons, wishlist, notifications, claimed-gifts, profile), offline-scan, payment-return. Contexts: Auth, Cart, Network, ShopInfo, Wishlist. PhonePe payment button + ForceUpdateModal + push notifications.

## Known issues (from existing reports in this folder)
- 0% test coverage; many `console.log`s (some leak API data); no structured logger.
- Backend root cluttered with one-off scripts/logs (`debug_*`, `check_*`, `test_*`, `broadcast_*`, `*_log.txt`, `keys.txt` ⚠ possible secrets) – should move to `backend/scripts/` or be deleted/gitignored.
- `server.js` has leftover debug banners / `console.log` noise.
- `frontend` and `admin` duplicate `components/ui`, `services/api.js` helpers, AuthContext, guards.
- `mobile-app/.env` is tracked in git; `backend/uploads/*` images were deleted from the working tree (uncommitted `D` entries).
- `frontend/vite.config.js.timestamp-*.mjs` is a stray build artifact.

## Files in this docs folder
- `README.md` (empty), `backendDocument`, `frontendDocument`, `adminDocument` – per-app docs
- `apiMappingReport` – UI → API → controller → model map
- `testingDebugReport`, `unusedCodeReport` – audit reports
- `mobileAppPrompt` – Lovable prompt for the mobile UI
- `summa.txt` (scratch code snippets, Order model copy), `temp.json` (empty)
- `PROJECT_MEMORY.md` – this file
