import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  listManagedSuperpowersSkills,
  resolveManagedSkills,
} from '../../extensions/superpowers-settings/skill-index.js';

async function writeFixtureFile(root, relativePath, content = '') {
  const filePath = path.join(root, relativePath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content, 'utf8');
}

async function createPackageFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-skill-index-'));

  await writeFixtureFile(root, 'skills/superpowers-using-superpowers/SKILL.md', '---\nname: superpowers-using-superpowers\n---\n');
  await writeFixtureFile(root, 'skills/superpowers-brainstorming/SKILL.md', '---\nname: superpowers-brainstorming\n---\n');
  await writeFixtureFile(root, 'skills/superpowers-brainstorming/visual-companion.md', '# support file\n');
  await writeFixtureFile(root, 'skills/superpowers-writing-plans/SKILL.md', '---\nname: superpowers-writing-plans\n---\n');
  await writeFixtureFile(root, 'skills/superpowers-writing-plans/plan-document-reviewer-prompt.md', '# support file\n');
  await writeFixtureFile(root, 'skills/not-a-skill/README.md', '# missing top-level skill file\n');
  await mkdir(path.join(root, 'skills', 'skill-md-directory', 'SKILL.md'), { recursive: true });
  await writeFixtureFile(root, 'skills/nested/child/SKILL.md', '---\nname: child\n---\n');

  return {
    root,
    packageRoot: pathToFileURL(`${root}/`),
  };
}

test('discovers only direct child skill directories with a top-level SKILL.md', async () => {
  const { root, packageRoot } = await createPackageFixture();

  const managedSkills = await listManagedSuperpowersSkills(packageRoot);
  const names = managedSkills.map((skill) => skill.name).sort();

  assert.deepEqual(names, ['superpowers-brainstorming', 'superpowers-using-superpowers', 'superpowers-writing-plans']);
  assert.deepEqual(
    managedSkills.map((skill) => skill.dir.href).sort(),
    [
      pathToFileURL(`${path.join(root, 'skills', 'superpowers-brainstorming')}/`).href,
      pathToFileURL(`${path.join(root, 'skills', 'superpowers-using-superpowers')}/`).href,
      pathToFileURL(`${path.join(root, 'skills', 'superpowers-writing-plans')}/`).href,
    ],
  );
  assert.ok(
    managedSkills.every(
      (skill) => skill.skillFile.href === pathToFileURL(path.join(root, 'skills', skill.name, 'SKILL.md')).href,
    ),
  );
});

test('does not treat nested helper markdown as separate managed skills', async () => {
  const { packageRoot } = await createPackageFixture();

  const managedSkills = await listManagedSuperpowersSkills(packageRoot);
  const names = managedSkills.map((skill) => skill.name);

  assert.ok(!names.includes('visual-companion'));
  assert.ok(!names.includes('plan-document-reviewer-prompt'));
  assert.ok(!names.includes('child'));
  assert.ok(!names.includes('not-a-skill'));
  assert.ok(!names.includes('skill-md-directory'));
});

test('accepts a non-trailing-slash file URL package root', async () => {
  const { root } = await createPackageFixture();

  const managedSkills = await listManagedSuperpowersSkills(pathToFileURL(root));
  const names = managedSkills.map((skill) => skill.name).sort();

  assert.deepEqual(names, ['superpowers-brainstorming', 'superpowers-using-superpowers', 'superpowers-writing-plans']);
});

test('manual mode disables using-superpowers by default and keeps others enabled', async () => {
  const { packageRoot } = await createPackageFixture();

  const resolved = await resolveManagedSkills({
    packageRoot,
    triggerMode: 'manual',
    skills: {},
  });

  assert.equal(resolved.find((skill) => skill.name === 'superpowers-using-superpowers').autoTrigger, false);
  assert.equal(resolved.find((skill) => skill.name === 'superpowers-brainstorming').autoTrigger, true);
  assert.equal(resolved.find((skill) => skill.name === 'superpowers-writing-plans').autoTrigger, true);
});

test('explicit skill overrides win over trigger mode presets', async () => {
  const { packageRoot } = await createPackageFixture();

  const resolved = await resolveManagedSkills({
    packageRoot,
    triggerMode: 'manual',
    skills: {
      'superpowers-using-superpowers': { autoTrigger: true },
      'superpowers-brainstorming': { autoTrigger: false },
    },
  });

  assert.equal(resolved.find((skill) => skill.name === 'superpowers-using-superpowers').autoTrigger, true);
  assert.equal(resolved.find((skill) => skill.name === 'superpowers-brainstorming').autoTrigger, false);
  assert.equal(resolved.find((skill) => skill.name === 'superpowers-writing-plans').autoTrigger, true);
});
