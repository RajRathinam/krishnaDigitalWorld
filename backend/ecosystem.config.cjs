// TECH-007: PM2 process file (an alternative to Docker).   pm2 start ecosystem.config.cjs --env production
// One instance on purpose: rate-limit counters, the order-expiry job and the birthday job run inside the process (PERF-011).
module.exports = {
  apps: [
    {
      name: 'krishna-api',
      script: 'server.js',
      instances: 1,
      exec_mode: 'fork',
      max_memory_restart: '600M',
      kill_timeout: 12000,           // a bit more than the 10 s graceful shutdown in server.js
      env: { NODE_ENV: 'development' },
      env_production: { NODE_ENV: 'production' },
      out_file: './logs/out.log',
      error_file: './logs/error.log',
      merge_logs: true,
      time: true,
    },
  ],
};
