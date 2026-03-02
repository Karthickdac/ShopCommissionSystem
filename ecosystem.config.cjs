module.exports = {
  apps: [
    {
      name: 'fish-market-pro',
      script: 'node',
      args: 'dist/index.js',
      cwd: '/var/www/fish-market-pro',
      env: {
        NODE_ENV: 'production',
        PORT: 2000,
      },
      env_file: '.env',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      error_file: '/var/log/fish-market-pro/error.log',
      out_file: '/var/log/fish-market-pro/out.log',
      log_file: '/var/log/fish-market-pro/combined.log',
      time: true,
      restart_delay: 3000,
      max_restarts: 10,
    },
  ],
};
