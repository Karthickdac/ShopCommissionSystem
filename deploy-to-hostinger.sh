#!/bin/bash

# Fish Trading POS - Hostinger VPS Deployment Script
# Run this script on your Hostinger VPS server

set -e  # Exit on any error

echo "🚀 Starting Fish Trading POS deployment..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
APP_NAME="fish-trading-pos"
APP_DIR="/var/www/fish-trading"
NGINX_SITE="/etc/nginx/sites-available/fish-trading"
DB_NAME="fish_trading"
DB_USER="fish_user"

# Function to print colored output
print_status() {
    echo -e "${GREEN}✓${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}⚠${NC} $1"
}

print_error() {
    echo -e "${RED}✗${NC} $1"
}

# Check if running as root
if [[ $EUID -eq 0 ]]; then
   print_error "This script should not be run as root for security reasons"
   exit 1
fi

# Step 1: Update system
print_status "Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Step 2: Install Node.js 20
print_status "Installing Node.js 20..."
if ! command -v node &> /dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
    sudo apt-get install -y nodejs
fi

# Step 3: Install PostgreSQL
print_status "Installing PostgreSQL..."
if ! command -v psql &> /dev/null; then
    sudo apt install postgresql postgresql-contrib -y
    sudo systemctl start postgresql
    sudo systemctl enable postgresql
fi

# Step 4: Install PM2
print_status "Installing PM2..."
if ! command -v pm2 &> /dev/null; then
    sudo npm install -g pm2
fi

# Step 5: Install Nginx
print_status "Installing Nginx..."
if ! command -v nginx &> /dev/null; then
    sudo apt install nginx -y
    sudo systemctl start nginx
    sudo systemctl enable nginx
fi

# Step 6: Install Git (if not present)
if ! command -v git &> /dev/null; then
    sudo apt install git -y
fi

# Step 7: Setup PostgreSQL Database
print_status "Setting up PostgreSQL database..."
DB_PASSWORD=$(openssl rand -base64 32)
echo "Generated database password: $DB_PASSWORD"
echo "Please save this password securely!"

sudo -u postgres psql << EOF
CREATE DATABASE IF NOT EXISTS $DB_NAME;
CREATE USER $DB_USER WITH ENCRYPTED PASSWORD '$DB_PASSWORD';
GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;
GRANT ALL ON SCHEMA public TO $DB_USER;
\q
EOF

# Step 8: Create application directory
print_status "Creating application directory..."
sudo mkdir -p $APP_DIR
sudo chown $USER:$USER $APP_DIR

# Step 9: Clone/copy application
print_status "Setting up application files..."
echo "Please upload your fish-trading-pos application files to $APP_DIR"
echo "You can use SCP: scp -r /path/to/fish-trading-pos/* user@your-server:$APP_DIR/"
read -p "Press Enter when you have uploaded the files..."

# Step 10: Install dependencies and build
cd $APP_DIR
print_status "Installing dependencies..."
npm install

print_status "Building application..."
npm run build

# Step 11: Create environment file
print_status "Creating environment configuration..."
cat > .env << EOF
NODE_ENV=production
DATABASE_URL=postgresql://$DB_USER:$DB_PASSWORD@localhost:5432/$DB_NAME
SESSION_SECRET=$(openssl rand -base64 64)
PORT=3000

# MTech WhatsApp API Configuration
GUPSHUP_API_KEY=your_gupshup_api_key_here
GUPSHUP_APP_ID=your_gupshup_app_id_here

# Anthropic AI for OCR (optional)
ANTHROPIC_API_KEY=your_anthropic_api_key_here
EOF

print_warning "Please update the .env file with your actual API keys:"
print_warning "- GUPSHUP_API_KEY: Your MTech WhatsApp API key"
print_warning "- GUPSHUP_APP_ID: Your MTech WhatsApp App ID" 
print_warning "- ANTHROPIC_API_KEY: Your Anthropic AI key (for OCR features)"

# Step 12: Run database migration
print_status "Running database migration..."
npm run db:push

# Step 13: Create PM2 ecosystem file
print_status "Creating PM2 configuration..."
cat > ecosystem.config.js << 'EOF'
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
    out_file: '/var/log/fish-trading-pos-out.log'
  }]
};
EOF

# Step 14: Start application with PM2
print_status "Starting application with PM2..."
pm2 start ecosystem.config.js
pm2 save
pm2 startup | tail -1 | sudo bash

# Step 15: Configure Nginx
print_status "Configuring Nginx..."
sudo tee $NGINX_SITE > /dev/null << 'EOF'
server {
    listen 80;
    server_name _;  # Replace with your domain
    
    client_max_body_size 50M;
    
    # Serve static files
    location / {
        root /var/www/fish-trading/dist/public;
        try_files $uri $uri/ /index.html;
        
        # Security headers
        add_header X-Frame-Options "SAMEORIGIN" always;
        add_header X-XSS-Protection "1; mode=block" always;
        add_header X-Content-Type-Options "nosniff" always;
        add_header Referrer-Policy "strict-origin-when-cross-origin" always;
        
        # Cache static assets
        location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
            expires 1y;
            add_header Cache-Control "public, immutable";
        }
    }
    
    # API routes
    location /api/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        
        # Increase timeout for file uploads
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
    
    # Gzip compression
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css text/xml text/javascript application/javascript application/xml+rss application/json;
}
EOF

# Enable the site
sudo ln -sf $NGINX_SITE /etc/nginx/sites-enabled/fish-trading
sudo rm -f /etc/nginx/sites-enabled/default

# Test and restart Nginx
sudo nginx -t && sudo systemctl restart nginx

# Step 16: Configure firewall
print_status "Configuring firewall..."
sudo ufw --force enable
sudo ufw allow ssh
sudo ufw allow 'Nginx Full'

# Step 17: Set proper permissions
print_status "Setting file permissions..."
sudo chown -R $USER:www-data $APP_DIR
sudo chmod -R 755 $APP_DIR
sudo chmod -R 755 $APP_DIR/dist

# Step 18: Create backup script
print_status "Creating backup script..."
sudo tee /home/backup-fish-trading.sh > /dev/null << EOF
#!/bin/bash
BACKUP_DIR="/home/backups/fish-trading"
DATE=\$(date +%Y%m%d_%H%M%S)
mkdir -p \$BACKUP_DIR

# Database backup
pg_dump -h localhost -U $DB_USER $DB_NAME > \$BACKUP_DIR/fish_trading_\$DATE.sql

# Application backup
tar -czf \$BACKUP_DIR/app_\$DATE.tar.gz -C /var/www fish-trading

# Keep only last 7 days of backups
find \$BACKUP_DIR -name "fish_trading_*.sql" -mtime +7 -delete
find \$BACKUP_DIR -name "app_*.tar.gz" -mtime +7 -delete

echo "Backup completed: \$DATE"
EOF

sudo chmod +x /home/backup-fish-trading.sh

# Add to crontab for daily backup at 2 AM
(crontab -l 2>/dev/null; echo "0 2 * * * /home/backup-fish-trading.sh") | crontab -

print_status "Deployment completed successfully! 🎉"
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📋 DEPLOYMENT SUMMARY"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "✅ Application: Running on PM2"
echo "✅ Database: PostgreSQL configured"
echo "✅ Web Server: Nginx configured"
echo "✅ SSL: Ready for certificate (use certbot)"
echo "✅ Backups: Daily automated backups enabled"
echo ""
echo "🌐 Access your application:"
echo "   HTTP: http://$(hostname -I | awk '{print $1}')"
echo "   If you have a domain: http://your-domain.com"
echo ""
echo "🔧 Important next steps:"
echo "1. Update .env file with your API keys:"
echo "   nano $APP_DIR/.env"
echo ""
echo "2. If you have a domain, update Nginx config:"
echo "   sudo nano $NGINX_SITE"
echo "   # Change 'server_name _;' to 'server_name your-domain.com;'"
echo ""
echo "3. Install SSL certificate (optional):"
echo "   sudo apt install certbot python3-certbot-nginx"
echo "   sudo certbot --nginx -d your-domain.com"
echo ""
echo "📊 Useful commands:"
echo "   pm2 status              # Check application status"
echo "   pm2 logs fish-trading-pos # View application logs"
echo "   pm2 restart fish-trading-pos # Restart application"
echo "   sudo systemctl status nginx # Check Nginx status"
echo ""
echo "🔐 Database credentials saved in: $APP_DIR/.env"
echo "💾 Backups location: /home/backups/fish-trading"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"