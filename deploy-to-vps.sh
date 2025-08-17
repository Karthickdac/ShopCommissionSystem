#!/bin/bash
# COMPLETE CODE DEPLOYMENT TO VPS
set -e

VPS_IP="69.62.82.120"
VPS_USER="ftpuser"
DEPLOY_PATH="/var/www/fish-trading-server"

echo "🚀 Starting code deployment to VPS..."

# Step 1: Create deployment package
echo "📦 Creating deployment package..."
tar -czf fish-trading-deploy.tar.gz \
  --exclude=node_modules \
  --exclude=.git \
  --exclude=*.log \
  --exclude=.env* \
  --exclude=*.tar.gz \
  --exclude=attached_assets \
  --exclude=public-downloads \
  --exclude=*.zip \
  --exclude=*.exe \
  --exclude=*.pdf \
  --exclude=*.sql \
  --exclude=*.md \
  --exclude=*.sh \
  --exclude=*.txt \
  --exclude=*.jpg \
  --exclude=*.jpeg \
  --exclude=*.png \
  client/ server/ shared/ \
  package.json package-lock.json \
  tsconfig.json vite.config.ts \
  tailwind.config.ts postcss.config.js \
  components.json drizzle.config.ts

echo "📤 Uploading code to VPS..."
scp fish-trading-deploy.tar.gz ${VPS_USER}@${VPS_IP}:/tmp/

echo "🔧 Deploying code on VPS..."
ssh ${VPS_USER}@${VPS_IP} << 'DEPLOY_CODE'

echo "🛑 Stopping current application..."
pm2 stop all || echo "No processes to stop"

echo "🗑️ Removing old code..."
sudo rm -rf /var/www/fish-trading-server
sudo mkdir -p /var/www/fish-trading-server
cd /var/www/fish-trading-server

echo "📂 Extracting new code..."
sudo tar -xzf /tmp/fish-trading-deploy.tar.gz
sudo chown -R ftpuser:ftpuser /var/www/fish-trading-server

echo "📦 Installing dependencies..."
npm cache clean --force
npm install

echo "⚙️ Setting up environment..."
cat > .env << 'ENV'
NODE_ENV=production
DATABASE_URL=postgres://fish_trader:secure_password_2025@localhost:5432/fish_trading_db
SESSION_SECRET=your_super_secret_session_key_here_2025
PORT=3000
ENV

echo "⚡ Creating PM2 configuration..."
cat > ecosystem.config.js << 'PM2CONFIG'
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'node_modules/.bin/tsx',
    args: 'server/index.ts',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: './logs/err.log',
    out_file: './logs/out.log',
    log_file: './logs/combined.log',
    time: true
  }]
};
PM2CONFIG

echo "📁 Creating logs directory..."
mkdir -p logs

echo "🚀 Starting application..."
pm2 start ecosystem.config.js
pm2 save

echo "✅ Deployment verification..."
sleep 10

echo "📊 Application status:"
pm2 list

echo "🌐 Testing application..."
curl -I http://localhost:3000 || echo "Application starting..."

echo "📋 Recent logs:"
pm2 logs fish-trading-pos --lines 5

echo "🗄️ Database status:"
sudo -u postgres psql fish_trading_db -c "SELECT COUNT(*) as customers FROM customers;" || echo "Database needs setup"

DEPLOY_CODE

# Cleanup
rm -f fish-trading-deploy.tar.gz

echo "✅ Code deployment completed!"
echo "🌐 Application URL: http://${VPS_IP}:3000"
echo "📊 Check status: ssh ${VPS_USER}@${VPS_IP} pm2 status"
echo "📋 View logs: ssh ${VPS_USER}@${VPS_IP} pm2 logs fish-trading-pos"