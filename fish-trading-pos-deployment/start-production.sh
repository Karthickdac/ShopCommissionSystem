#!/bin/bash

echo "🚀 Starting Fish Trading POS in Production Mode..."

# Check if build exists
if [ ! -f "dist/server/index.js" ]; then
    echo "❌ Production build not found. Running build first..."
    bash build-production.sh
fi

# Set production environment
export NODE_ENV=production
export PORT=${PORT:-5000}

# Create logs directory
mkdir -p logs

# Start the application
echo "🌟 Starting server on port $PORT..."
node dist/server/index.js