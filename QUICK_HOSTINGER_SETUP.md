# Quick Hostinger VPS Setup - Fish Trading POS

## 🚀 Fast Track Setup (15 minutes)

### Step 1: Connect to VPS
```bash
ssh root@your-hostinger-server-ip
```

### Step 2: Run Auto-Setup Script
```bash
# Download and run our automated setup
curl -O https://raw.githubusercontent.com/yourusername/fish-trading-pos/main/deploy-to-hostinger.sh
chmod +x deploy-to-hostinger.sh
./deploy-to-hostinger.sh
```

### Step 3: Upload Application
```bash
# Upload deployment package
scp fish-trading-pos-deployment.tar.gz root@server-ip:/tmp/

# Extract and deploy
cd /var/www/
tar -xzf /tmp/fish-trading-pos-deployment.tar.gz
chown -R www-data:www-data fish-trading/
```

### Step 4: Configure Environment
```bash
cd /var/www/fish-trading
nano .env
```

Add your credentials:
```env
DATABASE_URL=postgresql://fish_user:SecurePass123@localhost:5432/fish_trading
GUPSHUP_API_KEY=688c6784c9183
GUPSHUP_APP_ID=688C69DADB1E2
ANTHROPIC_API_KEY=your_key_here
NODE_ENV=production
```

### Step 5: Start Application
```bash
npm install --production
npm run build
npm run db:push
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### Step 6: Access Application
Visit: `http://your-server-ip`
Login: `admin` / `password123`

## 🔧 Essential Commands

```bash
# Check status
pm2 status
systemctl status nginx postgresql

# View logs
pm2 logs fish-trading-pos
tail -f /var/log/nginx/access.log

# Restart services
pm2 restart fish-trading-pos
systemctl restart nginx
```

## ✅ You're Ready!
Your Fish Trading POS is now live with:
- 123 customers migrated
- 25 products ready
- WhatsApp integration configured
- Multi-user access enabled
- Tamil/English support active