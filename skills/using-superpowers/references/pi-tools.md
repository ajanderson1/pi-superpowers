# pi Tool Mapping

Skills use Claude Code tool names. When you encounter these in a skill, use the closest pi equivalent:

| Skill references | pi equivalent |
|-----------------|---------------|
| `Skill` tool (load a skill) | Use `/skill:name` when available, or use `read` to load the matching `SKILL.md` before following it |
| `Read` | `read` |
| `Write` | `write` |
| `Edit` | `edit` |
| `Bash` | `bash` |
| `Grep` | `grep` |
| `Glob` | `glob` |
| `LS` / directory listing | `list` |
| `Task` tool (dispatch subagent) | `subagent` when the subagent extension is installed |
| Multiple `Task` calls (parallel) | `subagent` parallel mode or `task` workers when installed |
| `TodoWrite` (task tracking) | No built-in equivalent. Keep an explicit checklist in your working notes or response, or use a task or todo extension if your pi setup provides one |
| Prompt slash commands | Pi prompt templates in `prompts/` or `/skill:name` |

## No subagent extension

If your pi setup does not have `subagent` or `task`, use the same workflow inline and prefer `executing-plans` over `subagent-driven-development`.

## Named reviewer agents

This fork includes `agents/code-reviewer.md`, but pi package manifests do not auto-install agent files yet. Install that file into `~/.pi/agent/agents/` or `.pi/agents/` if you want skills to dispatch the named reviewer through `subagent`.
