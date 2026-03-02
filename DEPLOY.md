# Fish Market PRO — Hostinger VPS Deployment Guide

## Overview
- **App Port**: 2000 (as configured)  
- **Your VPS already uses**: 3000 and 4000
- **Database**: PostgreSQL (self-hosted on VPS)

---

## Step 1: Download the Deployment Package

From this Replit app, download:
1. `fish-market-pro-vps-deploy.tar.gz` — Full app package (2.9MB)
2. `master-data.sql` — Your database with all shop/customer/product data

---

## Step 2: Run the Setup Script on Your VPS

SSH into your VPS and run:

```bash
# Upload setup-vps.sh to your VPS first, then:
bash setup-vps.sh
```

This script automatically:
- Installs Node.js 20
- Installs PostgreSQL
- Creates the database and user
- Installs PM2 (process manager)
- Opens port 2000 in the firewall

---

## Step 3: Upload and Extract the App

```bash
# Upload the package to your VPS (from your local machine)
scp fish-market-pro-vps-deploy.tar.gz root@YOUR_VPS_IP:/var/www/

# SSH into VPS and extract
cd /var/www
tar -xzf fish-market-pro-vps-deploy.tar.gz -C fish-market-pro
cd fish-market-pro
```

---

## Step 4: Configure Environment

```bash
# Create .env from the example
cp .env.example .env

# Edit with your actual values
nano .env
```

Your `.env` file should look like:
```env
DATABASE_URL=postgresql://fishmarket:YOUR_DB_PASSWORD@localhost:5432/fishmarket_pro
PORT=2000
NODE_ENV=production
SESSION_SECRET=your-very-long-random-string-here
MTECH_INSTANCE_ID=691C93EA3B9BB
MTECH_API_KEY=your-mtech-key
```

> **Generate SESSION_SECRET:**
> ```bash
> node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
> ```

---

## Step 5: Install Dependencies and Build

```bash
cd /var/www/fish-market-pro

# Install all dependencies
npm install

# Build the production app
node build-production.js

# This creates:
#   dist/index.js       — Backend server
#   server/public/      — Frontend files (HTML/CSS/JS)
```

---

## Step 6: Setup Database Schema

```bash
# Push the database schema (creates all tables)
npm run db:push

# If it asks about constraints, press Enter (select "No, add without truncating")
```

---

## Step 7: Import Your Master Data

```bash
# Import all shops, customers, products, suppliers etc.
psql -U fishmarket -d fishmarket_pro -f master-data.sql

# You should see output like:
# INSERT 0 1
# INSERT 0 1
# ... (one per record)
```

---

## Step 8: Start the App with PM2

```bash
# Start the app
pm2 start ecosystem.config.cjs

# Check it's running
pm2 status

# View logs
pm2 logs fish-market-pro

# Save so it auto-starts on reboot
pm2 save
pm2 startup
```

---

## Step 9: Verify It Works

```bash
# Test the app is responding
curl http://localhost:2000/api/shops

# You should see your shop data as JSON
```

Open in browser: **http://YOUR_VPS_IP:2000**

---

## Login Credentials (same as Replit)

| User | Password | Shop |
|------|----------|------|
| superadmin | Kathir@143 | Super (all shops) |
| kmm | 123 | Shop 1 |
| Veera | Rm@1234 | Shop 2 |
| nm | nm@123 | Shop 4 |

---

## Optional: Nginx Reverse Proxy

If you want to serve the app through Nginx (recommended for production):

```nginx
# /etc/nginx/sites-available/fish-market-pro
server {
    listen 80;
    server_name your-domain.com;  # or your VPS IP

    location / {
        proxy_pass http://localhost:2000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
# Enable the site
ln -s /etc/nginx/sites-available/fish-market-pro /etc/nginx/sites-enabled/
nginx -t
systemctl reload nginx
```

---

## PM2 Management Commands

```bash
pm2 status              # Check status
pm2 logs fish-market-pro  # View live logs
pm2 restart fish-market-pro  # Restart app
pm2 stop fish-market-pro     # Stop app
pm2 delete fish-market-pro   # Remove from PM2
```

---

## Troubleshooting

**App won't start:**
```bash
pm2 logs fish-market-pro --lines 50
# Look for DATABASE_URL or PORT errors
```

**Database connection failed:**
```bash
# Test database connection
psql -U fishmarket -d fishmarket_pro -c "SELECT 1;"
```

**Port 2000 not accessible:**
```bash
# Check if app is listening
netstat -tlnp | grep 2000
# Check firewall
ufw status
ufw allow 2000/tcp
```

**To update the app later:**
1. Build new version in Replit
2. Download new `fish-market-pro-vps-deploy.tar.gz`
3. Upload to VPS, extract, run `npm run db:push`
4. `pm2 restart fish-market-pro`
