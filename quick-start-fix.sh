#!/bin/bash

echo "🔧 Quick Fix for Fish Trading POS Startup Issues"

# Navigate to application directory
cd /var/www/fish-trading

# Install all required dependencies
echo "Installing dependencies..."
npm install

# Install dev dependencies needed for build
npm install drizzle-kit typescript tsx --save-dev

# Create environment file if missing
if [ ! -f ".env" ]; then
    echo "Creating environment file..."
    cat > .env << 'EOF'
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://fish_trader:secure_password_2025@localhost:5432/fish_trading_db
GUPSHUP_API_KEY=688c6784c9183
GUPSHUP_APP_ID=688C69DADB1E2
SESSION_SECRET=your_secure_session_secret_here_123456789
EOF
fi

# Run database migration
echo "Setting up database..."
npx drizzle-kit push --config=drizzle.config.ts

# Try to build the application
echo "Building application..."
npm run build

# Create PM2 ecosystem config for TypeScript execution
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
    log_file: '/var/log/pm2/combined.log',
    time: true,
    max_memory_restart: '500M',
    watch: false,
    ignore_watch: ['node_modules', 'logs'],
    min_uptime: '10s',
    max_restarts: 5
  }]
};
EOF

# Kill any existing PM2 processes
pm2 kill

# Start the application
echo "Starting application with PM2..."
pm2 start ecosystem.config.js

# Save PM2 configuration
pm2 save

# Wait for startup
sleep 5

echo "🔍 Checking application status..."
pm2 status

echo "🌐 Testing web connectivity..."
sleep 2
curl -I http://localhost:3000

echo "✅ Setup complete. Check status above."
EOF

chmod +x quick-start-fix.sh