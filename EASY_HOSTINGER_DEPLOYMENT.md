# Easy Hostinger VPS Deployment - Fish Trading POS
## Simple Steps for Non-Technical Users

### What You Need
- Hostinger VPS account (any plan works)
- The deployment file: `fish-trading-pos-deployment.tar.gz`
- 30 minutes of your time

---

## Step 1: Access Your Server
1. **Log into your Hostinger account**
2. **Go to VPS section** and find your server
3. **Click "Access"** or "SSH Details"
4. **Copy the login details** (IP address, username, password)
5. **Open the browser-based terminal** (Hostinger provides this) OR use any SSH app

---

## Step 2: Prepare Your Server (Copy & Paste Commands)

**Connect to your server** and run these commands one by one:

### Update your server:
```bash
sudo apt update && sudo apt upgrade -y
```
*Wait for this to complete (2-3 minutes)*

### Install required software:
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs postgresql postgresql-contrib nginx
sudo npm install -g pm2
```
*This takes 5-10 minutes*

### Start services:
```bash
sudo systemctl start postgresql nginx
sudo systemctl enable postgresql nginx
```

---

## Step 3: Set Up Database

**Run this command and follow the prompts:**
```bash
sudo -u postgres createdb fish_trading
sudo -u postgres createuser fish_user
sudo -u postgres psql -c "ALTER USER fish_user WITH ENCRYPTED PASSWORD 'SecurePass123';"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE fish_trading TO fish_user;"
```

---

## Step 4: Upload Your Application

### Method A: Using Hostinger File Manager (Easiest)
1. **Download** `fish-trading-pos-deployment.tar.gz` from this workspace
2. **Log into Hostinger Control Panel**
3. **Open File Manager**
4. **Navigate to** `/var/www/` folder
5. **Upload** the deployment file
6. **Right-click** the file → **Extract**
7. **Rename** the extracted folder to `fish-trading`

### Method B: Using Terminal Commands
```bash
# Create directory
sudo mkdir -p /var/www/fish-trading
cd /var/www/fish-trading

# If you have the file on your computer, upload it:
# (Replace 'your-file-path' with actual path to the downloaded file)
# scp /path/to/fish-trading-pos-deployment.tar.gz username@your-server-ip:/var/www/fish-trading/

# Extract the application
sudo tar -xzf fish-trading-pos-deployment.tar.gz
sudo chown -R www-data:www-data /var/www/fish-trading
```

---

## Step 5: Configure Your Application

### Create configuration file:
```bash
cd /var/www/fish-trading
sudo nano .env
```

### Copy and paste this configuration:
```env
DATABASE_URL=postgresql://fish_user:SecurePass123@localhost:5432/fish_trading
NODE_ENV=production
PORT=3000

# WhatsApp Settings (Your working credentials)
GUPSHUP_API_KEY=688c6784c9183
GUPSHUP_APP_ID=688C69DADB1E2

# Optional: Add your OpenAI key for OCR features
ANTHROPIC_API_KEY=your_key_here

# Session security
SESSION_SECRET=my_super_secret_session_key_12345
```

**Save and exit:** Press `Ctrl+X`, then `Y`, then `Enter`

---

## Step 6: Install and Start Your Application

### Install the application:
```bash
cd /var/www/fish-trading
sudo npm install --production
sudo npm run build
sudo npm run db:push
```

### Start the application:
```bash
sudo pm2 start ecosystem.config.js
sudo pm2 save
sudo pm2 startup
```
*Copy and run the command that PM2 shows you*

---

## Step 7: Configure Web Server

### Create web server configuration:
```bash
sudo nano /etc/nginx/sites-available/fish-trading
```

### Copy and paste this configuration:
```nginx
server {
    listen 80;
    server_name your-server-ip;
    
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
**Replace `your-server-ip` with your actual server IP address**

**Save and exit:** Press `Ctrl+X`, then `Y`, then `Enter`

### Enable the configuration:
```bash
sudo ln -s /etc/nginx/sites-available/fish-trading /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

---

## Step 8: Open Your Application

1. **Open your web browser**
2. **Type your server IP address** (e.g., `http://123.456.789.123`)
3. **You should see the login page**

### Default Login:
- **Username:** `admin`
- **Password:** `password123`

**Important:** Change this password immediately after logging in!

---

## Step 9: Basic Security Setup

### Set up firewall:
```bash
sudo ufw allow 22
sudo ufw allow 80
sudo ufw allow 443
sudo ufw --force enable
```

---

## Troubleshooting

### If the website doesn't load:
```bash
# Check if application is running
sudo pm2 status

# Check web server
sudo systemctl status nginx

# Restart everything
sudo pm2 restart all
sudo systemctl restart nginx
```

### If you see database errors:
```bash
# Reset database
cd /var/www/fish-trading
sudo npm run db:push
```

### Check application logs:
```bash
sudo pm2 logs fish-trading-pos
```

---

## What You Get After Deployment

✅ **Complete Fish Trading POS System**
- 123 customers already loaded
- 25 products ready for sale
- Multi-language support (Tamil/English)
- Mobile-friendly interface

✅ **User Management**
- Admin, Cashier, Accountant, Salesman roles
- Secure login system
- Permission-based access

✅ **Business Features**
- Sales processing and billing
- Customer credit management
- Purchase order tracking
- Supplier management
- WhatsApp notifications
- Complete reporting system

✅ **Ready for Business**
- Professional invoicing
- Inventory tracking
- Financial reports
- Daily sales analytics

---

## Getting Help

### Check System Status:
```bash
# Application status
sudo pm2 status

# Web server status
sudo systemctl status nginx

# Database status
sudo systemctl status postgresql
```

### View Application:
Visit `http://your-server-ip` in your browser

### Change Settings:
Login as admin → Settings → Configure your business details

**Your Fish Trading POS is now live and ready for business use!**

---

*Need help? All commands are copy-paste ready. If something doesn't work, run the troubleshooting commands above.*