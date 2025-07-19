#!/bin/bash

# Create deployment package for Fish Trading POS
echo "🐟 Creating Fish Trading POS Deployment Package..."

# Create a temporary directory for packaging
PACKAGE_DIR="fish-trading-pos-deployment"
rm -rf $PACKAGE_DIR
mkdir -p $PACKAGE_DIR

echo "📁 Copying essential files..."

# Copy all necessary files except node_modules and development files
cp -r client $PACKAGE_DIR/
cp -r server $PACKAGE_DIR/
cp -r shared $PACKAGE_DIR/

# Copy configuration files
cp package.json $PACKAGE_DIR/
cp package-lock.json $PACKAGE_DIR/
cp drizzle.config.ts $PACKAGE_DIR/
cp vite.config.ts $PACKAGE_DIR/
cp tailwind.config.ts $PACKAGE_DIR/
cp tsconfig.json $PACKAGE_DIR/
cp postcss.config.js $PACKAGE_DIR/
cp components.json $PACKAGE_DIR/

# Copy deployment scripts
cp deploy-hostinger.sh $PACKAGE_DIR/
cp upload-files.sh $PACKAGE_DIR/
cp DEPLOYMENT_GUIDE.md $PACKAGE_DIR/
cp QUICK_DEPLOY.md $PACKAGE_DIR/

# Make scripts executable
chmod +x $PACKAGE_DIR/deploy-hostinger.sh
chmod +x $PACKAGE_DIR/upload-files.sh

echo "📦 Creating deployment archive..."
tar -czf fish-trading-pos-deployment.tar.gz $PACKAGE_DIR/

echo "✅ Deployment package created: fish-trading-pos-deployment.tar.gz"
echo "📁 Extracted folder: $PACKAGE_DIR/"
echo ""
echo "🚀 Next steps:"
echo "1. Download the tar.gz file or use the extracted folder"
echo "2. Upload to your Hostinger VPS"
echo "3. Run the deploy-hostinger.sh script"
echo ""
echo "Size of package:"
du -h fish-trading-pos-deployment.tar.gz