#!/bin/bash
# FISH TRADING POS - RENDER DEPLOYMENT PREPARATION SCRIPT

echo "🐟 Preparing Fish Trading POS for Render Deployment..."

# Create deployment package excluding unnecessary files
echo "📦 Creating deployment package..."
tar -czf fish-trading-render.tar.gz \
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
  --exclude=cookies*.txt \
  --exclude=*.sh \
  client/ server/ shared/ \
  package.json package-lock.json \
  tsconfig.json vite.config.ts \
  tailwind.config.ts postcss.config.js \
  components.json drizzle.config.ts \
  render.yaml Procfile \
  RENDER_SETUP_STEPS.md

echo "✅ Deployment package created: fish-trading-render.tar.gz"
echo ""
echo "📋 Next Steps:"
echo "1. Download fish-trading-render.tar.gz"
echo "2. Extract it on your computer"
echo "3. Upload to GitHub repository"
echo "4. Follow RENDER_SETUP_STEPS.md"
echo ""
echo "🌐 Your app will be live at: https://fish-trading-pos.onrender.com"