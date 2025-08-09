#!/bin/bash

# Fish Trading POS - VPS Deployment Script (Fixed for Permission Issues)
# Run this script on your Hostinger VPS after downloading the deployment package

set -e  # Exit on any error

echo "🚀 Fish Trading POS - VPS Deployment Starting..."
echo "================================================"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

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

# Get current user and server details
CURRENT_USER=$(whoami)
SERVER_IP=$(curl -s ifconfig.me || ip route get 1 | awk '{print $NF;exit}')
print_status "Current user: $CURRENT_USER"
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

# 8. Create application directory with proper ownership
print_status "Creating application directory..."
sudo mkdir -p /var/www/fish-trading
sudo chown -R $CURRENT_USER:$CURRENT_USER /var/www/fish-trading

# 9. Extract deployment package
print_status "Extracting deployment package..."
if [ ! -f "fish-trading-pos-deployment.tar.gz" ]; then
    print_error "Deployment file not found! Please ensure fish-trading-pos-deployment.tar.gz is in the current directory."
    exit 1
fi

tar -xzf fish-trading-pos-deployment.tar.gz -C /var/www/fish-trading --strip-components=1

# 10. Set proper permissions for the entire application
print_status "Setting proper file permissions..."
sudo chown -R $CURRENT_USER:$CURRENT_USER /var/www/fish-trading
chmod -R 755 /var/www/fish-trading

# 11. Navigate to app directory
cd /var/www/fish-trading

# 12. Install dependencies
print_status "Installing application dependencies..."
npm install --production

# 13. Create environment file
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

# 14. Run database migrations
print_status "Setting up database schema..."
npm run db:push

# 15. Build the application
print_status "Building application..."
npm run build

# 16. Create logs directory for PM2
print_status "Creating PM2 directories..."
mkdir -p /var/log/pm2
sudo chown -R $CURRENT_USER:$CURRENT_USER /var/log/pm2

# 17. Create PM2 ecosystem file with proper log paths
print_status "Creating PM2 configuration..."
cat > ecosystem.config.js << EOF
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
    node_args: '--max-old-space-size=1024',
    watch: false,
    ignore_watch: ['node_modules', 'logs', '.git'],
    min_uptime: '10s',
    max_restarts: 10
  }]
};
EOF

# 18. Initialize PM2 for current user
print_status "Initializing PM2..."
pm2 kill || true  # Kill any existing PM2 processes
sleep 2

# Start PM2 daemon for current user
pm2 ping

# 19. Configure Nginx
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

    # Main application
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

# 20. Start services
print_status "Starting services..."

# Start and enable PostgreSQL
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Start PM2 application
pm2 start ecosystem.config.js
pm2 save

# Setup PM2 startup script for current user
pm2 startup systemd -u $CURRENT_USER --hp /home/$CURRENT_USER

# Start and enable Nginx
sudo systemctl restart nginx
sudo systemctl enable nginx

# 21. Configure firewall
print_status "Configuring firewall..."
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# 22. Setup SSL (optional but recommended)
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

# 23. Final verification
print_status "Verifying deployment..."

# Wait a moment for services to start
sleep 5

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

if pm2 list | grep -q "online"; then
    print_status "✓ PM2 application is running"
else
    print_error "✗ PM2 application is not running"
    print_status "Attempting to restart PM2..."
    pm2 restart all
fi

# Test application response
if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000 | grep -q "200\|301\|302"; then
    print_status "✓ Application is responding"
else
    print_warning "! Application may not be responding correctly"
fi

# 24. Display access information
echo ""
echo "================================================"
echo "🎉 DEPLOYMENT COMPLETED!"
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
echo "📝 TROUBLESHOOTING COMMANDS:"
echo "• View application logs: pm2 logs fish-trading-pos"
echo "• Restart application: pm2 restart fish-trading-pos"
echo "• Check PM2 status: pm2 status"
echo "• Monitor system: pm2 monit"
echo "• Check Nginx: sudo systemctl status nginx"
echo "• Check database: sudo systemctl status postgresql"
echo ""
echo "🔧 IF THERE ARE ISSUES:"
echo "• Check logs: pm2 logs --err"
echo "• Restart services: pm2 restart all && sudo systemctl restart nginx"
echo "• Check permissions: ls -la /var/www/fish-trading"
echo ""
echo "✅ Your Fish Trading POS system should now be accessible!"
echo "================================================"