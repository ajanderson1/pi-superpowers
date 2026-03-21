import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import registerExtension from '../../extensions/superpowers-settings/index.js';
import { buildRuntimeBundle } from '../../extensions/superpowers-settings/runtime-bundle.js';

const PACKAGE_ROOT = new URL('../../', import.meta.url);

function createPiDouble() {
  const commands = new Map();
  const resourceHandlers = [];

  return {
    commands,
    resourceHandlers,
    on(event, handler) {
      if (event === 'resources_discover') {
        resourceHandlers.push(handler);
      }
    },
    registerCommand(name, config) {
      commands.set(name, config);
    },
  };
}

function toSkillCommandNames(skillPaths) {
  return skillPaths.map((entry) => `/skill:${path.basename(entry)}`);
}

async function createHermeticPaths() {
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'sp-ext-'));
  return {
    tempRoot,
    settingsPath: path.join(tempRoot, 'settings.json'),
    cacheRoot: path.join(tempRoot, 'cache'),
  };
}

function createSettingsListStub(itemsSeen, onChangeRef, settingsListRef = { current: null }) {
  return (items, _height, _theme, onChange) => {
    itemsSeen.push(...items);
    onChangeRef.current = onChange;

    const settingsList = {
      items,
      updateCalls: [],
      updateValue(id, newValue) {
        this.updateCalls.push({ id, newValue });
        const item = items.find((entry) => entry.id === id);
        if (item) {
          item.currentValue = newValue;
        }
      },
      handleInput() {},
    };

    settingsListRef.current = settingsList;
    return settingsList;
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks() {
  await new Promise((resolve) => setImmediate(resolve));
}

function getItem(items, id) {
  return items.find((item) => item.id === id);
}

test('registers /superpowers-settings and returns runtime skill and prompt paths', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  registerExtension(pi, { settingsPath, cacheRoot });

  assert.ok(pi.commands.has('superpowers-settings'));
  assert.equal(pi.resourceHandlers.length, 1);

  const [handler] = pi.resourceHandlers;
  const result = await handler({ cwd: process.cwd(), reason: 'startup' }, {});
  const skillCommands = toSkillCommandNames(result.skillPaths);

  assert.ok(result.skillPaths.length > 0);
  assert.ok(result.promptPaths.length > 0);
  assert.ok(skillCommands.includes('/skill:superpowers-using-superpowers'));
  assert.ok(result.promptPaths.every((entry) => path.isAbsolute(entry)));
  assert.ok(result.skillPaths.every((entry) => path.isAbsolute(entry)));
});

test('buildRuntimeBundle replaces the current symlink without deleting it first', async () => {
  const { cacheRoot } = await createHermeticPaths();

  await buildRuntimeBundle({
    packageRoot: PACKAGE_ROOT,
    cacheRoot,
    triggerMode: 'manual',
    skills: {},
  });

  const operations = [];
  const fsOps = {
    lstat: async (entryPath) => {
      operations.push({ type: 'lstat', path: entryPath });
      return lstat(entryPath);
    },
    rename: async (fromPath, toPath) => {
      operations.push({ type: 'rename', fromPath, toPath });
      return rename(fromPath, toPath);
    },
    rm: async (entryPath, options) => {
      operations.push({ type: 'rm', path: entryPath });
      return rm(entryPath, options);
    },
    symlink: async (targetPath, entryPath, type) => {
      operations.push({ type: 'symlink', targetPath, path: entryPath, linkType: type });
      return symlink(targetPath, entryPath, type);
    },
  };

  await buildRuntimeBundle({
    packageRoot: PACKAGE_ROOT,
    cacheRoot,
    triggerMode: 'auto',
    skills: {},
    fsOps,
  });

  const currentRoot = path.join(cacheRoot, 'current');
  const currentRootOperations = operations.filter(
    (operation) => operation.path === currentRoot || operation.toPath === currentRoot,
  );

  assert.ok(currentRootOperations.some((operation) => operation.type === 'rename'));
  assert.ok(currentRootOperations.every((operation) => operation.type !== 'rm'));
  assert.ok((await lstat(currentRoot)).isSymbolicLink());
});

test('buildRuntimeBundle uses a junction for the current pointer on Windows', async () => {
  const { cacheRoot } = await createHermeticPaths();
  const symlinkCalls = [];

  await buildRuntimeBundle({
    packageRoot: PACKAGE_ROOT,
    cacheRoot,
    triggerMode: 'manual',
    skills: {},
    platform: 'win32',
    fsOps: {
      symlink: async (targetPath, entryPath, type) => {
        symlinkCalls.push({ targetPath, entryPath, type });
        return symlink(targetPath, entryPath, type);
      },
    },
  });

  const currentPointerCall = symlinkCalls.find((call) => path.basename(call.entryPath).startsWith('current.next-'));

  assert.equal(currentPointerCall?.type, 'junction');
  assert.ok(path.isAbsolute(currentPointerCall?.targetPath ?? ''));
  assert.equal(path.dirname(currentPointerCall?.targetPath ?? ''), cacheRoot);
});

test('buildRuntimeBundle removes the existing current junction before a Windows reload swap', async () => {
  const { cacheRoot } = await createHermeticPaths();
  const operations = [];

  await buildRuntimeBundle({
    packageRoot: PACKAGE_ROOT,
    cacheRoot,
    triggerMode: 'manual',
    skills: {},
    platform: 'win32',
  });

  await buildRuntimeBundle({
    packageRoot: PACKAGE_ROOT,
    cacheRoot,
    triggerMode: 'auto',
    skills: {},
    platform: 'win32',
    fsOps: {
      lstat: async (entryPath) => {
        operations.push({ type: 'lstat', path: entryPath });
        return lstat(entryPath);
      },
      readdir: async (entryPath, options) => readdir(entryPath, options),
      readlink: async (entryPath, options) => readlink(entryPath, options),
      rename: async (fromPath, toPath) => {
        operations.push({ type: 'rename', fromPath, toPath });
        try {
          await lstat(toPath);
          const error = new Error('destination already exists');
          error.code = 'EEXIST';
          throw error;
        } catch (error) {
          if (error.code !== 'ENOENT') {
            throw error;
          }
        }

        return rename(fromPath, toPath);
      },
      rm: async (entryPath, options) => {
        operations.push({ type: 'rm', path: entryPath });
        return rm(entryPath, options);
      },
      symlink: async (targetPath, entryPath, type) => {
        operations.push({ type: 'symlink', targetPath, path: entryPath, linkType: type });
        return symlink(targetPath, entryPath, type);
      },
    },
  });

  const currentRoot = path.join(cacheRoot, 'current');
  const currentRootOperations = operations.filter(
    (operation) => operation.path === currentRoot || operation.toPath === currentRoot,
  );

  assert.ok(currentRootOperations.some((operation) => operation.type === 'rm'));
  assert.ok(currentRootOperations.some((operation) => operation.type === 'rename'));
  assert.ok((await lstat(currentRoot)).isSymbolicLink());
});

test('buildRuntimeBundle prunes stale builds and orphaned current.next pointers after a swap', async () => {
  const { cacheRoot } = await createHermeticPaths();
  const staleBuildA = path.join(cacheRoot, 'build-stale-a');
  const staleBuildB = path.join(cacheRoot, 'build-stale-b');
  const freshBuild = path.join(cacheRoot, 'build-fresh-other');
  const orphanPointer = path.join(cacheRoot, 'current.next-stale');
  const unrelatedDir = path.join(cacheRoot, 'notes');
  const staleTime = new Date(Date.now() - 120_000);

  await mkdir(cacheRoot, { recursive: true });
  await mkdir(staleBuildA, { recursive: true });
  await mkdir(staleBuildB, { recursive: true });
  await mkdir(freshBuild, { recursive: true });
  await mkdir(orphanPointer, { recursive: true });
  await mkdir(unrelatedDir, { recursive: true });
  await utimes(staleBuildA, staleTime, staleTime);
  await utimes(staleBuildB, staleTime, staleTime);
  await utimes(orphanPointer, staleTime, staleTime);

  const bundle = await buildRuntimeBundle({
    packageRoot: PACKAGE_ROOT,
    cacheRoot,
    triggerMode: 'manual',
    skills: {},
  });

  const currentRoot = path.join(cacheRoot, 'current');
  const activeBuild = await realpath(currentRoot);
  const entries = await readdir(cacheRoot);
  const buildEntries = entries.filter((entry) => entry.startsWith('build-')).sort();

  assert.equal(await realpath(bundle.buildDir), activeBuild);
  assert.ok(buildEntries.includes(path.basename(activeBuild)));
  assert.ok(!entries.includes(path.basename(staleBuildA)));
  assert.ok(!entries.includes(path.basename(staleBuildB)));
  assert.ok(entries.includes(path.basename(freshBuild)));
  assert.ok(!entries.includes(path.basename(orphanPointer)));
  assert.ok(entries.includes(path.basename(unrelatedDir)));
});

test('resources_discover falls back to defaults on malformed settings and re-reads settings on reload', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  await writeFile(settingsPath, '{broken');
  registerExtension(pi, { settingsPath, cacheRoot });

  const [handler] = pi.resourceHandlers;
  const first = await handler({ cwd: process.cwd(), reason: 'startup' }, {});

  assert.ok(first.skillPaths.length > 0);
  assert.ok(first.promptPaths.length > 0);
  assert.ok(first.skillPaths.some((entry) => entry.includes(`${path.sep}current${path.sep}skills${path.sep}superpowers-using-superpowers`)));

  await writeFile(
    settingsPath,
    JSON.stringify(
      {
        superpowers: {
          triggerMode: 'manual',
          skills: {
            'superpowers-brainstorming': { autoTrigger: false },
          },
        },
      },
      null,
      2,
    ),
  );

  const second = await handler({ cwd: process.cwd(), reason: 'reload' }, {});
  const brainstormingDir = second.skillPaths.find((entry) => entry.includes(`${path.sep}current${path.sep}skills${path.sep}superpowers-brainstorming`));
  const brainstormingBody = await readFile(path.join(brainstormingDir, 'SKILL.md'), 'utf8');

  assert.match(brainstormingBody, /disable-model-invocation: true/);
  assert.ok(second.promptPaths.some((entry) => entry.includes(`${path.sep}current${path.sep}prompts`)));
  assert.equal(await realpath(path.join(cacheRoot, 'current')), await realpath(path.dirname(path.dirname(brainstormingDir))));
});

test('resources_discover falls back to defaults when settings JSON is a non-object', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  await writeFile(settingsPath, '[]');
  registerExtension(pi, { settingsPath, cacheRoot });

  const [handler] = pi.resourceHandlers;
  const result = await handler({ cwd: process.cwd(), reason: 'startup' }, {});
  const usingSuperpowersDir = result.skillPaths.find((entry) => entry.includes(`${path.sep}superpowers-using-superpowers`));
  const usingSuperpowersBody = await readFile(path.join(usingSuperpowersDir, 'SKILL.md'), 'utf8');

  assert.match(usingSuperpowersBody, /disable-model-invocation: true/);
});

test('/superpowers-settings rewrites the full managed snapshot, refreshes visible values, surfaces warnings, and shows only discovered skills', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  await writeFile(
    settingsPath,
    JSON.stringify(
      {
        superpowers: {
          triggerMode: 'weird',
          skills: {
            'superpowers-brainstorming': { autoTrigger: 'bad' },
            removedSkill: { autoTrigger: true },
          },
        },
      },
      null,
      2,
    ),
  );

  const notices = [];
  const itemsSeen = [];
  const onChangeRef = { current: null };
  const settingsListRef = { current: null };

  registerExtension(pi, {
    settingsPath,
    cacheRoot,
    createSettingsList: createSettingsListStub(itemsSeen, onChangeRef, settingsListRef),
  });

  const command = pi.commands.get('superpowers-settings');
  let afterTriggerMode;
  let saved;

  await command.handler('', {
    hasUI: true,
    ui: {
      notify(message) {
        notices.push(message);
      },
      async custom(factory) {
        const component = await factory({ requestRender() {} }, { fg: () => '', bold: (value) => value }, {}, () => {});
        await onChangeRef.current('triggerMode', 'auto');
        afterTriggerMode = JSON.parse(await readFile(settingsPath, 'utf8'));
        await onChangeRef.current('skill:superpowers-brainstorming', 'disabled');
        saved = JSON.parse(await readFile(settingsPath, 'utf8'));
        return component;
      },
    },
  });

  assert.equal(afterTriggerMode.superpowers.triggerMode, 'auto');
  assert.equal(afterTriggerMode.superpowers.skills['superpowers-using-superpowers'].autoTrigger, true);

  const labels = itemsSeen.map((item) => item.label);
  assert.ok(labels.includes('triggerMode'));
  assert.ok(labels.includes('superpowers-brainstorming'));
  assert.ok(labels.includes('superpowers-using-superpowers'));
  assert.ok(!labels.includes('removedSkill'));

  assert.equal(getItem(itemsSeen, 'skill:superpowers-using-superpowers').currentValue, 'enabled');
  assert.equal(getItem(itemsSeen, 'skill:superpowers-brainstorming').currentValue, 'disabled');
  assert.ok(settingsListRef.current.updateCalls.some((call) => call.id === 'skill:superpowers-using-superpowers' && call.newValue === 'enabled'));
  assert.ok(settingsListRef.current.updateCalls.some((call) => call.id === 'skill:superpowers-brainstorming' && call.newValue === 'disabled'));

  assert.equal(saved.superpowers.triggerMode, 'auto');
  assert.equal(saved.superpowers.skills.removedSkill.autoTrigger, true);
  assert.equal(saved.superpowers.skills['superpowers-using-superpowers'].autoTrigger, true);
  assert.equal(saved.superpowers.skills['superpowers-brainstorming'].autoTrigger, false);
  assert.ok(notices.some((message) => /invalid/i.test(message)));
  assert.ok(notices.some((message) => message.includes('/reload')));
});

test('/superpowers-settings serializes rapid saves and keeps a per-change snapshot', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  const onChangeRef = { current: null };
  const saveCalls = [];
  const pendingSaves = [];
  const notices = [];

  registerExtension(pi, {
    settingsPath,
    cacheRoot,
    createSettingsList: createSettingsListStub([], onChangeRef),
    saveSettings: async (_settingsPath, snapshot) => {
      saveCalls.push(snapshot);
      const deferred = createDeferred();
      pendingSaves.push(deferred);
      await deferred.promise;
      return snapshot;
    },
  });

  const command = pi.commands.get('superpowers-settings');

  await command.handler('', {
    hasUI: true,
    ui: {
      notify(message) {
        notices.push(message);
      },
      async custom(factory) {
        const component = await factory({ requestRender() {} }, { fg: () => '', bold: (value) => value }, {}, () => {});
        const firstChange = onChangeRef.current('triggerMode', 'auto');
        const secondChange = onChangeRef.current('skill:superpowers-brainstorming', 'disabled');
        const thirdChange = onChangeRef.current('skill:superpowers-using-superpowers', 'disabled');

        await flushMicrotasks();
        assert.equal(saveCalls.length, 1);
        assert.equal(saveCalls[0].triggerMode, 'auto');
        assert.equal(saveCalls[0].managedSkills['superpowers-brainstorming'].autoTrigger, true);
        assert.equal(saveCalls[0].managedSkills['superpowers-using-superpowers'].autoTrigger, true);

        pendingSaves[0].resolve();
        await flushMicrotasks();
        assert.equal(saveCalls.length, 2);
        assert.equal(saveCalls[1].triggerMode, 'auto');
        assert.equal(saveCalls[1].managedSkills['superpowers-brainstorming'].autoTrigger, false);
        assert.equal(saveCalls[1].managedSkills['superpowers-using-superpowers'].autoTrigger, true);

        pendingSaves[1].resolve();
        await flushMicrotasks();
        assert.equal(saveCalls.length, 3);
        assert.equal(saveCalls[2].triggerMode, 'auto');
        assert.equal(saveCalls[2].managedSkills['superpowers-brainstorming'].autoTrigger, false);
        assert.equal(saveCalls[2].managedSkills['superpowers-using-superpowers'].autoTrigger, false);

        pendingSaves[2].resolve();
        await Promise.all([firstChange, secondChange, thirdChange]);
        return component;
      },
    },
  });

  assert.equal(notices.filter((message) => message.includes('/reload')).length, 3);
});

test('/superpowers-settings shows an error and keeps malformed settings untouched in interactive mode', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  const notices = [];

  await writeFile(settingsPath, '{broken');
  registerExtension(pi, {
    settingsPath,
    cacheRoot,
    createSettingsList: createSettingsListStub([], { current: null }),
  });

  const command = pi.commands.get('superpowers-settings');

  await command.handler('', {
    hasUI: true,
    ui: {
      notify(message) {
        notices.push(message);
      },
      async custom() {
        throw new Error('should not open settings UI for malformed config');
      },
    },
  });

  assert.equal((await readFile(settingsPath, 'utf8')).trim(), '{broken');
  assert.ok(notices.some((message) => /invalid json/i.test(message)));
});

test('/superpowers-settings reports malformed settings and gives the manual-edit fallback in non-UI mode', async () => {
  const pi = createPiDouble();
  const { settingsPath, cacheRoot } = await createHermeticPaths();
  await writeFile(settingsPath, '{broken');
  registerExtension(pi, { settingsPath, cacheRoot });

  const command = pi.commands.get('superpowers-settings');

  await assert.rejects(
    command.handler('', { hasUI: false, ui: { notify() {} } }),
    /interactive UI.*edit ~\/\.pi\/agent\/settings\.json manually/i,
  );
});
