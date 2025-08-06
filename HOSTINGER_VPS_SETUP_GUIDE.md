# Hostinger VPS Configuration for Fish Trading POS

## Prerequisites
- Hostinger VPS with Ubuntu 20.04+ or CentOS 7+
- Root or sudo access
- Domain name (optional but recommended)

## Step 1: Initial VPS Setup

### Connect to Your VPS
```bash
# Use the credentials provided by Hostinger
ssh root@your-server-ip
# OR if you have a regular user:
ssh your-username@your-server-ip
```

### Update System
```bash
# Update package repositories
sudo apt update && sudo apt upgrade -y

# Install essential tools
sudo apt install curl wget git nano htop ufw -y
```

### Configure Firewall
```bash
# Enable UFW firewall
sudo ufw enable

# Allow essential ports
sudo ufw allow 22      # SSH
sudo ufw allow 80      # HTTP
sudo ufw allow 443     # HTTPS (for SSL)
sudo ufw allow 3000    # Application port (temporary)

# Check firewall status
sudo ufw status
```

## Step 2: Install Required Software

### Install Node.js 20
```bash
# Add NodeSource repository
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -

# Install Node.js
sudo apt-get install -y nodejs

# Verify installation
node --version  # Should show v20.x.x
npm --version
```

### Install PostgreSQL
```bash
# Install PostgreSQL
sudo apt install postgresql postgresql-contrib -y

# Start and enable PostgreSQL
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Check status
sudo systemctl status postgresql
```

### Install PM2 (Process Manager)
```bash
# Install PM2 globally
sudo npm install -g pm2

# Verify installation
pm2 --version
```

### Install Nginx (Web Server)
```bash
# Install Nginx
sudo apt install nginx -y

# Start and enable Nginx
sudo systemctl start nginx
sudo systemctl enable nginx

# Check status
sudo systemctl status nginx
```

## Step 3: Database Configuration

### Create Database and User
```bash
# Switch to postgres user
sudo -u postgres psql

# In PostgreSQL prompt, run these commands:
CREATE DATABASE fish_trading;
CREATE USER fish_user WITH ENCRYPTED PASSWORD 'YourSecurePassword123!';
GRANT ALL PRIVILEGES ON DATABASE fish_trading TO fish_user;
ALTER USER fish_user CREATEDB;
\q
```

### Test Database Connection
```bash
# Test connection
psql -h localhost -U fish_user -d fish_trading
# Enter password when prompted
# Type \q to exit
```

## Step 4: Deploy Application

### Create Application Directory
```bash
# Create web directory
sudo mkdir -p /var/www/fish-trading
sudo chown -R $USER:$USER /var/www/fish-trading
cd /var/www/fish-trading
```

### Upload and Extract Application
```bash
# Method 1: Using SCP from your local machine
# scp fish-trading-pos-deployment.tar.gz user@server-ip:/var/www/fish-trading/

# Method 2: Download if uploaded to cloud storage
# wget https://your-storage-url/fish-trading-pos-deployment.tar.gz

# Extract the deployment package
tar -xzf fish-trading-pos-deployment.tar.gz

# Set proper permissions
sudo chown -R www-data:www-data /var/www/fish-trading
sudo chmod -R 755 /var/www/fish-trading
```

### Configure Environment Variables
```bash
# Create environment file
cd /var/www/fish-trading
sudo nano .env
```

Add these configurations:
```env
# Database Configuration
DATABASE_URL=postgresql://fish_user:YourSecurePassword123!@localhost:5432/fish_trading

# Application Settings
NODE_ENV=production
PORT=3000

# MTech WhatsApp API (Your working credentials)
GUPSHUP_API_KEY=688c6784c9183
GUPSHUP_APP_ID=688C69DADB1E2

# Anthropic AI for OCR (Get from https://console.anthropic.com/)
ANTHROPIC_API_KEY=your_anthropic_api_key_here

# Session Secret (Generate a random string)
SESSION_SECRET=your_very_long_random_session_secret_here

# Email Configuration (Optional - for notifications)
SENDGRID_API_KEY=your_sendgrid_key_here
```

### Install Dependencies and Build
```bash
# Install production dependencies
sudo npm install --production

# Build the application
sudo npm run build

# Run database migrations
sudo npm run db:push
```

## Step 5: Configure PM2

### Create PM2 Ecosystem File
```bash
# Create PM2 configuration
sudo nano ecosystem.config.js
```

Add this configuration:
```javascript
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
    error_file: './logs/err.log',
    out_file: './logs/out.log',
    log_file: './logs/combined.log',
    time: true
  }]
};
```

### Start Application with PM2
```bash
# Create logs directory
sudo mkdir -p logs

# Start application
sudo pm2 start ecosystem.config.js

# Save PM2 configuration
sudo pm2 save

# Setup PM2 to start on boot
sudo pm2 startup systemd
# Follow the instructions provided by the command

# Check application status
sudo pm2 status
sudo pm2 logs fish-trading-pos
```

## Step 6: Configure Nginx

### Create Nginx Configuration
```bash
# Create Nginx site configuration
sudo nano /etc/nginx/sites-available/fish-trading
```

Add this configuration:
```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;  # Replace with your domain or server IP
    
    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml application/xml+rss text/javascript;
    
    # Main application
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_redirect off;
    }
    
    # Static files (if any)
    location /static {
        alias /var/www/fish-trading/client/dist;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

### Enable Nginx Site
```bash
# Enable the site
sudo ln -s /etc/nginx/sites-available/fish-trading /etc/nginx/sites-enabled/

# Remove default site (optional)
sudo rm /etc/nginx/sites-enabled/default

# Test Nginx configuration
sudo nginx -t

# Restart Nginx
sudo systemctl restart nginx
```

## Step 7: SSL Certificate (Recommended)

### Install Certbot
```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx -y

# Get SSL certificate (replace with your domain)
sudo certbot --nginx -d your-domain.com -d www.your-domain.com

# Test automatic renewal
sudo certbot renew --dry-run
```

## Step 8: Final Configuration

### Set Up Log Rotation
```bash
# Create logrotate configuration
sudo nano /etc/logrotate.d/fish-trading
```

Add:
```
/var/www/fish-trading/logs/*.log {
    daily
    missingok
    rotate 14
    compress
    create 644 www-data www-data
    postrotate
        pm2 reload fish-trading-pos
    endscript
}
```

### Create Backup Script
```bash
# Create backup directory
sudo mkdir -p /var/backups/fish-trading

# Create backup script
sudo nano /usr/local/bin/backup-fish-trading.sh
```

Add backup script:
```bash
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
BACKUP_DIR="/var/backups/fish-trading"

# Database backup
pg_dump -h localhost -U fish_user fish_trading > $BACKUP_DIR/db_backup_$DATE.sql

# Application files backup
tar -czf $BACKUP_DIR/app_backup_$DATE.tar.gz /var/www/fish-trading

# Keep only last 7 backups
find $BACKUP_DIR -name "*.sql" -mtime +7 -delete
find $BACKUP_DIR -name "*.tar.gz" -mtime +7 -delete

echo "Backup completed: $DATE"
```

Make it executable:
```bash
sudo chmod +x /usr/local/bin/backup-fish-trading.sh
```

### Set Up Cron for Backups
```bash
# Edit crontab
sudo crontab -e

# Add daily backup at 2 AM
0 2 * * * /usr/local/bin/backup-fish-trading.sh
```

## Step 9: Access Your Application

### Test Application
```bash
# Check if application is running
curl http://localhost:3000

# Check Nginx is serving
curl http://your-domain.com
# OR
curl http://your-server-ip
```

### Default Login Credentials
- **URL:** `http://your-domain.com` or `http://your-server-ip`
- **Username:** `admin`
- **Password:** `password123`

**Important:** Change the default password immediately after first login!

## Step 10: Monitoring and Maintenance

### Useful Commands
```bash
# Check application status
sudo pm2 status
sudo pm2 logs fish-trading-pos

# Restart application
sudo pm2 restart fish-trading-pos

# Monitor system resources
htop

# Check database connections
sudo -u postgres psql -c "SELECT * FROM pg_stat_activity WHERE datname='fish_trading';"

# Check Nginx access logs
sudo tail -f /var/log/nginx/access.log

# Check system logs
sudo journalctl -u nginx -f
sudo journalctl -u postgresql -f
```

### Performance Monitoring
```bash
# Install monitoring tools
sudo apt install iotop nethogs -y

# Monitor disk I/O
sudo iotop

# Monitor network traffic
sudo nethogs

# Check disk space
df -h

# Check memory usage
free -h
```

## Troubleshooting

### Common Issues and Solutions

**Application not starting:**
```bash
# Check PM2 logs
sudo pm2 logs fish-trading-pos

# Check if port is in use
sudo netstat -tulpn | grep :3000

# Restart PM2
sudo pm2 restart fish-trading-pos
```

**Database connection issues:**
```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Check if database exists
sudo -u postgres psql -l | grep fish_trading

# Test connection
psql -h localhost -U fish_user -d fish_trading
```

**Nginx issues:**
```bash
# Check Nginx status
sudo systemctl status nginx

# Test configuration
sudo nginx -t

# Check error logs
sudo tail -f /var/log/nginx/error.log
```

## Security Checklist

- [ ] Firewall configured with minimal open ports
- [ ] Strong database passwords set
- [ ] SSH key authentication enabled (disable password auth)
- [ ] SSL certificate installed
- [ ] Regular backups configured
- [ ] Log rotation set up
- [ ] Default application passwords changed
- [ ] System packages updated regularly

## Performance Optimization

### For High Traffic
```bash
# Increase PM2 instances
sudo pm2 scale fish-trading-pos 4

# Optimize PostgreSQL
sudo nano /etc/postgresql/*/main/postgresql.conf
# Increase shared_buffers, effective_cache_size

# Optimize Nginx
sudo nano /etc/nginx/nginx.conf
# Increase worker_processes, worker_connections
```

Your Hostinger VPS is now fully configured and ready to run the Fish Trading POS system in production!