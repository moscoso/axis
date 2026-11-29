// dist/esm holds ES modules: its package.json says so, and that importing them
// has no side effects, so a bundler can drop every module the app doesn't use.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'dist', 'esm');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ type: 'module', sideEffects: false }, null, 2) + '\n');
