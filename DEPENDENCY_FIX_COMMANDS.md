# Quick Dependency Fix Commands

The deployment is missing some build dependencies. Run these commands to fix:

## Fix Dependencies

```bash
# Go to application directory
cd /var/www/fish-trading

# Install missing dependencies
npm install drizzle-kit --save-dev
npm install typescript tsx --save-dev

# Update npm (optional but recommended)
sudo npm install -g npm@11.5.2

# Run database migration with local drizzle-kit
npx drizzle-kit push

# Build the application
npm run build
```

## Alternative: Use TypeScript Directly

If build fails, use tsx to run TypeScript directly:

```bash
# Create PM2 config for TypeScript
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
    error_file: '/var/log/pm2/fish-trading-error.log',
    out_file: '/var/log/pm2/fish-trading-out.log',
    time: true,
    max_memory_restart: '1G'
  }]
};
EOF

# Start with PM2
pm2 start ecosystem.config.js
pm2 save
```

## Test After Fix

```bash
# Check if database migration worked
npx drizzle-kit push

# Start application
pm2 start ecosystem.config.js

# Check status
pm2 status

# Test web response
curl http://localhost:3000
```

## Expected Results

After running these commands:
- Database migration should complete without errors
- Application should build successfully
- PM2 should show application as "online"
- Web interface should be accessible

The main issues were:
1. Missing `drizzle-kit` dependency for database migrations
2. Missing build tools for TypeScript compilation
3. Outdated npm version

These commands will resolve all dependency issues and get your Fish Trading POS system running properly.