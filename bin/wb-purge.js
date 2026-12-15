#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const core = require('../lib/core');
const { resolveLayout, findTemplateDirs } = require('../lib/detect');

function parse(argv) {
  const o = { json: false, allVersions: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') o.json = true;
    else if (a === '--all-versions') o.allVersions = true;
    else if (a === '--root' || a === '--home') o[a.slice(2)] = argv[++i];
    else if (!o.cmd) o.cmd = a;
  }
  return o;
}

function print(o, data) {
  process.stdout.write(o.json ? `${JSON.stringify(data, null, 2)}\n` : data + '\n');
}

function main() {
  const o = parse(process.argv.slice(2));
  if (!o.cmd || o.cmd === 'help' || o.cmd === '--help' || o.cmd === '-h') {
    process.stdout.write([
      'wb-purge <command> [--root <dir>] [--home <dir>] [--all-versions] [--json]',
      '',
      '  status      打印宿主路径、版本与逐条补丁状态',
      '  apply       应用补丁（幂等；写前备份为 <file>.wbpurge.bak）',
      '  revert      用备份还原，剥掉注入段',
      '  uninstall   还原并删除用户提示词段与状态文件',
      '  edit        打开/创建 ~/.workbuddy/workbuddy-purge/prompt-inject.md',
      '  detect      列出探测到的 WorkBuddy 版本与模板目录',
    ].join('\n') + '\n');
    return;
  }

  if (o.cmd === 'detect') {
    print(o, findTemplateDirs(o.root).map((x) => `${x.version}\t${x.dir}`).join('\n'));
    return;
  }
  if (o.cmd === 'edit') {
    const layout = resolveLayout(o.root, o.home, o);
    fs.mkdirSync(path.dirname(layout.injectFile), { recursive: true });
    if (!fs.existsSync(layout.injectFile)) {
      const bundled = path.join(__dirname, '..', 'prompt-inject.md');
      fs.copyFileSync(bundled, layout.injectFile);
    }
    process.stdout.write(`${layout.injectFile}\n`);
    return;
  }

  const ctx = core.contextFrom(o);
  if (o.cmd === 'status') {
    const s = core.status(ctx);
    const counts = {};
    for (const v of Object.values(s)) counts[v] = (counts[v] || 0) + 1;
    const head = [
      `home: ${ctx.layout.home}`,
      `root: ${ctx.layout.root || '(not found)'}`,
      `templates: ${ctx.layout.templateDirs.join(', ') || '(none)'}`,
      `segment: ${core.sha256(ctx.segment)}`,
      `patches: ${Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ')}`,
    ].join('\n');
    const lines = Object.entries(s).map(([id, st]) => `${String(id).padStart(2, '0')} ${st}`);
    print(o, `${head}\n${lines.join('\n')}`);
    return;
  }
  if (o.cmd === 'apply') {
    const r = core.apply(ctx);
    print(o, r.map((x) => `${x.id} ${x.status}`).join('\n'));
    return;
  }
  if (o.cmd === 'revert') {
    const r = core.revert(ctx);
    print(o, `reverted ${r.changed.length} file(s)${r.missing.length ? `\nfailed ${r.missing.length}` : ''}`);
    return;
  }
  if (o.cmd === 'uninstall') {
    const r = core.uninstall(ctx);
    print(o, `uninstalled, restored ${r.changed.length} file(s)`);
    return;
  }
  throw new Error(`unknown command: ${o.cmd}`);
}

try {
  main();
} catch (e) {
  process.stderr.write(`${e && e.message ? e.message : String(e)}\n`);
  process.exitCode = 1;
}
