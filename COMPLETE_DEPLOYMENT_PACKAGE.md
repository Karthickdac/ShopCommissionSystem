# Fish Trading POS System - Complete Deployment Package

## Overview
This is a comprehensive fish trading Point of Sale (POS) system with Tamil/English bilingual support, featuring sales management, inventory tracking, customer management, and financial reporting.

## System Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind CSS
- **Backend**: Express.js + TypeScript
- **Database**: PostgreSQL with Drizzle ORM
- **Authentication**: Session-based with Passport.js
- **Notifications**: Gupshup WhatsApp API integration

## Key Features
- ✅ **Complete POS System**: Sales, billing, inventory management
- ✅ **Bilingual Support**: Tamil and English throughout the system
- ✅ **Customer Management**: Credit tracking, payment collections
- ✅ **Supplier Management**: Purchase vouchers, supplier bills
- ✅ **Financial Reports**: Sales, purchase, collection reports with PDF generation
- ✅ **WhatsApp Integration**: Automated notifications via Gupshup
- ✅ **OCR Processing**: AI-powered receipt scanning and data extraction
- ✅ **Voice POS**: Voice-activated sales entry system
- ✅ **Master Data**: Products, customers, suppliers, places management

## Deployment Requirements

### Environment Variables
```bash
# Database
DATABASE_URL=postgresql://username:password@host:port/database

# Session Security
SESSION_SECRET=your-secure-session-secret-here

# WhatsApp Integration (Gupshup)
GUPSHUP_API_KEY=your-gupshup-api-key
GUPSHUP_APP_ID=your-gupshup-app-id

# Optional: Anthropic AI for OCR (if using OCR features)
ANTHROPIC_API_KEY=your-anthropic-api-key
```

### System Requirements
- Node.js 18+ or 20+
- PostgreSQL 14+
- 2GB+ RAM
- 10GB+ Storage

## Database Setup

### 1. Create PostgreSQL Database
```sql
CREATE DATABASE fish_trading_pos;
CREATE USER fish_user WITH PASSWORD 'your_secure_password';
GRANT ALL PRIVILEGES ON DATABASE fish_trading_pos TO fish_user;
```

### 2. Database Schema
The system uses Drizzle ORM with the following main tables:
- `users` - System users and authentication
- `customers` - Customer information and credit tracking
- `parties` - Suppliers and business partners
- `products` - Fish products with Tamil/English names
- `places` - Geographic locations
- `sales` - Sales transactions and billing
- `purchases` - Inventory procurement
- `collections` - Payment collections
- `purchase_vouchers` - Purchase estimates and tracking

## Installation Steps

### 1. Extract and Setup
```bash
# Extract the deployment package
unzip fish-trading-pos-complete.zip
cd fish-trading-pos

# Install dependencies
npm install

# Setup environment variables
cp .env.example .env
# Edit .env with your actual values
```

### 2. Database Migration
```bash
# Push schema to database
npm run db:push

# Verify database connection
npm run db:check
```

### 3. Build and Start
```bash
# Build the application
npm run build

# Start production server
npm run start
```

### 4. Access the Application
- Open browser to `http://your-server:5000`
- Default login: `kmm` / `123456`
- Change default credentials immediately after first login

## Production Configuration

### 1. Process Manager (PM2)
```bash
# Install PM2 globally
npm install -g pm2

# Start with PM2
pm2 start ecosystem.config.js

# Save PM2 configuration
pm2 save
pm2 startup
```

### 2. Nginx Reverse Proxy
```nginx
server {
    listen 80;
    server_name your-domain.com;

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
    }
}
```

### 3. SSL Certificate (Let's Encrypt)
```bash
# Install Certbot
sudo apt install certbot python3-certbot-nginx

# Obtain SSL certificate
sudo certbot --nginx -d your-domain.com

# Auto-renewal
sudo crontab -e
# Add: 0 12 * * * /usr/bin/certbot renew --quiet
```

## Initial Data Setup

### 1. Create Admin User
```sql
INSERT INTO users (username, password, role, shop_id) 
VALUES ('admin', '$2b$10$encrypted_password_hash', 'admin', 1);
```

### 2. Sample Fish Products (Pre-loaded)
The system includes 25+ authentic Tamil fish varieties:
- கெண்டை (Rohu)
- வஞ்சிரம் (Vanjiram/King Mackerel)
- நெத்திலி (Anchovy)
- மத்தி (Sardine)
- கெலுத்தி (Tuna)
- And 20+ more varieties

### 3. Sample Places
Common Tamil Nadu fishing locations are pre-configured:
- யாகப்பன்பட்டி (Yaagappanpatti)
- துட்டுக்குடி (Thoothukudi)
- கோவில்பட்டி (Kovilpatti)

## WhatsApp Integration Setup

### 1. Gupshup Account Configuration
- Sign up at https://www.gupshup.io/
- Create WhatsApp Business API app
- Get API Key and App ID
- Configure webhook endpoints

### 2. Message Templates
The system uses approved WhatsApp templates for:
- Sale confirmations
- Payment receipts
- Payment reminders
- Daily business reports

### 3. Phone Number Format
All phone numbers should be in international format: +91XXXXXXXXXX

## Backup and Maintenance

### 1. Database Backup
```bash
# Daily backup script
#!/bin/bash
pg_dump -h localhost -U fish_user fish_trading_pos > backup_$(date +%Y%m%d).sql
```

### 2. File Backup
```bash
# Backup uploads and logs
tar -czf files_backup_$(date +%Y%m%d).tar.gz uploads/ logs/
```

### 3. Log Rotation
```bash
# Install logrotate configuration
sudo cp logrotate.conf /etc/logrotate.d/fish-trading
```

## Performance Optimization

### 1. Database Indexing
```sql
-- Add indexes for frequently queried fields
CREATE INDEX idx_sales_customer_id ON sales(customer_id);
CREATE INDEX idx_sales_date ON sales(sale_date);
CREATE INDEX idx_collections_customer_id ON collections(customer_id);
CREATE INDEX idx_collections_date ON collections(collection_date);
```

### 2. Application Caching
- Redis for session storage (production)
- Query result caching for master data
- Static asset caching with proper headers

## Security Checklist

- ✅ Change default admin credentials
- ✅ Use strong SESSION_SECRET
- ✅ Enable HTTPS/SSL
- ✅ Configure firewall (ports 80, 443, 22 only)
- ✅ Regular security updates
- ✅ Database user with minimal privileges
- ✅ Secure API keys in environment variables

## Troubleshooting

### Common Issues

1. **Database Connection Failed**
   - Check DATABASE_URL format
   - Verify PostgreSQL service is running
   - Confirm user permissions

2. **Session Login Issues**
   - Verify SESSION_SECRET is set
   - Check session store configuration
   - Clear browser cookies

3. **WhatsApp Messages Not Sending**
   - Verify Gupshup API credentials
   - Check phone number format (+91XXXXXXXXXX)
   - Confirm WhatsApp Business API approval

4. **PDF Generation Errors**
   - Install required system fonts
   - Check Puppeteer dependencies
   - Verify file write permissions

## Support and Updates

### Log Files Location
- Application logs: `logs/app.log`
- Error logs: `logs/error.log`
- Access logs: `logs/access.log`

### Version Information
- System Version: 2.0.0
- Last Updated: July 2025
- Node.js Version: 20+
- Database Version: PostgreSQL 14+

## Contact Information
For technical support or deployment assistance, refer to the system documentation or contact the development team.

---

**Note**: This system is production-ready and includes all features for complete fish trading business management. Ensure all environment variables are properly configured before deployment.