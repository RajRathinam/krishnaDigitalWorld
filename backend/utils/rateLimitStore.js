// utils/rateLimitStore.js
// PERF-011: rate-limit counters live in each server process by default, so with N instances a client gets N times the limit.
// Set REDIS_URL and install the two optional packages (npm i redis rate-limit-redis) to share the counters across instances.
// Without REDIS_URL, or if the packages / the connection are missing, the default in-memory store is used (single-instance behaviour).
let redisClient = null;
let RedisStoreClass = null;
let counter = 0;
let state = 'unset'; // 'unset' | 'memory' | 'redis'

export const initRateLimitStore = async (env = process.env, loader = (m) => import(m)) => {
  if (state !== 'unset') return state;
  if (!env.REDIS_URL) { state = 'memory'; return state; }
  try {
    const { createClient } = await loader('redis');
    const mod = await loader('rate-limit-redis');
    RedisStoreClass = mod.RedisStore || mod.default;
    redisClient = createClient({ url: env.REDIS_URL });
    redisClient.on('error', (err) => console.error('Redis (rate limits):', err.message));
    await redisClient.connect();
    state = 'redis';
    console.log('🧱 Rate limits are shared through Redis');
  } catch (err) {
    redisClient = null; RedisStoreClass = null; state = 'memory';
    console.error(`⚠️  REDIS_URL is set but Redis rate limiting could not start (${err.message}); using per-process memory counters.`);
  }
  return state;
};

/** One store per limiter (own key prefix). undefined = express-rate-limit's default memory store. */
export const nextRateLimitStore = () => {
  const n = ++counter;
  if (state !== 'redis' || !RedisStoreClass) return undefined;
  return new RedisStoreClass({ prefix: `rl:${n}:`, sendCommand: (...args) => redisClient.sendCommand(args) });
};

export const rateLimitStoreMode = () => state;

/** test helper */
export const _resetRateLimitStore = () => { redisClient = null; RedisStoreClass = null; counter = 0; state = 'unset'; };
