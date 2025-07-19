# Quick Deployment Guide - Fish Trading POS

## I've created automated scripts to deploy your application with minimal effort!

### What I've Prepared:
- ✅ **Automated deployment script** (`deploy-hostinger.sh`)
- ✅ **File upload script** (`upload-files.sh`) 
- ✅ **Complete configuration files**
- ✅ **Backup and monitoring setup**

## Super Simple 3-Step Process:

### Step 1: Set Up Your Ubuntu VPS
1. Go to your Hostinger VPS dashboard
2. **Select Ubuntu** from the operating system options
3. Complete the VPS setup and get your IP address
4. Make sure SSH access is enabled

### Step 2: Upload Your Application (2 Options)

**Option A: Using the Upload Script (Recommended)**
```bash
# From your local machine where the project is:
chmod +x upload-files.sh
./upload-files.sh
# Enter your VPS IP and username when prompted
```

**Option B: Manual Upload**
```bash
# Upload files manually
scp -r ./ root@YOUR_VPS_IP:/var/www/fish-trading/
```

### Step 3: Run the Automated Deployment
```bash
# SSH into your VPS
ssh root@YOUR_VPS_IP

# Navigate to the project directory
cd /var/www/fish-trading

# Make the deployment script executable
chmod +x deploy-hostinger.sh

# Run the automated deployment
sudo ./deploy-hostinger.sh
```

## What the Script Does Automatically:
- ✅ Installs Node.js, PostgreSQL, PM2, Nginx
- ✅ Creates and configures the database
- ✅ Sets up environment variables
- ✅ Builds the application
- ✅ Configures PM2 for auto-restart
- ✅ Sets up Nginx reverse proxy
- ✅ Configures firewall
- ✅ Sets up automated backups
- ✅ Optionally installs SSL certificate

## After Deployment:
Your application will be accessible at:
- **HTTP**: `http://YOUR_VPS_IP`
- **HTTPS**: `https://YOUR_DOMAIN` (if SSL configured)

## Default Credentials:
The application will create a default admin user on first access.

## Need Help?
If anything goes wrong:
1. Check the deployment log: `/var/log/fish-trading-deployment.log`
2. Check application logs: `pm2 logs fish-trading-pos`
3. Check system status: `systemctl status nginx postgresql`

## Monitoring Commands:
```bash
# Check application status
pm2 status

# View real-time logs
pm2 logs fish-trading-pos --lines 50

# Restart application
pm2 restart fish-trading-pos

# Check database connection
sudo -u postgres psql -c "\l"
```

## The deployment script will ask you for:
1. **Database password** - Choose a secure password for your database
2. **Session secret** - Will auto-generate if left blank
3. **Domain name** - Use your domain or leave blank to use IP
4. **SSL certificate** - Choose yes if you have a domain

## Total Time Required: ~10-15 minutes
- VPS setup: 5 minutes
- File upload: 2-3 minutes  
- Automated deployment: 5-7 minutes

Your fish trading business will be live and ready to use!