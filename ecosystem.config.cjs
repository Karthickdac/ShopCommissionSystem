// PM2 process definition — Fish Market PRO (VPS deployment, see DEPLOY.md)
//
// Single production path: the built bundle in dist/ (npm run build first).
// No tsx, no server/public — `node dist/index.js` serves API + dist/public.
//
// Usage (from the app directory):
//   npm ci && npm run build
//   pm2 start ecosystem.config.cjs
//   pm2 save && pm2 startup
//
// Secrets come from .env in the app directory (never commit it). PM2's
// env_file support loads it; the app also reads process.env directly.
// Run ONE instance until sessions move to Postgres/Redis — do not switch
// to cluster mode / multiple instances yet.
const path = require('path');

module.exports = {
  apps: [
    {
      name: 'fish-market-pro',
      script: 'dist/index.js',
      cwd: __dirname,
      interpreter: 'node',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      restart_delay: 3000,
      max_restarts: 10,
      time: true,
      env_file: path.join(__dirname, '.env'),
      env: {
        NODE_ENV: 'production',
        // PORT comes from .env (default 5000 if unset). Behind Nginx/Caddy
        // keep the app port firewalled and proxy 443 -> this port.
      },
      error_file: path.join(__dirname, 'logs', 'error.log'),
      out_file: path.join(__dirname, 'logs', 'out.log'),
      merge_logs: true,
    },
  ],
};
