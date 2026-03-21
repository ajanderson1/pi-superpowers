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

test('missing superpowers config defaults to manual mode and disables using-superpowers', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');

  const result = await loadSuperpowersSettings(settingsPath, ['using-superpowers', 'brainstorming']);

  assert.equal(result.error, undefined);
  assert.equal(result.settings.triggerMode, DEFAULT_TRIGGER_MODE);
  assert.equal(result.settings.skills['using-superpowers'].autoTrigger, false);
  assert.equal(result.settings.skills.brainstorming.autoTrigger, true);
  assert.deepEqual(result.warnings, []);
});

test('invalid top-level JSON object is reported without overwrite', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');
  await writeFile(settingsPath, '[]');

  const result = await loadSuperpowersSettings(settingsPath, ['using-superpowers']);

  assert.equal(result.error?.code, 'INVALID_TOP_LEVEL');
  assert.equal((await readFile(settingsPath, 'utf8')).trim(), '[]');
});

test('malformed JSON is reported without overwrite', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');
  await writeFile(settingsPath, '{broken');

  const result = await loadSuperpowersSettings(settingsPath, ['using-superpowers']);

  assert.equal(result.error?.code, 'INVALID_JSON');
  assert.equal((await readFile(settingsPath, 'utf8')).trim(), '{broken');
});

test('invalid superpowers values emit warnings and fall back to defaults', () => {
  const normalized = normalizeSuperpowersSettings(
    {
      superpowers: {
        triggerMode: 'weird',
        skills: {
          'using-superpowers': { autoTrigger: 'nope' },
          brainstorming: { autoTrigger: false },
        },
      },
    },
    ['using-superpowers', 'brainstorming'],
  );

  assert.equal(normalized.settings.triggerMode, 'manual');
  assert.equal(normalized.settings.skills['using-superpowers'].autoTrigger, false);
  assert.equal(normalized.settings.skills.brainstorming.autoTrigger, false);
  assert.ok(normalized.warnings.some((warning) => warning.code === 'INVALID_TRIGGER_MODE'));
  assert.ok(
    normalized.warnings.some(
      (warning) => warning.code === 'INVALID_AUTO_TRIGGER' && warning.skill === 'using-superpowers',
    ),
  );
});

test('triggerMode auto enables using-superpowers by default', () => {
  const normalized = normalizeSuperpowersSettings(
    {
      superpowers: { triggerMode: 'auto', skills: {} },
    },
    ['using-superpowers', 'brainstorming'],
  );

  assert.equal(normalized.settings.skills['using-superpowers'].autoTrigger, true);
  assert.equal(normalized.settings.skills.brainstorming.autoTrigger, true);
});

test('explicit per-skill override wins over triggerMode preset', () => {
  const normalized = normalizeSuperpowersSettings(
    {
      superpowers: {
        triggerMode: 'auto',
        skills: { 'using-superpowers': { autoTrigger: false } },
      },
    },
    ['using-superpowers'],
  );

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
  assert.equal(saved.superpowers.triggerMode, 'manual');
  assert.equal(saved.superpowers.skills['using-superpowers'].autoTrigger, false);
});

test('saving preserves unrelated settings and unmanaged skill entries', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');
  await writeFile(
    settingsPath,
    JSON.stringify(
      {
        theme: 'light',
        superpowers: {
          triggerMode: 'manual',
          skills: {
            legacy: { autoTrigger: true },
            brainstorming: { autoTrigger: true },
          },
        },
      },
      null,
      2,
    ),
  );

  await saveSuperpowersSettings(settingsPath, {
    triggerMode: 'auto',
    managedSkills: {
      'using-superpowers': { autoTrigger: true },
      brainstorming: { autoTrigger: false },
    },
  });

  const saved = JSON.parse(await readFile(settingsPath, 'utf8'));
  assert.equal(saved.theme, 'light');
  assert.equal(saved.superpowers.triggerMode, 'auto');
  assert.equal(saved.superpowers.skills.legacy.autoTrigger, true);
  assert.equal(saved.superpowers.skills['using-superpowers'].autoTrigger, true);
  assert.equal(saved.superpowers.skills.brainstorming.autoTrigger, false);
});

test('saving only persists boolean autoTrigger values and does not truthiness-coerce strings', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'sp-config-'));
  const settingsPath = path.join(root, 'settings.json');

  await saveSuperpowersSettings(settingsPath, {
    triggerMode: 'manual',
    managedSkills: {
      'using-superpowers': { autoTrigger: 'false' },
      brainstorming: { autoTrigger: true },
    },
  });

  const saved = JSON.parse(await readFile(settingsPath, 'utf8'));
  assert.equal(typeof saved.superpowers.skills['using-superpowers'].autoTrigger, 'boolean');
  assert.equal(saved.superpowers.skills['using-superpowers'].autoTrigger, false);
  assert.equal(saved.superpowers.skills.brainstorming.autoTrigger, true);
});
