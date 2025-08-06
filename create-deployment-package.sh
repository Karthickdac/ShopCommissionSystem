#!/bin/bash

# Create deployment package for Hostinger VPS
echo "Creating deployment package for Fish Trading POS..."

PACKAGE_NAME="fish-trading-pos-deployment.tar.gz"
TEMP_DIR="deployment-temp"

# Create temporary directory
mkdir -p $TEMP_DIR

# Copy all necessary files
echo "Copying application files..."

# Core application files
cp -r client/ $TEMP_DIR/
cp -r server/ $TEMP_DIR/
cp -r shared/ $TEMP_DIR/

# Configuration files
cp package.json $TEMP_DIR/
cp package-lock.json $TEMP_DIR/
cp tsconfig.json $TEMP_DIR/
cp vite.config.ts $TEMP_DIR/
cp tailwind.config.ts $TEMP_DIR/
cp postcss.config.js $TEMP_DIR/
cp components.json $TEMP_DIR/
cp drizzle.config.ts $TEMP_DIR/

# Deployment files
cp deploy-to-hostinger.sh $TEMP_DIR/
cp HOSTINGER_DEPLOYMENT.md $TEMP_DIR/
cp DEPLOYMENT_CHECKLIST.md $TEMP_DIR/
cp DEPLOYMENT_GUIDE.md $TEMP_DIR/
cp .env.production.example $TEMP_DIR/
cp replit.md $TEMP_DIR/

# Create ecosystem config for production
cat > $TEMP_DIR/ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'dist/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    log_file: '/var/log/fish-trading-pos.log',
    error_file: '/var/log/fish-trading-pos-error.log',
    out_file: '/var/log/fish-trading-pos-out.log',
    time: true
  }]
};
EOF

# Create production build script
cat > $TEMP_DIR/build-production.sh << 'EOF'
#!/bin/bash
echo "Building Fish Trading POS for production..."

# Install dependencies
npm install

# Build the application
npm run build

# Set permissions
chmod -R 755 dist/

echo "Production build completed!"
echo "Built files are in the dist/ directory"
EOF

chmod +x $TEMP_DIR/build-production.sh

# Create README for deployment
cat > $TEMP_DIR/README-DEPLOYMENT.md << 'EOF'
# Fish Trading POS - Production Deployment Package

This package contains everything needed to deploy your Fish Trading POS system to a Hostinger VPS.

## Quick Start

1. **Upload this entire folder** to your Hostinger VPS:
   ```bash
   scp -r fish-trading-pos-deployment/ user@your-server:/var/www/
   ```

2. **Connect to your VPS** and run the automated deployment:
   ```bash
   ssh user@your-server
   cd /var/www/fish-trading-pos-deployment
   chmod +x deploy-to-hostinger.sh
   ./deploy-to-hostinger.sh
   ```

3. **Update environment variables** with your API keys:
   ```bash
   nano .env
   ```

4. **Test your application**:
   - Visit: http://your-server-ip
   - Login: admin / password123 (change immediately!)

## Files Included

- **Application Code**: Complete React + Express.js application
- **Deployment Scripts**: Automated setup for Ubuntu/Hostinger VPS
- **Configuration**: Production-ready Nginx, PM2, PostgreSQL configs
- **Documentation**: Comprehensive deployment guides and checklists
- **Security**: Firewall, SSL, and backup configurations

## Features Ready for Production

✅ Bilingual POS (Tamil/English)
✅ Customer & Sales Management  
✅ WhatsApp Bill Notifications
✅ Bill PDF Generation with Tamil Support
✅ OCR Receipt Processing
✅ Mobile-Responsive Design
✅ Role-Based Access Control
✅ Automated Backups
✅ Security Hardening

## API Keys Needed

Update these in your .env file after deployment:
- `GUPSHUP_API_KEY`: Your MTech WhatsApp API key
- `GUPSHUP_APP_ID`: 688C69DADB1E2
- `ANTHROPIC_API_KEY`: For OCR features

## Support

Refer to the included documentation:
- `HOSTINGER_DEPLOYMENT.md`: Complete deployment guide
- `DEPLOYMENT_CHECKLIST.md`: Step-by-step checklist
- `DEPLOYMENT_GUIDE.md`: Detailed server setup

Your complete fish trading business management system is ready for production!
EOF

# Create the deployment package
echo "Creating deployment archive..."
tar -czf $PACKAGE_NAME $TEMP_DIR/

# Cleanup
rm -rf $TEMP_DIR

echo "✅ Deployment package created: $PACKAGE_NAME"
echo "📦 Package size: $(du -h $PACKAGE_NAME | cut -f1)"
echo ""
echo "🚀 Ready for Hostinger VPS deployment!"
echo ""
echo "Next steps:"
echo "1. Download: $PACKAGE_NAME"  
echo "2. Upload to your Hostinger VPS"
echo "3. Extract and run deploy-to-hostinger.sh"
echo "4. Update API keys in .env file"
echo "5. Access your application at http://your-server-ip"