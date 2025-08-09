# Fix PM2 Permission Issues - Quick Solution

The error you're seeing is a common PM2 permission issue. Here's how to fix it:

## Quick Fix Commands

```bash
# 1. Stop any existing PM2 processes
pm2 kill

# 2. Fix directory permissions
sudo chown -R $USER:$USER /var/www/fish-trading
chmod -R 755 /var/www/fish-trading

# 3. Create PM2 log directory
sudo mkdir -p /var/log/pm2
sudo chown -R $USER:$USER /var/log/pm2

# 4. Navigate to application directory
cd /var/www/fish-trading

# 5. Create updated PM2 config with proper paths
cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: './server/index.js',
    cwd: '/var/www/fish-trading',
    instances: 2,
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: '/var/log/pm2/fish-trading-error.log',
    out_file: '/var/log/pm2/fish-trading-out.log',
    log_file: '/var/log/pm2/fish-trading-combined.log',
    time: true,
    max_memory_restart: '1G',
    watch: false
  }]
};
EOF

# 6. Start PM2 with new config
pm2 start ecosystem.config.js

# 7. Save PM2 configuration
pm2 save

# 8. Setup PM2 startup
pm2 startup
```

## Alternative: Use Home Directory for PM2

If above doesn't work, use PM2 in your home directory:

```bash
# 1. Kill existing PM2
pm2 kill

# 2. Remove PM2 from application directory
rm -rf /var/www/fish-trading/.pm2

# 3. Start PM2 from home directory
cd ~
pm2 start /var/www/fish-trading/ecosystem.config.js

# 4. Save configuration
pm2 save

# 5. Check status
pm2 status
```

## Manual Service Start (If PM2 Fails)

Start the application directly:

```bash
cd /var/www/fish-trading
NODE_ENV=production PORT=3000 node server/index.js &
```

## Test After Fix

```bash
# Check if application is running
pm2 status

# Test web response
curl http://localhost:3000

# Check logs
pm2 logs fish-trading-pos
```

## Expected Results

After fixing permissions:
- `pm2 status` should show application as "online"
- `curl http://localhost:3000` should return HTML response
- No permission errors in logs

## If Still Having Issues

Use the new fixed deployment script:

```bash
# Download the fixed script
wget https://workspace.searusifoods.replit.dev/download/vps-deploy-script-fixed.sh

# Make executable
chmod +x vps-deploy-script-fixed.sh

# Run the fixed deployment
./vps-deploy-script-fixed.sh
```

The fixed script handles all permission issues correctly and should work without errors.