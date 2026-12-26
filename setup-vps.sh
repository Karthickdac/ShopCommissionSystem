#!/bin/bash
# Fish Market PRO — VPS setup (Ubuntu/Debian)
#
# Prepares a fresh VPS: Node.js 22, PostgreSQL, PM2, app/log/upload dirs.
# It contains NO preset passwords: the database password is generated here
# and written to a root-only file. Review before running.
#
# Usage:  sudo bash setup-vps.sh
# Then follow DEPLOY.md ("VPS + PM2") to clone, configure .env, build,
# migrate, and start. Prefer managed Postgres if you have it — in that
# case you can skip the PostgreSQL section and just set DATABASE_URL.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/fish-market-pro}"
DB_NAME="${DB_NAME:-fishmarket_pro}"
DB_USER="${DB_USER:-fishmarket}"
APP_PORT="${APP_PORT:-5000}"
CRED_FILE="/root/fish-market-pro-db-credentials.txt"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root or with sudo." >&2
  exit 1
fi

echo "======================================"
echo "  Fish Market PRO - VPS Setup"
echo "======================================"

echo "[1/6] Updating system packages..."
apt-get update -y

echo "[2/6] Installing Node.js 22..."
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "Node.js: $(node --version)  npm: $(npm --version)"

echo "[3/6] Installing PostgreSQL (skip if using managed Postgres)..."
if ! command -v psql >/dev/null 2>&1; then
  apt-get install -y postgresql postgresql-contrib
fi
systemctl enable postgresql
systemctl start postgresql

echo "[4/6] Creating database and user (generated password)..."
if [ -f "$CRED_FILE" ]; then
  echo "Credentials file already exists ($CRED_FILE) — leaving DB user/password unchanged."
else
  DB_PASSWORD="$(openssl rand -base64 48 | tr -dc 'a-zA-Z0-9' | head -c 32)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 <<EOF
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASSWORD}';
  END IF;
END \$\$;
SELECT 'CREATE DATABASE ${DB_NAME} OWNER ${DB_USER} ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${DB_NAME}')\gexec
GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};
EOF
  umask 077
  cat > "$CRED_FILE" <<EOF
DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}
EOF
  chmod 600 "$CRED_FILE"
  echo "Database ready. DATABASE_URL saved to $CRED_FILE (root-only, chmod 600)."
  echo "Copy it into $APP_DIR/.env, then delete $CRED_FILE."
fi

echo "[5/6] Installing PM2..."
npm install -g pm2

echo "[6/6] Creating directories..."
mkdir -p "$APP_DIR" "$APP_DIR/logs" "$APP_DIR/uploads" /var/backups/fishmarket
# App port stays firewalled by default: put Nginx/Caddy (443) in front and
# proxy to 127.0.0.1:$APP_PORT. Only open it directly for a quick test:
#   ufw allow $APP_PORT/tcp

cat <<EOF

======================================
  Setup complete. Next steps (DEPLOY.md):
======================================
1. Clone the app into $APP_DIR (git clone), or copy your checkout there.
2. cp .env.example .env && chmod 600 .env
   Fill in DATABASE_URL (see $CRED_FILE), SESSION_SECRET, ENCRYPTION_KEY,
   ADMIN_USERNAME/ADMIN_PASSWORD/ADMIN_NAME/SHOP_NAME, PORT=$APP_PORT,
   NODE_ENV=production, TRUST_PROXY=true (behind HTTPS proxy).
3. npm ci && npm run build && npm run db:migrate
4. pm2 start ecosystem.config.cjs && pm2 save && pm2 startup
5. curl http://localhost:$APP_PORT/api/health
6. Put Nginx/Caddy + HTTPS in front; run scripts/smoke-test.mjs;
   change the admin password and remove ADMIN_PASSWORD from .env.
EOF
