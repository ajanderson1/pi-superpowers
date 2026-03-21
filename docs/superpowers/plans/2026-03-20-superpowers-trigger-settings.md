# Superpowers Trigger Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a pi-native `superpowers` settings layer that defaults `using-superpowers` to manual-only auto-trigger behavior, exposes `/superpowers-settings`, and preserves explicit manual entry points.

**Architecture:** Replace pi's static package-level `skills`/`prompts` exposure with a package extension that materializes runtime-managed skills and prompt templates in a cache directory. Auto-trigger state is enforced by rewriting generated `SKILL.md` frontmatter with `disable-model-invocation: true` for disabled skills, while runtime-generated prompt templates and a generated skill index preserve explicit manual loading paths.

**Tech Stack:** ESM JavaScript on Node.js built-ins plus pi's extension/runtime APIs (`ExtensionAPI`, `SettingsList`, `resources_discover`). Use `.js` modules instead of `.ts` to keep the package dependency-free and testable with plain `node --test`.

**Spec:** `docs/superpowers/specs/2026-03-20-superpowers-trigger-settings-design.md`

**Existing files to preserve as source material:** `skills/**/SKILL.md`, `prompts/superpowers.md`, `prompts/brainstorm.md`, `prompts/write-plan.md`, `prompts/execute-plan.md`, `docs/README.pi.md`

---

## File Map

- **Modify:** `package.json` - swap pi package exposure from static `skills`/`prompts` to the new extension entry
- **Create:** `extensions/superpowers-settings/index.js` - register `/superpowers-settings` and return generated runtime `skillPaths`/`promptPaths`
- **Create:** `extensions/superpowers-settings/config.js` - load, validate, normalize, and persist `~/.pi/agent/settings.json`
- **Create:** `extensions/superpowers-settings/skill-index.js` - discover managed skills from `skills/*/SKILL.md` and resolve effective auto-trigger state
- **Create:** `extensions/superpowers-settings/materialize-skills.js` - build runtime skill directories and `skill-index.json`
- **Create:** `extensions/superpowers-settings/materialize-prompts.js` - build runtime `/superpowers`, `/brainstorm`, `/write-plan`, `/execute-plan` prompt templates
- **Create:** `extensions/superpowers-settings/runtime-bundle.js` - own the shared staged build and `current` pointer swap for skills, prompts, and `skill-index.json`
- **Create:** `tests/pi-superpowers/config.test.mjs` - unit tests for config defaults, validation, and persistence behavior
- **Create:** `tests/pi-superpowers/skill-index.test.mjs` - unit tests for managed skill discovery and auto-trigger resolution
- **Create:** `tests/pi-superpowers/materialize-skills.test.mjs` - unit tests for runtime skill generation and `disable-model-invocation` rewriting
- **Create:** `tests/pi-superpowers/materialize-prompts.test.mjs` - unit tests for runtime prompt generation and path-based load instructions
- **Create:** `tests/pi-superpowers/extension.test.mjs` - focused extension tests for `resources_discover` outputs and `/superpowers-settings` no-UI behavior
- **Modify:** `docs/README.pi.md` - document the default manual mode and the `/superpowers-settings` command

---

## Chunk 1: Package Wiring And Settings Core

### Task 1: Add package extension wiring and config tests

**Files:**
- Modify: `package.json`
- Create: `extensions/superpowers-settings/config.js`
- Test: `tests/pi-superpowers/config.test.mjs`

- [ ] **Step 1: Write failing config tests for defaults and validation**

Create `tests/pi-superpowers/config.test.mjs` with Node's built-in test runner:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  DEFAULT_TRIGGER_MODE,
  loadSuperpowersSettings,
  normalizeSuperpowersSettings,
  saveSuperpowersSettings,
} from '../../extensions/superpowers-settings/config.js';

test('missing superpowers config defaults to manual mode', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');

  const result = await loadSuperpowersSettings(settingsPath);

  assert.equal(result.settings.triggerMode, DEFAULT_TRIGGER_MODE);
  assert.equal(result.settings.skills['using-superpowers'].autoTrigger, false);
});

test('invalid top-level JSON object is reported without overwrite', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');
  await writeFile(settingsPath, '[]');

  const result = await loadSuperpowersSettings(settingsPath);

  assert.equal(result.error?.code, 'INVALID_TOP_LEVEL');
  assert.equal((await readFile(settingsPath, 'utf8')).trim(), '[]');
});

test('malformed settings JSON is reported without overwrite', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');
  await writeFile(settingsPath, '{broken');

  const result = await loadSuperpowersSettings(settingsPath);

  assert.equal(result.error?.code, 'INVALID_JSON');
  assert.equal((await readFile(settingsPath, 'utf8')).trim(), '{broken');
});

test('invalid superpowers values emit warnings and fall back to defaults', async () => {
  const normalized = normalizeSuperpowersSettings({
    superpowers: {
      triggerMode: 'weird',
      skills: {
        'using-superpowers': { autoTrigger: 'nope' },
      },
    },
  }, ['using-superpowers', 'brainstorming']);

  assert.equal(normalized.settings.triggerMode, 'manual');
  assert.equal(normalized.settings.skills['using-superpowers'].autoTrigger, false);
  assert.ok(normalized.warnings.some((warning) => warning.code === 'INVALID_TRIGGER_MODE'));
  assert.ok(normalized.warnings.some((warning) => warning.code === 'INVALID_AUTO_TRIGGER'));
});

test('auto mode enables using-superpowers by default', async () => {
  const normalized = normalizeSuperpowersSettings({
    superpowers: { triggerMode: 'auto', skills: {} },
  }, ['using-superpowers']);

  assert.equal(normalized.settings.skills['using-superpowers'].autoTrigger, true);
});

test('explicit per-skill override wins over the triggerMode preset', async () => {
  const normalized = normalizeSuperpowersSettings({
    superpowers: {
      triggerMode: 'auto',
      skills: { 'using-superpowers': { autoTrigger: false } },
    },
  }, ['using-superpowers']);

  assert.equal(normalized.settings.skills['using-superpowers'].autoTrigger, false);
});

test('first save creates missing settings file and parent directory', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'nested', 'settings.json');

  await saveSuperpowersSettings(settingsPath, {
    triggerMode: 'manual',
    managedSkills: { 'using-superpowers': { autoTrigger: false } },
  });

  const saved = JSON.parse(await readFile(settingsPath, 'utf8'));
  assert.equal(saved.superpowers.skills['using-superpowers'].autoTrigger, false);
});

test('saving preserves unrelated settings and unmanaged skill entries', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');
  await writeFile(settingsPath, JSON.stringify({
    theme: 'light',
    superpowers: {
      skills: {
        legacy: { autoTrigger: true },
      },
    },
  }, null, 2));

  await saveSuperpowersSettings(settingsPath, {
    triggerMode: 'manual',
    managedSkills: {
      'using-superpowers': { autoTrigger: false },
      brainstorming: { autoTrigger: true },
    },
  });

  const saved = JSON.parse(await readFile(settingsPath, 'utf8'));
  assert.equal(saved.theme, 'light');
  assert.equal(saved.superpowers.skills.legacy.autoTrigger, true);
  assert.equal(saved.superpowers.skills['using-superpowers'].autoTrigger, false);
});
```

- [ ] **Step 2: Run config tests to verify RED**

Run: `node --test tests/pi-superpowers/config.test.mjs`
Expected: FAIL with module-not-found or missing export errors for `config.js`

- [ ] **Step 3: Reserve the pi package manifest change for the extension task**

Do not change `package.json` yet. Keep the package loadable until the real extension entry point exists in Task 5.

- [ ] **Step 4: Implement config loading, validation, and save helpers**

Create `extensions/superpowers-settings/config.js`:

```js
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_TRIGGER_MODE = 'manual';

export function presetDefaults(triggerMode, skillNames) {
  const mode = triggerMode === 'auto' ? 'auto' : 'manual';
  return Object.fromEntries(skillNames.map((name) => [
    name,
    { autoTrigger: mode === 'auto' ? true : name !== 'using-superpowers' },
  ]));
}

export function normalizeSuperpowersSettings(raw, skillNames) {
  const warnings = [];
  const superpowers = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.superpowers : undefined;

  let triggerMode = DEFAULT_TRIGGER_MODE;
  if (superpowers?.triggerMode === 'auto' || superpowers?.triggerMode === 'manual') {
    triggerMode = superpowers.triggerMode;
  } else if (superpowers?.triggerMode !== undefined) {
    warnings.push({ code: 'INVALID_TRIGGER_MODE' });
  }

  const defaults = presetDefaults(triggerMode, skillNames);
  const rawSkills = superpowers?.skills && typeof superpowers.skills === 'object' && !Array.isArray(superpowers.skills)
    ? superpowers.skills
    : (superpowers?.skills !== undefined ? (warnings.push({ code: 'INVALID_SKILLS_OBJECT' }), {}) : {});

  const managedSkills = Object.fromEntries(skillNames.map((name) => {
    const value = rawSkills[name]?.autoTrigger;
    if (value !== undefined && typeof value !== 'boolean') {
      warnings.push({ code: 'INVALID_AUTO_TRIGGER', skill: name });
    }
    return [name, { autoTrigger: typeof value === 'boolean' ? value : defaults[name].autoTrigger }];
  }));

  return { settings: { triggerMode, skills: managedSkills }, warnings };
}
```

Also add `loadSuperpowersSettings(settingsPath, skillNames = ['using-superpowers'])` and `saveSuperpowersSettings(settingsPath, { triggerMode, managedSkills })` helpers that:
- read/parse JSON
- reject malformed JSON and non-object top-level JSON
- surface warning metadata needed by `/superpowers-settings`
- preserve unrelated top-level keys
- preserve unmanaged `superpowers.skills.*` entries
- create parent directories when missing

- [ ] **Step 5: Re-run config tests to verify GREEN**

Run: `node --test tests/pi-superpowers/config.test.mjs`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add extensions/superpowers-settings/config.js tests/pi-superpowers/config.test.mjs
git commit -m "Add superpowers settings config helpers"
```

---

## Chunk 2: Managed Skill Discovery And Runtime Materialization

### Task 2: Add managed skill discovery and resolution tests

**Files:**
- Create: `extensions/superpowers-settings/skill-index.js`
- Test: `tests/pi-superpowers/skill-index.test.mjs`

- [ ] **Step 1: Write failing tests for skill discovery and resolved auto-trigger state**

Create `tests/pi-superpowers/skill-index.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  listManagedSuperpowersSkills,
  resolveManagedSkills,
} from '../../extensions/superpowers-settings/skill-index.js';

test('discovers only direct child skill directories with a top-level SKILL.md', async () => {
  const skills = await listManagedSuperpowersSkills(new URL('../../', import.meta.url));
  const names = skills.map((skill) => skill.name);

  assert.ok(names.includes('using-superpowers'));
  assert.ok(names.includes('brainstorming'));
  assert.ok(!names.includes('visual-companion'));
  assert.ok(!names.includes('plan-document-reviewer-prompt'));
});

test('manual mode disables using-superpowers by default and keeps others enabled', async () => {
  const resolved = await resolveManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    triggerMode: 'manual',
    skills: {},
  });

  assert.equal(resolved.find((skill) => skill.name === 'using-superpowers').autoTrigger, false);
  assert.equal(resolved.find((skill) => skill.name === 'brainstorming').autoTrigger, true);
});
```

- [ ] **Step 2: Run skill-index tests to verify RED**

Run: `node --test tests/pi-superpowers/skill-index.test.mjs`
Expected: FAIL with missing module/export errors for `skill-index.js`

- [ ] **Step 3: Implement managed skill discovery and resolution**

Create `extensions/superpowers-settings/skill-index.js` with helpers shaped like:

```js
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { normalizeSuperpowersSettings } from './config.js';

export async function listManagedSuperpowersSkills(packageRootUrl) {
  const skillsDir = new URL('./skills/', packageRootUrl);
  const entries = await readdir(skillsDir, { withFileTypes: true });
  const skills = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const skillDir = new URL(`./skills/${entry.name}/`, packageRootUrl);
    const skillFile = new URL(`./skills/${entry.name}/SKILL.md`, packageRootUrl);
    skills.push({ name: entry.name, dir: skillDir, skillFile });
  }

  return skills;
}

export async function resolveManagedSkills({ packageRoot, triggerMode, skills }) {
  const managed = await listManagedSuperpowersSkills(packageRoot);
  const normalized = normalizeSuperpowersSettings({ superpowers: { triggerMode, skills } }, managed.map((skill) => skill.name));

  return managed.map((skill) => ({
    ...skill,
    autoTrigger: normalized.settings.skills[skill.name].autoTrigger,
  }));
}
```

Guard this helper so only direct child directories that actually contain `SKILL.md` are returned.

- [ ] **Step 4: Re-run skill-index tests to verify GREEN**

Run: `node --test tests/pi-superpowers/skill-index.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add extensions/superpowers-settings/skill-index.js tests/pi-superpowers/skill-index.test.mjs
git commit -m "Add managed superpowers skill discovery"
```

### Task 3: Add runtime skill materialization and generated skill index

**Files:**
- Create: `extensions/superpowers-settings/materialize-skills.js`
- Test: `tests/pi-superpowers/materialize-skills.test.mjs`

- [ ] **Step 1: Write failing tests for generated skills and `disable-model-invocation` rewriting**

Create `tests/pi-superpowers/materialize-skills.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { materializeManagedSkills } from '../../extensions/superpowers-settings/materialize-skills.js';

test('writes disable-model-invocation for auto-disabled skills and still keeps them in the loaded skill set', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: {},
  });

  const skillFile = result.skillMap['using-superpowers'].skillFile;
  const body = await readFile(skillFile, 'utf8');

  assert.match(body, /disable-model-invocation: true/);
  assert.ok(result.skillPaths.some((entry) => entry.includes('using-superpowers')));
});

test('writes skill-index.json with runtime skill metadata', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: {},
  });

  const index = JSON.parse(await readFile(result.skillIndexPath, 'utf8'));
  assert.equal(index['brainstorming'].autoTrigger, true);
  assert.ok(index['brainstorming'].skillFile.endsWith('/SKILL.md'));
  assert.match(index['brainstorming'].description, /creative work/i);
});

test('mirrors nested support files needed by relative skill references', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: {},
  });

  const supportFile = path.join(result.skillMap['using-superpowers'].skillDir, 'references', 'pi-tools.md');
  const info = await stat(supportFile);
  assert.ok(info.isFile());
});

test('preserves executable mode for mirrored helper scripts', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: {},
  });

  const scriptInfo = await stat(path.join(result.skillMap.brainstorming.skillDir, 'scripts', 'start-server.sh'));
  assert.ok((scriptInfo.mode & 0o111) !== 0);
});
```

- [ ] **Step 2: Run materialize-skills tests to verify RED**

Run: `node --test tests/pi-superpowers/materialize-skills.test.mjs`
Expected: FAIL with missing module/export errors for `materialize-skills.js`

- [ ] **Step 3: Implement runtime skill generation and skill index writing**

Create `extensions/superpowers-settings/materialize-skills.js` that:
- accepts a `buildDir` supplied by the later runtime-bundle coordinator
- writes runtime skills under `<buildDir>/skills/<skill-name>/`
- copies or symlinks non-`SKILL.md` support files from the source skill dir, including nested directories
- rewrites `SKILL.md` frontmatter only
- writes `skill-index.json` into that same `buildDir`
- does not own the final `current` pointer swap

Core helpers should look like:

```js
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';

function rewriteSkillFrontmatter(source, autoTrigger) {
  if (autoTrigger) return source.replace(/\n?disable-model-invocation: true\n?/, '\n');
  if (source.includes('disable-model-invocation: true')) return source;
  return source.replace(/^---\n/, '---\ndisable-model-invocation: true\n');
}

async function rebuildRuntimeBundle(cacheRoot, buildAll) {
  const versionDir = path.join(cacheRoot, `build-${Date.now()}`);
  const currentLink = path.join(cacheRoot, 'current');
  await mkdir(versionDir, { recursive: true });
  await buildAll(versionDir); // writes skills/, prompts/, skill-index.json together
  const nextLink = `${currentLink}.next`;
  await rm(nextLink, { force: true });
  await symlink(versionDir, nextLink, 'dir');
  await rename(nextLink, currentLink);
}
```

The extension should call this shared runtime-bundle builder once so `skills/`, `prompts/`, and `skill-index.json` always come from the same successful rebuild cycle.

Return a structure like:

```js
{
  skillPaths: ['/abs/cache/.../using-superpowers'],
  skillIndexPath: '/abs/cache/.../skill-index.json',
  skillMap: {
    'using-superpowers': {
      skillDir: '/abs/cache/.../using-superpowers',
      skillFile: '/abs/cache/.../using-superpowers/SKILL.md',
      autoTrigger: false,
    },
  },
}
```

- [ ] **Step 4: Re-run materialize-skills tests to verify GREEN**

Run: `node --test tests/pi-superpowers/materialize-skills.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add extensions/superpowers-settings/materialize-skills.js tests/pi-superpowers/materialize-skills.test.mjs
git commit -m "Generate runtime-managed superpowers skills"
```

---

## Chunk 3: Runtime Prompts And Extension Entry Point

### Task 4: Add runtime prompt generation with path-based skill loads

**Files:**
- Create: `extensions/superpowers-settings/materialize-prompts.js`
- Test: `tests/pi-superpowers/materialize-prompts.test.mjs`

- [ ] **Step 1: Write failing prompt-generation tests**

Create `tests/pi-superpowers/materialize-prompts.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { materializeManagedPrompts } from '../../extensions/superpowers-settings/materialize-prompts.js';

test('/brainstorm prompt loads runtime using-superpowers and brainstorming skill paths', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: {
      'using-superpowers': { skillFile: '/runtime/using-superpowers/SKILL.md' },
      brainstorming: { skillFile: '/runtime/brainstorming/SKILL.md' },
    },
    skillIndexPath: '/runtime/skill-index.json',
  });

  const body = await readFile(prompts.promptMap.brainstorm, 'utf8');
  assert.match(body, /\/runtime\/using-superpowers\/SKILL\.md/);
  assert.match(body, /\/runtime\/brainstorming\/SKILL\.md/);
  assert.match(body, /\$@/);
});

test('manual prompts embed concrete runtime skill paths and preserve descriptions', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: {
      'using-superpowers': { skillFile: '/runtime/using-superpowers/SKILL.md' },
      'writing-plans': { skillFile: '/runtime/writing-plans/SKILL.md' },
      'subagent-driven-development': { skillFile: '/runtime/subagent-driven-development/SKILL.md' },
      'executing-plans': { skillFile: '/runtime/executing-plans/SKILL.md' },
    },
    skillIndexPath: '/runtime/skill-index.json',
  });

  const superpowersBody = await readFile(prompts.promptMap.superpowers, 'utf8');
  const writePlanBody = await readFile(prompts.promptMap['write-plan'], 'utf8');
  const executePlanBody = await readFile(prompts.promptMap['execute-plan'], 'utf8');

  assert.match(superpowersBody, /description: Apply the relevant Superpowers workflow skills to the current task/);
  assert.match(superpowersBody, /Use the `read` tool to load \/runtime\/using-superpowers\/SKILL\.md/);
  assert.match(superpowersBody, /Use the `read` tool to load \/runtime\/skill-index\.json/);
  assert.match(superpowersBody, /use the runtime path from that index and load it with the `read` tool/i);
  assert.match(writePlanBody, /Use the `read` tool to load \/runtime\/using-superpowers\/SKILL\.md/);
  assert.match(writePlanBody, /Use the `read` tool to load \/runtime\/writing-plans\/SKILL\.md/);
  assert.match(executePlanBody, /Use the `read` tool to load \/runtime\/subagent-driven-development\/SKILL\.md/);
  assert.match(executePlanBody, /Use the `read` tool to load \/runtime\/executing-plans\/SKILL\.md/);
  assert.match(executePlanBody, /prefer `subagent-driven-development` when subagents are available/i);
});

test('generated manual prompts still point at loadable runtime files when a target skill is auto-disabled', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const { materializeManagedSkills } = await import('../../extensions/superpowers-settings/materialize-skills.js');
  const skills = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: { 'using-superpowers': { autoTrigger: false } },
  });
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: skills.skillMap,
    skillIndexPath: skills.skillIndexPath,
  });

  const superpowersBody = await readFile(prompts.promptMap.superpowers, 'utf8');
  assert.ok(superpowersBody.includes(skills.skillMap['using-superpowers'].skillFile));
  assert.match(await readFile(skills.skillMap['using-superpowers'].skillFile, 'utf8'), /disable-model-invocation: true/);
});
```

- [ ] **Step 2: Run prompt-generation tests to verify RED**

Run: `node --test tests/pi-superpowers/materialize-prompts.test.mjs`
Expected: FAIL with missing module/export errors for `materialize-prompts.js`

- [ ] **Step 3: Implement fixed-template runtime prompts for a caller-provided build directory**

Create `extensions/superpowers-settings/materialize-prompts.js` with fixed template builders for the four prompts. Preserve the current descriptions verbatim, keep `$@` passthrough, and write prompts into the same caller-provided `buildDir` that Task 3 uses for `skills/` and `skill-index.json`.

Use builders shaped like:

```js
const PROMPT_DESCRIPTIONS = {
  superpowers: 'Apply the relevant Superpowers workflow skills to the current task',
  brainstorm: 'Start the Superpowers brainstorming workflow for a feature, bug fix, or behavior change',
  'write-plan': 'Use Superpowers to turn an approved spec or requirements into an implementation plan',
  'execute-plan': 'Execute a written Superpowers plan in pi',
};

function renderFrontmatter(description) {
  return `---\ndescription: ${description}\n---\n`;
}
```

Ensure `/execute-plan` preserves the current conditional text about preferring `subagent-driven-development` and falling back to `executing-plans`.

- [ ] **Step 4: Re-run prompt-generation tests to verify GREEN**

Run: `node --test tests/pi-superpowers/materialize-prompts.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add extensions/superpowers-settings/materialize-prompts.js tests/pi-superpowers/materialize-prompts.test.mjs
git commit -m "Generate runtime superpowers prompt templates"
```

### Task 5: Wire the shared runtime bundle, extension entry point, and `/superpowers-settings`

**Files:**
- Create: `extensions/superpowers-settings/runtime-bundle.js`
- Create: `extensions/superpowers-settings/index.js`
- Test: `tests/pi-superpowers/extension.test.mjs`

- [ ] **Step 1: Write failing extension tests for `resources_discover` outputs and no-UI failure**

Create `tests/pi-superpowers/extension.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import registerExtension from '../../extensions/superpowers-settings/index.js';

function createPiDouble() {
  const commands = new Map();
  const resourceHandlers = [];
  return {
    commands,
    resourceHandlers,
    on(event, handler) {
      if (event === 'resources_discover') resourceHandlers.push(handler);
    },
    registerCommand(name, config) {
      commands.set(name, config);
    },
  };
}

function toSkillCommandNames(skillPaths) {
  return skillPaths.map((entry) => `/skill:${path.basename(entry)}`);
}

function createSettingsListStub(itemsSeen, onChangeRef) {
  return (_items, _height, _theme, onChange) => {
    itemsSeen.push(..._items);
    onChangeRef.current = onChange;
    return { handleInput() {} };
  };
}

test('registers /superpowers-settings and returns runtime skill/prompt paths', async () => {
  const pi = createPiDouble();
  registerExtension(pi);

  assert.ok(pi.commands.has('superpowers-settings'));
  const [handler] = pi.resourceHandlers;
  const result = await handler({ cwd: process.cwd(), reason: 'startup' }, {});
  const skillCommands = toSkillCommandNames(result.skillPaths);

  assert.ok(result.skillPaths.length > 0);
  assert.ok(result.promptPaths.length > 0);
  assert.ok(skillCommands.includes('/skill:using-superpowers'));
});

test('resources_discover falls back to defaults on malformed settings and re-reads settings on reload', async () => {
  const pi = createPiDouble();
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'sp-ext-'));
  const settingsPath = path.join(tempRoot, 'settings.json');
  await writeFile(settingsPath, '{broken');
  registerExtension(pi, { settingsPath, cacheRoot: tempRoot });
  const [handler] = pi.resourceHandlers;

  const first = await handler({ cwd: process.cwd(), reason: 'startup' }, {});
  assert.ok(first.skillPaths.length > 0);

  await writeFile(settingsPath, JSON.stringify({
    superpowers: {
      triggerMode: 'manual',
      skills: { brainstorming: { autoTrigger: false } },
    },
  }, null, 2));
  const second = await handler({ cwd: process.cwd(), reason: 'reload' }, {});

  const brainstormingDir = second.skillPaths.find((entry) => entry.includes('/current/skills/brainstorming'));
  const brainstormingBody = await readFile(path.join(brainstormingDir, 'SKILL.md'), 'utf8');
  const promptDir = second.promptPaths.find((entry) => entry.includes('/current/prompts'));
  assert.match(brainstormingBody, /disable-model-invocation: true/);
  assert.ok(promptDir.includes('/current/prompts'));
});

test('/superpowers-settings rewrites the full managed snapshot, surfaces warnings, and shows only discovered skills', async () => {
  const pi = createPiDouble();
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'sp-ext-'));
  const settingsPath = path.join(tempRoot, 'settings.json');
  await writeFile(settingsPath, JSON.stringify({
    superpowers: {
      triggerMode: 'weird',
      skills: {
        brainstorming: { autoTrigger: 'bad' },
        removedSkill: { autoTrigger: true },
      },
    },
  }, null, 2));
  const notices = [];
  const itemsSeen = [];
  const onChangeRef = { current: null };
  registerExtension(pi, {
    settingsPath,
    cacheRoot: tempRoot,
    createSettingsList: createSettingsListStub(itemsSeen, onChangeRef),
  });
  const command = pi.commands.get('superpowers-settings');

  let afterTriggerMode;
  let saved;
  await command.handler('', {
    hasUI: true,
    ui: {
      notify(message) { notices.push(message); },
      async custom(factory) {
        const component = await factory({ requestRender() {} }, { fg: () => '', bold: (x) => x }, {}, () => {});
        await onChangeRef.current('triggerMode', 'auto');
        afterTriggerMode = JSON.parse(await readFile(settingsPath, 'utf8'));
        await onChangeRef.current('skill:brainstorming', 'disabled');
        saved = JSON.parse(await readFile(settingsPath, 'utf8'));
        return component;
      },
    },
  });

  assert.equal(afterTriggerMode.superpowers.skills['using-superpowers'].autoTrigger, true);
  const labels = itemsSeen.map((item) => item.label);
  assert.ok(labels.includes('brainstorming'));
  assert.ok(labels.includes('using-superpowers'));
  assert.ok(!labels.includes('removedSkill'));
  assert.equal(saved.superpowers.triggerMode, 'auto');
  assert.equal(saved.superpowers.skills.removedSkill.autoTrigger, true);
  assert.equal(saved.superpowers.skills['using-superpowers'].autoTrigger, true);
  assert.equal(saved.superpowers.skills.brainstorming.autoTrigger, false);
  assert.ok(notices.some((message) => /invalid/i.test(message)));
  assert.ok(notices.some((message) => message.includes('/reload')));
});

test('/superpowers-settings shows an error and keeps malformed settings untouched in interactive mode', async () => {
  const pi = createPiDouble();
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'sp-ext-'));
  const settingsPath = path.join(tempRoot, 'settings.json');
  const notices = [];
  await writeFile(settingsPath, '{broken');
  registerExtension(pi, { settingsPath, cacheRoot: tempRoot, createSettingsList: createSettingsListStub([], { current: null }) });
  const command = pi.commands.get('superpowers-settings');

  await command.handler('', {
    hasUI: true,
    ui: {
      notify(message) { notices.push(message); },
      async custom() { throw new Error('should not open settings UI for malformed config'); },
    },
  });

  assert.equal((await readFile(settingsPath, 'utf8')).trim(), '{broken');
  assert.ok(notices.some((message) => /invalid json/i.test(message)));
});

test('/superpowers-settings reports malformed settings and gives the manual-edit fallback in non-UI mode', async () => {
  const pi = createPiDouble();
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'sp-ext-'));
  const settingsPath = path.join(tempRoot, 'settings.json');
  await writeFile(settingsPath, '{broken');
  registerExtension(pi, { settingsPath, cacheRoot: tempRoot });
  const command = pi.commands.get('superpowers-settings');

  await assert.rejects(
    command.handler('', { hasUI: false, ui: { notify() {} } }),
    /interactive UI.*edit ~\/\.pi\/agent\/settings\.json manually/i,
  );
});
```

- [ ] **Step 2: Run extension tests to verify RED**

Run: `node --test tests/pi-superpowers/extension.test.mjs`
Expected: FAIL with missing module/export errors for `index.js`

- [ ] **Step 3: Implement the shared runtime-bundle helper and extension entry point**

Create `extensions/superpowers-settings/runtime-bundle.js` to own the versioned build directory, write `skills/`, `prompts/`, and `skill-index.json` into one staged bundle, and swap the stable `current` pointer only after the whole build succeeds.

Then update `package.json` so pi loads only the extension directly:

```json
{
  "pi": {
    "extensions": ["./extensions/superpowers-settings"]
  }
}
```

Then create `extensions/superpowers-settings/index.js` that:
- registers `resources_discover`
- resolves the active global settings path under `~/.pi/agent/settings.json`
- builds a package-root cache path under `~/.pi/agent/cache/pi-superpowers/<hash>/`
- calls config, skill materialization, and prompt materialization helpers
- on malformed/non-object settings during startup or `/reload`, logs a clear extension error, falls back to default managed settings in memory, and still returns usable generated `skillPaths`/`promptPaths`
- returns `{ skillPaths, promptPaths }`
- registers `/superpowers-settings`
- supports test injection of settings/cache paths through small exported helper factories so the extension can be exercised against temp directories without mutating the real agent dir
- lazy-loads `@mariozechner/pi-coding-agent` / `@mariozechner/pi-tui` only inside the interactive command path so plain `node --test` can exercise the rest of the module without pi-only module resolution
- does not add package dependencies for those imports because pi's extension loader provides them at runtime; document that assumption inline in code comments

The command handler should:
- reject when `ctx.hasUI` is false with an error that explicitly tells the user to edit `~/.pi/agent/settings.json` manually
- catch malformed/non-object settings-file load failures and show a clear error notification instead of overwriting the file
- build one `SettingItem` for `triggerMode`
- build one `SettingItem` per managed skill
- when `triggerMode` changes, recompute the entire managed skill snapshot from the preset before applying any later per-skill toggles
- immediately persist each change as a full managed snapshot rewrite
- surface config warnings in the UI before rendering the list and again after writes when invalid stored values were normalized
- call `ctx.ui.notify('Superpowers settings saved to ~/.pi/agent/settings.json. Run /reload to apply them in this session.', 'info')`

Use a `SettingsList` flow similar to:

```js
const items = [
  { id: 'triggerMode', label: 'triggerMode', currentValue: state.triggerMode, values: ['manual', 'auto'] },
  ...skills.map((skill) => ({
    id: `skill:${skill.name}`,
    label: skill.name,
    currentValue: state.skills[skill.name].autoTrigger ? 'enabled' : 'disabled',
    values: ['enabled', 'disabled'],
  })),
];
```

- [ ] **Step 4: Re-run extension tests to verify GREEN**

Run: `node --test tests/pi-superpowers/extension.test.mjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json extensions/superpowers-settings/runtime-bundle.js extensions/superpowers-settings/index.js tests/pi-superpowers/extension.test.mjs
git commit -m "Add pi extension for superpowers trigger settings"
```

---

## Chunk 4: Docs And End-to-End Verification

### Task 6: Update pi docs and run the full targeted test suite

**Files:**
- Modify: `docs/README.pi.md`
- Test: `tests/pi-superpowers/config.test.mjs`
- Test: `tests/pi-superpowers/skill-index.test.mjs`
- Test: `tests/pi-superpowers/materialize-skills.test.mjs`
- Test: `tests/pi-superpowers/materialize-prompts.test.mjs`
- Test: `tests/pi-superpowers/extension.test.mjs`

- [ ] **Step 1: Add README.pi documentation for defaults and `/superpowers-settings`**

Update `docs/README.pi.md` to explain:
- install now loads the package via the extension
- default `manual` mode disables auto-trigger for `using-superpowers`
- `/superpowers-settings` edits `~/.pi/agent/settings.json`
- `/reload` is required after changing settings

Suggested section:

```md
## Superpowers Trigger Settings

Pi installs default to manual workflow entry for `using-superpowers`.
Use `/superpowers-settings` to:
- switch between `manual` and `auto`
- enable or disable auto-trigger for individual Superpowers skills

Settings are written to `~/.pi/agent/settings.json`. Run `/reload` after changing them.
```

- [ ] **Step 2: Run the targeted full test suite**

Run:

```bash
node --test \
  tests/pi-superpowers/config.test.mjs \
  tests/pi-superpowers/skill-index.test.mjs \
  tests/pi-superpowers/materialize-skills.test.mjs \
  tests/pi-superpowers/materialize-prompts.test.mjs \
  tests/pi-superpowers/extension.test.mjs
```

Expected: PASS for all 5 test files

- [ ] **Step 3: Run a real pi smoke check**

Use an isolated agent dir so this checkout is the active `pi-superpowers` package instance during verification.

Create temp settings:

```bash
TMP_AGENT_DIR=$(mktemp -d)
cat > "$TMP_AGENT_DIR/settings.json" <<'JSON'
{
  "packages": ["/Users/lucas/Developer/pi-superpowers"],
  "enableSkillCommands": true,
  "superpowers": {
    "triggerMode": "manual",
    "skills": {
      "using-superpowers": { "autoTrigger": false }
    }
  }
}
JSON
```

Launch pi against this repo with that agent dir active:

```bash
PI_CODING_AGENT_DIR="$TMP_AGENT_DIR" pi /Users/lucas/Developer/pi-superpowers
```

In that isolated pi session, run and verify:

1. `/reload`
   - Expected: no extension load errors
2. Ask the agent which skills are available for automatic use in the current session
   - Expected: `using-superpowers` is not presented as auto-available in manual mode
3. `/skill:using-superpowers`
   - Expected: the skill expands/loads even though auto-trigger is disabled
4. `/superpowers review this setup`
   - Expected: the prompt instructs path-based loading of the runtime-managed `using-superpowers` assets
5. Edit `settings.json` to set `"enableSkillCommands": false`, then `/reload`
   - Expected: `/skill:using-superpowers` is no longer available, but `/superpowers`, `/brainstorm`, `/write-plan`, and `/execute-plan` still expand and reference runtime-managed skill paths
6. `/superpowers-settings`
   - Toggle `using-superpowers` to enabled, then `/reload`
   - Expected: `~/.pi/agent/settings.json` equivalent in the temp agent dir is rewritten immediately and the enabled state persists after reload

Record any friction before finalizing the branch.

- [ ] **Step 4: Smoke-check package manifest shape**

Run: `node -e "const pkg=require('./package.json'); console.log(pkg.pi)"`
Expected: printed `extensions` array only, no direct pi `skills`/`prompts` exposure

- [ ] **Step 5: Commit**

```bash
git add docs/README.pi.md
git commit -m "Document superpowers trigger settings for pi"
```

---

## Final Verification

- [ ] Run: `node --test tests/pi-superpowers/*.test.mjs`
- [ ] Run: `node -e "const pkg=require('./package.json'); console.log(JSON.stringify(pkg.pi, null, 2))"`
- [ ] Confirm `docs/README.pi.md` documents `/superpowers-settings`
- [ ] Confirm generated runtime prompt logic keeps `/superpowers`, `/brainstorm`, `/write-plan`, and `/execute-plan`
- [ ] Confirm `using-superpowers` defaults to auto-disabled in the resolved settings path
- [ ] Confirm real pi behavior hides `using-superpowers` from the auto-visible skill set in manual mode while manual entry points still work
