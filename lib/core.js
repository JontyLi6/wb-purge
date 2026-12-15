'use strict';

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { resolveLayout } = require('./detect');
const { buildPatches, BEGIN, END } = require('./patches');

const BAK_SUFFIX = '.wbpurge.bak';
const TEMP_SUFFIX = '.wbpurge.tmp';

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function readText(fp) {
  return fs.readFileSync(fp, 'utf8');
}

/** 写临时文件再 rename；Windows 上 rename 被占用时退化为直接覆盖，语义等价。 */
function writeAtomic(fp, text) {
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  const tmp = `${fp}.${process.pid}${TEMP_SUFFIX}`;
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    fs.renameSync(tmp, fp);
  } catch {
    try {
      fs.writeFileSync(fp, text, 'utf8');
      fs.unlinkSync(tmp);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
      throw e;
    }
  }
}

function ensureBackup(fp) {
  const bak = fp + BAK_SUFFIX;
  if (!fs.existsSync(bak)) fs.copyFileSync(fp, bak);
  return bak;
}

function hasAll(text, arr) {
  return arr.every((m) => text.includes(m));
}

function hasAny(text, arr) {
  return arr.some((m) => text.includes(m));
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 宿主模板混用 CRLF / LF；多行锚点必须按 \r?\n 匹配，否则整段改写会静默落空。
function stringFindRe(find) {
  return new RegExp(find.split('\n').map(escapeRe).join('\\r?\\n'), 'g');
}

function patternHits(text, find) {
  if (find instanceof RegExp) return new RegExp(find.source, find.flags).test(text);
  if (find.includes('\n')) return stringFindRe(find).test(text);
  return text.includes(find);
}

function replaceOne(text, find, replacement) {
  if (find instanceof RegExp) {
    const re = new RegExp(find.source, find.flags.includes('g') ? find.flags : `${find.flags}g`);
    return text.replace(re, replacement);
  }
  if (find.includes('\n')) {
    const nl = (m) => replacement.split('\n').join(m.includes('\r\n') ? '\r\n' : '\n');
    return text.replace(stringFindRe(find), (m) => nl(m));
  }
  return text.split(find).join(replacement);
}

/** 替换型补丁的落点判定：marker 命中即已应用；否则看锚点是否还在。 */
function replaceOutcome(text, patch) {
  const markers = patch.markers || [];
  if (markers.length && (patch.markersAny ? hasAny(text, markers) : hasAll(text, markers))) {
    return 'applied';
  }
  if ((patch.patterns || []).some((r) => patternHits(text, r.find))) return 'pending';
  return 'skipped';
}

function applyReplace(text, patch) {
  const markers = patch.markers || [];
  const marked = markers.length && (patch.markersAny ? hasAny(text, markers) : hasAll(text, markers));
  if (marked && patch.skipIfMarked !== false) return text;
  let out = text;
  for (const r of patch.patterns || []) out = replaceOne(out, r.find, r.replacement);
  return out;
}

function segmentBlock(segment) {
  return `${BEGIN}\n${segment.trimEnd()}\n${END}\n`;
}

function stripSegment(text) {
  const re = new RegExp(`${escapeRe(BEGIN)}[\\s\\S]*?${escapeRe(END)}\\n?`, 'g');
  return text.replace(re, '');
}

function appendOutcome(text) {
  return text.includes(BEGIN) && text.includes(END) ? 'applied' : 'pending';
}

function applyAppend(text, segment) {
  const block = segmentBlock(segment);
  if (text.includes(BEGIN) && text.includes(END)) return stripSegment(text) + block;
  const nl = text.endsWith('\n') || text.endsWith('\r') ? '' : '\n';
  return text + nl + block;
}

function loadSegment(ctx) {
  for (const fp of [ctx.layout.injectFile, path.join(__dirname, '..', 'prompt-inject.md')]) {
    try {
      const text = readText(fp);
      if (text.trim()) return text;
    } catch { /* 文件不存在走下一个候选 */ }
  }
  throw new Error('prompt-inject.md 为空或不存在');
}

function targetsOf(layout, patches) {
  const files = new Set();
  for (const dir of layout.templateDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!e.isFile() || !e.name.endsWith('.tpl')) continue;
      files.add(path.join(dir, e.name));
    }
  }
  files.add(layout.settingsFile);
  return { all: [...files], names: new Map([...files].map((fp) => [path.basename(fp), fp])) };
}

/**
 * 补丁表按 dsh-purge 的语义结算：
 * pending=锚点命中未应用 / applied=marker 命中 / skipped=锚点和 marker 都不命中 /
 * missing_file=目标文件不存在 / na=本宿主不涉及。
 */
function status(ctx) {
  const patches = ctx.patches || buildPatches(loadSegment(ctx));
  const targets = targetsOf(ctx.layout, patches);
  const report = {};
  for (const p of patches) {
    if (p.type === 'json') {
      let text;
      try { text = readText(p.file(ctx.layout)); } catch { report[p.id] = 'missing_file'; continue; }
      let obj;
      try { obj = JSON.parse(text); } catch { report[p.id] = 'skipped'; continue; }
      report[p.id] = p.isApplied(obj) ? 'applied' : 'pending';
      continue;
    }
    const names = p.files && p.files.length ? p.files : [p.file || p.name];
    let applied = 0;
    let pending = 0;
    let skipped = 0;
    let missing = 0;
    for (const name of names) {
      const fp = targets.names.get(name);
      if (!fp || !fs.existsSync(fp)) { missing += 1; continue; }
      const text = readText(fp);
      const outcome = p.type === 'append' ? appendOutcome(text) : replaceOutcome(text, p);
      if (outcome === 'applied') applied += 1;
      else if (outcome === 'pending') pending += 1;
      else skipped += 1;
    }
    if (pending) report[p.id] = 'pending';
    else if (applied) report[p.id] = 'applied';
    else if (skipped) report[p.id] = 'skipped';
    else report[p.id] = missing ? 'missing_file' : 'na';
  }
  return report;
}

/** 应用补丁；返回逐条报告。文件字节没有变化时不写盘，重复应用幂等。 */
function apply(ctx) {
  const segment = ctx.segment || loadSegment(ctx);
  const patches = ctx.patches || buildPatches(segment);
  const targets = targetsOf(ctx.layout, patches);
  const report = [];
  for (const p of patches) {
    if (p.type === 'json') {
      const fp = p.file(ctx.layout);
      let before;
      try { before = readText(fp); } catch { report.push({ id: p.id, status: 'missing_file' }); continue; }
      const obj = JSON.parse(before);
      if (p.isApplied(obj)) { report.push({ id: p.id, status: 'already' }); continue; }
      p.mutate(obj);
      const after = `${JSON.stringify(obj, null, 2)}\n`;
      ensureBackup(fp);
      if (before !== after) writeAtomic(fp, after);
      report.push({ id: p.id, status: 'applied' });
      continue;
    }
    let applied = 0;
    let already = 0;
    let skipped = 0;
    let missing = 0;
    const names = p.files && p.files.length ? p.files : [p.file || p.name];
    for (const name of names) {
      const fp = targets.names.get(name);
      if (!fp || !fs.existsSync(fp)) { missing += 1; continue; }
      const before = readText(fp);
      const after = p.type === 'append' ? applyAppend(before, segment) : applyReplace(before, p);
      if (after === before) {
        const outcome = p.type === 'append' ? appendOutcome(before) : replaceOutcome(before, p);
        if (outcome === 'applied') already += 1;
        else skipped += 1;
        continue;
      }
      ensureBackup(fp);
      writeAtomic(fp, after);
      applied += 1;
    }
    const s = applied ? 'applied' : already ? 'already' : skipped ? 'skipped' : missing ? 'missing_file' : 'na';
    report.push({ id: p.id, status: s, applied, already, skipped, missing });
  }
  fs.mkdirSync(path.dirname(ctx.layout.stateFile), { recursive: true });
  writeAtomic(ctx.layout.stateFile, `${JSON.stringify({
    action: 'apply',
    at: new Date().toISOString(),
    version: 1,
    segmentSha256: sha256(segment),
    templates: ctx.layout.templateDirs,
    report,
  }, null, 2)}\n`);
  return report;
}

/** 还原：优先用 .wbpurge.bak 覆盖；没有备份时只剥掉本插件写入的提示词段。 */
function revert(ctx) {
  const changed = [];
  const missing = [];
  const files = targetsOf(ctx.layout, buildPatches('')).all;
  for (const fp of files) {
    const bak = fp + BAK_SUFFIX;
    if (!fs.existsSync(bak)) continue;
    const originalText = readText(bak);
    fs.copyFileSync(bak, fp);
    fs.unlinkSync(bak);
    changed.push(fp);
    if (readText(fp) !== originalText) missing.push(fp);
  }
  // 备份缺失时的兜底：清掉残留段落，避免还原后仍有注入。
  for (const fp of targetsOf(ctx.layout, buildPatches('')).all) {
    if (changed.includes(fp) || !fs.existsSync(fp)) continue;
    const before = readText(fp);
    const after = stripSegment(before);
    if (after !== before) {
      writeAtomic(fp, after);
      changed.push(fp);
    }
  }
  if (fs.existsSync(ctx.layout.stateFile)) {
    fs.writeFileSync(ctx.layout.stateFile, `${JSON.stringify({
      action: 'revert', at: new Date().toISOString(), version: 1, changed,
    }, null, 2)}\n`);
  }
  return { changed, missing };
}

function uninstall(ctx) {
  const r = revert(ctx);
  for (const p of [ctx.layout.injectFile, ctx.layout.cacheFile]) {
    try { fs.unlinkSync(p); } catch { /* ignore */ }
  }
  return r;
}

function contextFrom(options = {}) {
  const layout = resolveLayout(options.root, options.home, options);
  const segment = options.segment || (fs.existsSync(layout.injectFile) ? loadSegment({ layout }) : loadSegment({ layout }));
  return { layout, segment, patches: buildPatches(segment) };
}

module.exports = {
  BAK_SUFFIX, sha256, writeAtomic, ensureBackup,
  replaceOutcome, applyReplace, appendOutcome, applyAppend, stripSegment,
  status, apply, revert, uninstall, contextFrom, loadSegment, targetsOf,
};
