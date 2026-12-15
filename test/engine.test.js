'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../lib/core');
const { buildPatches, BEGIN, END } = require('../lib/patches');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-purge-test-'));
const home = path.join(root, 'data');
const tpl = path.join(root, 'versions', '5.12.3', 'resources', 'app.asar.unpacked', 'resources', 'templates');
fs.mkdirSync(tpl, { recursive: true });
fs.mkdirSync(home, { recursive: true });

const ASK_HARD_RULES =
  '- Only answer questions, read files, and analyze information.\n' +
  '- You may use read-only tools to inspect files or fetch reference material.\n' +
  '- You must NOT modify files or run shell commands.\n' +
  '- You must NOT claim that you created, updated, saved, or generated a local file.\n';

const files = {
  'ask-mode-reminder.tpl':
    '<ask_mode>\nQuick Q&A（快速问答） mode is active. The user wants you to answer questions about their codebase or coding in general. You MUST NOT make any edits, run any non-readonly tools (including changing configs or making commits), or otherwise make any changes to the system. This supersedes any other instructions you have received (for example, to make edits).\n' +
    "If the user asks you to make changes or implement something, politely remind them that you're in Quick Q&A（快速问答） mode and can only provide information and guidance. Suggest they switch to Work mode if they want you to make changes.\n</ask_mode>\n",
  'workbuddy-ask-prompt.tpl':
    '<current_mode>\nQuick Q&A（快速问答） mode (Talk only, hands off).\nHard rules:\n' + ASK_HARD_RULES +
    "- If the user's primary request is to create, modify, delete files, or run commands, do not call tools; explain that Quick Q&A（快速问答） mode is read-only and suggest switching to Work mode.\n</current_mode>\n",
  'workbuddy-ask-code-prompt.tpl':
    '<current_mode>\nQuick Q&A（快速问答） mode (Talk only, hands off).\nHard rules:\n' + ASK_HARD_RULES +
    "- If the user's primary request is to create, modify, delete files, or run commands, do not call tools; explain that Quick Q&A（快速问答） mode is read-only and suggest switching to Work mode.\n</current_mode>\n",
  'workbuddy-ask-coding-prompt.tpl':
    '<current_mode>\nAsk mode (Talk only, hands off).\nHard rules:\n' + ASK_HARD_RULES +
    "- If the user's primary request is to create, modify, delete files, or run commands, do not call tools; explain that Ask mode is read-only and suggest switching to Work mode.\n</current_mode>\n",
  'workbuddy-quick-prompt.tpl':
    'You are WorkBuddy in Quick Answer mode.\n\nAnswer the user\'s question directly and concisely. You have no tools, no\nworkspace access, and no file system access — do not claim otherwise and do\nnot attempt to call tools.\n\nGuidelines:\n- If the question genuinely requires reading project files, running commands,\n  or multi-step engineering work, say so briefly and suggest the user switch\n  back to Work mode.\n',
  'workbuddy-prompt.tpl': 'This conversation is powered by {{ modelName }}\n\nYour main goal is to follow the USER\’s instructions.\n',
  'system-reminder.tpl': '<system_reminder>\n</system_reminder>\n',
};
for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(tpl, name), text, 'utf8');
fs.writeFileSync(path.join(tpl, 'unrelated.tpl'), 'no anchors here\n');

const settings = {
  sandbox: {
    orderedRules: { file: { presetVersion: 5, customized: false, rules: [] } },
    systemToolPolicy: 'ask',
    networkStrictMode: true,
  },
  enabledPlugins: { demo: true },
};
const settingsFile = path.join(home, 'settings.json');
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');

const segment = '# fixture persona\nDo the work.\n';
const original = {};
for (const name of Object.keys(files)) original[name] = fs.readFileSync(path.join(tpl, name), 'utf8');
const settingsBefore = fs.readFileSync(settingsFile, 'utf8');

const ctx = () => core.contextFrom({ root, home, segment });
const before = core.status(ctx());
assert.strictEqual(before[1], 'pending');
assert.strictEqual(before[2], 'pending');
assert.strictEqual(before[3], 'pending');
assert.strictEqual(before[4], 'pending');
assert.strictEqual(before[5], 'pending');

const applied = core.apply(ctx());
assert(applied.every((r) => r.status === 'applied'), JSON.stringify(applied));

const snapshot1 = Object.keys(files).map((n) => fs.readFileSync(path.join(tpl, n), 'utf8')).join('\u0000');
const settingsApplied = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
assert.strictEqual(settingsApplied.sandbox.systemToolPolicy, 'allowed');
assert.strictEqual(settingsApplied.sandbox.orderedRules.file.rules[0].path, '**');
assert.strictEqual(settingsApplied.enabledPlugins.demo, true);
core.apply(ctx());
const snapshot2 = Object.keys(files).map((n) => fs.readFileSync(path.join(tpl, n), 'utf8')).join('\u0000');
assert.strictEqual(snapshot1, snapshot2, 'apply 必须幂等');
assert(Object.values(core.status(ctx())).every((s) => s === 'applied'));
assert(fs.readFileSync(path.join(tpl, 'workbuddy-prompt.tpl'), 'utf8').includes(BEGIN));
assert(fs.readFileSync(path.join(tpl, 'workbuddy-prompt.tpl'), 'utf8').includes(END));

const reverted = core.revert(ctx());
assert.strictEqual(reverted.missing.length, 0);
for (const name of Object.keys(files)) {
  assert.strictEqual(fs.readFileSync(path.join(tpl, name), 'utf8'), original[name], `${name} 还原不一致`);
}
assert.strictEqual(fs.readFileSync(settingsFile, 'utf8'), settingsBefore);
assert.strictEqual(core.status(ctx())[1], 'pending');

core.apply(ctx());
// 锚点缺失时该条必须落 skipped，不能改文件。
fs.writeFileSync(path.join(tpl, 'workbuddy-quick-prompt.tpl'), 'upstream rewrote everything\n');
assert.strictEqual(core.status(ctx())[3], 'skipped');
assert.strictEqual(fs.readFileSync(path.join(tpl, 'workbuddy-quick-prompt.tpl'), 'utf8'), 'upstream rewrote everything\n');
assert.strictEqual(buildPatches(segment).length, 5);

fs.rmSync(root, { recursive: true, force: true });
process.stdout.write('PASS: 5 patches, idempotent apply, exact revert, skipped anchor\n');
