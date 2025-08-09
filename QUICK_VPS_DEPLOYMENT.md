# Quick VPS Deployment Guide

## Prerequisites on Your Hostinger VPS

Your VPS should have:
- Ubuntu 20.04+ or Debian 11+
- At least 2GB RAM
- 20GB storage
- Root or sudo access
- Internet connection

## Step-by-Step Deployment

### 1. Download the Files
```bash
# Download the deployment package to your VPS
wget https://workspace.searusifoods.replit.dev/download/fish-trading-pos-deployment.tar.gz

# Download the deployment script
wget https://raw.githubusercontent.com/your-repo/vps-deploy-script.sh
```

### 2. Make Script Executable
```bash
chmod +x vps-deploy-script.sh
```

### 3. Run the Deployment Script
```bash
# For IP-based access (no domain)
./vps-deploy-script.sh

# For domain-based access with SSL
./vps-deploy-script.sh yourdomain.com
```

### 4. Wait for Completion
The script will automatically:
- Install Node.js, PostgreSQL, Nginx, PM2
- Setup the database
- Configure the application
- Start all services
- Setup firewall and security

### 5. Access Your System
After successful deployment:
- **URL:** `http://your-server-ip` or `https://yourdomain.com`
- **Username:** `admin`
- **Password:** `password123`

## What the Script Does

### System Setup
- Updates system packages
- Installs Node.js 20.x
- Installs PostgreSQL database
- Installs Nginx web server
- Installs PM2 process manager

### Application Setup
- Creates application directory `/var/www/fish-trading`
- Extracts deployment package
- Installs dependencies
- Creates production environment file
- Runs database migrations
- Builds the application

### Production Configuration
- Configures Nginx reverse proxy
- Sets up PM2 cluster mode
- Configures firewall (UFW)
- Sets up SSL certificate (if domain provided)
- Enables automatic startup

### Security Features
- Database with secure credentials
- Firewall configuration (ports 22, 80, 443)
- Nginx security headers
- SSL/HTTPS support
- Process isolation

## Manual Commands (If Needed)

### Check Service Status
```bash
# Check application
pm2 status
pm2 logs fish-trading-pos

# Check web server
sudo systemctl status nginx

# Check database
sudo systemctl status postgresql
```

### Restart Services
```bash
# Restart application
pm2 restart fish-trading-pos

# Restart web server
sudo systemctl restart nginx

# Restart database
sudo systemctl restart postgresql
```

### View Logs
```bash
# Application logs
pm2 logs

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# System logs
journalctl -u nginx -f
```

### Database Access
```bash
# Connect to database
sudo -u postgres psql fish_trading_db

# Check database status
sudo -u postgres psql -c "\l"
```

## Post-Deployment Setup

### 1. Change Admin Password
- Login to the system
- Go to User Management
- Change admin password from default

### 2. Configure API Keys (Optional)
Edit `/var/www/fish-trading/.env`:
```bash
# Email notifications
SENDGRID_API_KEY=your_sendgrid_key

# OCR functionality  
ANTHROPIC_API_KEY=your_anthropic_key
```

### 3. Test All Features
- Login and create test sale
- Test WhatsApp notifications
- Generate and print reports
- Test customer management

## Troubleshooting

### Application Won't Start
```bash
# Check PM2 status
pm2 status

# View error logs
pm2 logs fish-trading-pos --err

# Restart application
pm2 restart fish-trading-pos
```

### Database Connection Issues
```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Test database connection
sudo -u postgres psql fish_trading_db -c "SELECT 1;"

# Check environment variables
cat /var/www/fish-trading/.env | grep DATABASE_URL
```

### Nginx Issues
```bash
# Test configuration
sudo nginx -t

# Check status
sudo systemctl status nginx

# Restart nginx
sudo systemctl restart nginx
```

### Firewall Issues
```bash
# Check firewall status
sudo ufw status

# Allow specific ports
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

## Performance Optimization

### For High Traffic
Edit `/var/www/fish-trading/ecosystem.config.js`:
```javascript
instances: 4,  // Increase based on CPU cores
max_memory_restart: '2G'  // Increase memory limit
```

### Database Optimization
```sql
-- Connect to database
sudo -u postgres psql fish_trading_db

-- Optimize settings
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
SELECT pg_reload_conf();
```

## Backup Strategy

### Database Backup
```bash
# Create backup
sudo -u postgres pg_dump fish_trading_db > backup_$(date +%Y%m%d).sql

# Restore backup
sudo -u postgres psql fish_trading_db < backup_20250809.sql
```

### File Backup
```bash
# Backup application
tar -czf fish-trading-backup-$(date +%Y%m%d).tar.gz /var/www/fish-trading
```

## Support

- All documentation is in `/var/www/fish-trading/docs/`
- System logs are in `/var/log/`
- Application logs via `pm2 logs`
- Configuration files in `/var/www/fish-trading/`

Your Fish Trading POS system is now production-ready and fully operational!