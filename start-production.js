#!/usr/bin/env node

import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

console.log('🚀 Starting Fish Trading POS in production mode...\n');

// Check if build exists
const buildPath = join(__dirname, 'dist', 'index.js');
if (!existsSync(buildPath)) {
  console.error('❌ Production build not found!');
  console.error('Run "npm run build" first to create the production build.\n');
  process.exit(1);
}

// Check if static files exist
const staticPath = join(__dirname, 'server', 'public', 'index.html');
if (!existsSync(staticPath)) {
  console.error('❌ Static files not found!');
  console.error('Run "node build-production.js" to ensure proper file placement.\n');
  process.exit(1);
}

// Set production environment
process.env.NODE_ENV = 'production';

console.log('✅ Production build found');
console.log('✅ Static files ready');
console.log('🌐 Starting server...\n');

// Start the production server
const server = spawn('node', [buildPath], {
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' }
});

server.on('error', (error) => {
  console.error('❌ Failed to start server:', error);
  process.exit(1);
});

server.on('close', (code) => {
  if (code !== 0) {
    console.error(`❌ Server exited with code ${code}`);
  }
  process.exit(code);
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('\n🛑 Received SIGTERM, shutting down gracefully...');
  server.kill('SIGTERM');
});

process.on('SIGINT', () => {
  console.log('\n🛑 Received SIGINT, shutting down gracefully...');
  server.kill('SIGINT');
});