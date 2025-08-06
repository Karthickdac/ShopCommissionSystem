# 🚀 Fish Trading POS - Hostinger VPS Deployment Guide

## Quick Deploy (Automated)

### Method 1: One-Click Deploy Script

1. **Connect to your Hostinger VPS:**
   ```bash
   ssh your-username@your-server-ip
   ```

2. **Download and run the deployment script:**
   ```bash
   curl -O https://raw.githubusercontent.com/your-repo/fish-trading-pos/main/deploy-to-hostinger.sh
   chmod +x deploy-to-hostinger.sh
   ./deploy-to-hostinger.sh
   ```

3. **Upload your application files when prompted:**
   ```bash
   # From your local machine:
   scp -r /path/to/fish-trading-pos/* your-username@your-server-ip:/var/www/fish-trading/
   ```

4. **Update environment variables:**
   ```bash
   nano /var/www/fish-trading/.env
   ```
   
   Add your API keys:
   ```env
   # MTech WhatsApp API
   GUPSHUP_API_KEY=your_mtech_api_key
   GUPSHUP_APP_ID=688C69DADB1E2
   
   # Anthropic AI for OCR
   ANTHROPIC_API_KEY=your_anthropic_key
   ```

5. **Restart the application:**
   ```bash
   pm2 restart fish-trading-pos
   ```

## Manual Deployment Steps

### Prerequisites
- Hostinger VPS with Ubuntu 20.04+ 
- Root or sudo access
- Domain name (optional)

### Step 1: Server Preparation
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install required software
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs postgresql postgresql-contrib nginx git

# Install PM2
sudo npm install -g pm2
```

### Step 2: Database Setup
```bash
# Start PostgreSQL
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Create database and user
sudo -u postgres psql << EOF
CREATE DATABASE fish_trading;
CREATE USER fish_user WITH ENCRYPTED PASSWORD 'your_secure_password_here';
GRANT ALL PRIVILEGES ON DATABASE fish_trading TO fish_user;
GRANT ALL ON SCHEMA public TO fish_user;
\q
EOF
```

### Step 3: Application Deployment
```bash
# Create application directory
sudo mkdir -p /var/www/fish-trading
sudo chown $USER:$USER /var/www/fish-trading

# Upload your files (use SCP, SFTP, or Git)
cd /var/www/fish-trading
# Your application files should be here

# Install dependencies
npm install

# Build the application
npm run build
```

### Step 4: Environment Configuration
```bash
# Create .env file
cat > .env << 'EOF'
NODE_ENV=production
DATABASE_URL=postgresql://fish_user:your_secure_password_here@localhost:5432/fish_trading
SESSION_SECRET=your_very_long_random_session_secret_here
PORT=3000

# MTech WhatsApp API Configuration
GUPSHUP_API_KEY=your_mtech_api_key
GUPSHUP_APP_ID=688C69DADB1E2

# Anthropic AI for OCR
ANTHROPIC_API_KEY=your_anthropic_key
EOF

# Run database migration
npm run db:push
```

### Step 5: PM2 Configuration
```bash
# Create PM2 ecosystem file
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
    }
  }]
};
EOF

# Start application
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### Step 6: Nginx Configuration
```bash
# Create Nginx site configuration
sudo tee /etc/nginx/sites-available/fish-trading << 'EOF'
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;  # Replace with your domain or _
    
    client_max_body_size 50M;
    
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
        
        # Increase timeout
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
    
    # Gzip compression
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript;
}
EOF

# Enable the site
sudo ln -s /etc/nginx/sites-available/fish-trading /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

### Step 7: SSL Certificate (Optional)
```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx -y

# Get SSL certificate (replace with your domain)
sudo certbot --nginx -d your-domain.com -d www.your-domain.com
```

### Step 8: Firewall Setup
```bash
sudo ufw enable
sudo ufw allow ssh
sudo ufw allow 'Nginx Full'
```

### Step 9: File Permissions
```bash
sudo chown -R $USER:www-data /var/www/fish-trading
sudo chmod -R 755 /var/www/fish-trading
```

## Application Access

After deployment, your Fish Trading POS will be available at:
- **HTTP:** `http://your-server-ip` or `http://your-domain.com`
- **HTTPS:** `https://your-domain.com` (after SSL setup)

### Default Login Credentials
- **Username:** `admin`
- **Password:** `password123`

⚠️ **Important:** Change the default password after first login!

## API Keys Configuration

### MTech WhatsApp API
1. Login to your MTech dashboard
2. Get your API credentials:
   - **Instance ID:** `688C69DADB1E2`
   - **Access Token:** Your provided token
3. Update in `.env` file

### Anthropic AI (for OCR features)
1. Create account at [Anthropic Console](https://console.anthropic.com)
2. Generate API key
3. Add to `.env` file

## File Upload Locations

The application handles various file uploads:
- **Customer photos:** Uploaded via customer management
- **Bill templates:** Customizable via admin panel
- **Bank statements:** CSV/PDF upload for payment processing
- **OCR receipts:** AI-powered receipt processing

## Maintenance Commands

### Check Application Status
```bash
pm2 status
pm2 logs fish-trading-pos
```

### Restart Services
```bash
# Restart application
pm2 restart fish-trading-pos

# Restart Nginx
sudo systemctl restart nginx

# Restart PostgreSQL
sudo systemctl restart postgresql
```

### View Logs
```bash
# Application logs
pm2 logs fish-trading-pos

# Nginx logs
sudo tail -f /var/log/nginx/error.log
sudo tail -f /var/log/nginx/access.log

# System logs
sudo journalctl -f
```

### Database Backup
```bash
# Manual backup
pg_dump -h localhost -U fish_user fish_trading > backup_$(date +%Y%m%d_%H%M%S).sql

# Automated daily backup is already configured at 2 AM
```

## Updating the Application

### Method 1: Git Pull (Recommended)
```bash
cd /var/www/fish-trading
git pull origin main
npm install
npm run build
pm2 restart fish-trading-pos
```

### Method 2: File Upload
```bash
# Upload new files via SCP
scp -r /path/to/updated/files/* user@server:/var/www/fish-trading/
cd /var/www/fish-trading
npm install
npm run build
pm2 restart fish-trading-pos
```

## Troubleshooting

### Common Issues

1. **Application not starting:**
   ```bash
   pm2 logs fish-trading-pos
   # Check for errors and fix accordingly
   ```

2. **Database connection error:**
   ```bash
   # Check PostgreSQL status
   sudo systemctl status postgresql
   
   # Verify database credentials in .env
   nano /var/www/fish-trading/.env
   ```

3. **Static files not loading:**
   ```bash
   # Check Nginx configuration
   sudo nginx -t
   
   # Verify file permissions
   ls -la /var/www/fish-trading/dist/public
   ```

4. **Port 3000 already in use:**
   ```bash
   # Check what's using the port
   sudo netstat -tlnp | grep :3000
   
   # Kill the process or change port in .env
   ```

### Health Checks
```bash
# Check all services
sudo systemctl status nginx postgresql
pm2 status

# Check disk space
df -h

# Check memory usage
free -h

# Check network connectivity
curl http://localhost:3000/api/user
```

## Security Recommendations

1. **Change default credentials** immediately after deployment
2. **Use strong database passwords**
3. **Enable SSL/HTTPS** for production
4. **Regular security updates:**
   ```bash
   sudo apt update && sudo apt upgrade
   ```
5. **Monitor logs** regularly for suspicious activity
6. **Backup data** regularly (automated backup is configured)

## Performance Optimization

### For High Traffic
1. **Scale PM2 instances:**
   ```javascript
   // In ecosystem.config.js
   instances: 'max'  // Use all CPU cores
   ```

2. **Enable Nginx caching:**
   ```nginx
   # Add to Nginx config
   proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=api_cache:10m max_size=10g inactive=60m use_temp_path=off;
   ```

3. **Database optimization:**
   ```sql
   -- Add indexes for frequently queried columns
   CREATE INDEX idx_customers_name ON customers(name);
   CREATE INDEX idx_sales_date ON sales(sale_date);
   ```

## Support

If you encounter issues during deployment:
1. Check the logs using commands above
2. Refer to the troubleshooting section
3. Ensure all prerequisites are met
4. Verify API credentials are correct

## Backup and Recovery

### Automated Backups
- **Database:** Daily at 2:00 AM
- **Application:** Daily at 2:00 AM  
- **Retention:** 7 days
- **Location:** `/home/backups/fish-trading/`

### Manual Recovery
```bash
# Restore database
psql -h localhost -U fish_user -d fish_trading < backup_file.sql

# Restore application
tar -xzf app_backup.tar.gz -C /var/www/
pm2 restart fish-trading-pos
```

---

🎉 **Congratulations!** Your Fish Trading POS system is now ready for production use on Hostinger VPS!