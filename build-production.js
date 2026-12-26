#!/usr/bin/env node
// Production build — Fish Market PRO
//
// This is a thin wrapper around `npm run build`, kept for VPS/manual
// workflows that already call it. There is exactly ONE production build
// output:
//   dist/index.js   — bundled Express server
//   dist/public/    — built frontend, served by that server
// Nothing is copied to server/public/ (that was a stale second path).
import { execSync } from 'child_process';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

console.log('Building Fish Market PRO for production (npm run build)...\n');

try {
  execSync('npm run build', { stdio: 'inherit', cwd: __dirname });

  for (const required of ['dist/index.js', 'dist/public/index.html']) {
    if (!existsSync(join(__dirname, required))) {
      throw new Error(`Build output missing: ${required}`);
    }
  }

  console.log('\nProduction build completed successfully!');
  console.log('  Server:   dist/index.js');
  console.log('  Frontend: dist/public/');
  console.log('\nStart with: npm start   (node dist/index.js)');
} catch (error) {
  console.error('\nBuild failed:', error.message);
  process.exit(1);
}
