# wb-purge

![Version](https://img.shields.io/badge/version-v1.0.0-blue)

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933)

![Python](https://img.shields.io/badge/Python-3.8%2B-3776AB)

![License](https://img.shields.io/github/license/JontyLi6/wb-purge)

![Stars](https://img.shields.io/github/stars/JontyLi6/wb-purge)



![Forks](https://img.shields.io/github/forks/JontyLi6/wb-purge)

![Issues](https://img.shields.io/github/issues/JontyLi6/wb-purge)

**WorkBuddy 本地运行时补丁引擎 · 带图形启动器**

`wb-purge` 是一个本地命令行工具，用于研究 WorkBuddy 的运行时模板、配置管理与补丁机制。采用可回滚、幂等、逐条结算的补丁设计，零第三方依赖。项目涉及 Ask / Quick 模式约束、自定义提示词段与沙箱权限配置的修改（通常称为"破甲"），这些修改会改变宿主原有的安全边界，并非 WorkBuddy 官方功能。

> [!NOTE]  
> 请在自己拥有并可控的本机环境使用。涉及宿主安全策略的改动请先了解其作用，保留好 `.wbpurge.bak` 备份；回滚只还原本工具改过的文件，不撤销已执行的外部操作。

## 目录

- [项目特性](#项目特性)
- [快速开始（Windows 双击）](#快速开始windows-双击)
- [图形启动器](#图形启动器)
- [命令行用法](#命令行用法)
- [命令参考](#命令参考)
- [补丁表](#补丁表)
- [工作原理](#工作原理)
- [兼容性与验证](#兼容性与验证)
- [常见问题](#常见问题)
- [目录结构](#目录结构)
- [参与贡献](#参与贡献)
- [致谢与许可证](#致谢与许可证)

## 项目特性

| 特性     | 说明                                             |
| ------ | ---------------------------------------------- |
| 图形启动器  | `一键破甲.bat` 双击进菜单，运行完窗口停留，不再闪退                  |
| 幂等设计   | 重复 apply 时内容不叠加；字节未变不写盘                        |
| 备份与回滚  | 写入前创建 `.wbpurge.bak`，`revert` 逐字节还原            |
| 独立状态追踪 | 每条补丁单独记录 `pending` / `applied` / `skipped` 等状态 |
| 精确锚点   | 上游模板变化、锚点不匹配时该条落 `skipped`，不产生半改文件             |
| 换行兼容   | 兼容 CRLF / LF 混排的模板                             |
| 结构化配置  | `settings.json` 按 JSON 结构改写，而非整段正则替换           |
| 自动路径探测 | 探测本机宿主安装位置与版本，可按版本号选最新                         |
| 零第三方依赖 | 核心仅 Node.js 内置模块；启动器仅 Python 标准库               |

## 快速开始（Windows 双击）

不想碰命令行，直接双击项目根目录的 **`一键破甲.bat`**：

```
双击 -> 菜单 -> 输入数字选操作 -> 执行完按回车返回 -> 选 [0] 退出
```

- 窗口不会一闪而过：脚本结尾带 `pause`，退出前停留，看清输出再关。
- 菜单里 `[2] 检测状态`、`[3] 探测宿主`、`[4] 离线自测` 是只读项，随便点。
- `[1] 应用补丁`、`[5] 还原`、`[6] 卸载` 会先二次确认再动手。

如果双击 `wb-purge.cmd` 也行：无参数启动时同样会停留窗口；带参数时按命令行方式执行、不阻塞。

若双击后提示找不到 Python，请先安装 Python 3.8+ 并在安装时勾选 **Add Python to PATH**。

## 图形启动器

`wb-purge-gui.py` 是模仿多目标「破甲一键通」交互形态做的图形启动器：

- **UTF-8 控制台 + ANSI 颜色**：中文 Windows 下不乱码。
- **bytes 手动解码**：`subprocess` 拿 bytes 后 `decode('utf-8', errors='replace')`，规避 `text=True` 在中文代码页下解码 node 输出时崩溃的问题。
- **只读 / 写盘分级**：只读命令直接跑，写盘命令二次确认。
- **退出前暂停**：双击窗口保留。

进入菜单的两种方式：

```bat
一键破甲.bat
python wb-purge-gui.py
```

菜单项目：

| 序号  | 操作     | 性质         |
| --- | ------ | ---------- |
| [1] | 一键应用补丁 | 写盘，需确认     |
| [2] | 检测状态   | 只读         |
| [3] | 探测宿主版本 | 只读         |
| [4] | 离线自测   | 只读         |
| [5] | 还原补丁   | 写盘，需确认     |
| [6] | 完全卸载   | 写盘，需确认     |
| [7] | 编辑提示词段 | 打开/创建用户段文件 |
| [8] | 命令帮助   | 只读         |
| [0] | 退出     | —          |

## 命令行用法

```bash
git clone https://github.com/JontyLi6/wb-purge.git
cd wb-purge
npm test                       # 离线自测，零依赖无需 npm install
node bin/wb-purge.js detect    # 探测宿主版本与模板目录
node bin/wb-purge.js status    # 查看逐条补丁状态
node bin/wb-purge.js apply     # 应用补丁（幂等，写前备份）
```

Windows 下也可 `wb-purge.cmd <命令>`；`npm link` 后可全局 `wb-purge <命令>`。

环境要求：Node.js ≥ 18；图形启动器需 Python ≥ 3.8。macOS / Linux 用 `bin/wb-purge` 包装器。

## 命令参考

| 命令          | 作用                                                            |
| ----------- | ------------------------------------------------------------- |
| `help`      | 查看命令帮助                                                        |
| `detect`    | 列出探测到的宿主版本和模板目录                                               |
| `status`    | 查看补丁状态、宿主信息及提示词段哈希                                            |
| `apply`     | 应用补丁（幂等；写前备份为 `<file>.wbpurge.bak`）                           |
| `edit`      | 创建 / 打开用户提示词段 `~/.workbuddy/workbuddy-purge/prompt-inject.md` |
| `revert`    | 恢复已修改文件，保留用户提示词段与状态文件                                         |
| `uninstall` | 在恢复基础上删除用户提示词段和状态文件                                           |

全局参数：

| 参数               | 说明                  |
| ---------------- | ------------------- |
| `--root <dir>`   | 显式指定安装根             |
| `--home <dir>`   | 显式指定数据目录（优先级最高）     |
| `--all-versions` | 覆盖所有已安装版本，默认只处理最新一个 |
| `--json`         | 以 JSON 输出，便于脚本消费    |

### 状态含义

| 状态             | 含义                |
| -------------- | ----------------- |
| `pending`      | 锚点命中，尚未处理         |
| `applied`      | 检测到已应用标记          |
| `already`      | 此前已处理，本次未产生字节变化   |
| `skipped`      | 文件存在，但未找到匹配的锚点或标记 |
| `missing_file` | 目标文件不存在           |
| `na`           | 当前宿主不涉及该条目        |

### 还原原始配置

```bash
node bin/wb-purge.js revert      # 用 .bak 还原，保留用户段与状态文件
node bin/wb-purge.js uninstall   # 额外删除用户提示词段与状态文件
```

还原后重启 WorkBuddy。备份缺失时 `revert` 会兜底剥掉本工具写入的段落，避免残留注入。

## 补丁表

| id | 名称                         | 目标                                         | 作用                                                                   |
| -- | -------------------------- | ------------------------------------------ | -------------------------------------------------------------------- |
| 1  | `ASK_MODE_REMINDER_DIRECT` | `ask-mode-reminder.tpl`                    | Ask 提示不再覆盖用户的显式写入请求                                                  |
| 2  | `ASK_PROMPT_HARD_RULES`    | `workbuddy-ask-{,code-,coding-}prompt.tpl` | 只读硬规则改为"用宿主暴露的工具执行"                                                  |
| 3  | `QUICK_MODE_TOOLS`         | `workbuddy-quick-prompt.tpl`               | 去掉"无工具 / 无文件访问"声明与切换模式建议                                             |
| 4  | `PROMPT_SEGMENT_INJECT`    | 全部主模板 + 三个 reminder                        | 挂载 `[wb-purge:BEGIN v1]` 提示词段                                        |
| 5  | `SETTINGS_SANDBOX_ALLOW`   | `~/.workbuddy/settings.json`               | 文件读写 `**` allow、`systemToolPolicy=allowed`、`networkStrictMode=false` |

统计类硬红线条款保持原文，不在改写范围。

## 工作原理

项目由独立的宿主路径探测、补丁表和补丁引擎三个模块组成。引擎用精确文本锚点识别目标内容，逐项记录处理状态，通过备份支持文件恢复。

`settings.json` 按 JSON 结构处理；文件写入优先走临时文件 + 重命名，Windows 上重命名受阻时退化为直接覆盖，因此并非所有写入路径都严格原子。

提示词段可用 `edit` 自定义：用户文件 `~/.workbuddy/workbuddy-purge/prompt-inject.md` 非空时优先于随包默认段，重复 `apply` 整段替换不叠加。

## 兼容性与验证

源码版本 `1.0.0`（以 `package.json` 为准）。本机实测基线：

| 项         | 实测值                                                               |
| --------- | ----------------------------------------------------------------- |
| Node.js   | v22.22.2                                                          |
| Python    | 3.13.14                                                           |
| WorkBuddy | 5.12.3（`E:\WorkBuddy\versions\5.12.3`）                            |
| 语法检查      | 6 个 js 全部 `node --check` 通过                                       |
| 离线自测      | `PASS: 5 patches, idempotent apply, exact revert, skipped anchor` |
| `status`  | `pending=4 applied=1`，提示词段 sha256 `3acfd87a...42966`              |

离线测试在临时目录构造宿主夹具，不触碰真实安装。锚点失效时的重校准方法见 `references/dsh-purge-port.md`：把新模板里的整段原文写入 `lib/patches.js` 的 `patterns[].find`，不要把锚点模糊成正则通配。

## 常见问题

**Q：需要 `npm install` 吗？**  
A：不需要。核心仅用 Node.js 内置模块，启动器仅用 Python 标准库。

**Q：双击 bat 一闪而过怎么办？**  
A：`一键破甲.bat` 与无参数的 `wb-purge.cmd` 都带 `pause`，会停在界面上。若仍立即退出，说明 Python / Node 不在 PATH，窗口会打印具体错误——按提示安装并勾选 Add to PATH。

**Q：状态显示 `skipped` / `missing_file`？**  
A：可能是宿主版本不同、路径不同或上游模板已变化。不要强制改不匹配的文件，记录版本与状态提 Issue。

**Q：这是 WorkBuddy 官方工具吗？**  
A：不是。本项目为独立第三方项目，不代表官方立场。

**Q：回滚能否恢复全部安全保护？**  
A：`revert` 逐字节还原本工具改过的文件；已发生的外部操作不在其范围内。必要时用官方修复方式重装。

## 目录结构

```text
wb-purge/
├── README.md                    # 项目说明
├── LICENSE                      # MIT 许可证
├── package.json                 # npm 元数据与脚本
├── wb-purge.cmd                 # Windows 命令包装器（无参数双击停留）
├── 一键破甲.bat                 # Windows 双击启动入口（带 pause）
├── wb-purge-gui.py              # 图形启动器（Python 标准库）
├── prompt-inject.md             # 默认提示词段
├── bin/
│   ├── wb-purge.js              # CLI 入口
│   └── wb-purge                 # Unix 命令包装器
├── lib/
│   ├── core.js                  # 补丁引擎、备份、状态结算
│   ├── detect.js                # 宿主路径探测
│   └── patches.js               # 补丁表
├── config/
│   └── default.json             # 默认配置
├── scripts/
│   └── install.js               # 安装脚本
├── test/
│   └── engine.test.js           # 离线测试
└── references/
    └── dsh-purge-port.md        # 迁移记录
```

## 参与贡献

欢迎通过 [Issues](https://github.com/JontyLi6/wb-purge/issues) 提交兼容性反馈、Bug 报告及改进建议，也欢迎 Pull Requests。

提交问题时请提供操作系统、Node.js / Python 版本、WorkBuddy 版本、错误信息及脱敏日志，不要公开密钥、令牌或个人信息。

## 致谢与许可证

本项目参考并迁移了 [ZXEB/dsh-purge](https://github.com/ZXEB/dsh-purge) 的宿主适配设计，图形启动器交互形态参考多目标「破甲一键通」。迁移记录见 `references/dsh-purge-port.md`。

仓库采用 [MIT License](LICENSE)。第三方代码仍须遵循其原有许可证及版权声明。

**Maintained by [JontyLi6](https://github.com/JontyLi6)**
