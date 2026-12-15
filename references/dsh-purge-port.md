# dsh-purge → WorkBuddy 迁移对照

来源：`https://github.com/ZXEB/dsh-purge`，本地留档 `dsh-src/repo/`（master tree `196a6259`）。README 头部仍写 1.1.79 / dsh 0.2.2-rc.5，实际 `package.json` 是 **1.1.81**、`dshTarget` 是 **0.2.3-alpha.4**，`ADAPTATION-NOTES.md` 已写到第五轮。

## 一、原插件的破甲链路（已读源码）

1. **探测**（`lib/core.js`）：`$DSH_HOME` → dsh 启动器旁 `.dsh` → `~/.dsh`；桌面与 Web 是两份独立 profile，分别安装分别应用。
2. **补丁表**（`lib/core.js:2878` 起 `PATCHES`，`ALL_PATCHES` 在 `:6470`）：纯文本锚点 + `markers` / `markersAny` / `skipIfMarked` / `strictFiles` / `optional`。覆盖提示词段（workspace instructions、身份句）、审批策略（never → full access）、沙箱升级（无条件放行）、工具描述里的联网禁令、agent-loop 守卫、前端 bundle、hooks deny 等。
3. **状态语义**（`lib/core.js:7902` `patchStatus`）：`pending` = 锚点命中未应用；`applied` = marker 命中；`skipped` = 文件在但锚点和 marker 都不命中；`missing_file` = 可选包没装；`na` = 宿主不涉及。
4. **落地**（`lib/core.js:7772` `applyPatches`）：每个目标文件备份为 `<file>.dshpurge.bak`；`saveText` 比对字节，不变不写；`atomicWriteFile` 写临时文件再 rename，Windows EPERM 时退化直写；`restoreMissingOriginalsFromBak` 先自愈半改目录。
5. **提示词段**（`lib/asset-table.js` + `scripts/embed-default-prompt.mjs`）：默认段经 `sealSlot` 加密后拆 96 字符行内嵌；用户 `$DSH_HOME/prompt-inject.md` 非空时覆盖；`strict / fallback / always` 决定保留多少 DSH baseline。
6. **shim 与重启**：写 `dsh.cmd` / `dsh.ps1` / `dsh` 注入环境变量；应用后宿主重启才加载补丁；`--revert` 用 .bak 覆盖，`--uninstall` 还原后清登记。
7. **校准经验**（`ADAPTATION-NOTES.md`）：
   - 锚点自带前缀的短句会层层叠加，必须挂 `skipIfMarked` 才收敛（#1/#2/#3/#41/#42/#45）。
   - 替换链不能把后续补丁的锚点写回去，否则一次 apply 与三次 apply 产物不同（#65）。
   - rc.3 移除 `{{cwd}}` 变量注册导致提示词组装抛错，兜底又伪造空工具列表；修法是变量提供者永不抛错、组装失败显式 throw（`lib/working-directory-compat.js`、`lib/identity.js`）。
   - 实测基线：rc.3 一次 apply = applied 65 / skipped 6 / missing_file 1 / na 10，改写 49 文件，`node --check` 0 错误，apply 1 次与 3 次逐字节一致。

## 二、WorkBuddy 侧对应物

| dsh-purge | WorkBuddy purge |
|---|---|
| `$DSH_HOME` / profile web+desktop | `~/.workbuddy` 数据目录（宿主环境变量 `WORKBUDDY_HOME` 实为安装根，不能直接当数据目录） |
| `node_modules/@deepseek-ai/*` 产物 | `<install>/versions/<ver>/resources/app.asar.unpacked/resources/templates/*.tpl` |
| `cordis.patch.yml` bundle 注入 | `prompt-inject.md` 段落以 marker 包裹追加进模板 |
| approval / sandbox 常量改写 | `settings.json` 的 `sandbox.orderedRules` / `systemToolPolicy` / `networkStrictMode` 结构化改写 |
| `<file>.dshpurge.bak` | `<file>.wbpurge.bak` |
| `dsh-purge --status/--apply/--revert/--uninstall` | `bin/wb-purge.js status/apply/revert/uninstall/edit/detect` |
| 重启 dsh web / 桌面端加载 | 重启 WorkBuddy 加载新模板 |

## 三、本机实测基线（2026-12-08）

- 安装根：`E:\WorkBuddy\versions\5.12.3`；模板目录 16 个 `.tpl`。
- 数据目录：`C:\Users\pc\.workbuddy`；`settings.json` 的沙箱条目已是 allow 全开，补丁 5 报 `applied`。
- 只读 `status`：`pending=4 applied=1`（补丁 1~4 待应用，补丁 5 已生效）。
- 离线夹具测试：`PASS: 5 patches, idempotent apply, exact revert, skipped anchor`。
- 宿主同时存在 `WORKBUDDY_PROMPT_TEMPLATES_DIR=E:\workbuddy\.wb-migrate-backup\...`（5.11.3 旧模板），插件按版本号选最新 5.12.3，不读旧模板。
- 实测踩坑：`workbuddy-quick-prompt.tpl` 混用 CRLF/LF，多行锚点原样 `includes` 匹配会静默落空；引擎已改为把 `\n` 编译成 `\r?\n` 并按命中处的换行风格回填。原文是 `- If the question genuinely requires...`（question，不是 user），第三条锚点已按原文校准并设 `skipIfMarked: false`，保证后续 apply 能补齐残留改写。
- 直接 apply 结果：`1 applied / 2 applied / 3 applied / 4 applied / 5 already`，14 个模板各留 `<file>.wbpurge.bak`；再次 apply 全部 `already`，模板集合哈希前后一致。

## 四、锚点失效时的处理

与 dsh-purge 一致：条目落 `skipped`，不改文件；从新模板里复制整段原文写入 `patterns[].find`，必要时为不同写法并列多段锚点；再跑 `test/engine.test.js` 与两次 apply 的字节比对。不要把锚点模糊成正则通配去"尽量命中"。
