#!/bin/bash

# Fix missing dependencies and build issues
echo "🔧 Fixing dependencies and build process..."

# Navigate to application directory
cd /var/www/fish-trading

# Install missing dependencies locally
echo "Installing missing dependencies..."
npm install drizzle-kit --save-dev

# Install build dependencies if missing
npm install typescript tsx --save-dev

# Update npm to latest version
echo "Updating npm..."
sudo npm install -g npm@11.5.2

# Run database migration with local drizzle-kit
echo "Running database migration..."
npx drizzle-kit push

# Build the application
echo "Building application..."
npm run build

# Check if build succeeded
if [ -d "client/dist" ]; then
    echo "✅ Build successful - client/dist directory created"
else
    echo "⚠️ Build may have issues - attempting manual build..."
    npm run build:client || echo "Client build had issues"
fi

# Create a simple startup script if build fails
if [ ! -f "server/index.js" ]; then
    echo "Creating fallback startup configuration..."
    # Use tsx to run TypeScript directly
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
    log_file: '/var/log/pm2/fish-trading-combined.log',
    time: true,
    max_memory_restart: '1G',
    interpreter: 'node'
  }]
};
EOF
fi

echo "✅ Dependencies fixed. Ready to start application."