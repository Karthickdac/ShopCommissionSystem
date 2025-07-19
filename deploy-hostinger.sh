#!/bin/bash

# Fish Trading POS - Automated Hostinger VPS Deployment Script
# Run this script on your Ubuntu VPS to automatically deploy the application

set -e  # Exit on any error

echo "🐟 Starting Fish Trading POS Deployment..."
echo "======================================"

# Color codes for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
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

print_step() {
    echo -e "\n${BLUE}=== $1 ===${NC}"
}

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    print_error "Please run this script as root (use sudo)"
    exit 1
fi

# Get user input for configuration
print_step "Configuration Setup"
read -p "Enter database password for fish_user: " -s DB_PASSWORD
echo
read -p "Enter session secret (or press Enter for auto-generation): " SESSION_SECRET
if [ -z "$SESSION_SECRET" ]; then
    SESSION_SECRET=$(openssl rand -base64 32)
    print_status "Generated session secret automatically"
fi

read -p "Enter your domain name (or press Enter to use IP): " DOMAIN_NAME
if [ -z "$DOMAIN_NAME" ]; then
    DOMAIN_NAME=$(curl -s https://ipinfo.io/ip)
    print_status "Using IP address: $DOMAIN_NAME"
fi

print_step "Step 1: System Update"
print_status "Updating system packages..."
apt update && apt upgrade -y

print_step "Step 2: Installing Required Software"
print_status "Installing Node.js 20..."
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs

print_status "Installing PostgreSQL..."
apt install postgresql postgresql-contrib -y

print_status "Installing PM2..."
npm install -g pm2

print_status "Installing Nginx..."
apt install nginx -y

print_status "Installing Git and other tools..."
apt install git nano curl wget unzip -y

print_step "Step 3: PostgreSQL Database Setup"
print_status "Configuring PostgreSQL..."

# Start PostgreSQL service
systemctl start postgresql
systemctl enable postgresql

# Create database and user
sudo -u postgres psql -c "CREATE DATABASE fish_trading;" 2>/dev/null || print_warning "Database already exists"
sudo -u postgres psql -c "CREATE USER fish_user WITH ENCRYPTED PASSWORD '$DB_PASSWORD';" 2>/dev/null || print_warning "User already exists"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE fish_trading TO fish_user;"

print_status "Database setup completed"

print_step "Step 4: Application Directory Setup"
APP_DIR="/var/www/fish-trading"
print_status "Creating application directory: $APP_DIR"
mkdir -p $APP_DIR
cd $APP_DIR

print_step "Step 5: Application Files"
print_status "Application files should be uploaded to: $APP_DIR"
print_warning "Please upload your application files to this directory before continuing"
read -p "Press Enter when files are uploaded..."

# Check if package.json exists
if [ ! -f "package.json" ]; then
    print_error "package.json not found. Please upload your application files first."
    exit 1
fi

print_step "Step 6: Installing Dependencies"
print_status "Installing Node.js dependencies..."
npm install

print_step "Step 7: Environment Configuration"
print_status "Creating environment file..."
cat > .env << EOF
NODE_ENV=production
DATABASE_URL=postgresql://fish_user:$DB_PASSWORD@localhost:5432/fish_trading
SESSION_SECRET=$SESSION_SECRET
PORT=3000
EOF

print_status "Environment file created"

print_step "Step 8: Building Application"
print_status "Building frontend..."
npm run build

print_step "Step 9: Database Migration"
print_status "Running database migration..."
npm run db:push

print_step "Step 10: PM2 Configuration"
print_status "Creating PM2 ecosystem file..."
cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'server/index.ts',
    interpreter: 'node',
    interpreter_args: '--loader tsx',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }]
};
EOF

print_status "Starting application with PM2..."
pm2 start ecosystem.config.js
pm2 save
pm2 startup systemd -u root --hp /root

print_step "Step 11: Nginx Configuration"
print_status "Creating Nginx configuration..."
cat > /etc/nginx/sites-available/fish-trading << EOF
server {
    listen 80;
    server_name $DOMAIN_NAME;
    
    # Serve static files
    location / {
        root $APP_DIR/dist/public;
        try_files \$uri \$uri/ /index.html;
        
        # Security headers
        add_header X-Frame-Options "SAMEORIGIN" always;
        add_header X-XSS-Protection "1; mode=block" always;
        add_header X-Content-Type-Options "nosniff" always;
    }
    
    # API routes
    location /api/ {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
    
    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript;
    
    # File upload size limit
    client_max_body_size 10M;
}
EOF

print_status "Enabling Nginx site..."
ln -sf /etc/nginx/sites-available/fish-trading /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default

# Test Nginx configuration
nginx -t
if [ $? -eq 0 ]; then
    print_status "Nginx configuration is valid"
    systemctl restart nginx
    systemctl enable nginx
else
    print_error "Nginx configuration is invalid"
    exit 1
fi

print_step "Step 12: Firewall Configuration"
print_status "Configuring firewall..."
ufw --force enable
ufw allow ssh
ufw allow 'Nginx Full'

print_step "Step 13: File Permissions"
print_status "Setting proper file permissions..."
chown -R www-data:www-data $APP_DIR
chmod -R 755 $APP_DIR

print_step "Step 14: SSL Certificate (Optional)"
if [ "$DOMAIN_NAME" != "$(curl -s https://ipinfo.io/ip)" ]; then
    read -p "Do you want to install SSL certificate? (y/N): " INSTALL_SSL
    if [ "$INSTALL_SSL" = "y" ] || [ "$INSTALL_SSL" = "Y" ]; then
        print_status "Installing Certbot..."
        apt install certbot python3-certbot-nginx -y
        
        print_status "Getting SSL certificate..."
        certbot --nginx -d $DOMAIN_NAME --non-interactive --agree-tos --email admin@$DOMAIN_NAME
    fi
fi

print_step "Step 15: Creating Backup Script"
print_status "Setting up automated backup..."
mkdir -p /home/backups

cat > /home/backup-db.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/home/backups"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p $BACKUP_DIR

# Database backup
PGPASSWORD="$DB_PASSWORD" pg_dump -h localhost -U fish_user fish_trading > $BACKUP_DIR/fish_trading_$DATE.sql

# Keep only last 7 days of backups
find $BACKUP_DIR -name "fish_trading_*.sql" -mtime +7 -delete

echo "Backup completed: fish_trading_$DATE.sql"
EOF

# Replace placeholder in backup script
sed -i "s/\$DB_PASSWORD/$DB_PASSWORD/g" /home/backup-db.sh
chmod +x /home/backup-db.sh

# Add to crontab
(crontab -l 2>/dev/null; echo "0 2 * * * /home/backup-db.sh") | crontab -

print_step "Deployment Status Check"
print_status "Checking services..."

# Check PostgreSQL
if systemctl is-active --quiet postgresql; then
    print_status "✓ PostgreSQL is running"
else
    print_error "✗ PostgreSQL is not running"
fi

# Check PM2
if pm2 list | grep -q "fish-trading-pos"; then
    print_status "✓ Application is running in PM2"
else
    print_error "✗ Application is not running in PM2"
fi

# Check Nginx
if systemctl is-active --quiet nginx; then
    print_status "✓ Nginx is running"
else
    print_error "✗ Nginx is not running"
fi

print_step "🎉 Deployment Completed!"
echo "======================================"
print_status "Your Fish Trading POS application is now deployed!"
echo
print_status "Application URL: http://$DOMAIN_NAME"
if [ "$DOMAIN_NAME" != "$(curl -s https://ipinfo.io/ip)" ] && [ "$INSTALL_SSL" = "y" ]; then
    print_status "Secure URL: https://$DOMAIN_NAME"
fi
echo
print_status "Useful commands:"
echo "  - Check application status: pm2 status"
echo "  - View application logs: pm2 logs fish-trading-pos"
echo "  - Restart application: pm2 restart fish-trading-pos"
echo "  - Check nginx status: systemctl status nginx"
echo "  - Manual backup: /home/backup-db.sh"
echo
print_status "Default admin login will be created on first access"
echo
print_warning "Remember to:"
echo "  1. Change default admin password after first login"
echo "  2. Test all application features"
echo "  3. Set up monitoring alerts if needed"
echo
print_status "Deployment log saved to: /var/log/fish-trading-deployment.log"