# Working PM2 Fix for VPS

The PM2 config has a module syntax error. Here's the exact fix:

## Quick Commands to Run on VPS

```bash
# 1. Go to application directory
cd /var/www/fish-trading

# 2. Remove broken config
rm -f ecosystem.config.js

# 3. Create working PM2 config
cat > ecosystem.config.js << 'EOF'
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
EOF

# 4. Start application
pm2 start ecosystem.config.js

# 5. Check status
pm2 status

# 6. Test web response
curl http://localhost:3000
```

## Alternative: Direct Start Without Config

If config still fails, start directly:

```bash
cd /var/www/fish-trading
pm2 start "tsx server/index.ts" --name fish-trading-pos
```

## Test Results

After running commands:
- `pm2 status` should show "online"
- `curl http://localhost:3000` should return HTML

## Expected PM2 Status
```
│ 0  │ fish-trading-pos   │ fork     │ 0    │ online    │ 0%       │ 45mb     │
```

The issue was ES6 module syntax in a CommonJS environment. This fix uses proper CommonJS format.