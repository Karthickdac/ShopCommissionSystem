#!/usr/bin/env node
// Fallback entry point for Render if npm start fails
const { spawn } = require('child_process');
const path = require('path');

console.log('Fish Trading POS - Fallback startup...');
console.log('Current directory:', process.cwd());

// Set environment
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.PORT = process.env.PORT || '10000';

// Start the TypeScript server using tsx
const serverPath = path.join(__dirname, 'server', 'index.ts');
console.log('Starting server from:', serverPath);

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