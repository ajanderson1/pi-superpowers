import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { materializeManagedPrompts } from '../../extensions/superpowers-settings/materialize-prompts.js';

function runtimeSkillMap(overrides = {}) {
  return {
    'using-superpowers': { skillFile: '/runtime/using-superpowers/SKILL.md' },
    brainstorming: { skillFile: '/runtime/brainstorming/SKILL.md' },
    'writing-plans': { skillFile: '/runtime/writing-plans/SKILL.md' },
    'subagent-driven-development': { skillFile: '/runtime/subagent-driven-development/SKILL.md' },
    'executing-plans': { skillFile: '/runtime/executing-plans/SKILL.md' },
    ...overrides,
  };
}

test('/brainstorm prompt loads runtime using-superpowers and brainstorming skill paths', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap(),
    skillIndexPath: '/runtime/skill-index.json',
  });

  const body = await readFile(prompts.promptMap.brainstorm, 'utf8');
  assert.match(body, /description: Start the Superpowers brainstorming workflow for a feature, bug fix, or behavior change/);
  assert.match(body, /Use the `read` tool to load `\/runtime\/using-superpowers\/SKILL\.md`\./);
  assert.match(body, /Use the `read` tool to load `\/runtime\/brainstorming\/SKILL\.md`\./);
  assert.match(body, /Follow both for this task:/);
  assert.match(body, /\$@/);
});

test('manual prompts preserve descriptions and embed concrete runtime skill paths', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap(),
    skillIndexPath: '/runtime/skill-index.json',
  });

  const superpowersBody = await readFile(prompts.promptMap.superpowers, 'utf8');
  const writePlanBody = await readFile(prompts.promptMap['write-plan'], 'utf8');
  const executePlanBody = await readFile(prompts.promptMap['execute-plan'], 'utf8');

  assert.match(superpowersBody, /description: Apply the relevant Superpowers workflow skills to the current task/);
  assert.match(superpowersBody, /Use the `read` tool to load `\/runtime\/using-superpowers\/SKILL\.md` first\./);

  assert.match(writePlanBody, /description: Use Superpowers to turn an approved spec or requirements into an implementation plan/);
  assert.match(writePlanBody, /Use the `read` tool to load `\/runtime\/using-superpowers\/SKILL\.md`\./);
  assert.match(writePlanBody, /Use the `read` tool to load `\/runtime\/writing-plans\/SKILL\.md`\./);
  assert.match(writePlanBody, /Follow both for this work:/);

  assert.match(executePlanBody, /description: Execute a written Superpowers plan in pi/);
  assert.match(executePlanBody, /Use the `read` tool to load `\/runtime\/using-superpowers\/SKILL\.md` first\./);
  assert.match(executePlanBody, /Use the `read` tool to load `\/runtime\/subagent-driven-development\/SKILL\.md` when subagents are available\./);
  assert.match(executePlanBody, /Use the `read` tool to load `\/runtime\/executing-plans\/SKILL\.md` when subagents are unavailable\./);
  assert.match(executePlanBody, /Plan or task:/);
  assert.match(executePlanBody, /\$@/);
});

test('/superpowers prompt tells the model to read the runtime skill index and load and follow paths from it for hidden skills', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap(),
    skillIndexPath: '/runtime/skill-index.json',
  });

  const body = await readFile(prompts.promptMap.superpowers, 'utf8');

  assert.match(body, /Use the `read` tool to load `\/runtime\/skill-index\.json`/);
  assert.match(body, /When another Superpowers skill applies, use the runtime path from that index to load and follow that skill with the `read` tool/i);
  assert.match(body, /even if that skill is hidden from `<available_skills>`/i);
  assert.match(body, /\$@/);
});

test('manual prompts wrap embedded runtime paths in code formatting', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap({
      'using-superpowers': { skillFile: '/runtime/Superpowers Skills/using-superpowers (manual)/SKILL.md' },
      brainstorming: { skillFile: '/runtime/Superpowers Skills/brainstorming v2/SKILL.md' },
      'writing-plans': { skillFile: '/runtime/Superpowers Skills/write-plan.alpha/SKILL.md' },
      'subagent-driven-development': { skillFile: '/runtime/Superpowers Skills/subagent-driven-development.beta/SKILL.md' },
      'executing-plans': { skillFile: '/runtime/Superpowers Skills/executing-plans final/SKILL.md' },
    }),
    skillIndexPath: '/runtime/Superpowers Skills/skill-index v2.json',
  });

  const superpowersBody = await readFile(prompts.promptMap.superpowers, 'utf8');
  const brainstormBody = await readFile(prompts.promptMap.brainstorm, 'utf8');
  const writePlanBody = await readFile(prompts.promptMap['write-plan'], 'utf8');
  const executePlanBody = await readFile(prompts.promptMap['execute-plan'], 'utf8');

  assert.match(superpowersBody, /load `\/runtime\/Superpowers Skills\/using-superpowers \(manual\)\/SKILL\.md` first\./);
  assert.match(superpowersBody, /load `\/runtime\/Superpowers Skills\/skill-index v2\.json`/);
  assert.match(brainstormBody, /load `\/runtime\/Superpowers Skills\/brainstorming v2\/SKILL\.md`\./);
  assert.match(writePlanBody, /load `\/runtime\/Superpowers Skills\/write-plan\.alpha\/SKILL\.md`\./);
  assert.match(executePlanBody, /load `\/runtime\/Superpowers Skills\/subagent-driven-development\.beta\/SKILL\.md` when subagents are available\./);
  assert.match(executePlanBody, /load `\/runtime\/Superpowers Skills\/executing-plans final\/SKILL\.md` when subagents are unavailable\./);
});

test('/write-plan and /execute-plan embed concrete runtime paths and preserve conditional guidance', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap(),
    skillIndexPath: '/runtime/skill-index.json',
  });

  const writePlanBody = await readFile(prompts.promptMap['write-plan'], 'utf8');
  const executePlanBody = await readFile(prompts.promptMap['execute-plan'], 'utf8');

  assert.match(writePlanBody, /\/runtime\/using-superpowers\/SKILL\.md/);
  assert.match(writePlanBody, /\/runtime\/writing-plans\/SKILL\.md/);
  assert.match(executePlanBody, /\/runtime\/subagent-driven-development\/SKILL\.md/);
  assert.match(executePlanBody, /\/runtime\/executing-plans\/SKILL\.md/);
  assert.match(executePlanBody, /prefer `subagent-driven-development` when subagents are available/i);
  assert.match(executePlanBody, /fall back to `executing-plans`/i);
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

test('uses the caller-provided build directory and only replaces prompt outputs it owns', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const buildDir = path.join(cacheDir, 'staged-build');
  const siblingFile = path.join(buildDir, 'skills', 'keep.txt');
  const staleOwnedFile = path.join(buildDir, 'prompts', 'stale.md');

  await mkdir(path.dirname(siblingFile), { recursive: true });
  await mkdir(path.dirname(staleOwnedFile), { recursive: true });
  await writeFile(siblingFile, 'keep me', 'utf8');
  await writeFile(staleOwnedFile, 'remove me', 'utf8');

  const prompts = await materializeManagedPrompts({
    cacheDir,
    buildDir,
    skillMap: runtimeSkillMap(),
    skillIndexPath: '/runtime/skill-index.json',
  });

  assert.ok(prompts.promptPaths.every((promptPath) => promptPath.startsWith(path.join(buildDir, 'prompts'))));
  assert.equal(await readFile(siblingFile, 'utf8'), 'keep me');
  await assert.rejects(access(staleOwnedFile));
});

test('rejects a missing skill index path before writing a broken /superpowers prompt', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));

  await assert.rejects(
    materializeManagedPrompts({
      cacheDir,
      skillMap: runtimeSkillMap(),
      skillIndexPath: '',
    }),
    /Missing runtime skill index path/,
  );
});

test('rejects a missing runtime skill file entry before writing prompts', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));

  await assert.rejects(
    materializeManagedPrompts({
      cacheDir,
      skillMap: runtimeSkillMap({ brainstorming: {} }),
      skillIndexPath: '/runtime/skill-index.json',
    }),
    /Missing runtime skill path for brainstorming/,
  );
});
