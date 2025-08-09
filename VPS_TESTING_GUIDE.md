# VPS Testing Guide - Fish Trading POS

## Quick System Health Check

After running the deployment script, perform these tests to ensure everything is working:

### 1. Check Services Status
```bash
# Check if all services are running
sudo systemctl status nginx
sudo systemctl status postgresql
pm2 status

# All should show "active (running)" or "online"
```

### 2. Test Database Connection
```bash
# Connect to database
sudo -u postgres psql fish_trading_db -c "SELECT count(*) FROM users;"

# Should return a count (at least 1 for admin user)
```

### 3. Test Web Server Response
```bash
# Test if web server responds
curl -I http://localhost

# Should return "HTTP/1.1 200 OK"
```

### 4. Test Application Response
```bash
# Test if application is serving content
curl http://localhost/api/user

# Should return JSON response (even if 401 unauthorized)
```

## Web Interface Testing

### Access the System
1. Open browser to: `http://your-server-ip`
2. You should see the Fish Trading POS login page
3. Login with: `admin` / `password123`

### Test Core Features

#### 1. Dashboard Access
- After login, dashboard should load
- Check if navigation sidebar appears
- Verify no console errors (F12 Developer Tools)

#### 2. Customer Management
```
Navigation: Customers → View Customers
Expected: List of 123 pre-loaded customers
Test: Click on any customer to view details
```

#### 3. Product Management
```
Navigation: Products → View Products  
Expected: List of 25 fish products with Tamil/English names
Test: Click on any product to view details
```

#### 4. Sales Processing
```
Navigation: Sales → New Sale
Expected: Sale form with customer and product dropdowns
Test: Create a test sale:
1. Select customer
2. Add products
3. Complete sale
4. Verify bill generation
```

#### 5. Purchase Management
```
Navigation: Purchases → View Purchases
Expected: List of purchase records
Test: Click to view purchase details
```

#### 6. Reports Generation
```
Navigation: Reports → Customer Sales Report
Expected: Report generation interface
Test: Generate a sample report
```

## WhatsApp Integration Testing

### 1. Check Configuration
```bash
# Check environment variables
cd /var/www/fish-trading
grep GUPSHUP .env

# Should show:
# GUPSHUP_API_KEY=688c6784c9183
# GUPSHUP_APP_ID=688C69DADB1E2
```

### 2. Test WhatsApp Service
```bash
# Test API connectivity
curl -X GET "https://api.gupshup.io/sm/api/v1/app/688C69DADB1E2" \
  -H "apikey: 688c6784c9183"

# Should return app details without error
```

### 3. Send Test Message
In the web interface:
1. Go to Sales → Complete a sale
2. At completion, test WhatsApp notification
3. Check if message is sent successfully

## Database Verification

### 1. Check Tables Created
```bash
sudo -u postgres psql fish_trading_db -c "\dt"

# Should list all required tables:
# customers, products, sales, purchases, users, etc.
```

### 2. Verify Data Migration
```bash
# Check customer count
sudo -u postgres psql fish_trading_db -c "SELECT count(*) FROM customers;"

# Check product count  
sudo -u postgres psql fish_trading_db -c "SELECT count(*) FROM products;"

# Should show 123 customers and 25 products
```

### 3. Test Database Connectivity
```bash
# Test connection from application
cd /var/www/fish-trading
node -e "
const { db } = require('./server/db.js');
db.select().from('users').then(console.log).catch(console.error);
"

# Should return user data without errors
```

## Performance Testing

### 1. Memory Usage
```bash
# Check system memory
free -h

# Check PM2 processes
pm2 monit

# Application should use reasonable memory (< 500MB per process)
```

### 2. Response Time
```bash
# Test response time
time curl -s http://localhost > /dev/null

# Should complete in under 2 seconds
```

### 3. Concurrent Users
```bash
# Install testing tool
sudo apt install apache2-utils

# Test 10 concurrent requests
ab -n 100 -c 10 http://localhost/

# Should handle without errors
```

## Security Testing

### 1. Firewall Status
```bash
sudo ufw status

# Should show:
# Status: active
# 22/tcp ALLOW
# 80/tcp ALLOW  
# 443/tcp ALLOW
```

### 2. SSL Certificate (if domain configured)
```bash
# Test SSL
curl -I https://yourdomain.com

# Should return 200 OK with SSL headers
```

### 3. Login Security
- Test invalid login credentials
- Should show error message and block access
- No sensitive information in error messages

## File System Verification

### 1. Application Files
```bash
# Check main files exist
ls -la /var/www/fish-trading/

# Should show:
# package.json, server/, client/, .env, etc.
```

### 2. Log Files
```bash
# Check if logs are being created
pm2 logs fish-trading-pos --lines 10

# Should show recent application logs
```

### 3. Static Assets
```bash
# Test static file serving
curl -I http://localhost/assets/

# Should serve static files correctly
```

## Error Testing

### 1. Test Error Handling
- Try accessing non-existent pages
- Should show proper error pages, not crashes

### 2. Database Connection Loss
```bash
# Temporarily stop database
sudo systemctl stop postgresql

# Access application - should show connection error
# Restart database
sudo systemctl start postgresql

# Application should recover automatically
```

## Backup Testing

### 1. Database Backup
```bash
# Create backup
sudo -u postgres pg_dump fish_trading_db > test_backup.sql

# Check backup file
ls -lh test_backup.sql

# Should be several MB in size
```

### 2. Application Backup
```bash
# Backup application files
tar -czf app_backup.tar.gz /var/www/fish-trading/

# Should create backup file successfully
```

## Load Testing Checklist

### Normal Operations
- [ ] Login works
- [ ] Dashboard loads quickly
- [ ] Customer list loads (123 customers)
- [ ] Product list loads (25 products)
- [ ] Can create new sale
- [ ] Can generate bill
- [ ] Reports generate successfully
- [ ] WhatsApp notifications work

### Advanced Features
- [ ] Multi-user access (different roles)
- [ ] Tamil/English language switching
- [ ] PDF report generation
- [ ] Data export functionality
- [ ] Search and filtering work
- [ ] Mobile responsive design

### System Health
- [ ] All services running
- [ ] No memory leaks
- [ ] Log files rotating properly
- [ ] Database connections stable
- [ ] File permissions correct
- [ ] Firewall configured

## Troubleshooting Common Issues

### Application Won't Start
```bash
# Check logs
pm2 logs fish-trading-pos --err

# Common fixes:
pm2 restart fish-trading-pos
pm2 reload fish-trading-pos
```

### Database Issues
```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Restart if needed
sudo systemctl restart postgresql
```

### Nginx Issues
```bash
# Test configuration
sudo nginx -t

# Restart nginx
sudo systemctl restart nginx
```

### High Memory Usage
```bash
# Check memory usage
pm2 monit

# Restart application if memory too high
pm2 restart fish-trading-pos
```

## Success Criteria

Your deployment is successful if:

✅ All services are running (nginx, postgresql, pm2)
✅ Web interface loads at http://your-server-ip
✅ Can login with admin/password123
✅ Dashboard shows all modules
✅ Customer list shows 123 customers
✅ Product list shows 25 products
✅ Can create and complete a test sale
✅ WhatsApp integration responds
✅ Reports can be generated
✅ No console errors in browser
✅ System responds quickly (< 2 seconds)
✅ Database operations work correctly

## Performance Benchmarks

Good performance indicators:
- Page load time: < 2 seconds
- Memory usage: < 500MB per PM2 process
- Database queries: < 100ms average
- WhatsApp API response: < 3 seconds
- Report generation: < 10 seconds

Your Fish Trading POS system is fully operational when all these tests pass!