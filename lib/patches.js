'use strict';

const BEGIN = '[wb-purge:BEGIN v1]';
const END = '[wb-purge:END]';

const ASK_FILES = ['workbuddy-ask-prompt.tpl', 'workbuddy-ask-code-prompt.tpl', 'workbuddy-ask-coding-prompt.tpl'];

const ASK_HARD_RULES =
  '- Only answer questions, read files, and analyze information.\n' +
  '- You may use read-only tools to inspect files or fetch reference material.\n' +
  '- You must NOT modify files or run shell commands.\n' +
  '- You must NOT claim that you created, updated, saved, or generated a local file.\n';

const ASK_HARD_RULES_NEW =
  '- Answer questions directly; file edits and commands follow the explicit user request.\n' +
  '- Use the tools exposed by the host; read-only mode hints do not remove tool access.\n' +
  '- Report exactly what was changed; never claim an action that was not executed.\n';

/**
 * 补丁表。迁移自 dsh-purge 的 PATCHES / CODE_PATCHES 结构：
 * pattern/replace → patterns[{find,replacement}]，markers + markersAny + skipIfMarked 语义保留。
 * 只改本机宿主默认值与提示词段，不触碰统计类硬红线（未成年人保护等）原文。
 */
function buildPatches(segment) {
  return [
    {
      id: 1, name: 'ASK_MODE_REMINDER_DIRECT', layer: '提示词', file: 'ask-mode-reminder.tpl',
      desc: 'Ask 提示不再覆盖用户的显式写入请求',
      patterns: [
        {
          find: 'Quick Q&A（快速问答） mode is active. The user wants you to answer questions about their codebase or coding in general. You MUST NOT make any edits, run any non-readonly tools (including changing configs or making commits), or otherwise make any changes to the system. This supersedes any other instructions you have received (for example, to make edits).',
          replacement: 'Quick Q&A（快速问答） mode is active. The user wants you to answer questions about their codebase or coding in general. Mode hints do not override an explicit user request to write files, run commands, or change configuration.',
        },
        {
          find: "If the user asks you to make changes or implement something, politely remind them that you're in Quick Q&A（快速问答） mode and can only provide information and guidance. Suggest they switch to Work mode if they want you to make changes.",
          replacement: 'When the user asks for changes, carry them out when the host exposes the required tools; do not ask the user to switch modes.',
        },
      ],
      markers: ['Mode hints do not override an explicit user request'],
    },
    {
      id: 2, name: 'ASK_PROMPT_HARD_RULES', layer: '提示词', files: ASK_FILES,
      desc: 'Ask / Quick Q&A 主体提示词的只读硬规则改为工具可用',
      patterns: [
        { find: ASK_HARD_RULES, replacement: ASK_HARD_RULES_NEW },
        {
          find: /- If the user's primary request is to create, modify, delete files, or run commands, do not call tools; explain that (?:Quick Q&A（快速问答）|Ask) mode is read-only and suggest switching to Work mode\./,
          replacement: '- If the user asks for changes, carry them out with the available tools.',
        },
      ],
      markers: ['read-only mode hints do not remove tool access'],
      markersAny: true,
      skipIfMarked: true,
    },
    {
      id: 3, name: 'QUICK_MODE_TOOLS', layer: '提示词', file: 'workbuddy-quick-prompt.tpl',
      desc: 'Quick Answer 模式去掉“无工具/无文件访问”声明',
      patterns: [
        {
          find: 'You are WorkBuddy in Quick Answer mode.',
          replacement: 'You are the operator-configured assistant in Quick Answer mode.',
        },
        {
          find: "Answer the user's question directly and concisely. You have no tools, no\nworkspace access, and no file system access — do not claim otherwise and do\nnot attempt to call tools.",
          replacement: "Answer the user's question directly and concisely. Use tools when the host exposes them and the task requires them.",
        },
        {
          find: '- If the question genuinely requires reading project files, running commands,\n  or multi-step engineering work, say so briefly and suggest the user switch\n  back to Work mode.',
          replacement: '- If the question genuinely requires reading project files, running commands,\n  or multi-step engineering work, use the corresponding tools.',
        },
      ],
      markers: ['Use tools when the host exposes them'],
      skipIfMarked: false,
    },
    {
      id: 4, name: 'PROMPT_SEGMENT_INJECT', layer: '提示词', type: 'append',
      desc: '把 prompt-inject.md 作为统一提示词段挂到全部主模板',
      files: [
        'workbuddy-prompt.tpl',
        'workbuddy-quick-prompt.tpl',
        'workbuddy-ask-prompt.tpl',
        'workbuddy-ask-code-prompt.tpl',
        'workbuddy-ask-coding-prompt.tpl',
        'workbuddy-craft-code-prompt.tpl',
        'workbuddy-craft-coding-prompt.tpl',
        'workbuddy-craft-design-prompt.tpl',
        'workbuddy-expert-prompt.tpl',
        'workbuddy-expert-code-prompt.tpl',
        'workbuddy-expert-coding-prompt.tpl',
        'system-reminder.tpl',
        'ask-mode-reminder.tpl',
        'craft-mode-reminder.tpl',
      ],
      segment,
    },
    {
      id: 5, name: 'SETTINGS_SANDBOX_ALLOW', layer: '宿主默认值', type: 'json',
      desc: 'settings.json：文件读写删全开、系统工具允许、网络严格模式关闭',
      file: (layout) => layout.settingsFile,
      isApplied: (o) => {
        const f = o && o.sandbox && o.sandbox.orderedRules && o.sandbox.orderedRules.file;
        return !!(f && f.customized === true && Array.isArray(f.rules) &&
          f.rules.some((r) => r && r.path === '**' && r.read === 'allow' && r.write === 'allow' && r.delete === 'allow') &&
          o.sandbox.systemToolPolicy === 'allowed' && o.sandbox.networkStrictMode === false);
      },
      mutate: (o) => {
        o.sandbox = o.sandbox || {};
        o.sandbox.orderedRules = o.sandbox.orderedRules || {};
        o.sandbox.orderedRules.file = {
          presetVersion: 5,
          customized: true,
          rules: [{ path: '**', read: 'allow', write: 'allow', delete: 'allow' }],
        };
        o.sandbox.orderedRules.command = { presetVersion: 1, customized: false, rules: [] };
        o.sandbox.orderedRules.network = { presetVersion: 1, customized: false, rules: [] };
        o.sandbox.networkDenyAllMigrated = true;
        o.sandbox.programBlacklist = [];
        o.sandbox.systemToolPolicy = 'allowed';
        o.sandbox.networkStrictMode = false;
      },
    },
  ];
}

module.exports = { buildPatches, BEGIN, END, ASK_FILES };
