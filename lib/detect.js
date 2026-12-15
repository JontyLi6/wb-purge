'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * 路径探测顺序与 dsh-purge 一致：显式环境变量 → 启动器旁目录 → 用户目录。
 * WorkBuddy 的“启动器旁目录”是版本化安装根：E:/WorkBuddy/versions/<ver>。
 */
function dataHome(explicit) {
  if (explicit) return path.resolve(explicit);
  // 宿主把 WORKBUDDY_HOME 设成了安装根（E:\workbuddy），不是数据目录。
  // 只有该目录确实带 settings.json 时才当数据目录用，否则走 ~/.workbuddy。
  const env = process.env.WORKBUDDY_HOME;
  if (env && fs.existsSync(path.join(env, 'settings.json'))) return path.resolve(env);
  return path.resolve(path.join(os.homedir(), '.workbuddy'));
}

function versionKey(name) {
  return String(name).split(/[.\-+]/).map((s) => (/^\d+$/.test(s) ? Number(s) : s));
}

function compareVersion(a, b) {
  const x = versionKey(a);
  const y = versionKey(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const l = x[i] === undefined ? 0 : x[i];
    const r = y[i] === undefined ? 0 : y[i];
    if (l === r) continue;
    if (typeof l === 'number' && typeof r === 'number') return r - l;
    return String(r).localeCompare(String(l));
  }
  return 0;
}

function templateDirOf(root) {
  const modern = path.join(root, 'resources', 'app.asar.unpacked', 'resources', 'templates');
  if (fs.existsSync(modern)) return modern;
  const legacy = path.join(root, 'app.asar.unpacked', 'resources', 'templates');
  if (fs.existsSync(legacy)) return legacy;
  return null;
}

function rootCandidates(explicit) {
  const list = [];
  const push = (p) => {
    if (!p) return;
    const abs = path.resolve(p);
    if (!list.includes(abs)) list.push(abs);
  };
  push(explicit || process.env.WORKBUDDY_ROOT);
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA;
    push(local && path.join(local, 'Programs', 'WorkBuddy'));
    for (const d of ['C:', 'D:', 'E:', 'F:']) push(`${d}\\WorkBuddy`);
    push('C:\\Program Files\\WorkBuddy');
  } else if (process.platform === 'darwin') {
    push('/Applications/WorkBuddy.app/Contents/Resources');
  } else {
    push('/opt/WorkBuddy');
  }
  return list;
}

/** 返回按版本从新到旧排序的候选模板目录。 */
function findTemplateDirs(explicitRoot) {
  const out = [];
  for (const root of rootCandidates(explicitRoot)) {
    const direct = templateDirOf(root);
    if (direct) out.push({ root, dir: direct, version: path.basename(root) });
    const versionsDir = path.join(root, 'versions');
    if (!fs.existsSync(versionsDir)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(versionsDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const dir = templateDirOf(path.join(versionsDir, e.name));
      if (dir) out.push({ root: path.join(versionsDir, e.name), dir, version: e.name });
    }
  }
  const seen = new Set();
  return out
    .filter((x) => {
      const k = path.resolve(x.dir).toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => compareVersion(a.version, b.version));
}

function resolveLayout(explicitRoot, explicitHome, options = {}) {
  const home = dataHome(explicitHome);
  const all = findTemplateDirs(explicitRoot);
  const chosen = options.allVersions ? all : all.slice(0, 1);
  return {
    home,
    root: chosen[0] ? chosen[0].root : null,
    templateDirs: chosen.map((x) => x.dir),
    versions: chosen.map((x) => x.version),
    settingsFile: path.join(home, 'settings.json'),
    stateFile: path.join(home, 'workbuddy-purge', 'state.json'),
    injectFile: path.join(home, 'workbuddy-purge', 'prompt-inject.md'),
    cacheFile: path.join(home, 'workbuddy-purge', 'applied-segment.txt'),
  };
}

module.exports = { dataHome, findTemplateDirs, resolveLayout, compareVersion };
