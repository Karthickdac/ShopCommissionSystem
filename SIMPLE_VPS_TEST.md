# Simple VPS Testing - 5 Minute Check

After running the deployment script, perform this quick test to verify everything works:

## 1. Quick Service Check (30 seconds)
```bash
# Check all services are running
pm2 status && sudo systemctl status nginx && sudo systemctl status postgresql
```
**Expected:** All services show "online" or "active (running)"

## 2. Web Access Test (1 minute)
```bash
# Get your server IP
curl ifconfig.me
```
1. Open browser to: `http://YOUR_SERVER_IP`
2. Should see Fish Trading POS login page
3. Login: `admin` / `password123`
4. Should reach the dashboard

## 3. Data Verification (2 minutes)
After login, check these sections:

### Customers
- Navigate: Customers → View Customers
- **Expected:** List of 123 customers
- **Test:** Click any customer name

### Products  
- Navigate: Products → View Products
- **Expected:** List of 25 fish products with Tamil/English names
- **Test:** Click any product name

### Test Sale
- Navigate: Sales → New Sale
- **Expected:** Customer and product dropdown menus populated
- **Test:** Select customer, add product, save (don't complete payment)

## 4. WhatsApp Test (1 minute)
```bash
# Test WhatsApp API connection
curl -X GET "https://api.gupshup.io/sm/api/v1/app/688C69DADB1E2" -H "apikey: 688c6784c9183"
```
**Expected:** JSON response with app details (not error)

## 5. Database Test (30 seconds)
```bash
# Quick database check
sudo -u postgres psql fish_trading_db -c "SELECT count(*) FROM customers; SELECT count(*) FROM products;"
```
**Expected:** 123 customers, 25 products

## Success Indicators

✅ **ALL GREEN** - Your system is fully operational if:
- Web interface loads and login works
- 123 customers and 25 products visible
- Can create test sales
- WhatsApp API responds
- All services running

⚠️ **NEEDS ATTENTION** if any step fails:
- Check the detailed VPS_TESTING_GUIDE.md
- Run: `pm2 logs fish-trading-pos` for errors
- Restart: `pm2 restart fish-trading-pos`

## Access Information
- **URL:** `http://YOUR_SERVER_IP`
- **Username:** `admin`
- **Password:** `password123`
- **WhatsApp:** Pre-configured with MTech API
- **Language:** Toggle between English/Tamil in interface

Your Fish Trading POS system is ready for business use!