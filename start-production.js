#!/usr/bin/env node
// Production start — Fish Market PRO
//
// Thin wrapper kept for manual/VPS workflows. The canonical production
// start is `npm start` (= `node dist/index.js`). No tsx, no TypeScript
// source, no server/public — only the built bundle in dist/, which serves
// both the API and dist/public/. Run `npm run build` first.
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distPath = join(__dirname, 'dist', 'index.js');

if (!existsSync(distPath)) {
  console.error('dist/index.js not found. Run `npm run build` first.');
  process.exit(1);
}

const server = spawn(process.execPath, [distPath], {
  stdio: 'inherit',
  cwd: __dirname,
  env: { ...process.env, NODE_ENV: 'production' },
});

// Forward termination signals so PM2/systemd/Docker stops are clean.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.kill(signal));
}

server.on('error', (err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

server.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
