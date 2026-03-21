# Superpowers for pi

> **Upstream:** Fork of [obra/superpowers](https://github.com/obra/superpowers) **v5.0.5** (commit `7e51643`, 2026-03-17).
> This project only maintains pi integration. All Claude Code / Codex / Cursor / OpenCode / Gemini CLI support has been removed.

Superpowers is a complete software development workflow for coding agents, built on composable "skills" and bootstrap instructions that ensure agents use them.

## How it works

When you start building something, the agent doesn't jump straight into code. It asks questions to understand what you actually want, then produces a design document in digestible chunks. Once approved, it breaks the design into bite-sized implementation tasks (2-5 min each) emphasizing TDD, YAGNI, and DRY. Execution happens via subagent-driven-development — one subagent per task with two-stage code review.

## Installation

Global install:

```bash
pi install git:github.com/lulucatdev/pi-superpowers
```

Project-local install:

```bash
pi install -l git:github.com/lulucatdev/pi-superpowers
```

The bundled `superpowers-settings` extension materializes `skills/` and `prompts/` resources at runtime.

### Verify

Start a new pi session and run `/superpowers`, `/brainstorm`, or `/skill:superpowers-using-superpowers` to confirm the extension materialized correctly.

### Recommended pi setup

- `subagent` extension (for reviewer and implementer dispatch)
- `task` extension (for isolated worker runs)
- Standard file tools: `read`, `write`, `edit`, `grep`, `glob`, `list`, `bash`

If `subagent` or `task` is unavailable, the workflow still works but should fall back to `superpowers-executing-plans`.

### Optional: Code Reviewer Agent

Pi package manifests don't auto-install `agents/` resources. To use the bundled `code-reviewer` agent:

```bash
# Global
mkdir -p ~/.pi/agent/agents
ln -sf ~/.pi/agent/git/github.com/lulucatdev/pi-superpowers/agents/code-reviewer.md \
       ~/.pi/agent/agents/code-reviewer.md

# Or project-local
mkdir -p .pi/agents
ln -sf .pi/git/github.com/lulucatdev/pi-superpowers/agents/code-reviewer.md \
       .pi/agents/code-reviewer.md
```

### Trigger settings

Default mode is `manual` — skills only load on explicit invocation. Use `/superpowers-settings` to switch to `auto` or enable auto-trigger per skill. Run `/reload` after changes.

## Usage

```text
/skill:superpowers-using-superpowers
/brainstorm improve the onboarding flow for the pi TUI
/write-plan implement the approved spec in docs/superpowers/specs/...
/execute-plan docs/superpowers/plans/2026-03-20-superpowers-trigger-settings.md
```

## Core workflow

1. **brainstorming** — Socratic design refinement through questions
2. **using-git-worktrees** — Create isolated workspace on a new branch
3. **writing-plans** — Break design into executable tasks with full code and verification steps
4. **subagent-driven-development** / **executing-plans** — Per-task execution + two-stage review
5. **test-driven-development** — RED-GREEN-REFACTOR cycle
6. **requesting-code-review** — Report issues by severity
7. **finishing-a-development-branch** — Verify tests, merge/PR/cleanup

## Skills library

| Category | Skill | Description |
|----------|-------|-------------|
| Testing | test-driven-development | RED-GREEN-REFACTOR cycle |
| Debugging | systematic-debugging | 4-phase root cause analysis |
| Debugging | verification-before-completion | Verify before declaring done |
| Collaboration | brainstorming | Socratic design refinement |
| Collaboration | writing-plans | Detailed implementation plans |
| Collaboration | executing-plans | Batch execution with checkpoints |
| Collaboration | dispatching-parallel-agents | Concurrent subagent workflows |
| Collaboration | requesting-code-review | Pre-review checklist |
| Collaboration | receiving-code-review | Responding to feedback |
| Collaboration | using-git-worktrees | Parallel development branches |
| Collaboration | finishing-a-development-branch | Merge/PR decision workflow |
| Collaboration | subagent-driven-development | Two-stage review, fast iteration |
| Meta | writing-skills | Guide for creating new skills |
| Meta | using-superpowers | Introduction to the skills system |

## Project structure

```
pi-superpowers/
├── extensions/superpowers-settings/  # Pi extension (runtime materialization)
├── skills/                           # 14 core skills
├── prompts/                          # Pi prompt shims
├── agents/                           # code-reviewer agent
├── tests/
│   ├── pi-superpowers/               # Extension unit tests
│   └── brainstorm-server/            # Visual companion server tests
├── docs/superpowers/                 # Plans and specs for this project
├── package.json                      # Pi package manifest
└── LICENSE                           # MIT
```

## Syncing with upstream

This project is forked from [obra/superpowers](https://github.com/obra/superpowers). Set up the upstream remote if not already configured:

```bash
git remote add upstream https://github.com/obra/superpowers.git
```

### Check for upstream updates

```bash
git fetch upstream
git log HEAD..upstream/main --oneline
```

### Merge upstream updates

```bash
git fetch upstream
git checkout -b sync-upstream-YYYY-MM-DD
git merge upstream/main
# Resolve conflicts (focus on skills/ changes)
# Delete any newly added non-pi files if present
git commit
```

### Post-merge checklist

- [ ] No new `.claude-plugin/`, `.codex/`, `.cursor-plugin/`, `.opencode/`, `GEMINI.md`, `hooks/`, or `commands/` directories/files
- [ ] Tests pass: `cd tests/pi-superpowers && node --test *.test.mjs`
- [ ] `skills/using-superpowers/SKILL.md` has no new multi-platform references
- [ ] Update the upstream version and commit hash in this README header

### Current sync status

| Field | Value |
|-------|-------|
| Upstream repo | [obra/superpowers](https://github.com/obra/superpowers) |
| Fork base version | v5.0.5 |
| Fork base commit | `7e51643` (2026-03-17) |
| Upstream remote | `upstream` |

## Updating

```bash
pi update
```

If installed from a local checkout, pull repo updates and restart pi.

## Troubleshooting

### Skills not showing up

1. Run `pi list` to confirm the package is installed
2. Restart pi after install
3. Run `/superpowers` or `/brainstorm` to confirm materialization
4. Run `/reload` after changing `/superpowers-settings`

### Reviewer agent missing

Install `agents/code-reviewer.md` into `~/.pi/agent/agents/` or `.pi/agents/` as shown above.

### Subagent workflow not activating

If your pi setup has no `subagent` extension, use `superpowers-executing-plans` instead of `superpowers-subagent-driven-development`.

## Acknowledgments

Superpowers is originally built by [Jesse Vincent](https://blog.fsck.com) and the [Prime Radiant](https://primeradiant.com) team. If Superpowers has been useful to you, consider [sponsoring the original author](https://github.com/sponsors/obra).

## License

MIT — see LICENSE file for details.
