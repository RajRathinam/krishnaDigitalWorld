// Shared by every test: environment the code needs at import time, and NO database connection.
// (Sequelize only connects when a query runs; the tests replace the few model calls they need.)
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ||= 'ci-test-secret-ci-test-secret-ci-test-secret';
process.env.OTP_SECRET_KEY ||= 'ci-otp-key';
process.env.DB_NAME ||= 'ci_test';
process.env.DB_USER ||= 'ci';
process.env.DB_PASSWORD ||= 'ci';
process.env.DB_HOST ||= '127.0.0.1';
process.env.DB_PORT ||= '3306';
process.env.PHONEPE_CLIENT_ID ||= 'dummy';
process.env.PHONEPE_CLIENT_SECRET ||= 'dummy';
process.env.REVIEW_ACCOUNT_ENABLED ||= 'false';
// the application is chatty; keep test output readable
if (!process.env.TEST_VERBOSE) { for (const k of ['log', 'info', 'warn']) console[k] = () => {}; }
