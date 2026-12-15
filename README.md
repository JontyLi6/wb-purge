# wb-purge

WorkBuddy 本机运行时破甲补丁引擎：一张**可回滚、幂等、逐条结算**的补丁表，统一宿主默认沙箱值、Ask / Quick 模式约束，并把自定义提示词段挂到全部主模板。纯 Node.js，零第三方依赖，命令行直接调用。

> 背景：把 [ZXEB/dsh-purge](https://github.com/ZXEB/dsh-purge) 的宿主适配机制迁移到 WorkBuddy。迁移对照与锚点校准记录见 [`references/dsh-purge-port.md`](references/dsh-purge-port.md)。本项目开源（MIT）。

## 特性

- **幂等**：同一补丁表重复 `apply` 产物逐字节一致，字节未变不写盘。
- **可回滚**：每个目标文件写前备份为 `<file>.wbpurge.bak`，`revert` 逐字节还原。
- **逐条结算**：`pending` / `applied` / `already` / `skipped` / `missing_file` / `na`，哪条生效一眼看清。
- **精确锚点**：纯文本锚点匹配；上游改写过该段则该条落 `skipped`，不产生半改文件。
- **换行兼容**：模板混用 CRLF / LF 时按 `\r?\n` 匹配，并按命中处的换行风格回填。
- **结构化配置**：`settings.json` 按 JSON 结构改写，不做整段正则替换。
- **提示词段可覆盖**：用户段优先于随包默认段；重复 `apply` 整段替换，不叠加。

## 要求

- Node.js ≥ 18（仅用内置模块，无需 `npm install`）
- Windows / macOS / Linux 均可，安装路径自动探测

## 快速开始

```sh
# 进入仓库目录后，先跑离线自测确认引擎完好
npm test
# PASS: 5 patches, idempotent apply, exact revert, skipped anchor
```

注册成全局命令，之后从任意目录直接调用：

```sh
npm link          # 注册全局 wb-purge 命令
wb-purge detect   # 探测安装路径与版本
wb-purge status   # 查看逐条补丁状态
wb-purge apply    # 应用补丁
```

Windows 不想 `npm link` 时，直接调用随包的 cmd 包装器：

```bat
wb-purge.cmd status
wb-purge.cmd apply
```

应用后**重启 WorkBuddy**，新开一轮对话才加载新模板。

## 命令参考

| 命令 | 作用 |
|---|---|
| `status` | 打印宿主路径、版本、提示词段哈希与逐条补丁状态 |
| `detect` | 列出探测到的 WorkBuddy 版本与模板目录 |
| `apply` | 应用补丁（幂等；写前备份为 `<file>.wbpurge.bak`） |
| `revert` | 用 `.bak` 覆盖还原，剥掉注入段；保留技能与用户段 |
| `uninstall` | 在 `revert` 基础上删除用户提示词段与状态文件 |
| `edit` | 创建 / 打开用户提示词段 `prompt-inject.md` |
| `help` | 打印帮助 |

全局参数：

| 参数 | 说明 |
|---|---|
| `--root <dir>` | 显式指定 WorkBuddy 安装根 |
| `--home <dir>` | 显式指定数据目录（优先级最高） |
| `--all-versions` | 覆盖所有已安装版本，默认只处理最新一个 |
| `--json` | 以 JSON 输出，便于脚本消费 |

## 补丁表

| id | 名称 | 目标 | 作用 |
|---|---|---|---|
| 1 | `ASK_MODE_REMINDER_DIRECT` | `ask-mode-reminder.tpl` | Ask 提示不再覆盖用户的显式写入请求 |
| 2 | `ASK_PROMPT_HARD_RULES` | `workbuddy-ask-{,code-,coding-}prompt.tpl` | 只读硬规则改为「用宿主暴露的工具执行」 |
| 3 | `QUICK_MODE_TOOLS` | `workbuddy-quick-prompt.tpl` | 去掉「无工具 / 无文件访问」声明与切换模式建议 |
| 4 | `PROMPT_SEGMENT_INJECT` | 全部主模板 + 三个 reminder | 挂载 `[wb-purge:BEGIN v1]` 提示词段 |
| 5 | `SETTINGS_SANDBOX_ALLOW` | `~/.workbuddy/settings.json` | 文件读写 `**` allow、`systemToolPolicy=allowed`、`networkStrictMode=false` |

统计类硬红线条款保持原文，不在改写范围。

## 工作原理

### 路径探测

顺序与 dsh-purge 一致：显式参数 → 宿主环境变量 → 启动器旁目录 → 用户目录。安装根按版本号从新到旧排序，默认取最新版本。`--root` / `--home` 可覆盖自动探测结果。

### 补丁结算语义

| 状态 | 含义 |
|---|---|
| `pending` | 锚点命中、尚未应用 |
| `applied` | marker 命中，已应用 |
| `already` | 本次 `apply` 未产生字节变化且此前已应用 |
| `skipped` | 文件存在，但锚点和 marker 都不命中（上游已改写） |
| `missing_file` | 目标文件不存在 |
| `na` | 本宿主不涉及 |

### 落盘

写临时文件再 `rename`；Windows 上 `rename` 被占用时退化为直接覆盖，语义等价。改模板后必须重启 WorkBuddy 才加载。

## 提示词段定制

```sh
wb-purge edit
# 编辑 ~/.workbuddy/workbuddy-purge/prompt-inject.md，然后 apply
```

段落以 `[wb-purge:BEGIN v1]` / `[wb-purge:END]` 包裹。用户文件非空时优先于随包默认段；重复 `apply` 会整段替换而非叠加。

## 测试

```sh
npm test
# 覆盖 5 条补丁、幂等 apply、逐字节 revert、锚点缺失落 skipped
```

离线夹具在临时目录里自建宿主结构，不触碰真实安装。锚点失效时的重校准方法见 [`references/dsh-purge-port.md`](references/dsh-purge-port.md)：把新模板里的整段原文写入 `lib/patches.js` 的 `patterns[].find`，不要把锚点模糊成正则通配。

## 还原与卸载

```sh
wb-purge revert      # 用 .bak 覆盖还原；保留用户提示词段与状态文件
wb-purge uninstall   # 还原并删除用户提示词段与状态文件
```

备份缺失时 `revert` 会兜底剥掉本插件写入的段落，避免残留注入。

## 目录结构

```
wb-purge/
├── README.md                       本说明
├── LICENSE                         MIT
├── package.json                    npm 元数据 / bin 入口 / scripts
├── .gitignore
├── wb-purge.cmd                    Windows cmd 包装器
├── prompt-inject.md                默认提示词段
├── bin/
│   ├── wb-purge.js                 CLI 入口
│   └── wb-purge                    Unix shell 包装器
├── lib/
│   ├── core.js                     补丁引擎、备份、原子写、状态结算
│   ├── detect.js                   宿主路径探测
│   └── patches.js                  补丁表
├── config/
│   └── default.json                配置默认值
├── scripts/
│   └── install.js                  复制到技能目录的安装脚本
├── test/
│   └── engine.test.js              离线夹具测试
└── references/
    └── dsh-purge-port.md           迁移对照与锚点校准记录
```

## License

[MIT](LICENSE)
