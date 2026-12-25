import './utils/loggerBoot.js'; // TECH-005: must be the first import - routes every console.* call through the structured logger
import express from 'express';
console.log('!!! SERVER STARTING FROM:', import.meta.url);
// process.exit(1); 
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression'; // PERF-010
import { requestLogger } from './middleware/requestLogger.js'; // TECH-005
import { reportError, installProcessHandlers } from './utils/errorReporter.js'; // TECH-005
import auditRoutes from './routes/auditRoutes.js'; // TECH-005
import { ensureDefaultAdmin } from './services/defaultAdmin.js'; // TECH-007
import { purgeExpiredRevocations } from './utils/tokenRevocation.js'; // SEC-011
import { runExclusive } from './utils/dbLock.js'; // PERF-011
import { isServableUpload } from './utils/imageGuard.js'; // SEC-016
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { sequelize } from './models/index.js';
import {
  authRoutes,
  userRoutes,
  adminRoutes,
  productRoutes,
  cartRoutes,
  orderRoutes,
  adminOrderRoutes,
  reviewRoutes,
  couponRoutes,
  categoryRoutes,
  brandRoutes,
  modelRoutes,
  publicShopRouter,
  adminSettingsRouter,
  heroSliderRoutes,
  paymentRoutes,
  giftRoutes
} from './routes/index.js';
import advertisementRoutes from './routes/advertisementRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { checkBirthdaysAndSendWishes } from './utils/birthdayWish.js';
import { startOrderExpiryJob } from './services/orderExpiryJob.js';
import birthdayRoutes from './routes/birthdayRoutes.js';
import { publicFestivalRouter, adminFestivalRouter } from './routes/festivalThemeRoutes.js'; // festival themes of the mobile app

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config();

// TECH-003: the duplicate "SERVER STARTING" banners were removed (the first line of this file already prints the path)

const app = express();
const PORT = process.env.PORT || 5000;
app.use(requestLogger); // TECH-005: request id on every log line + one access-log line per request (secrets in the URL redacted)
installProcessHandlers(); // TECH-005: unhandled rejections / uncaught exceptions are logged (and sent to Sentry when configured)

// Debug: Log environment variables
console.log('🔧 Environment Configuration:');
console.log(`   PORT: ${PORT}`);
console.log(`   NODE_ENV: ${process.env.NODE_ENV}`);
console.log(`   FRONTEND_URL: ${process.env.FRONTEND_URL}`);
console.log(`   ADMIN_URL: ${process.env.ADMIN_URL}`);

// CORS configuration - Allow ONLY your two domains
const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.ADMIN_URL,
  process.env.FRONTEND_URL_1,
  process.env.ADMIN_URL_1,
].filter(Boolean);

console.log('🌐 Allowed CORS Origins:', allowedOrigins);

// Simple CORS configuration
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (server-to-server, curl, etc.)
    if (!origin) {
      return callback(null, true);
    }

    // Check if origin is in allowed list
    if (allowedOrigins.includes(origin)) {
      console.log(`✅ CORS allowed for origin: ${origin}`);
      callback(null, true);
    } else {
      console.log(`❌ CORS blocked for origin: ${origin}`);
      callback(new Error(`Not allowed by CORS. Origin: ${origin}`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  optionsSuccessStatus: 204
};

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// PERF-010: gzip/deflate for JSON, HTML, CSS and JS responses (images and other already-compressed files are skipped by the
// package's mime-type filter; small responses under 1 kB are not compressed). Skipped when a proxy such as nginx already does it
// (set DISABLE_APP_COMPRESSION=true).
if (process.env.DISABLE_APP_COMPRESSION !== 'true') {
  app.use(compression());
}

// Apply CORS middleware
app.use(cors(corsOptions));

// Manual CORS headers and OPTIONS handling - NO app.options() call
app.use((req, res, next) => {
  const origin = req.headers.origin;

  // Set CORS headers
  if (origin && allowedOrigins.includes(origin)) {
    res.header('Access-Control-Allow-Origin', origin);
  }

  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');

  // Handle preflight OPTIONS requests
  if (req.method === 'OPTIONS') {
    console.log(`🔄 OPTIONS preflight request from: ${origin}`);
    return res.status(204).end();
  }

  next(); // SEC-010: one request log line (below) with a redacted URL
});

app.use(cookieParser());

// Body parsing middleware
// SEC-016: JSON / form bodies are small (files travel as multipart, which has its own limits); was 100 MB
const BODY_LIMIT = process.env.JSON_BODY_LIMIT || '5mb';
app.use(express.json({ limit: BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

// Serve static files from uploads directory
// SEC-016: uploaded files can never run as a page or script from the API's origin: no content sniffing, a locked-down CSP with
// sandbox, and anything that is not a known image/video type is only offered as a download.
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  setHeaders: (res, filePath) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    if (!isServableUpload(filePath)) res.setHeader('Content-Disposition', 'attachment');
  }
}));

console.log('✅ Serving static files from /uploads directory');

// Request logging: moved up (right after the app is created) - see middleware/requestLogger.js (TECH-005)

// SEC-004: use the real client IP behind a reverse proxy (nginx / load balancer) so per-IP limits work.
// Default trusts only local/private-network proxies (a client on the internet cannot spoof X-Forwarded-For).
// If the proxy is elsewhere, set TRUST_PROXY in .env (e.g. 1, or the proxy IP).
const trustProxy = process.env.TRUST_PROXY;
app.set('trust proxy',
  trustProxy === undefined || trustProxy === '' ? 'loopback, linklocal, uniquelocal'
    : /^\d+$/.test(trustProxy) ? parseInt(trustProxy, 10)
    : trustProxy === 'true' ? true : trustProxy === 'false' ? false : trustProxy);

// General API rate limit (SEC-004): on in production, or anywhere with RATE_LIMIT_ENABLED=true.
// Login/OTP, coupon and gift routes always have their own stricter limits.
if (process.env.NODE_ENV === 'production' || process.env.RATE_LIMIT_ENABLED === 'true') {
  app.use('/api', apiLimiter);
  console.log('✅ General API rate limiting enabled');
} else {
  console.log('⚠️  General API rate limiting off (development) — login/OTP/coupon/gift limits still apply');
}

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin/orders', adminOrderRoutes);
app.use('/api/admin/festival-themes', adminFestivalRouter);
app.use('/api/festival-theme', publicFestivalRouter);
app.use('/api/reviews', reviewRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/advertisements', advertisementRoutes);
app.use('/api/brands', brandRoutes);
app.use('/api/models', modelRoutes);
app.use('/api/birthdays', birthdayRoutes);
app.use('/api/gifts', giftRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin/settings', adminSettingsRouter);
app.use('/api/admin/audit-logs', auditRoutes); // TECH-005: admin-only audit trail
app.use('/api/hero-slider', heroSliderRoutes);
app.use('/api/payments', paymentRoutes); // PhonePe PG v2 — must be before /api catch-all
app.use('/api', publicShopRouter); // GET /api/shop-info only (no catch-all auth)

// Health check endpoint
// SEC-015: public - only liveness, no environment name and no list of allowed origins
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is running',
    timestamp: new Date().toISOString()
  });
});

// TECH-005: readiness for uptime monitors and load balancers - 200 only when the database answers (the health check above is just "the process is up")
app.get('/api/ready', async (req, res) => {
  try {
    await sequelize.query('SELECT 1');
    res.status(200).json({ success: true, ready: true });
  } catch (error) {
    reportError(error, { source: 'readiness' });
    res.status(503).json({ success: false, ready: false });
  }
});

// CORS test endpoint - SEC-015: development only (not served in production)
app.get('/api/cors-test', (req, res, next) => {
  if (process.env.NODE_ENV !== 'development') return next();
  res.status(200).json({
    success: true,
    message: 'CORS test successful',
    origin: req.headers.origin || 'Not provided',
    timestamp: new Date().toISOString(),
    allowed: allowedOrigins.includes(req.headers.origin || '')
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'E-commerce Backend API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      products: '/api/products',
      categories: '/api/categories',
      users: '/api/users',
      orders: '/api/orders'
    }
  });
});

// 404 handler
app.use((req, res) => {
  console.log(`❌ 404: ${req.method} ${req.originalUrl}`);
  res.status(404).json({
    success: false,
    message: 'API endpoint not found',
    requestedUrl: req.originalUrl,
    method: req.method
  });
});

// Global error handler
app.use((err, req, res, next) => {
  reportError(err, { method: req.method, path: String(req.originalUrl).split('?')[0], status: err.statusCode || 500 }); // TECH-005

  // Handle CORS errors specifically
  if (err.message && err.message.includes('CORS')) {
    // SEC-015: the list of allowed origins is not sent to the client
    return res.status(403).json({
      success: false,
      message: 'CORS error: this origin is not allowed',
      ...(process.env.NODE_ENV === 'development' ? { error: err.message, allowedOrigins, requestOrigin: req.headers.origin || 'Not provided' } : {})
    });
  }

  const statusCode = err.statusCode || 500;
  // SEC-015: server errors (5xx) never expose the internal message outside development
  const message = statusCode >= 500 && process.env.NODE_ENV !== 'development'
    ? 'Internal server error'
    : (err.message || 'Internal server error');

  res.status(statusCode).json({
    success: false,
    message,
    error: process.env.NODE_ENV === 'development' ? err.message : undefined,
    timestamp: new Date().toISOString()
  });
});

// Database synchronization and server startup
const startServer = async () => {
  try {
    // Test database connection
    console.log('🔌 Testing database connection...');
    await sequelize.authenticate();
    console.log('✅ Database connection established successfully.');

    // Sync database
    // TECH-007: DB_SYNC=false skips this step (for example once the schema is managed with migrations, DB-003).
    // With the default (on) sync only CREATES tables / indexes that are missing - it never alters or drops anything (alter: false).
    if (process.env.DB_SYNC !== 'false') {
      const syncOptions = { alter: false, force: false };
      console.log('🔄 Synchronizing database...');
      await sequelize.sync(syncOptions);
      console.log('✅ Database synchronized successfully.');
    } else {
      console.log('⏭️  DB_SYNC=false: database synchronisation skipped.');
    }

    // Create default admin user if not exists
    await createDefaultAdmin();

    // SEC-011: housekeeping for ended-session records (at start and every 6 hours)
    // PERF-011: jobs run on ONE process at a time (database named lock), so several instances do not repeat them
    const purgeOnce = () => runExclusive('job:purge-revocations', purgeExpiredRevocations).catch((e) => console.error('purge job:', e.message));
    purgeOnce();
    setInterval(purgeOnce, 6 * 60 * 60 * 1000).unref();

    // Start birthday wish scheduler
    startBirthdayScheduler();

    // LOG-006: cancel/settle online orders left unpaid (releases coupons)
    startOrderExpiryJob();

    // Start server
    httpServer = app.listen(PORT, () => {
      console.log('\n' + '='.repeat(60));
      console.log(`🚀 Server is running on port ${PORT}`);
      console.log(`📝 Environment: ${process.env.NODE_ENV}`);
      console.log(`🔗 Local URL: http://localhost:${PORT}`);
      console.log(`🔗 Health check: http://localhost:${PORT}/api/health`);
      console.log(`🌐 Allowed origins: ${allowedOrigins.join(', ')}`);
      console.log('='.repeat(60) + '\n');
    });
  } catch (error) {
    console.error('❌ Unable to start server:', error);
    process.exit(1);
  }
};

// Create the first admin only when DEFAULT_ADMIN_PHONE is set and no admin exists (TECH-007, see services/defaultAdmin.js)
const createDefaultAdmin = async () => {
  try {
    const User = (await import('./models/User.js')).default;
    await ensureDefaultAdmin({ User });
  } catch (error) {
    console.error('❌ Error creating admin user:', error);
  }
};

// Birthday wish scheduler
const startBirthdayScheduler = () => {
  const checkAndSendBirthdayWishes = async () => {
    try {
      console.log('🎂 Checking for birthdays...');
      const run = await runExclusive('job:birthday-wishes', checkBirthdaysAndSendWishes); // PERF-011: one instance only
      if (!run.ran) return console.log('🎂 Another server instance is sending the birthday wishes.');
      const result = run.value;
      if (result.count > 0) {
        console.log(`🎁 Sent birthday wishes to ${result.count} users`);
      }
    } catch (error) {
      console.error('❌ Error in birthday wish scheduler:', error);
    }
  };

  // Run immediately
  checkAndSendBirthdayWishes();

  // Schedule daily at 9:00 AM
  const now = new Date();
  const nineAM = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);

  if (now > nineAM) nineAM.setDate(nineAM.getDate() + 1);

  const timeUntilNineAM = nineAM.getTime() - now.getTime();

  setTimeout(() => {
    checkAndSendBirthdayWishes();
    setInterval(checkAndSendBirthdayWishes, 24 * 60 * 60 * 1000);
  }, timeUntilNineAM);

  console.log(`🎂 Birthday scheduler started. Next check: ${nineAM.toLocaleString()}`);
};

// Graceful shutdown (TECH-007): stop taking new connections, let running requests finish, close the database, exit.
// A container / PM2 stop sends SIGTERM; after 10 s whatever is still open is cut so the stop never hangs.
let httpServer = null;
let shuttingDown = false;
const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received. Closing server...`);
  const force = setTimeout(() => { console.error('Shutdown took longer than 10 s, exiting.'); process.exit(1); }, 10000);
  force.unref();
  try {
    if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
    await sequelize.close();
  } catch (error) {
    console.error('Error while shutting down:', error.message);
  }
  process.exit(0);
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Start the server
startServer();

export default app;