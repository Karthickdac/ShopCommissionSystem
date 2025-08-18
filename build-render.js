#!/usr/bin/env node
// Build script that creates the exact file Render expects
const fs = require('fs');
const path = require('path');

console.log('Building for Render deployment...');

// Create dist directory if it doesn't exist
if (!fs.existsSync('dist')) {
  fs.mkdirSync('dist', { recursive: true });
}

// Create the index.js file that Render expects
const indexContent = `#!/usr/bin/env node
// Generated startup file for Render
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

console.log('=== Fish Trading POS Starting ===');
console.log('Node.js version:', process.version);
console.log('Current directory:', process.cwd());
console.log('__dirname:', __dirname);

// Set environment
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.PORT = process.env.PORT || '10000';

console.log('Environment variables:');
console.log('- NODE_ENV:', process.env.NODE_ENV);
console.log('- PORT:', process.env.PORT);
console.log('- DATABASE_URL:', process.env.DATABASE_URL ? 'Set' : 'Not set');

// Install tsx if needed
try {
  execSync('npx tsx --version', { stdio: 'pipe' });
  console.log('✅ tsx available');
} catch (error) {
  console.log('Installing tsx...');
  execSync('npm install tsx', { stdio: 'inherit' });
}

// Find server file with multiple path attempts
const possiblePaths = [
  path.join(__dirname, '..', 'server', 'index.ts'),
  path.join(process.cwd(), 'server', 'index.ts'),
  'server/index.ts',
  './server/index.ts'
];

let serverPath;
console.log('Searching for server file...');
for (const testPath of possiblePaths) {
  console.log('Checking:', testPath);
  if (fs.existsSync(testPath)) {
    serverPath = testPath;
    console.log('✅ Found server at:', serverPath);
    break;
  }
}

if (!serverPath) {
  console.error('❌ Could not find server/index.ts');
  console.log('Current directory contents:');
  console.log(fs.readdirSync('.'));
  if (fs.existsSync('server')) {
    console.log('Server directory contents:');
    console.log(fs.readdirSync('server'));
  }
  process.exit(1);
}

// Start the server
console.log('🚀 Starting server...');
const child = spawn('npx', ['tsx', serverPath], {
  stdio: 'inherit',
  env: process.env
});

child.on('error', (error) => {
  console.error('❌ Server error:', error);
  process.exit(1);
});

child.on('exit', (code) => {
  console.log(\`Server exited with code \${code}\`);
  process.exit(code || 0);
});

// Handle graceful shutdown
['SIGTERM', 'SIGINT'].forEach(signal => {
  process.on(signal, () => {
    console.log(\`Received \${signal}, shutting down...\`);
    child.kill(signal);
  });
});

console.log('✅ Server startup complete');
`;

fs.writeFileSync('dist/index.js', indexContent);
console.log('✅ Created dist/index.js');

// Make it executable
try {
  fs.chmodSync('dist/index.js', '755');
  console.log('✅ Made dist/index.js executable');
} catch (error) {
  console.log('Note: Could not set executable permissions');
}

console.log('✅ Build complete - Render deployment ready');