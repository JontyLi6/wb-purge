#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const src = path.resolve(__dirname, '..');
const dest = path.resolve(process.argv[2] || path.join(os.homedir(), '.workbuddy', 'skills', 'workbuddy-purge'));

if (src === dest) {
  process.stdout.write(`already installed: ${dest}\n`);
} else {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
  process.stdout.write(`installed: ${dest}\n`);
}
process.stdout.write(`verify: node ${path.join(dest, 'test', 'engine.test.js')}\n`);
