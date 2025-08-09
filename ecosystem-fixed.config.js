module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'tsx',
    args: 'server/index.ts',
    cwd: '/var/www/fish-trading',
    instances: 1,
    exec_mode: 'fork',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: '/var/log/pm2/error.log',
    out_file: '/var/log/pm2/out.log',
    time: true,
    max_memory_restart: '500M'
  }]
};
