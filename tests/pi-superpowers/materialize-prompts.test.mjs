import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { materializeManagedPrompts } from '../../extensions/superpowers-settings/materialize-prompts.js';

function runtimeSkillMap(overrides = {}) {
  return {
    'superpowers-using-superpowers': { skillFile: '/runtime/superpowers-using-superpowers/SKILL.md' },
    'superpowers-brainstorming': { skillFile: '/runtime/superpowers-brainstorming/SKILL.md' },
    'superpowers-writing-plans': { skillFile: '/runtime/superpowers-writing-plans/SKILL.md' },
    'superpowers-subagent-driven-development': { skillFile: '/runtime/superpowers-subagent-driven-development/SKILL.md' },
    'superpowers-executing-plans': { skillFile: '/runtime/superpowers-executing-plans/SKILL.md' },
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
  assert.match(body, /Use the `read` tool to load `\/runtime\/superpowers-using-superpowers\/SKILL\.md`\./);
  assert.match(body, /Use the `read` tool to load `\/runtime\/superpowers-brainstorming\/SKILL\.md`\./);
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
  assert.match(superpowersBody, /Use the `read` tool to load `\/runtime\/superpowers-using-superpowers\/SKILL\.md`\./);

  assert.match(writePlanBody, /description: Use Superpowers to turn an approved spec or requirements into an implementation plan/);
  assert.match(writePlanBody, /Use the `read` tool to load `\/runtime\/superpowers-using-superpowers\/SKILL\.md`\./);
  assert.match(writePlanBody, /Use the `read` tool to load `\/runtime\/superpowers-writing-plans\/SKILL\.md`\./);
  assert.match(writePlanBody, /Follow both for this work:/);

  assert.match(executePlanBody, /description: Execute a written Superpowers plan in pi/);
  assert.match(executePlanBody, /Use the `read` tool to load `\/runtime\/superpowers-using-superpowers\/SKILL\.md`\./);
  assert.match(executePlanBody, /Use the `read` tool to load `\/runtime\/superpowers-subagent-driven-development\/SKILL\.md`/);
  assert.match(executePlanBody, /Use the `read` tool to load `\/runtime\/superpowers-executing-plans\/SKILL\.md`/);
  assert.match(executePlanBody, /Plan or task:/);
  assert.match(executePlanBody, /\$@/);
});

test('/superpowers prompt tells the model to read the skill index and only load enabled skills', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap(),
    skillIndexPath: '/runtime/skill-index.json',
  });

  const body = await readFile(prompts.promptMap.superpowers, 'utf8');

  assert.match(body, /Use the `read` tool to load `\/runtime\/skill-index\.json`/);
  assert.match(body, /Only load and follow skills where `autoTrigger` is `true`/i);
  assert.match(body, /Skip disabled skills unless the user explicitly requests one by name/i);
  assert.match(body, /\$@/);
});

test('manual prompts wrap embedded runtime paths in code formatting', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: runtimeSkillMap({
      'superpowers-using-superpowers': { skillFile: '/runtime/Superpowers Skills/using-superpowers (manual)/SKILL.md' },
      'superpowers-brainstorming': { skillFile: '/runtime/Superpowers Skills/brainstorming v2/SKILL.md' },
      'superpowers-writing-plans': { skillFile: '/runtime/Superpowers Skills/write-plan.alpha/SKILL.md' },
      'superpowers-subagent-driven-development': { skillFile: '/runtime/Superpowers Skills/subagent-driven-development.beta/SKILL.md' },
      'superpowers-executing-plans': { skillFile: '/runtime/Superpowers Skills/executing-plans final/SKILL.md' },
    }),
    skillIndexPath: '/runtime/Superpowers Skills/skill-index v2.json',
  });

  const superpowersBody = await readFile(prompts.promptMap.superpowers, 'utf8');
  const brainstormBody = await readFile(prompts.promptMap.brainstorm, 'utf8');
  const writePlanBody = await readFile(prompts.promptMap['write-plan'], 'utf8');
  const executePlanBody = await readFile(prompts.promptMap['execute-plan'], 'utf8');

  assert.match(superpowersBody, /load `\/runtime\/Superpowers Skills\/using-superpowers \(manual\)\/SKILL\.md`\./);
  assert.match(superpowersBody, /load `\/runtime\/Superpowers Skills\/skill-index v2\.json`/);
  assert.match(brainstormBody, /load `\/runtime\/Superpowers Skills\/brainstorming v2\/SKILL\.md`\./);
  assert.match(writePlanBody, /load `\/runtime\/Superpowers Skills\/write-plan\.alpha\/SKILL\.md`\./);
  assert.match(executePlanBody, /load `\/runtime\/Superpowers Skills\/subagent-driven-development\.beta\/SKILL\.md`\./);
  assert.match(executePlanBody, /load `\/runtime\/Superpowers Skills\/executing-plans final\/SKILL\.md`\./);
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

  assert.match(writePlanBody, /\/runtime\/superpowers-using-superpowers\/SKILL\.md/);
  assert.match(writePlanBody, /\/runtime\/superpowers-writing-plans\/SKILL\.md/);
  assert.match(executePlanBody, /\/runtime\/superpowers-subagent-driven-development\/SKILL\.md/);
  assert.match(executePlanBody, /\/runtime\/superpowers-executing-plans\/SKILL\.md/);
  assert.match(executePlanBody, /prefer `superpowers-subagent-driven-development` when subagents are available/i);
  assert.match(executePlanBody, /fall back to `superpowers-executing-plans`/i);
});

test('generated manual prompts still point at loadable runtime files when a target skill is auto-disabled', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-prompts-'));
  const { materializeManagedSkills } = await import('../../extensions/superpowers-settings/materialize-skills.js');
  const skills = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: { 'superpowers-using-superpowers': { autoTrigger: false } },
  });
  const prompts = await materializeManagedPrompts({
    cacheDir,
    skillMap: skills.skillMap,
    skillIndexPath: skills.skillIndexPath,
  });

  const superpowersBody = await readFile(prompts.promptMap.superpowers, 'utf8');
  assert.ok(superpowersBody.includes(skills.skillMap['superpowers-using-superpowers'].skillFile));
  assert.match(await readFile(skills.skillMap['superpowers-using-superpowers'].skillFile, 'utf8'), /disable-model-invocation: true/);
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
      skillMap: runtimeSkillMap({ 'superpowers-brainstorming': {} }),
      skillIndexPath: '/runtime/skill-index.json',
    }),
    /Missing runtime skill path for superpowers-brainstorming/,
  );
});
