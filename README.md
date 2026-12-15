# wb-purge

![Version](https://img.shields.io/badge/version-v1.0.0-blue)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933)
![License](https://img.shields.io/github/license/JontyLi6/wb-purge)
![Stars](https://img.shields.io/github/stars/JontyLi6/wb-purge)
![Forks](https://img.shields.io/github/forks/JontyLi6/wb-purge)
![Issues](https://img.shields.io/github/issues/JontyLi6/wb-purge)

**WorkBuddy 本地运行时补丁引擎 / 安全研究工具**

`wb-purge` 是一个基于 Node.js 的本地命令行工具，用于研究 WorkBuddy 的运行时模板、配置管理及补丁机制。项目采用可回滚、幂等、逐条结算的补丁设计，不依赖第三方 npm 软件包。

本项目涉及 Ask / Quick 模式约束、自定义提示词及沙箱权限配置的修改（通常称为“破甲”）。这些修改可能削弱宿主原有的安全边界，并非 WorkBuddy 官方功能。

> [!WARNING]
> 本项目仅面向获得授权的隔离测试环境。不要在日常办公环境、生产环境或含有个人文件、账号凭据、API 密钥等敏感信息的设备上应用安全限制相关补丁。备份与回滚机制不保证能够撤销已执行的外部操作或恢复已泄露的数据。

## 目录

- [项目特性](#项目特性)
- [环境要求](#环境要求)
- [下载与离线测试](#下载与离线测试)
- [命令参考](#命令参考)
- [工作原理](#工作原理)
- [兼容性与测试](#兼容性与测试)
- [常见问题](#常见问题)
- [目录结构](#目录结构)
- [参与贡献](#参与贡献)
- [致谢与许可证](#致谢与许可证)

## 项目特性

| 特性 | 说明 |
| --- | --- |
| 幂等设计 | 同一补丁表重复处理时，目标内容不重复叠加；字节未变时不写盘 |
| 备份与回滚 | 写入前创建 `.wbpurge.bak` 备份，支持恢复原文件 |
| 独立状态追踪 | 每条补丁分别记录匹配和处理状态 |
| 精确锚点 | 上游模板发生变化、锚点不匹配时跳过对应条目 |
| 换行兼容 | 兼容 CRLF / LF 换行风格 |
| 结构化配置 | 按 JSON 结构处理配置，而非整段正则替换 |
| 自动路径探测 | 探测本地宿主安装位置和版本 |
| 零第三方依赖 | 仅使用 Node.js 内置模块 |

## 环境要求

- Node.js 18 或以上版本（包含 npm）
- 已安装 WorkBuddy 时，可进行本地版本与状态检查；离线自测不依赖真实安装
- 项目设计面向 Windows、macOS、Linux，实际兼容性以测试结果为准

## 下载与离线测试

### 1. 下载源码

在 GitHub 仓库主页点击绿色 **Code → Download ZIP**，下载并解压到本地文件夹。也可以使用 Git 克隆仓库：

```bash
git clone https://github.com/JontyLi6/wb-purge.git
cd wb-purge
```

### 2. 检查运行环境

在项目根目录打开终端：Windows 可使用 CMD 或 PowerShell，macOS / Linux 可使用 Terminal。

```bash
node -v
npm -v
```

确认 Node.js 的主版本号不低于 18。项目没有第三方 npm 依赖，无需额外安装依赖。

### 3. 执行离线自测

```bash
npm test
```

测试通过时，原项目文档给出的预期输出为：

```text
PASS: 5 patches, idempotent apply, exact revert, skipped anchor
```

离线测试在临时目录中构造宿主夹具，用于检查补丁引擎的行为，不应修改真实 WorkBuddy 安装。预期输出不是实际运行记录。

### 4. 查看帮助与本地状态

以下命令用于了解工具、探测版本以及查看补丁状态：

```bash
node bin/wb-purge.js help
npm run detect
npm run status
```

## 命令参考

| 命令 | 作用 |
| --- | --- |
| `help` | 查看命令帮助 |
| `detect` | 列出探测到的宿主版本和模板目录 |
| `status` | 查看补丁状态、宿主信息及提示词段哈希 |
| `revert` | 恢复已修改的文件，保留用户提示词段及状态文件 |
| `uninstall` | 在恢复基础上删除工具的用户提示词段和状态文件 |

工具还包含运行时补丁和提示词管理功能。由于其可能改变宿主安全策略，本文档重点提供离线测试、状态检查及恢复说明，不提供解除安全边界的操作流程。

### 状态含义

| 状态 | 含义 |
| --- | --- |
| `pending` | 锚点命中，尚未处理 |
| `applied` | 检测到已应用标记 |
| `already` | 此前已处理，本次未产生字节变化 |
| `skipped` | 文件存在，但未找到匹配的锚点或标记 |
| `missing_file` | 目标文件不存在 |
| `na` | 当前宿主不涉及该条目 |

### 恢复原始配置

如果此前已经修改过 WorkBuddy，可在项目根目录使用项目提供的恢复命令：

```bash
npm run revert
```

恢复后重新启动 WorkBuddy，并检查原有权限设置是否已恢复。若备份缺失、回滚报错或应用异常，应停止使用该补丁，优先通过官方方式修复或重新安装 WorkBuddy。

需要同时移除本工具的用户提示词段及状态文件时，可使用 `npm run uninstall`。请先保存希望保留的自定义内容。

## 工作原理

项目采用独立的宿主路径探测、补丁表和补丁引擎模块。引擎根据精确文本锚点识别目标内容，逐项记录处理状态，并通过备份机制支持文件恢复。

配置文件采用结构化 JSON 处理；文件写入优先通过临时文件和重命名完成，Windows 上重命名受阻时，原设计会退化为直接覆盖，因此并非所有写入路径都具有原子性。

涉及的研究范围包括运行时模板、提示词管理、模式约束及沙箱配置。其中，权限和网络限制属于宿主安全机制，应当遵循最小权限原则，不应将全面放宽权限作为日常使用的默认设置。

## 兼容性与测试

当前源码版本：`1.0.0`（以 `package.json` 为准）。

| 环境 | 当前说明 |
| --- | --- |
| Windows | 设计支持，具体版本测试记录待补充 |
| macOS | 设计支持，具体版本测试记录待补充 |
| Linux | 设计支持，具体版本测试记录待补充 |
| WorkBuddy 版本 | 具体已验证版本待补充 |

离线测试覆盖补丁处理、幂等性、逐字节恢复及锚点缺失场景。离线测试通过不代表真实宿主环境中的兼容性或安全性已经得到验证。

## 常见问题

**Q：需要执行 `npm install` 吗？**  
A：不需要。当前项目仅使用 Node.js 内置模块。

**Q：为什么出现 `node` 或 `npm` 不是内部或外部命令？**  
A：请检查是否已安装 Node.js 18 或以上版本，并重新打开终端。

**Q：为什么状态显示 `skipped` 或 `missing_file`？**  
A：可能是宿主版本不同、安装路径不同或上游模板已经变化。不要强制修改不匹配的文件，请记录版本及状态并提交 Issue。

**Q：这是 WorkBuddy 官方工具吗？**  
A：不是。本项目为独立的第三方研究项目，不代表 WorkBuddy 官方立场。

**Q：回滚能否恢复全部安全保护？**  
A：项目提供文件级恢复机制，但不保证撤销已发生的文件、网络或其他外部操作。必要时请使用官方修复方式，并检查敏感信息是否受到影响。

## 目录结构

```text
wb-purge/
├── README.md                    # 项目说明
├── LICENSE                      # MIT 许可证
├── package.json                 # npm 元数据与脚本
├── wb-purge.cmd                 # Windows 命令包装器
├── prompt-inject.md             # 提示词段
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

欢迎通过 [Issues](https://github.com/JontyLi6/wb-purge/issues) 提交兼容性反馈、Bug 报告及改进建议，也欢迎通过 Pull Requests 贡献文档、测试和安全性改进。

提交问题时，请提供操作系统、Node.js 版本、WorkBuddy 版本、错误信息及必要的脱敏日志。请勿公开密钥、访问令牌、个人文件或未经授权的敏感信息。

## 致谢与许可证

本项目参考并迁移了 [ZXEB/dsh-purge](https://github.com/ZXEB/dsh-purge) 的宿主适配设计。相关迁移记录见 [references/dsh-purge-port.md](references/dsh-purge-port.md)。

仓库采用 [MIT License](LICENSE)。第三方代码仍须遵循其原有许可证及版权声明。

如果本项目对你的研究有所帮助，欢迎 Star 本仓库。

**Maintained by [JontyLi6](https://github.com/JontyLi6)**
