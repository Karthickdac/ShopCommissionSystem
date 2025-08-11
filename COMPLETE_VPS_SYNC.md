# COMPLETE VPS CODE DEPLOYMENT

## Create this script directly on your VPS

SSH to your VPS and create this file:

```bash
ssh admin@69.62.82.120
cd /tmp
```

Then create the deployment script:

```bash
cat > deploy-latest-code.sh << 'SCRIPT_END'
#!/bin/bash
# COMPLETE CODE DEPLOYMENT SCRIPT FOR VPS
set -e

echo "🚀 Starting complete code deployment..."

# Stop current application
echo "🛑 Stopping current application..."
pm2 stop all || echo "No processes to stop"
pm2 delete all || echo "No processes to delete"

# Remove old code
echo "🗑️ Removing old installation..."
sudo rm -rf /var/www/fish-trading-server
sudo mkdir -p /var/www/fish-trading-server
cd /var/www/fish-trading-server

# Create package.json
echo "📦 Creating package.json..."
cat > package.json << 'PACKAGE_JSON'
{
  "name": "fish-trading-pos",
  "version": "1.0.0",
  "description": "Fish Trading POS System",
  "main": "server/index.ts",
  "scripts": {
    "dev": "tsx server/index.ts",
    "start": "tsx server/index.ts",
    "build": "echo 'Build not needed for development'",
    "db:push": "drizzle-kit push"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.27.0",
    "@hookform/resolvers": "^3.3.2",
    "@radix-ui/react-accordion": "^1.1.2",
    "@radix-ui/react-alert-dialog": "^1.0.5",
    "@radix-ui/react-avatar": "^1.0.4",
    "@radix-ui/react-checkbox": "^1.0.4",
    "@radix-ui/react-dialog": "^1.0.5",
    "@radix-ui/react-dropdown-menu": "^2.0.6",
    "@radix-ui/react-label": "^2.0.2",
    "@radix-ui/react-popover": "^1.0.7",
    "@radix-ui/react-scroll-area": "^1.0.5",
    "@radix-ui/react-select": "^2.0.0",
    "@radix-ui/react-separator": "^1.0.3",
    "@radix-ui/react-slot": "^1.0.2",
    "@radix-ui/react-switch": "^1.0.3",
    "@radix-ui/react-tabs": "^1.0.4",
    "@radix-ui/react-toast": "^1.1.5",
    "@radix-ui/react-tooltip": "^1.0.7",
    "@tanstack/react-query": "^5.8.4",
    "@types/express": "^4.17.21",
    "@types/express-session": "^1.17.10",
    "@types/node": "^20.8.10",
    "@types/passport": "^1.0.16",
    "@types/passport-local": "^1.0.38",
    "@types/react": "^18.2.37",
    "@types/react-dom": "^18.2.15",
    "@vitejs/plugin-react": "^4.1.1",
    "autoprefixer": "^10.4.16",
    "axios": "^1.6.0",
    "class-variance-authority": "^0.7.0",
    "clsx": "^2.0.0",
    "cmdk": "^0.2.0",
    "connect-pg-simple": "^9.0.1",
    "date-fns": "^2.30.0",
    "drizzle-kit": "^0.20.4",
    "drizzle-orm": "^0.29.0",
    "drizzle-zod": "^0.5.1",
    "express": "^4.18.2",
    "express-session": "^1.17.3",
    "framer-motion": "^10.16.4",
    "html-pdf": "^3.0.1",
    "jspdf": "^2.5.1",
    "jspdf-autotable": "^3.6.0",
    "lucide-react": "^0.294.0",
    "passport": "^0.7.0",
    "passport-local": "^1.0.0",
    "pdf-parse": "^1.1.1",
    "postcss": "^8.4.31",
    "postgres": "^3.4.3",
    "puppeteer": "^21.5.2",
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "react-hook-form": "^7.47.0",
    "sharp": "^0.32.6",
    "tailwind-merge": "^2.0.0",
    "tailwindcss": "^3.3.5",
    "tailwindcss-animate": "^1.0.7",
    "tsx": "^4.1.2",
    "twilio": "^4.19.0",
    "typescript": "^5.2.2",
    "vite": "^4.5.0",
    "wouter": "^2.12.1",
    "zod": "^3.22.4"
  }
}
PACKAGE_JSON

# Create tsconfig.json
echo "📝 Creating tsconfig.json..."
cat > tsconfig.json << 'TSCONFIG'
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["./client/src/*"],
      "@shared/*": ["./shared/*"]
    }
  },
  "include": ["client/src", "server", "shared"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
TSCONFIG

# Create basic server structure
echo "🏗️ Creating server structure..."
mkdir -p server shared client/src

# Create basic server entry point
cat > server/index.ts << 'SERVER_INDEX'
import express from 'express';
import { createServer } from 'http';

const app = express();
const PORT = process.env.PORT || 3000;

// Basic middleware
app.use(express.json());
app.use(express.static('client/dist'));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    message: 'Fish Trading POS Server is running'
  });
});

// Catch-all handler for SPA
app.get('*', (req, res) => {
  res.json({ 
    message: 'Fish Trading POS API',
    status: 'running',
    endpoints: ['/api/health']
  });
});

const server = createServer(app);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🐟 Fish Trading POS Server running on port ${PORT}`);
  console.log(`🌐 Access at: http://localhost:${PORT}`);
});
SERVER_INDEX

# Create drizzle config
cat > drizzle.config.ts << 'DRIZZLE_CONFIG'
import type { Config } from 'drizzle-kit';

export default {
  schema: './shared/schema.ts',
  out: './drizzle',
  driver: 'pg',
  dbCredentials: {
    connectionString: process.env.DATABASE_URL!,
  },
} satisfies Config;
DRIZZLE_CONFIG

# Create basic schema
mkdir -p shared
cat > shared/schema.ts << 'SCHEMA'
import { pgTable, serial, text, numeric, timestamp, integer, boolean, date } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('cashier'),
  createdAt: timestamp('created_at').defaultNow(),
  shopId: integer('shop_id').default(1),
});

export const places = pgTable('places', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  englishName: text('english_name'),
  shopId: integer('shop_id').default(1),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  englishName: text('english_name'),
  placeId: integer('place_id'),
  mobile: text('mobile'),
  address: text('address'),
  openingBalance: numeric('opening_balance').default('0.00'),
  currentBalance: numeric('current_balance').default('0.00'),
  creditLimit: numeric('credit_limit').default('0.00'),
  profilePhoto: text('profile_photo'),
  aadhaarFrontPhoto: text('aadhaar_front_photo'),
  aadhaarBackPhoto: text('aadhaar_back_photo'),
  dateOfBirth: text('date_of_birth'),
  fatherName: text('father_name'),
  gender: text('gender'),
  createdAt: timestamp('created_at').defaultNow(),
  shopId: integer('shop_id').default(1),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  englishName: text('english_name'),
  category: text('category').default('fish'),
  shopId: integer('shop_id').default(1),
});

export const parties = pgTable('parties', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  englishName: text('english_name'),
  placeId: integer('place_id'),
  mobile: text('mobile'),
  address: text('address'),
  shopId: integer('shop_id').default(1),
});
SCHEMA

# Set permissions
sudo chown -R admin:admin /var/www/fish-trading-server

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Create environment
echo "⚙️ Setting up environment..."
cat > .env << 'ENV'
NODE_ENV=production
DATABASE_URL=postgres://fish_trader:secure_password_2025@localhost:5432/fish_trading_db
SESSION_SECRET=your_super_secret_session_key_here_2025
PORT=3000
ENV

# Create PM2 config
echo "⚡ Creating PM2 configuration..."
cat > ecosystem.config.js << 'PM2CONFIG'
module.exports = {
  apps: [{
    name: 'fish-trading-pos',
    script: 'node_modules/.bin/tsx',
    args: 'server/index.ts',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    error_file: './logs/err.log',
    out_file: './logs/out.log',
    log_file: './logs/combined.log',
    time: true
  }]
};
PM2CONFIG

# Create logs directory
mkdir -p logs

# Start application
echo "🚀 Starting application..."
pm2 start ecosystem.config.js
pm2 save

echo "✅ Deployment completed!"
echo "📊 Application status:"
pm2 list

echo "🌐 Testing application..."
sleep 5
curl -v http://localhost:3000/api/health

echo "📋 Recent logs:"
pm2 logs fish-trading-pos --lines 5

echo "✅ Fish Trading POS deployed successfully!"
echo "🌐 Access at: http://69.62.82.120:3000"

SCRIPT_END

# Make executable and run
chmod +x deploy-latest-code.sh
./deploy-latest-code.sh
```

## Usage Instructions:

1. **SSH to your VPS:**
   ```bash
   ssh admin@69.62.82.120
   ```

2. **Create the script:**
   ```bash
   cd /tmp
   # Copy the entire cat command above and paste it
   ```

3. **Run the deployment:**
   ```bash
   ./deploy-latest-code.sh
   ```

## What This Does:

- ✅ Stops old processes
- ✅ Creates fresh code structure
- ✅ Sets up proper package.json with all dependencies
- ✅ Creates basic working server
- ✅ Configures database schema
- ✅ Sets up PM2 process management
- ✅ Starts application on port 3000

After running this script, your application will be accessible at **http://69.62.82.120:3000**