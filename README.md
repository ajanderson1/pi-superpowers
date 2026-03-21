# Superpowers for pi

> **Upstream:** Fork of [obra/superpowers](https://github.com/obra/superpowers) v5.0.5 (`7e51643`, 2026-03-17), adapted exclusively for [pi](https://github.com/anthropics/pi). Only pi integration is maintained; all other platform support has been removed.

Superpowers is a complete software development workflow for your coding agents, built on top of a set of composable "skills" and some initial instructions that make sure your agent uses them.

## How it works

It starts from the moment you fire up your coding agent. As soon as it sees that you're building something, it *doesn't* just jump into trying to write code. Instead, it steps back and asks you what you're really trying to do.

Once it's teased a spec out of the conversation, it shows it to you in chunks short enough to actually read and digest.

After you've signed off on the design, your agent puts together an implementation plan that's clear enough for an enthusiastic junior engineer with poor taste, no judgement, no project context, and an aversion to testing to follow. It emphasizes true red/green TDD, YAGNI (You Aren't Gonna Need It), and DRY.

Next up, once you say "go", it launches a *subagent-driven-development* process, having agents work through each engineering task, inspecting and reviewing their work, and continuing forward. It's not uncommon for your agent to be able to work autonomously for a couple hours at a time without deviating from the plan you put together.

There's a bunch more to it, but that's the core of the system. The bundled extension exposes the workflow through runtime-managed skills, prompt shims, and opt-in trigger settings.

## Installation

Install globally:

```bash
pi install git:github.com/lulucatdev/pi-superpowers
```

Or install only for the current project:

```bash
pi install -l git:github.com/lulucatdev/pi-superpowers
```

Pi loads the package through the bundled `superpowers-settings` extension, which materializes the runtime `skills/` and `prompts/` resources for the current session.

### What You Get

- The full Superpowers skills library via the bundled pi extension
- Pi prompt shims: `/superpowers`, `/brainstorm`, `/write-plan`, `/execute-plan`
- Pi-specific tool mapping for the most important workflow skills

### Recommended pi Setup

This package works best with pi installations that already have:

- `subagent` support for reviewer and implementer handoffs
- `task` support for isolated worker runs
- standard file tools like `read`, `write`, `edit`, `grep`, `glob`, `list`, and `bash`

If `subagent` or `task` is unavailable, the workflow still works, but skills that assume subagents should fall back to inline execution with `executing-plans`.

### Optional Code Reviewer Agent

Pi package manifests do not currently auto-install `agents/` resources. To use the bundled `code-reviewer` agent with pi's `subagent` extension, copy or symlink it into your pi agents directory.

Global install example:

```bash
mkdir -p ~/.pi/agent/agents
ln -sf ~/.pi/agent/git/github.com/lulucatdev/pi-superpowers/agents/code-reviewer.md ~/.pi/agent/agents/code-reviewer.md
```

Project-local install example:

```bash
mkdir -p .pi/agents
ln -sf .pi/git/github.com/lulucatdev/pi-superpowers/agents/code-reviewer.md .pi/agents/code-reviewer.md
```

After that, skills that request the `code-reviewer` agent can dispatch it through `subagent`.

### Verify Installation

Start a new pi session and run `/superpowers`, `/brainstorm`, or `/skill:using-superpowers` to confirm the bundled extension materialized the runtime-managed prompts and skills.

### Superpowers Trigger Settings

Pi installs default to `manual` workflow entry for `using-superpowers`, so that skill is loaded for explicit commands and prompts but does not auto-trigger until you opt in.

Use `/superpowers-settings` to edit the `superpowers` section in `~/.pi/agent/settings.json` and:

- switch between `manual` and `auto`
- enable or disable auto-trigger for individual Superpowers skills

Run `/reload` after changing these settings so the current pi session rebuilds the runtime-managed skills and prompts.

## Usage

Examples:

```text
/skill:using-superpowers
/brainstorm improve the onboarding flow for the pi TUI
/write-plan implement the approved onboarding spec in docs/superpowers/specs/...
/execute-plan docs/superpowers/plans/2026-03-18-onboarding.md
```

By default, pi keeps `using-superpowers` in manual mode. Use `/superpowers-settings` if you want to opt specific skills into auto-trigger behavior.

## The Basic Workflow

1. **brainstorming** - Activates before writing code. Refines rough ideas through questions, explores alternatives, presents design in sections for validation. Saves design document.

2. **using-git-worktrees** - Activates after design approval. Creates isolated workspace on new branch, runs project setup, verifies clean test baseline.

3. **writing-plans** - Activates with approved design. Breaks work into bite-sized tasks (2-5 minutes each). Every task has exact file paths, complete code, verification steps.

4. **subagent-driven-development** or **executing-plans** - Activates with plan. Dispatches fresh subagent per task with two-stage review (spec compliance, then code quality), or executes in batches with human checkpoints.

5. **test-driven-development** - Activates during implementation. Enforces RED-GREEN-REFACTOR: write failing test, watch it fail, write minimal code, watch it pass, commit. Deletes code written before tests.

6. **requesting-code-review** - Activates between tasks. Reviews against plan, reports issues by severity. Critical issues block progress.

7. **finishing-a-development-branch** - Activates when tasks complete. Verifies tests, presents options (merge/PR/keep/discard), cleans up worktree.

**The agent checks for relevant skills before any task.** Mandatory workflows, not suggestions.

## What's Inside

### Skills Library

**Testing**
- **test-driven-development** - RED-GREEN-REFACTOR cycle (includes testing anti-patterns reference)

**Debugging**
- **systematic-debugging** - 4-phase root cause process (includes root-cause-tracing, defense-in-depth, condition-based-waiting techniques)
- **verification-before-completion** - Ensure it's actually fixed

**Collaboration**
- **brainstorming** - Socratic design refinement
- **writing-plans** - Detailed implementation plans
- **executing-plans** - Batch execution with checkpoints
- **dispatching-parallel-agents** - Concurrent subagent workflows
- **requesting-code-review** - Pre-review checklist
- **receiving-code-review** - Responding to feedback
- **using-git-worktrees** - Parallel development branches
- **finishing-a-development-branch** - Merge/PR decision workflow
- **subagent-driven-development** - Fast iteration with two-stage review (spec compliance, then code quality)

**Meta**
- **writing-skills** - Create new skills following best practices (includes testing methodology)
- **using-superpowers** - Introduction to the skills system

## Philosophy

- **Test-Driven Development** - Write tests first, always
- **Systematic over ad-hoc** - Process over guessing
- **Complexity reduction** - Simplicity as primary goal
- **Evidence over claims** - Verify before declaring success

## Contributing

Skills live directly in this repository. To contribute:

1. Fork the repository
2. Create a branch for your skill
3. Follow the `writing-skills` skill for creating and testing new skills
4. Submit a PR

See `skills/writing-skills/SKILL.md` for the complete guide.

## Updating

```bash
pi update
```

If you installed from a local checkout instead of `pi install`, just pull the repo updates and restart pi.

## Troubleshooting

### Skills are not showing up

1. Run `pi list` and confirm the package is installed
2. Restart pi after install
3. Run `/superpowers` or `/brainstorm` to confirm the extension materialized the runtime-managed prompts and skills
4. Run `/reload` after changing `/superpowers-settings`

### Reviewer agent is missing

Install `agents/code-reviewer.md` into `~/.pi/agent/agents/` or `.pi/agents/` as shown above.

### Subagent workflow does not activate

If your pi setup does not include a `subagent` extension, use `executing-plans` instead of `subagent-driven-development`.

## Sponsorship

If Superpowers has helped you do stuff that makes money and you are so inclined, I'd greatly appreciate it if you'd consider [sponsoring the original author's opensource work](https://github.com/sponsors/obra).

## License

MIT License - see LICENSE file for details

## Community

Superpowers is originally built by [Jesse Vincent](https://blog.fsck.com) and the rest of the folks at [Prime Radiant](https://primeradiant.com). This fork adapts it for pi.

For community support, questions, and sharing what you're building with Superpowers, join the [Discord](https://discord.gg/Jd8Vphy9jq).

## Support

- **Discord**: [Join on Discord](https://discord.gg/Jd8Vphy9jq)
- **Issues**: https://github.com/lulucatdev/pi-superpowers/issues
