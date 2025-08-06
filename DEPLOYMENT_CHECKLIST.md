# 🚀 Fish Trading POS - Hostinger VPS Deployment Checklist

## Pre-Deployment Checklist
- [ ] Hostinger VPS access confirmed (SSH working)
- [ ] Domain name configured (optional but recommended)
- [ ] MTech WhatsApp API credentials ready
- [ ] Anthropic AI API key ready (for OCR features)
- [ ] Application files ready for upload

## Deployment Steps

### Phase 1: Server Setup
- [ ] Connect to VPS via SSH
- [ ] Update system packages (`sudo apt update && upgrade`)
- [ ] Install Node.js 20
- [ ] Install PostgreSQL
- [ ] Install PM2 process manager
- [ ] Install Nginx web server
- [ ] Install Git (if needed)

### Phase 2: Database Configuration
- [ ] Start PostgreSQL service
- [ ] Create database `fish_trading`
- [ ] Create database user `fish_user`
- [ ] Set secure database password
- [ ] Grant proper permissions
- [ ] Test database connection

### Phase 3: Application Deployment
- [ ] Create application directory `/var/www/fish-trading`
- [ ] Upload application files (via SCP, Git, or SFTP)
- [ ] Install Node.js dependencies (`npm install`)
- [ ] Build application (`npm run build`)
- [ ] Verify build output in `dist/` folder

### Phase 4: Environment Configuration
- [ ] Create `.env` file with production settings
- [ ] Set `NODE_ENV=production`
- [ ] Configure database connection string
- [ ] Add session secret (generate secure random string)
- [ ] Add MTech WhatsApp API credentials:
  - [ ] `GUPSHUP_API_KEY`
  - [ ] `GUPSHUP_APP_ID=688C69DADB1E2`
- [ ] Add Anthropic AI key (`ANTHROPIC_API_KEY`)
- [ ] Run database migration (`npm run db:push`)

### Phase 5: Process Management
- [ ] Create PM2 ecosystem configuration
- [ ] Start application with PM2
- [ ] Save PM2 configuration
- [ ] Enable PM2 startup on boot
- [ ] Test application is running (`pm2 status`)

### Phase 6: Web Server Configuration  
- [ ] Create Nginx site configuration
- [ ] Configure static file serving
- [ ] Configure API proxy to Node.js app
- [ ] Enable gzip compression
- [ ] Add security headers
- [ ] Enable the site and disable default
- [ ] Test Nginx configuration (`nginx -t`)
- [ ] Restart Nginx service

### Phase 7: Security Setup
- [ ] Configure UFW firewall
- [ ] Allow SSH access
- [ ] Allow HTTP/HTTPS access
- [ ] Set proper file permissions
- [ ] Change default application password

### Phase 8: SSL Configuration (Optional)
- [ ] Install Certbot
- [ ] Obtain SSL certificate for domain
- [ ] Configure automatic renewal
- [ ] Test HTTPS access

### Phase 9: Backup Configuration
- [ ] Create automated backup script
- [ ] Set up daily database backups
- [ ] Set up daily application backups  
- [ ] Configure backup retention (7 days)
- [ ] Add backup script to crontab

### Phase 10: Testing & Verification
- [ ] Test application access via browser
- [ ] Test login with admin credentials
- [ ] Test customer management features
- [ ] Test sales recording
- [ ] Test collection recording
- [ ] Test WhatsApp notifications
- [ ] Test bill generation and printing
- [ ] Test Tamil language features
- [ ] Test mobile responsiveness
- [ ] Test file upload functionality

## Post-Deployment Tasks

### Immediate Tasks (First Day)
- [ ] Change default admin password
- [ ] Add initial shop configuration
- [ ] Add initial places/locations
- [ ] Add first customers
- [ ] Add product catalog
- [ ] Test complete sales workflow
- [ ] Verify WhatsApp integration working
- [ ] Configure bill templates

### Weekly Tasks  
- [ ] Monitor application logs (`pm2 logs`)
- [ ] Check system resource usage
- [ ] Verify backup completion
- [ ] Update system packages if needed
- [ ] Monitor disk space usage

### Monthly Tasks
- [ ] Review security logs
- [ ] Update Node.js dependencies if needed
- [ ] Review and cleanup old backups
- [ ] Performance optimization if needed

## Troubleshooting Quick Reference

### Application Not Starting
```bash
pm2 logs fish-trading-pos  # Check application logs
pm2 restart fish-trading-pos  # Restart application
```

### Database Connection Issues
```bash
sudo systemctl status postgresql  # Check PostgreSQL status
sudo -u postgres psql -c "\l"  # List databases
```

### Nginx Issues
```bash
sudo nginx -t  # Test configuration
sudo systemctl status nginx  # Check status
sudo tail -f /var/log/nginx/error.log  # Check error logs
```

### Permission Issues
```bash
sudo chown -R $USER:www-data /var/www/fish-trading
sudo chmod -R 755 /var/www/fish-trading
```

## Success Criteria

✅ **Deployment Successful When:**
- Application accessible via browser (HTTP/HTTPS)
- Login working with correct credentials
- All core features functional (sales, collections, customers)
- WhatsApp notifications sending
- Bill generation working
- Tamil language display correct
- Mobile interface responsive
- File uploads working
- Database operations successful
- Backups running automatically

## Key URLs After Deployment
- **Application:** `http://your-server-ip` or `https://your-domain.com`
- **Admin Login:** Use `admin` / `password123` (change immediately)

## Support Commands
```bash
# Check all services status
sudo systemctl status nginx postgresql
pm2 status

# View logs
pm2 logs fish-trading-pos
sudo tail -f /var/log/nginx/access.log
sudo journalctl -f

# Restart services
pm2 restart fish-trading-pos
sudo systemctl restart nginx postgresql
```

## Emergency Contacts & Resources
- Hostinger VPS Support: Available 24/7
- Application Logs: `/var/log/fish-trading-pos.log`
- Backup Location: `/home/backups/fish-trading/`
- Configuration Files: `/var/www/fish-trading/.env`

---
**Remember:** Keep your API keys secure and change default passwords immediately after deployment!