import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir, readFile, stat, symlink, writeFile } from 'node:fs/promises';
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

  const skillFile = result.skillMap['superpowers-using-superpowers'].skillFile;
  const body = await readFile(skillFile, 'utf8');

  assert.match(body, /disable-model-invocation: true/);
  assert.ok(result.skillPaths.some((entry) => entry.includes('superpowers-using-superpowers')));
  assert.equal(result.skillMap['superpowers-using-superpowers'].autoTrigger, false);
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
  assert.equal(index["superpowers-brainstorming"].autoTrigger, true);
  assert.ok(index["superpowers-brainstorming"].skillFile.endsWith(`${path.sep}SKILL.md`));
  assert.match(index["superpowers-brainstorming"].description, /creative work/i);
});

test('mirrors nested support files needed by relative skill references', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    triggerMode: 'manual',
    skills: {},
  });

  const supportFile = path.join(result.skillMap['superpowers-using-superpowers'].skillDir, 'references', 'pi-tools.md');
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

  const scriptInfo = await stat(path.join(result.skillMap["superpowers-brainstorming"].skillDir, 'scripts', 'start-server.sh'));
  assert.ok((scriptInfo.mode & 0o111) !== 0);
});

test('uses the caller-provided build directory when supplied', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const buildDir = path.join(cacheDir, 'staged-build');
  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    buildDir,
    triggerMode: 'manual',
    skills: {},
  });

  assert.ok(result.skillPaths.every((skillPath) => skillPath.startsWith(path.join(buildDir, 'skills'))));
  assert.ok(result.skillIndexPath.startsWith(buildDir));
});

test('rebuild only replaces the skill outputs it owns inside a caller-provided build directory', async () => {
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));
  const buildDir = path.join(cacheDir, 'staged-build');
  const siblingFile = path.join(buildDir, 'prompts', 'keep.txt');
  const staleOwnedFile = path.join(buildDir, 'skills', 'stale-skill', 'old.txt');

  await mkdir(path.dirname(siblingFile), { recursive: true });
  await mkdir(path.dirname(staleOwnedFile), { recursive: true });
  await writeFile(siblingFile, 'keep me', 'utf8');
  await writeFile(staleOwnedFile, 'remove me', 'utf8');
  await writeFile(path.join(buildDir, 'skill-index.json'), '{"stale":true}\n', 'utf8');

  const result = await materializeManagedSkills({
    packageRoot: new URL('../../', import.meta.url),
    cacheDir,
    buildDir,
    triggerMode: 'manual',
    skills: {},
  });

  assert.equal(await readFile(siblingFile, 'utf8'), 'keep me');
  await assert.rejects(access(staleOwnedFile));
  assert.ok(result.skillIndexPath.startsWith(buildDir));
  assert.doesNotMatch(await readFile(result.skillIndexPath, 'utf8'), /"stale":true/);
});

test('relative symlink targets remain readable after mirroring', async () => {
  const packageRoot = await mkdtemp(path.join(tmpdir(), 'sp-skill-pkg-'));
  const skillDir = path.join(packageRoot, 'skills', 'linked-skill');
  const sharedDir = path.join(packageRoot, 'shared');
  const cacheDir = await mkdtemp(path.join(tmpdir(), 'sp-skills-'));

  await mkdir(skillDir, { recursive: true });
  await mkdir(sharedDir, { recursive: true });
  await writeFile(path.join(skillDir, 'SKILL.md'), '---\ndescription: Linked skill\n---\n', 'utf8');
  await writeFile(path.join(sharedDir, 'target.txt'), 'linked content\n', 'utf8');
  await symlink(path.join('..', '..', 'shared', 'target.txt'), path.join(skillDir, 'copied-target.txt'));

  const result = await materializeManagedSkills({
    packageRoot,
    cacheDir,
    buildDir: path.join(cacheDir, 'staged-build'),
    triggerMode: 'auto',
    skills: {},
  });

  const mirroredTarget = path.join(result.skillMap['linked-skill'].skillDir, 'copied-target.txt');
  assert.equal(await readFile(mirroredTarget, 'utf8'), 'linked content\n');
});
