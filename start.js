#!/usr/bin/env node
// Simple Node.js startup script that works with Render's environment
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('Fish Trading POS - Starting deployment...');
console.log('Current directory:', process.cwd());
console.log('Files in current directory:', fs.readdirSync('.').filter(f => !f.startsWith('.')));

// Set environment
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.PORT = process.env.PORT || '10000';

console.log('Environment variables:');
console.log('- NODE_ENV:', process.env.NODE_ENV);
console.log('- PORT:', process.env.PORT);

// Check if tsx is available
try {
  execSync('npx tsx --version', { stdio: 'pipe' });
  console.log('✓ tsx is available');
} catch (error) {
  console.log('Installing tsx...');
  execSync('npm install tsx', { stdio: 'inherit' });
}

// Start the TypeScript server using tsx
const serverPath = path.join(__dirname, 'server', 'index.ts');
console.log('Starting server from:', serverPath);

if (!fs.existsSync(serverPath)) {
  console.error('ERROR: Server file not found at:', serverPath);
  console.log('Available files in server directory:');
  if (fs.existsSync('server')) {
    console.log(fs.readdirSync('server'));
  } else {
    console.log('server directory does not exist');
  }
  process.exit(1);
}

const child = spawn('npx', ['tsx', serverPath], {
  stdio: 'inherit',
  env: process.env
});

child.on('error', (error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

child.on('exit', (code) => {
  console.log(`Server exited with code ${code}`);
  process.exit(code);
});

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('Received SIGTERM, shutting down gracefully');
  child.kill('SIGTERM');
});

process.on('SIGINT', () => {
  console.log('Received SIGINT, shutting down gracefully');
  child.kill('SIGINT');
});