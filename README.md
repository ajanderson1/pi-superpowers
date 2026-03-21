# Superpowers for pi

> **Upstream:** Fork of [obra/superpowers](https://github.com/obra/superpowers) **v5.0.5** (commit `7e51643`, 2026-03-17).
> 本项目仅保留 pi 适配，已移除所有 Claude Code / Codex / Cursor / OpenCode / Gemini CLI 的集成。

Superpowers 是一套面向编码智能体的完整软件开发工作流，由一组可组合的 "skills" 和一套确保智能体使用它们的引导机制构成。

## 工作原理

当你开始构建某个功能时，智能体不会直接写代码，而是先通过提问理解你真正想做什么。达成共识后，它会把设计文档拆解成足够小的实现计划（每步 2-5 分钟），强调 TDD、YAGNI 和 DRY。然后通过 subagent-driven-development 流程逐任务分派子智能体执行，配合两阶段代码评审。

## 安装

全局安装：

```bash
pi install git:github.com/lulucatdev/pi-superpowers
```

仅当前项目安装：

```bash
pi install -l git:github.com/lulucatdev/pi-superpowers
```

安装后通过 `superpowers-settings` 扩展在运行时物化 `skills/` 和 `prompts/` 资源。

### 验证

启动新的 pi 会话，运行 `/superpowers`、`/brainstorm` 或 `/skill:using-superpowers`，确认扩展已正确物化。

### 推荐的 pi 环境

- `subagent` 扩展（用于评审和实现任务分发）
- `task` 扩展（用于隔离工作进程）
- 标准文件工具：`read`、`write`、`edit`、`grep`、`glob`、`list`、`bash`

如果没有 `subagent` 或 `task`，工作流仍可运行，但应回退到 `executing-plans`。

### 可选：安装 Code Reviewer Agent

pi 包清单目前不会自动安装 `agents/` 资源。如需使用内置的 `code-reviewer` 智能体：

```bash
# 全局
mkdir -p ~/.pi/agent/agents
ln -sf ~/.pi/agent/git/github.com/lulucatdev/pi-superpowers/agents/code-reviewer.md \
       ~/.pi/agent/agents/code-reviewer.md

# 或项目级
mkdir -p .pi/agents
ln -sf .pi/git/github.com/lulucatdev/pi-superpowers/agents/code-reviewer.md \
       .pi/agents/code-reviewer.md
```

### 触发设置

默认为 `manual` 模式——技能仅在显式调用时加载。通过 `/superpowers-settings` 可切换为 `auto`，或逐个技能启用自动触发。修改后运行 `/reload`。

## 使用

```text
/skill:using-superpowers
/brainstorm 改进 pi TUI 的新用户引导流程
/write-plan 实现 docs/superpowers/specs/ 中已批准的规格
/execute-plan docs/superpowers/plans/2026-03-20-superpowers-trigger-settings.md
```

## 核心工作流

1. **brainstorming** — 通过苏格拉底式提问打磨设计
2. **using-git-worktrees** — 在新分支创建隔离工作区
3. **writing-plans** — 将设计拆解为可执行任务（含完整代码和验证步骤）
4. **subagent-driven-development** / **executing-plans** — 逐任务执行 + 两阶段评审
5. **test-driven-development** — RED-GREEN-REFACTOR 循环
6. **requesting-code-review** — 按严重级别报告问题
7. **finishing-a-development-branch** — 验证测试、合并/PR/清理

## 技能库

| 类别 | 技能 | 说明 |
|------|------|------|
| 测试 | test-driven-development | RED-GREEN-REFACTOR 循环 |
| 调试 | systematic-debugging | 四阶段根因分析 |
| 调试 | verification-before-completion | 完成前验证 |
| 协作 | brainstorming | 苏格拉底式设计精炼 |
| 协作 | writing-plans | 详细实现计划 |
| 协作 | executing-plans | 批量执行+检查点 |
| 协作 | dispatching-parallel-agents | 并发子智能体 |
| 协作 | requesting-code-review | 评审前检查清单 |
| 协作 | receiving-code-review | 响应反馈 |
| 协作 | using-git-worktrees | 并行开发分支 |
| 协作 | finishing-a-development-branch | 合并/PR 决策 |
| 协作 | subagent-driven-development | 两阶段评审快速迭代 |
| 元 | writing-skills | 创建新技能的指南 |
| 元 | using-superpowers | 技能系统入门 |

## 项目结构

```
pi-superpowers/
├── extensions/superpowers-settings/  # pi 扩展（运行时物化）
├── skills/                           # 14 个核心技能
├── prompts/                          # pi prompt shims
├── agents/                           # code-reviewer 智能体
├── tests/
│   ├── pi-superpowers/               # 扩展单元测试
│   └── brainstorm-server/            # 可视化服务器测试
├── docs/superpowers/                 # 本项目的计划和规格
├── package.json                      # pi 包清单
└── LICENSE                           # MIT
```

## 与上游同步

本项目 fork 自 [obra/superpowers](https://github.com/obra/superpowers)。上游远程仓库已配置为 `upstream`。

### 查看上游更新

```bash
git fetch upstream
git log HEAD..upstream/main --oneline
```

### 合并上游更新

```bash
git fetch upstream
git checkout -b sync-upstream-YYYY-MM-DD
git merge upstream/main
# 解决冲突（重点关注 skills/ 目录的变更）
# 删除上游新增的非 pi 文件（如有）
git commit
```

### 合并后检查清单

- [ ] 确认无新增的 `.claude-plugin/`、`.codex/`、`.cursor-plugin/`、`.opencode/`、`GEMINI.md`、`hooks/`、`commands/` 等非 pi 文件
- [ ] 运行测试：`cd tests/pi-superpowers && node --test *.test.mjs`
- [ ] 检查 `skills/using-superpowers/SKILL.md` 是否引入了新的多平台引用
- [ ] 更新本 README 顶部的上游版本号和 commit hash

### 当前同步状态

| 字段 | 值 |
|------|------|
| 上游仓库 | [obra/superpowers](https://github.com/obra/superpowers) |
| Fork 基准版本 | v5.0.5 |
| Fork 基准 commit | `7e51643` (2026-03-17) |
| 上游远程名称 | `upstream` |

## 更新本包

```bash
pi update
```

如果是从本地 checkout 安装的，直接拉取仓库更新并重启 pi。

## 排错

### 技能没有出现

1. `pi list` 确认包已安装
2. 安装后重启 pi
3. 运行 `/superpowers` 或 `/brainstorm` 确认扩展已物化
4. 修改 `/superpowers-settings` 后运行 `/reload`

### Reviewer 智能体缺失

按上文指引将 `agents/code-reviewer.md` 安装到 `~/.pi/agent/agents/` 或 `.pi/agents/`。

### Subagent 工作流未激活

如果 pi 环境没有 `subagent` 扩展，使用 `executing-plans` 代替 `subagent-driven-development`。

## 致谢

Superpowers 原作者为 [Jesse Vincent](https://blog.fsck.com) 及 [Prime Radiant](https://primeradiant.com) 团队。如果 Superpowers 对你有帮助，欢迎 [赞助原作者](https://github.com/sponsors/obra)。

## License

MIT — 详见 LICENSE 文件。
