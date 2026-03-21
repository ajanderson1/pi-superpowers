# Superpowers Trigger Settings For pi

Add a pi-native configuration layer that lets users decide which Superpowers skills are eligible for automatic model invocation, while preserving explicit manual entry points such as `/skill:name` and `/superpowers`.

## Motivation

Today, installing `pi-superpowers` makes `using-superpowers` visible to the model immediately, which pushes the agent into the Superpowers workflow without an explicit opt-in. The desired behavior is:

- Default to manual workflow entry for `using-superpowers`
- Let users manage auto-trigger behavior from within the package
- Keep manual entry points available even when a skill is excluded from auto-triggering
- Persist configuration in pi's global settings file so behavior survives restarts

## Goals

- Add a `superpowers` settings namespace in `~/.pi/agent/settings.json`
- Default pi installs to manual workflow entry by disabling automatic invocation of `using-superpowers`
- Allow per-skill auto-trigger enable/disable control
- Provide a `/superpowers-settings` command to manage these settings
- Ensure disabled skills remain manually invokable via `/skill:name` when pi skill commands are enabled
- Ensure `/superpowers` can still load a skill manually even when that skill is auto-trigger-disabled

## Non-Goals

- Extending pi's built-in `/settings` UI
- Adding project-local configuration in `.pi/settings.json` for this feature
- Preventing explicit manual use of any skill
- Reworking the existing Superpowers workflow semantics outside pi
- Supporting package-level `pi config` filtering for individual generated Superpowers skills or prompts

## Current State

`pi-superpowers` is exposed to pi as a package via `package.json`, which currently declares only `skills` and `prompts`. pi discovers those resources at startup and includes visible skills in the system prompt's `<available_skills>` block. Because `using-superpowers` has a very aggressive trigger description, the model tends to select it automatically.

Prompt templates such as `/superpowers`, `/brainstorm`, `/write-plan`, and `/execute-plan` are already available as explicit user entry points and should remain so.

This feature assumes pi's normal package resolution decides which `pi-superpowers` package instance is active for the session. Shadowed duplicate installs are outside this package feature's responsibility.

## User Experience

### Default Behavior After Install

Without any existing Superpowers settings in `~/.pi/agent/settings.json`, the package should behave as if the following defaults exist:

```json
{
  "superpowers": {
    "triggerMode": "manual",
    "skills": {
      "using-superpowers": { "autoTrigger": false }
    }
  }
}
```

Interpretation:

- `using-superpowers` is hidden from automatic model invocation by default
- Other Superpowers skills remain auto-triggerable unless explicitly overridden
- `/skill:using-superpowers` still works when pi skill commands are enabled
- `/superpowers ...` still works and may manually guide the model into loading additional skills regardless of the pi skill-command setting

### `/superpowers-settings`

The package adds a `/superpowers-settings` command that edits `~/.pi/agent/settings.json`.

The command shows:

1. `triggerMode`: `manual` or `auto`
2. Every Superpowers skill with an `enabled` / `disabled` auto-trigger toggle

Semantics:

- `enabled` means the skill may appear in the model-visible automatic skill set
- `disabled` means the skill is excluded from automatic model invocation
- `disabled` does not block `/skill:name` when pi skill commands are enabled
- `disabled` does not block any explicit Superpowers prompt template (`/superpowers`, `/brainstorm`, `/write-plan`, `/execute-plan`)

Persistence contract:

- The command uses immediate persistence; there is no staged Save/Cancel layer
- Every change rewrites the managed Superpowers entries as a full resolved snapshot inside `superpowers.skills`
- Unknown or no-longer-managed `superpowers.skills` entries are preserved untouched during writes
- `triggerMode` records the last preset the user applied in the UI
- When the user switches `triggerMode` in the UI, all managed skill toggles are reset to that preset's defaults and written immediately
- When the user toggles an individual skill, that new full snapshot is written immediately

After a successful write, the command tells the user that changes apply on `/reload` or in the next session.

## Configuration Model

Settings live only in `~/.pi/agent/settings.json`.

```json
{
  "superpowers": {
    "triggerMode": "manual",
    "skills": {
      "using-superpowers": { "autoTrigger": false },
      "brainstorming": { "autoTrigger": true }
    }
  }
}
```

### `triggerMode`

`triggerMode` is a package-owned preset recorded in settings.

- `manual`: reset managed skills to the package defaults for manual mode
- `auto`: reset managed skills to the package defaults for auto mode

After a write, `triggerMode` continues to matter only as the fallback source for managed skills that later have no valid persisted `skills.<name>.autoTrigger` entry, such as newly added skills or invalid values.

Preset defaults:

- `manual`: `using-superpowers = false`, every other managed Superpowers skill = true
- `auto`: every managed Superpowers skill = true

### `skills.<name>.autoTrigger`

This is the persisted effective state for each managed skill.

Resolution rules at runtime:

1. Read `skills.<name>.autoTrigger` if present
2. If a managed skill is missing from the snapshot, synthesize the preset default from `triggerMode`

Resolution rules when saving from `/superpowers-settings`:

1. Load the managed skill list
2. Apply the selected `triggerMode` preset to all managed skills
3. Apply any user-made per-skill changes from the current UI session
4. Persist the full resolved snapshot to `skills`

This makes runtime behavior deterministic and avoids stale override ambiguity.

## Architecture

## Package Manifest

Update `package.json` so the pi manifest declares an extension, but no longer relies on direct static `skills` or `prompts` exposure for pi.

The extension becomes the sole pi entry point for exposing Superpowers skills and prompt templates. This is necessary because:

- pi uses one loaded skill list for both the model-visible `<available_skills>` system-prompt block and built-in `/skill:name` commands
- the current prompt templates only refer to skills by name, which is insufficient once some skills are intentionally hidden from `<available_skills>`

A package-level extension must therefore control both runtime skills and runtime prompt templates.

Because those runtime-generated resources do not come from the package manifest's normal `skills`/`prompts` lists, package-level `pi config` filtering for individual Superpowers skills or prompts does not apply to this feature. Package installation/removal remains the outer on/off switch; `superpowers.skills.*.autoTrigger` is the supported per-skill control inside the package.

Ownership rule:

- the feature relies on the single active `pi-superpowers` package instance that pi resolved for the session
- duplicate package installs that pi does not activate are out of scope for this package feature
- the active package instance owns runtime resource generation and `/superpowers-settings`

## Extension Responsibilities

Add a pi extension, for example under `extensions/superpowers-settings/`, that does three jobs.

### 1. Managed Skill Materialization

On startup and reload, the extension reads `~/.pi/agent/settings.json`, computes the effective `autoTrigger` state for every Superpowers skill, and materializes a temporary managed copy of each skill directory.

In the same runtime cache, the extension also generates a skill index file that maps each managed skill name to:

- its managed runtime `SKILL.md` path
- its description
- whether model invocation is enabled

The `/superpowers` prompt uses this index for path-based manual loading when it needs to load a disabled skill that is absent from `<available_skills>`.

Each managed copy must:

- preserve the original skill name
- preserve the original skill body
- preserve relative-file behavior by mirroring or symlinking auxiliary files from the original skill directory
- rewrite only the `SKILL.md` frontmatter as needed

Managed skill discovery rule:

- only direct child directories of the package `skills/` directory that contain a top-level `SKILL.md` are treated as managed skills
- helper markdown files nested inside a skill directory are support files, not separately managed skills

Runtime copies should live under a package-owned cache directory in `~/.pi/agent/`, namespaced by install root, for example `~/.pi/agent/cache/pi-superpowers/<package-root-hash>/`. Each startup or `/reload` should rebuild that directory atomically for this package's generated resources so stale runtime copies are not reused.

For an auto-enabled skill, the generated `SKILL.md` leaves model invocation enabled.
For an auto-disabled skill, the generated `SKILL.md` sets:

```yaml
disable-model-invocation: true
```

The extension then returns the generated skill paths through `resources_discover`.

This gives pi a single loaded skill list where:

- auto-disabled skills are hidden from the model-visible `<available_skills>` block
- the same skills still remain loaded and therefore still register `/skill:name` commands when pi skill commands are enabled

### 2. Managed Prompt Materialization

On startup and reload, the extension also materializes runtime prompt templates for `/superpowers`, `/brainstorm`, `/write-plan`, and `/execute-plan`.

Prompt generation contract:

- preserve each prompt's current frontmatter description verbatim
- generate each prompt body from a fixed package-owned template, not from ad-hoc text rewriting of the source markdown
- preserve the current non-skill logic for each prompt
- substitute concrete managed runtime skill paths into those fixed templates

These runtime prompts must not rely on skill-name discovery alone. Instead, they must explicitly instruct the model to `read` the concrete managed runtime `SKILL.md` path that the extension generated in the same cycle.

That is especially important for `/execute-plan`: the generated prompt must preserve the current conditional behavior that prefers `subagent-driven-development` when subagents are available and otherwise falls back to `executing-plans`.

Argument contract:

- The generated prompts preserve the existing `$@` passthrough behavior
- User-supplied arguments are appended after the path-based load instructions

The generated prompt descriptions should preserve the current prompt descriptions verbatim so autocomplete text does not regress.

Example generated `/brainstorm` prompt shape:

```md
---
description: Start the Superpowers brainstorming workflow for a feature, bug fix, or behavior change
---
Use the `read` tool to load `/absolute/runtime/path/using-superpowers/SKILL.md`.
Then use the `read` tool to load `/absolute/runtime/path/brainstorming/SKILL.md`.
Follow both for this task:

$@
```

Example generated `/superpowers` prompt shape:

```md
---
description: Apply the relevant Superpowers workflow skills to the current task
---
Use the `read` tool to load `/absolute/runtime/path/using-superpowers/SKILL.md` first.
Use the `read` tool to load `/absolute/runtime/path/skill-index.json` to discover the managed runtime paths for additional Superpowers skills.
When another Superpowers skill applies, use the runtime path from that index and load it with the `read` tool, even if that skill is hidden from `<available_skills>`.

$@
```

That concrete path-based contract keeps manual prompt entry points working even when the target skills are hidden from `<available_skills>`.

### 3. `/superpowers-settings` Command

Register a command that renders a `SettingsList` UI and writes updates back to `~/.pi/agent/settings.json`.

The command should:

- load existing settings or synthesize defaults
- present `triggerMode`
- present one toggle per Superpowers skill
- persist changes back into the `superpowers` object while preserving unrelated user settings
- notify the user to run `/reload` or restart pi

## Skill Discovery And Materialization Rules

The extension should consider only skills owned by this package, not arbitrary third-party skills.

The source of truth for the managed skill list should come from the package's `skills/` directory on disk. This avoids hardcoding duplicated skill names in multiple files.

Materialization rules:

- `using-superpowers` defaults to auto-disabled when `triggerMode = manual`
- All other skills default to auto-enabled unless explicitly disabled
- Every managed skill gets a generated runtime copy
- Auto-disabled generated copies set `disable-model-invocation: true`
- Auto-enabled generated copies keep model invocation enabled
- Because every managed skill is still loaded from its generated copy, `/skill:name` remains available for enabled and disabled skills when pi skill commands are enabled
- Explicit Superpowers prompt templates may still lead to manual loading of disabled skills because those are explicit opt-in paths and remain available even when pi skill commands are off

## Manual Entry Point Semantics

### `/skill:name`

Available when pi skill commands are enabled. A disabled skill remains eligible for `/skill:name` even when it is hidden from automatic model invocation.

### `/superpowers`

This is a manual orchestration entry point. The runtime-generated `/superpowers` prompt references the managed runtime path for `using-superpowers` and also points the model at the generated runtime skill index. That lets it manually `read` any additional disabled skill by path even when that skill is hidden from `<available_skills>`.

### `/brainstorm`, `/write-plan`, `/execute-plan`

These are also explicit manual entry points. Their runtime-generated prompt templates reference the managed runtime paths for their target skills directly, so those prompts still work even when the target skills are auto-trigger-disabled.

If pi skill commands are disabled globally, the package-controlled prompt templates remain the supported manual fallback paths.

This preserves the distinction between:

- Unprompted model behavior
- Explicit user intent

## Settings File Behavior

The extension must preserve existing unrelated keys in `~/.pi/agent/settings.json`.

If the file does not exist, create it.
If the `superpowers` object does not exist, create it.
If the file is malformed JSON, show an error notification and do not overwrite it.

The extension writes only the global settings file. It does not inspect or write `.pi/settings.json`.

Validation rules for existing settings content:

- malformed JSON: show an error and do not overwrite the file
- valid JSON whose top-level value is not an object: show an error and do not overwrite the file
- valid JSON with invalid `superpowers` shape inside an object: keep the file intact, ignore invalid Superpowers values at runtime, and fall back to package defaults for those invalid pieces
- unknown `triggerMode`: treat as `manual` and warn in the UI
- non-object `skills`: treat as empty and warn in the UI
- non-boolean `skills.<name>.autoTrigger`: ignore that value and fall back to the preset default for that skill

On the next successful write from `/superpowers-settings`, the command normalizes only the managed `superpowers` fields it owns while preserving unrelated top-level settings and unmanaged `superpowers.skills` entries.

If `/superpowers-settings` is invoked in a non-interactive context without UI support, it should fail with a clear message telling the user that the command requires interactive UI and that they can edit `~/.pi/agent/settings.json` manually.

## Reload Behavior

Configuration changes do not need to hot-apply instantly to the current system prompt. It is acceptable for the command to persist the change and ask the user to run `/reload`.

Expected message after save:

- "Superpowers settings saved to `~/.pi/agent/settings.json`. Run `/reload` to apply them in this session."

## Edge Cases

- If a new Superpowers skill is added later, it should appear in `/superpowers-settings` automatically and default according to `triggerMode`
- If settings mention a skill that no longer exists, preserve the setting in the JSON file but do not show it as an active toggle target
- If `triggerMode = auto` but `using-superpowers.autoTrigger = false`, the explicit per-skill setting wins until the user changes `triggerMode` again in `/superpowers-settings`
- If `triggerMode = manual` but `brainstorming.autoTrigger = false`, that skill is also excluded from auto-triggering while remaining manually invokable
- If `/superpowers` is used while `using-superpowers.autoTrigger = false`, the workflow still proceeds because the user explicitly requested it
- If runtime-generated files from a prior session exist, startup should replace or refresh them atomically rather than reusing stale copies

## Implementation Notes

### Recommended File Layout

- `package.json` - replace direct pi skill/prompt exposure with a pi extension
- `extensions/superpowers-settings/index.ts` - extension entry point
- `extensions/superpowers-settings/config.ts` - settings read/write/default resolution
- `extensions/superpowers-settings/skill-index.ts` - discover managed Superpowers skills and compute effective auto-trigger state
- `extensions/superpowers-settings/materialize-skills.ts` - generate runtime skill directories with rewritten frontmatter and mirrored support files
- `extensions/superpowers-settings/materialize-prompts.ts` - generate runtime prompt templates that reference managed runtime skill paths
- `docs/README.pi.md` - document the new settings command and defaults

This split keeps UI, config persistence, runtime skill generation, and runtime prompt generation separate.

### Recommended Internal Helpers

- `loadSuperpowersSettings()`
- `resolveSkillAutoTrigger(skillName, settings)`
- `listManagedSuperpowersSkills()`
- `materializeManagedSkills()`
- `writeManagedSkillIndex()`
- `materializeManagedPrompts()`
- `saveSuperpowersSettings(nextSettings)`

## Testing

### Config Resolution

Test default resolution when:

- no `superpowers` settings exist
- `triggerMode = manual`
- `triggerMode = auto`
- a per-skill override conflicts with the mode default

### Settings Persistence

Test:

- creating a new settings file
- updating an existing settings file without removing unrelated keys
- handling malformed JSON safely

### Runtime Skill Materialization

Test that:

- `using-superpowers` is materialized with `disable-model-invocation: true` by default
- other skills remain materialized with model invocation enabled by default
- explicitly disabled skills are materialized with `disable-model-invocation: true`
- disabled skills remain manually invokable through `/skill:name`
- mirrored runtime skill directories preserve relative references used by the original skills

### Runtime Prompt Materialization

Test that:

- `/superpowers`, `/brainstorm`, `/write-plan`, and `/execute-plan` are generated at runtime
- each generated prompt references the intended managed runtime skill path directly
- those prompts still function when the target skill is auto-trigger-disabled

### Command UI

Test that `/superpowers-settings`:

- lists all managed skills
- writes the selected values back to global settings immediately on each change
- resets all managed skills when `triggerMode` changes
- tells the user to `/reload`

## Open Questions Resolved

- The feature is package-owned, not a pi core change
- Configuration is global-only
- Manual invocation remains allowed for all skills
- `/superpowers` is treated as an explicit manual opt-in path, not as automatic invocation

## Summary

This design adds a package-owned control plane for Superpowers auto-trigger behavior in pi. It defaults the package to manual workflow entry by hiding `using-superpowers` from automatic invocation, while preserving all explicit entry points. The change is implemented in the package itself through a new extension plus a global `/superpowers-settings` command and global settings persistence.
