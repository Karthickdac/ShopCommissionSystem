#!/bin/bash

# Fish Trading POS - Create Deployment Package Script
echo "Creating deployment package for Fish Trading POS System..."

# Create deployment directory
DEPLOY_DIR="fish-trading-pos-deployment"
rm -rf $DEPLOY_DIR
mkdir -p $DEPLOY_DIR

# Copy source code (excluding development files)
echo "Copying source code..."
rsync -av --exclude='node_modules' --exclude='.git' --exclude='*.log' --exclude='dist' --exclude='build' \
    --exclude='attached_assets' --exclude='cookies.txt' --exclude='*.zip' --exclude='*.tar.gz' \
    . $DEPLOY_DIR/

# Create environment template
echo "Creating environment template..."
cat > $DEPLOY_DIR/.env.example << 'EOF'
# Database Configuration
DATABASE_URL=postgresql://username:password@localhost:5432/fish_trading_pos

# Session Security (Generate a random string)
SESSION_SECRET=your-secure-session-secret-minimum-32-characters-long

# WhatsApp Integration (Gupshup)
GUPSHUP_API_KEY=your-gupshup-api-key-here
GUPSHUP_APP_ID=your-gupshup-app-id-here

# Optional: AI Features (Anthropic for OCR)
ANTHROPIC_API_KEY=your-anthropic-api-key-here

# Production Settings
NODE_ENV=production
PORT=5000
EOF

# Create PM2 ecosystem file
echo "Creating PM2 configuration..."
cat > $DEPLOY_DIR/ecosystem.config.js << 'EOF'
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'server/index.js',
    cwd: '/path/to/your/deployment/directory',
    instances: 'max',
    exec_mode: 'cluster',
    env: {
      NODE_ENV: 'production',
      PORT: 5000
    },
    env_production: {
      NODE_ENV: 'production',
      PORT: 5000
    },
    error_file: 'logs/error.log',
    out_file: 'logs/output.log',
    log_file: 'logs/combined.log',
    time: true,
    max_memory_restart: '1G',
    node_args: '--max-old-space-size=1024'
  }]
};
EOF

# Create nginx configuration template
echo "Creating Nginx configuration..."
cat > $DEPLOY_DIR/nginx.conf.example << 'EOF'
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;
    
    # Redirect HTTP to HTTPS
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl http2;
    server_name your-domain.com www.your-domain.com;
    
    # SSL Configuration
    ssl_certificate /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-RSA-AES256-GCM-SHA512:DHE-RSA-AES256-GCM-SHA512:ECDHE-RSA-AES256-GCM-SHA384;
    
    # Proxy to Node.js application
    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400;
    }
    
    # Static file caching
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
        proxy_pass http://localhost:5000;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
EOF

# Create database initialization script
echo "Creating database setup script..."
cat > $DEPLOY_DIR/setup-database.sql << 'EOF'
-- Fish Trading POS Database Setup
-- Run this script as PostgreSQL superuser

-- Create database and user
CREATE DATABASE fish_trading_pos;
CREATE USER fish_user WITH PASSWORD 'change_this_password';
GRANT ALL PRIVILEGES ON DATABASE fish_trading_pos TO fish_user;

-- Connect to the database
\c fish_trading_pos;

-- Grant schema permissions
GRANT ALL ON SCHEMA public TO fish_user;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO fish_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO fish_user;

-- Enable UUID extension if needed
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Create logs directory
CREATE TABLE IF NOT EXISTS system_logs (
    id SERIAL PRIMARY KEY,
    level VARCHAR(10),
    message TEXT,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

GRANT ALL PRIVILEGES ON system_logs TO fish_user;
EOF

# Create deployment script
echo "Creating deployment script..."
cat > $DEPLOY_DIR/deploy.sh << 'EOF'
#!/bin/bash

echo "Fish Trading POS - Production Deployment Script"
echo "=============================================="

# Check if running as root
if [ "$EUID" -eq 0 ]; then
    echo "Please don't run this script as root"
    exit 1
fi

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Check prerequisites
echo "Checking prerequisites..."

if ! command_exists node; then
    echo "❌ Node.js is not installed. Please install Node.js 18+ first."
    exit 1
fi

if ! command_exists npm; then
    echo "❌ npm is not installed. Please install npm first."
    exit 1
fi

if ! command_exists psql; then
    echo "❌ PostgreSQL client is not installed. Please install postgresql-client first."
    exit 1
fi

echo "✅ All prerequisites met"

# Check environment file
if [ ! -f ".env" ]; then
    echo "❌ .env file not found. Please copy .env.example to .env and configure it."
    exit 1
fi

echo "✅ Environment file found"

# Install dependencies
echo "Installing dependencies..."
npm install --production

# Build the application
echo "Building application..."
npm run build

# Database migration
echo "Running database migrations..."
npm run db:push

# Create logs directory
mkdir -p logs

# Set permissions
chmod +x deploy.sh
chmod +x create-deployment-package.sh

echo ""
echo "🎉 Deployment completed successfully!"
echo ""
echo "Next steps:"
echo "1. Configure your web server (nginx configuration provided)"
echo "2. Set up SSL certificate with Let's Encrypt"
echo "3. Configure PM2 for process management: pm2 start ecosystem.config.js"
echo "4. Start the application: npm run start"
echo ""
echo "Default login: kmm / 123456"
echo "⚠️  Please change the default password after first login!"
EOF

chmod +x $DEPLOY_DIR/deploy.sh

# Create backup script
echo "Creating backup script..."
cat > $DEPLOY_DIR/backup.sh << 'EOF'
#!/bin/bash

# Fish Trading POS - Backup Script
BACKUP_DIR="/path/to/backups"
DATE=$(date +%Y%m%d_%H%M%S)

# Create backup directory if it doesn't exist
mkdir -p $BACKUP_DIR

# Database backup
echo "Creating database backup..."
pg_dump $DATABASE_URL > $BACKUP_DIR/database_$DATE.sql

# File backup
echo "Creating file backup..."
tar -czf $BACKUP_DIR/files_$DATE.tar.gz uploads/ logs/

# Keep only last 7 days of backups
find $BACKUP_DIR -type f -mtime +7 -delete

echo "Backup completed: $DATE"
EOF

chmod +x $DEPLOY_DIR/backup.sh

# Create logrotate configuration
echo "Creating logrotate configuration..."
cat > $DEPLOY_DIR/logrotate.conf << 'EOF'
/path/to/your/deployment/logs/*.log {
    daily
    missingok
    rotate 30
    compress
    notifempty
    create 644 www-data www-data
    postrotate
        systemctl reload nginx
    endscript
}
EOF

# Copy deployment documentation
cp COMPLETE_DEPLOYMENT_PACKAGE.md $DEPLOY_DIR/

# Create package
echo "Creating deployment package..."
tar -czf fish-trading-pos-deployment.tar.gz $DEPLOY_DIR/

echo ""
echo "🎉 Deployment package created successfully!"
echo ""
echo "📦 Package: fish-trading-pos-deployment.tar.gz"
echo "📁 Directory: $DEPLOY_DIR/"
echo ""
echo "To deploy on your server:"
echo "1. Upload fish-trading-pos-deployment.tar.gz to your server"
echo "2. Extract: tar -xzf fish-trading-pos-deployment.tar.gz"
echo "3. cd fish-trading-pos-deployment"
echo "4. Configure .env file (copy from .env.example)"
echo "5. Run: ./deploy.sh"
echo ""
echo "📖 Complete deployment guide: COMPLETE_DEPLOYMENT_PACKAGE.md"