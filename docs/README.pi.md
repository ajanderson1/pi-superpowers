# Superpowers for pi

Guide for using this fork as a pi-native skills package.

## Quick Install

Install globally:

```bash
pi install git:github.com/lulucatdev/pi-superpowers
```

Or install only for the current project:

```bash
pi install -l git:github.com/lulucatdev/pi-superpowers
```

Pi discovers the package's `skills/` and `prompts/` resources automatically.

## What You Get

- The full Superpowers skills library via pi's native skill discovery
- Pi prompt shims:
  - `/superpowers`
  - `/brainstorm`
  - `/write-plan`
  - `/execute-plan`
- Pi-specific tool mapping for the most important workflow skills

## Recommended pi Setup

This fork works best with pi installations that already have:

- `subagent` support for reviewer and implementer handoffs
- `task` support for isolated worker runs
- standard file tools like `read`, `write`, `edit`, `grep`, `glob`, `list`, and `bash`

If `subagent` or `task` is unavailable, the workflow still works, but skills that assume subagents should fall back to inline execution with `executing-plans`.

## Optional Code Reviewer Agent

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

## Usage

Examples:

```text
/skill:using-superpowers
/brainstorm improve the onboarding flow for the pi TUI
/write-plan implement the approved onboarding spec in docs/superpowers/specs/...
/execute-plan docs/superpowers/plans/2026-03-18-onboarding.md
```

You can also let pi auto-trigger the skills from normal language requests.

## Updating

```bash
pi update
```

If you installed from a local checkout instead of `pi install`, just pull the repo updates and restart pi.

## Troubleshooting

### Skills are not showing up

1. Run `pi list` and confirm the package is installed
2. Restart pi after install
3. Check that `skills/` was discovered by asking pi what skills are available

### Reviewer agent is missing

Install `agents/code-reviewer.md` into `~/.pi/agent/agents/` or `.pi/agents/` as shown above.

### Subagent workflow does not activate

If your pi setup does not include a `subagent` extension, use `executing-plans` instead of `subagent-driven-development`.
