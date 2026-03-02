#!/bin/bash
# Fish Market PRO - VPS Setup Script
# Run as root or with sudo on your Hostinger VPS
# Usage: bash setup-vps.sh

set -e

APP_DIR="/var/www/fish-market-pro"
LOG_DIR="/var/log/fish-market-pro"
DB_NAME="fishmarket_pro"
DB_USER="fishmarket"
APP_PORT=2000

echo "======================================"
echo "  Fish Market PRO - VPS Setup"
echo "======================================"

# ── 1. Update system ──────────────────────
echo "[1/8] Updating system packages..."
apt-get update -y && apt-get upgrade -y

# ── 2. Install Node.js 20 ─────────────────
echo "[2/8] Installing Node.js 20..."
if ! command -v node &> /dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
echo "Node.js version: $(node --version)"
echo "npm version: $(npm --version)"

# ── 3. Install PostgreSQL ─────────────────
echo "[3/8] Installing PostgreSQL..."
if ! command -v psql &> /dev/null; then
  apt-get install -y postgresql postgresql-contrib
fi
systemctl enable postgresql
systemctl start postgresql

# ── 4. Setup database ────────────────────
echo "[4/8] Setting up database..."
DB_PASSWORD=$(openssl rand -base64 32 | tr -dc 'a-zA-Z0-9' | head -c 24)

sudo -u postgres psql <<EOF
-- Create user and database
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASSWORD}';
  END IF;
END \$\$;
CREATE DATABASE ${DB_NAME} OWNER ${DB_USER} ENCODING 'UTF8';
GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};
\q
EOF

echo "Database created: ${DB_NAME}"
echo "Database user: ${DB_USER}"
echo "Database password: ${DB_PASSWORD}"
echo "DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}" > /tmp/db_credentials.txt
echo "IMPORTANT: Credentials saved to /tmp/db_credentials.txt"

# ── 5. Install PM2 ───────────────────────
echo "[5/8] Installing PM2..."
npm install -g pm2
pm2 startup systemd -u root --hp /root || true
systemctl enable pm2-root || true

# ── 6. Create app directory ──────────────
echo "[6/8] Setting up app directory..."
mkdir -p $APP_DIR
mkdir -p $LOG_DIR

# ── 7. Open firewall port ────────────────
echo "[7/8] Configuring firewall..."
if command -v ufw &> /dev/null; then
  ufw allow $APP_PORT/tcp || true
  echo "Port $APP_PORT opened in UFW"
fi

# ── 8. Summary ───────────────────────────
SESSION_SECRET=$(openssl rand -hex 64)

echo ""
echo "======================================"
echo "  Setup Complete!"
echo "======================================"
echo ""
echo "Next steps:"
echo ""
echo "1. Upload your project files to: $APP_DIR"
echo "   (Use SFTP or git clone)"
echo ""
echo "2. Create the .env file at $APP_DIR/.env:"
echo "   DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}"
echo "   PORT=2000"
echo "   NODE_ENV=production"
echo "   SESSION_SECRET=${SESSION_SECRET}"
echo ""
echo "3. In $APP_DIR, run:"
echo "   npm install --production=false"
echo "   npm run build"
echo "   npm run db:push"
echo "   psql -U ${DB_USER} -d ${DB_NAME} -f master-data.sql"
echo ""
echo "4. Start the app:"
echo "   pm2 start ecosystem.config.cjs"
echo "   pm2 save"
echo ""
echo "5. Access at: http://YOUR_VPS_IP:2000"
echo ""
echo "Credentials saved to /tmp/db_credentials.txt"
