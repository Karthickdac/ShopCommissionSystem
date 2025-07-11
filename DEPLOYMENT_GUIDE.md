# Fish Trading POS System - Deployment Guide

## Overview
This is a comprehensive fish trading Point of Sale (POS) system built with TypeScript, React, Express.js, and PostgreSQL. The system supports Tamil and English languages and is designed for fish trading businesses operating on a commission basis.

## System Requirements

### Server Requirements
- Node.js 18 or higher
- PostgreSQL 12 or higher
- Minimum 1GB RAM
- 10GB disk space

### Environment Setup
1. **Production Server** (Ubuntu/CentOS/Debian)
2. **Domain Name** with SSL certificate
3. **PostgreSQL Database** (local or cloud like Neon, Supabase, AWS RDS)

## Environment Variables

Create a `.env` file in the root directory with the following variables:

```env
# Database Configuration
DATABASE_URL=postgresql://username:password@host:port/database_name

# Session Configuration  
SESSION_SECRET=your-strong-session-secret-here

# Node Environment
NODE_ENV=production

# Server Configuration
PORT=5000
```

## Deployment Steps

### 1. Server Setup

#### Ubuntu/Debian:
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 18+
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PostgreSQL (if hosting database locally)
sudo apt install postgresql postgresql-contrib -y

# Install PM2 for process management
sudo npm install -g pm2

# Install Nginx for reverse proxy
sudo apt install nginx -y
```

#### CentOS/RHEL:
```bash
# Update system
sudo yum update -y

# Install Node.js 18+
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo yum install -y nodejs

# Install PostgreSQL
sudo yum install postgresql-server postgresql-contrib -y
sudo postgresql-setup initdb
sudo systemctl enable postgresql
sudo systemctl start postgresql

# Install PM2
sudo npm install -g pm2

# Install Nginx
sudo yum install nginx -y
```

### 2. Database Setup

#### Option A: Local PostgreSQL
```bash
# Create database and user
sudo -u postgres psql
CREATE DATABASE fish_trading_pos;
CREATE USER pos_user WITH ENCRYPTED PASSWORD 'secure_password';
GRANT ALL PRIVILEGES ON DATABASE fish_trading_pos TO pos_user;
\q
```

#### Option B: Cloud Database (Recommended)
- **Neon**: https://neon.tech (Free tier available)
- **Supabase**: https://supabase.com (Free tier available)
- **AWS RDS**: https://aws.amazon.com/rds/
- **Google Cloud SQL**: https://cloud.google.com/sql

### 3. Application Deployment

```bash
# Create application directory
sudo mkdir -p /var/www/fish-trading-pos
cd /var/www/fish-trading-pos

# Clone or upload your application files
# (Upload all files from your project directory)

# Install dependencies
npm install

# Create environment file
sudo nano .env
# Add your environment variables here

# Build the application
npm run build

# Setup database schema
npm run db:push

# Test the application
npm run start

# Setup PM2 for production
pm2 start dist/index.js --name "fish-trading-pos"
pm2 save
pm2 startup
```

### 4. Nginx Configuration

Create Nginx configuration file:

```bash
sudo nano /etc/nginx/sites-available/fish-trading-pos
```

Add the following configuration:

```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;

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
}
```

Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/fish-trading-pos /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 5. SSL Certificate (Let's Encrypt)

```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx -y

# Obtain SSL certificate
sudo certbot --nginx -d your-domain.com -d www.your-domain.com

# Test auto-renewal
sudo certbot renew --dry-run
```

### 6. Firewall Configuration

```bash
# Ubuntu/Debian
sudo ufw allow 22    # SSH
sudo ufw allow 80    # HTTP
sudo ufw allow 443   # HTTPS
sudo ufw enable

# CentOS/RHEL
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --permanent --add-service=http
sudo firewall-cmd --permanent --add-service=https
sudo firewall-cmd --reload
```

## Database Migration

The application uses Drizzle ORM. To set up the database schema:

```bash
# Push schema to database
npm run db:push
```

## Default User Account

After deployment, create an admin user by registering through the application interface at `/auth`.

## Monitoring and Maintenance

### PM2 Monitoring
```bash
# View application status
pm2 status

# View logs
pm2 logs fish-trading-pos

# Restart application
pm2 restart fish-trading-pos

# Monitor CPU/Memory usage
pm2 monit
```

### Database Backup
```bash
# Create backup script
sudo nano /usr/local/bin/backup-fish-trading.sh
```

Add backup script:
```bash
#!/bin/bash
DATE=$(date +"%Y%m%d_%H%M%S")
BACKUP_DIR="/var/backups/fish-trading-pos"
mkdir -p $BACKUP_DIR

pg_dump $DATABASE_URL > "$BACKUP_DIR/backup_$DATE.sql"

# Keep only last 7 days of backups
find $BACKUP_DIR -name "backup_*.sql" -mtime +7 -delete
```

Make executable and add to cron:
```bash
sudo chmod +x /usr/local/bin/backup-fish-trading.sh
sudo crontab -e
# Add: 0 2 * * * /usr/local/bin/backup-fish-trading.sh
```

## Security Considerations

1. **Strong Passwords**: Use strong passwords for database and session secrets
2. **Regular Updates**: Keep Node.js, PostgreSQL, and system packages updated
3. **Firewall**: Only open necessary ports
4. **Backup**: Regular database backups to secure location
5. **SSL**: Always use HTTPS in production
6. **Session Security**: Use secure session configuration

## Troubleshooting

### Common Issues

1. **Application won't start**:
   - Check `.env` file configuration
   - Verify database connection
   - Check PM2 logs: `pm2 logs fish-trading-pos`

2. **Database connection errors**:
   - Verify DATABASE_URL format
   - Check database server status
   - Ensure user has proper permissions

3. **502 Bad Gateway**:
   - Check if application is running: `pm2 status`
   - Verify Nginx configuration
   - Check application logs

### Support

For technical support or customization requests, contact your development team.

## License

This software is proprietary. All rights reserved.