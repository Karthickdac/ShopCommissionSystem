#!/usr/bin/env node
// Fallback CommonJS entry point for Render
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('=== Fish Trading POS - CommonJS Fallback ===');
console.log('Node.js version:', process.version);
console.log('Current working directory:', process.cwd());

// Set environment variables
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.PORT = process.env.PORT || '10000';

console.log('Environment variables:');
console.log('- NODE_ENV:', process.env.NODE_ENV);
console.log('- PORT:', process.env.PORT);

// Check for tsx
try {
  execSync('npx tsx --version', { stdio: 'pipe' });
  console.log('✅ tsx is available');
} catch (error) {
  console.log('Installing tsx...');
  execSync('npm install tsx', { stdio: 'inherit' });
}

// Find server file
const possiblePaths = [
  'server/index.ts',
  './server/index.ts',
  path.join(__dirname, 'server', 'index.ts')
];

let serverPath;
for (const testPath of possiblePaths) {
  if (fs.existsSync(testPath)) {
    serverPath = testPath;
    console.log('✅ Found server at:', serverPath);
    break;
  }
}

if (!serverPath) {
  console.error('❌ Could not find server/index.ts');
  console.log('Files in current directory:', fs.readdirSync('.'));
  process.exit(1);
}

// Start server
console.log('🚀 Starting Fish Trading POS server...');
const child = spawn('npx', ['tsx', serverPath], {
  stdio: 'inherit',
  env: process.env
});

child.on('error', (error) => {
  console.error('❌ Failed to start server:', error);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code || 0);
});

// Handle shutdown
['SIGTERM', 'SIGINT'].forEach(signal => {
  process.on(signal, () => {
    console.log(`Received ${signal}, shutting down...`);
    child.kill(signal);
  });
});