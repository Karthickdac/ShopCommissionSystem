# Fish Trading POS - Deployment Instructions

## Production Build Process

### Step 1: Build the Application
Run the production build script to compile both frontend and backend:
```bash
node build-production.js
```

This will:
- Build the React frontend using Vite
- Copy frontend assets to `server/public/` (where the server expects them)
- Bundle the Node.js backend with esbuild

### Step 2: Start Production Server
```bash
npm start
```

## Build Output Structure

After building, you'll have:
- `server/public/`: Static frontend assets (HTML, CSS, JS)
- `dist/index.js`: Bundled Node.js server
- `dist/public/`: Original Vite build output (also available)

## Key Fixes Applied

1. **Fixed Static File Serving**: The server expects static files in `server/public/`, but Vite builds to `dist/public/`. The build script now copies files to the correct location.

2. **Removed Duplicate Methods**: Fixed TypeScript errors caused by duplicate method implementations in `storage.ts`:
   - `getAllPurchaseVouchers`
   - `getShop`
   - `createShop`
   - `updateShop`

3. **Production Build Script**: Created `build-production.js` to handle the complete build process with proper file placement.

## Deployment Platforms

This application is now ready for deployment on:
- Render
- Railway
- Heroku
- Vercel (with serverless functions)
- Any platform that supports Node.js applications

## Environment Variables Required

Make sure these are set in production:
- `DATABASE_URL`: PostgreSQL connection string
- `NODE_ENV=production`
- Any API keys used by the application

## Verification

After building, verify the structure:
```bash
ls server/public/        # Should contain index.html, assets/, etc.
ls dist/                 # Should contain index.js (backend)
```

Test the production server locally:
```bash
NODE_ENV=production npm start
```

The application should be accessible at http://localhost:5000