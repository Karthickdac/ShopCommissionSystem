# Fish Trading POS - Hostinger VPS Deployment Guide

## Prerequisites
- Hostinger VPS with Ubuntu
- Domain name (optional but recommended)
- SSH access to your VPS

## Step 1: Server Setup

### 1.1 Connect to your VPS
```bash
ssh root@your-vps-ip
```

### 1.2 Install Required Software
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PostgreSQL
sudo apt install postgresql postgresql-contrib -y

# Install PM2 for process management
sudo npm install -g pm2

# Install Nginx
sudo apt install nginx -y

# Install Git
sudo apt install git -y
```

## Step 2: Database Setup

### 2.1 Configure PostgreSQL
```bash
# Switch to postgres user
sudo -u postgres psql

# In PostgreSQL prompt:
CREATE DATABASE fish_trading;
CREATE USER fish_user WITH ENCRYPTED PASSWORD 'your_secure_password';
GRANT ALL PRIVILEGES ON DATABASE fish_trading TO fish_user;
\q
```

### 2.2 Configure PostgreSQL for remote connections
```bash
# Edit PostgreSQL config
sudo nano /etc/postgresql/*/main/postgresql.conf
# Change: listen_addresses = 'localhost' to listen_addresses = '*'

# Edit pg_hba.conf
sudo nano /etc/postgresql/*/main/pg_hba.conf
# Add: host all all 0.0.0.0/0 md5

# Restart PostgreSQL
sudo systemctl restart postgresql
```

## Step 3: Application Deployment

### 3.1 Clone/Upload Your Application
```bash
# Create application directory
sudo mkdir -p /var/www/fish-trading
cd /var/www/fish-trading

# If using Git (recommended):
git clone your-repository-url .

# Or upload your files using SCP:
# scp -r /path/to/your/project root@your-vps-ip:/var/www/fish-trading/
```

### 3.2 Install Dependencies
```bash
cd /var/www/fish-trading
npm install
```

### 3.3 Build the Application
```bash
# Build the frontend
npm run build

# The build will create static files in dist/public
```

### 3.4 Environment Configuration
```bash
# Create environment file
nano .env
```

Add the following content:
```env
NODE_ENV=production
DATABASE_URL=postgresql://fish_user:your_secure_password@localhost:5432/fish_trading
SESSION_SECRET=your_very_secure_session_secret_here
PORT=3000
```

### 3.5 Database Migration
```bash
# Run database migration
npm run db:push
```

## Step 4: PM2 Process Management

### 4.1 Create PM2 Ecosystem File
```bash
nano ecosystem.config.js
```

Content:
```javascript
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
```

### 4.2 Start Application with PM2
```bash
# Start the application
pm2 start ecosystem.config.js

# Save PM2 configuration
pm2 save

# Setup PM2 to start on boot
pm2 startup
# Follow the command it shows
```

## Step 5: Nginx Configuration

### 5.1 Create Nginx Configuration
```bash
sudo nano /etc/nginx/sites-available/fish-trading
```

Content:
```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;  # Replace with your domain or VPS IP
    
    # Serve static files
    location / {
        root /var/www/fish-trading/dist/public;
        try_files $uri $uri/ /index.html;
        
        # Security headers
        add_header X-Frame-Options "SAMEORIGIN" always;
        add_header X-XSS-Protection "1; mode=block" always;
        add_header X-Content-Type-Options "nosniff" always;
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
    }
    
    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript;
}
```

### 5.2 Enable the Site
```bash
# Enable the site
sudo ln -s /etc/nginx/sites-available/fish-trading /etc/nginx/sites-enabled/

# Remove default site
sudo rm /etc/nginx/sites-enabled/default

# Test Nginx configuration
sudo nginx -t

# Restart Nginx
sudo systemctl restart nginx
```

## Step 6: SSL Certificate (Optional but Recommended)

### 6.1 Install Certbot
```bash
sudo apt install certbot python3-certbot-nginx -y
```

### 6.2 Get SSL Certificate
```bash
# Replace with your domain
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

## Step 7: Firewall Configuration

```bash
# Enable firewall
sudo ufw enable

# Allow SSH
sudo ufw allow ssh

# Allow HTTP and HTTPS
sudo ufw allow 'Nginx Full'

# Check status
sudo ufw status
```

## Step 8: File Permissions

```bash
# Set proper ownership
sudo chown -R www-data:www-data /var/www/fish-trading
sudo chmod -R 755 /var/www/fish-trading
```

## Step 9: Monitoring and Maintenance

### 9.1 Check Application Status
```bash
# Check PM2 processes
pm2 status

# Check application logs
pm2 logs fish-trading-pos

# Check Nginx status
sudo systemctl status nginx

# Check PostgreSQL status
sudo systemctl status postgresql
```

### 9.2 Restart Services
```bash
# Restart application
pm2 restart fish-trading-pos

# Restart Nginx
sudo systemctl restart nginx

# Restart PostgreSQL
sudo systemctl restart postgresql
```

## Step 10: Backup Strategy

### 10.1 Database Backup
```bash
# Create backup script
nano /home/backup-db.sh
```

Content:
```bash
#!/bin/bash
BACKUP_DIR="/home/backups"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p $BACKUP_DIR

# Database backup
pg_dump -h localhost -U fish_user fish_trading > $BACKUP_DIR/fish_trading_$DATE.sql

# Keep only last 7 days of backups
find $BACKUP_DIR -name "fish_trading_*.sql" -mtime +7 -delete
```

```bash
# Make executable
chmod +x /home/backup-db.sh

# Add to crontab for daily backup
crontab -e
# Add: 0 2 * * * /home/backup-db.sh
```

## Troubleshooting

### Common Issues:
1. **Port 3000 not accessible**: Check firewall and Nginx configuration
2. **Database connection error**: Verify PostgreSQL is running and credentials are correct
3. **PM2 not starting**: Check the ecosystem.config.js and application logs
4. **Static files not loading**: Verify Nginx configuration and file permissions

### Useful Commands:
```bash
# Check all running processes
sudo netstat -tlnp

# Check disk space
df -h

# Check memory usage
free -h

# Check system logs
sudo journalctl -f
```

## Production Checklist

- [ ] PostgreSQL configured with secure password
- [ ] Environment variables set correctly
- [ ] PM2 process running and auto-restart enabled
- [ ] Nginx configured and running
- [ ] SSL certificate installed (if using domain)
- [ ] Firewall configured
- [ ] Regular backup scheduled
- [ ] Application accessible via browser
- [ ] All features tested in production environment

## Domain Configuration

If you have a domain name:
1. Point your domain's A record to your VPS IP
2. Update the Nginx configuration with your domain name
3. Install SSL certificate using Certbot

Your fish trading POS application will be accessible at:
- HTTP: `http://your-domain.com` or `http://your-vps-ip`
- HTTPS: `https://your-domain.com` (after SSL setup)

## Support

If you encounter issues during deployment:
1. Check the application logs: `pm2 logs fish-trading-pos`
2. Check Nginx logs: `sudo tail -f /var/log/nginx/error.log`
3. Check system logs: `sudo journalctl -f`