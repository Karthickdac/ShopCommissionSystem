#!/usr/bin/env node

import { execSync } from 'child_process';
import { mkdirSync, cpSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('🔨 Building Fish Trading POS for production...\n');

try {
  // Step 1: Build the frontend with Vite
  console.log('📦 Building frontend...');
  execSync('npx vite build', { stdio: 'inherit', cwd: __dirname });
  
  // Step 2: Ensure server/public directory exists
  const serverPublicDir = join(__dirname, 'server', 'public');
  if (!existsSync(serverPublicDir)) {
    mkdirSync(serverPublicDir, { recursive: true });
  }
  
  // Step 3: Copy build output to where server expects it
  const distPublicDir = join(__dirname, 'dist', 'public');
  if (existsSync(distPublicDir)) {
    console.log('📂 Copying build files to server directory...');
    cpSync(distPublicDir, serverPublicDir, { recursive: true, force: true });
    console.log('✅ Frontend files copied successfully');
  } else {
    throw new Error('Build output not found at dist/public');
  }
  
  // Step 4: Build the backend
  console.log('🔧 Building backend...');
  execSync('npx esbuild server/index.ts --platform=node --packages=external --bundle --format=esm --outdir=dist', { 
    stdio: 'inherit', 
    cwd: __dirname 
  });
  
  console.log('\n✨ Production build completed successfully!');
  console.log('📁 Frontend files: server/public/');
  console.log('📁 Backend files: dist/');
  console.log('\n🚀 Ready for deployment with: npm start');
  
} catch (error) {
  console.error('\n❌ Build failed:', error.message);
  process.exit(1);
}