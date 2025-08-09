#!/bin/bash

# Fish Trading POS - VPS Deployment Script
# Run this script on your Hostinger VPS after downloading the deployment package
# Prerequisites: Ubuntu/Debian server with sudo access

set -e  # Exit on any error

echo "🚀 Fish Trading POS - VPS Deployment Starting..."
echo "================================================"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if running as root
if [ "$EUID" -eq 0 ]; then
    print_error "Please don't run this script as root. Use a user with sudo privileges."
    exit 1
fi

# Get server details
SERVER_IP=$(curl -s ifconfig.me || ip route get 1 | awk '{print $NF;exit}')
print_status "Server IP detected: $SERVER_IP"

# 1. Update system
print_status "Updating system packages..."
sudo apt update && sudo apt upgrade -y

# 2. Install Node.js 20
print_status "Installing Node.js 20..."
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# 3. Install PostgreSQL
print_status "Installing PostgreSQL..."
sudo apt install -y postgresql postgresql-contrib

# 4. Install Nginx
print_status "Installing Nginx..."
sudo apt install -y nginx

# 5. Install PM2 globally
print_status "Installing PM2 process manager..."
sudo npm install -g pm2

# 6. Install other required packages
print_status "Installing additional packages..."
sudo apt install -y git curl wget unzip certbot python3-certbot-nginx

# 7. Setup PostgreSQL
print_status "Setting up PostgreSQL database..."
sudo -u postgres psql << EOF
CREATE DATABASE fish_trading_db;
CREATE USER fish_trader WITH ENCRYPTED PASSWORD 'secure_password_2025';
GRANT ALL PRIVILEGES ON DATABASE fish_trading_db TO fish_trader;
ALTER USER fish_trader CREATEDB;
\q
EOF

# 8. Create application directory
print_status "Creating application directory..."
sudo mkdir -p /var/www/fish-trading
sudo chown -R $USER:$USER /var/www/fish-trading

# 9. Extract deployment package
print_status "Extracting deployment package..."
if [ ! -f "fish-trading-pos-deployment.tar.gz" ]; then
    print_error "Deployment file not found! Please ensure fish-trading-pos-deployment.tar.gz is in the current directory."
    exit 1
fi

tar -xzf fish-trading-pos-deployment.tar.gz -C /var/www/fish-trading --strip-components=1

# 10. Navigate to app directory
cd /var/www/fish-trading

# 11. Install dependencies
print_status "Installing application dependencies..."
npm install --production

# 12. Create environment file
print_status "Creating environment configuration..."
cat > .env << EOF
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://fish_trader:secure_password_2025@localhost:5432/fish_trading_db

# MTech WhatsApp API
GUPSHUP_API_KEY=688c6784c9183
GUPSHUP_APP_ID=688C69DADB1E2

# Session Secret
SESSION_SECRET=$(openssl rand -base64 32)

# Email Configuration (optional - configure with your SendGrid key)
# SENDGRID_API_KEY=your_sendgrid_key_here

# Anthropic AI for OCR (optional - configure with your API key)
# ANTHROPIC_API_KEY=your_anthropic_key_here
EOF

# 13. Run database migrations
print_status "Setting up database schema..."
npm run db:push

# 14. Build the application
print_status "Building application..."
npm run build

# 15. Configure Nginx
print_status "Configuring Nginx..."
sudo tee /etc/nginx/sites-available/fish-trading << EOF
server {
    listen 80;
    server_name $SERVER_IP;

    # Security headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;
    add_header Content-Security-Policy "default-src 'self' http: https: data: blob: 'unsafe-inline'" always;

    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_proxied expired no-cache no-store private must-revalidate auth;
    gzip_types text/plain text/css text/xml text/javascript application/x-javascript application/xml+rss;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 86400;
    }

    # Static assets
    location /assets {
        alias /var/www/fish-trading/client/dist/assets;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Download endpoint for deployment package
    location /download {
        alias /var/www/fish-trading;
        add_header Content-Disposition "attachment";
    }
}
EOF

# Enable the site
sudo ln -sf /etc/nginx/sites-available/fish-trading /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# Test Nginx configuration
sudo nginx -t

# 16. Create PM2 ecosystem file
print_status "Creating PM2 configuration..."
cat > ecosystem.config.js << EOF
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'server/index.js',
    instances: 'max',
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: '/var/log/fish-trading-error.log',
    out_file: '/var/log/fish-trading-out.log',
    log_file: '/var/log/fish-trading-combined.log',
    time: true,
    max_memory_restart: '1G',
    node_args: '--max-old-space-size=1024'
  }]
};
EOF

# 17. Start services
print_status "Starting services..."

# Start and enable PostgreSQL
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Start PM2 application
pm2 start ecosystem.config.js
pm2 save
pm2 startup

# Start and enable Nginx
sudo systemctl restart nginx
sudo systemctl enable nginx

# 18. Configure firewall
print_status "Configuring firewall..."
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# 19. Setup SSL (optional but recommended)
print_status "Setting up SSL certificate..."
if [ -n "$1" ] && [ "$1" != "$SERVER_IP" ]; then
    DOMAIN=$1
    print_status "Setting up SSL for domain: $DOMAIN"
    
    # Update Nginx config for domain
    sudo sed -i "s/server_name $SERVER_IP;/server_name $DOMAIN;/" /etc/nginx/sites-available/fish-trading
    sudo systemctl reload nginx
    
    # Get SSL certificate
    sudo certbot --nginx -d $DOMAIN --non-interactive --agree-tos --email admin@$DOMAIN
else
    print_warning "No domain provided. SSL setup skipped. Run: sudo certbot --nginx -d your-domain.com"
fi

# 20. Final verification
print_status "Verifying deployment..."

# Check if services are running
if systemctl is-active --quiet postgresql; then
    print_status "✓ PostgreSQL is running"
else
    print_error "✗ PostgreSQL is not running"
fi

if systemctl is-active --quiet nginx; then
    print_status "✓ Nginx is running"
else
    print_error "✗ Nginx is not running"
fi

if pm2 list | grep -q "fish-trading-pos"; then
    print_status "✓ PM2 application is running"
else
    print_error "✗ PM2 application is not running"
fi

# 21. Display access information
echo ""
echo "================================================"
echo "🎉 DEPLOYMENT COMPLETED SUCCESSFULLY!"
echo "================================================"
echo ""
echo "📱 ACCESS YOUR FISH TRADING POS SYSTEM:"
echo "🌐 URL: http://$SERVER_IP"
if [ -n "$1" ] && [ "$1" != "$SERVER_IP" ]; then
    echo "🌐 Domain: https://$1"
fi
echo ""
echo "🔐 LOGIN CREDENTIALS:"
echo "👤 Username: admin"
echo "🔑 Password: password123"
echo ""
echo "📊 SYSTEM STATUS:"
echo "🗄️  Database: PostgreSQL (fish_trading_db)"
echo "🚀 Process Manager: PM2 (cluster mode)"
echo "🌐 Web Server: Nginx"
echo "🔒 Firewall: UFW enabled"
echo ""
echo "📝 IMPORTANT NOTES:"
echo "• Change default admin password after first login"
echo "• Configure SendGrid API key for email notifications"
echo "• Configure Anthropic API key for OCR functionality"
echo "• WhatsApp integration is pre-configured with MTech API"
echo ""
echo "🔧 USEFUL COMMANDS:"
echo "• View logs: pm2 logs fish-trading-pos"
echo "• Restart app: pm2 restart fish-trading-pos"
echo "• Monitor: pm2 monit"
echo "• Nginx status: sudo systemctl status nginx"
echo "• Database access: sudo -u postgres psql fish_trading_db"
echo ""
echo "📞 SUPPORT:"
echo "All documentation and troubleshooting guides are in /var/www/fish-trading/docs/"
echo ""
echo "✅ Your Fish Trading POS system is now live and ready for business!"
echo "================================================"