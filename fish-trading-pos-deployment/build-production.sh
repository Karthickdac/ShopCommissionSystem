#!/bin/bash

echo "🚀 Building Fish Trading POS for Production..."

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Build client (frontend)
echo "🔨 Building client..."
npm run build

# Build server (backend)
echo "🔧 Building server..."
npx esbuild server/index.ts --bundle --platform=node --target=node18 --outfile=dist/server/index.js --external:pg-native

# Copy necessary server files
echo "📁 Copying server files..."
mkdir -p dist/server
cp -r server/templates dist/server/ 2>/dev/null || echo "No templates directory found"

# Set permissions
chmod +x dist/server/index.js

echo "✅ Production build completed!"
echo "📍 Client built to: dist/public/"
echo "📍 Server built to: dist/server/index.js"
echo ""
echo "🚀 Ready for deployment!"
echo "Run: npm start (or pm2 start ecosystem.config.js)"