import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';

import {
  loadSuperpowersSettings,
  presetDefaults,
  saveSuperpowersSettings,
} from './config.js';
import { listManagedSuperpowersSkills } from './skill-index.js';
import { buildRuntimeBundle } from './runtime-bundle.js';

const PACKAGE_ROOT = new URL('../../', import.meta.url);
const DISPLAY_SETTINGS_PATH = '~/.pi/agent/settings.json';

function resolvePackageRoot(packageRoot = PACKAGE_ROOT) {
  if (packageRoot instanceof URL) {
    return packageRoot;
  }

  return pathToFileURL(`${path.resolve(packageRoot)}${path.sep}`);
}

function packageRootPath(packageRoot) {
  const resolved = resolvePackageRoot(packageRoot);
  return fileURLToPath(resolved);
}

function defaultSettingsPath() {
  return path.join(homedir(), '.pi', 'agent', 'settings.json');
}

function defaultCacheRoot(packageRoot) {
  const hash = crypto.createHash('sha1').update(packageRootPath(packageRoot)).digest('hex').slice(0, 12);
  return path.join(homedir(), '.pi', 'agent', 'cache', 'pi-superpowers', hash);
}

function formatWarning(warning) {
  switch (warning.code) {
    case 'INVALID_SUPERPOWERS_OBJECT':
      return 'Invalid superpowers settings object; using defaults for managed values.';
    case 'INVALID_TRIGGER_MODE':
      return 'Invalid superpowers.triggerMode value; using manual defaults.';
    case 'INVALID_SKILLS_OBJECT':
      return 'Invalid superpowers.skills value; using preset defaults for managed skills.';
    case 'INVALID_AUTO_TRIGGER':
      return `Invalid superpowers.skills.${warning.skill}.autoTrigger value; using the preset default.`;
    default:
      return 'Invalid superpowers settings value detected; using defaults.';
  }
}

function formatLoadError(error) {
  if (error?.code === 'INVALID_JSON') {
    return `Unable to open /superpowers-settings because ${DISPLAY_SETTINGS_PATH} contains invalid JSON. Fix the file manually and try again.`;
  }

  if (error?.code === 'INVALID_TOP_LEVEL') {
    return `Unable to open /superpowers-settings because ${DISPLAY_SETTINGS_PATH} must contain a JSON object. Fix the file manually and try again.`;
  }

  return `Unable to load Superpowers settings from ${DISPLAY_SETTINGS_PATH}.`;
}

function logLoadError(error, settingsPath, reason) {
  const detail = error?.code === 'INVALID_JSON'
    ? 'invalid JSON'
    : error?.code === 'INVALID_TOP_LEVEL'
      ? 'a non-object top-level value'
      : 'an unknown error';

  console.error(
    `[superpowers-settings] Ignoring ${detail} in ${settingsPath} during ${reason}; using defaults for managed skills.`,
  );
}

function notifyWarnings(ui, warnings, prefix = 'Superpowers settings warning') {
  for (const warning of warnings) {
    ui.notify(`${prefix}: ${formatWarning(warning)}`, 'warning');
  }
}

function skillCurrentValue(state, skillName) {
  return state.skills[skillName]?.autoTrigger ? 'enabled' : 'disabled';
}

function toSettingsItems(discoveredSkills, state) {
  return [
    {
      id: 'triggerMode',
      label: 'triggerMode',
      currentValue: state.triggerMode,
      values: ['manual', 'auto'],
    },
    ...discoveredSkills.map((skill) => ({
      id: `skill:${skill.name}`,
      label: skill.name,
      currentValue: skillCurrentValue(state, skill.name),
      values: ['enabled', 'disabled'],
    })),
  ];
}

function syncSettingsListValues(settingsList, discoveredSkills, state) {
  if (typeof settingsList?.updateValue !== 'function') {
    return;
  }

  settingsList.updateValue('triggerMode', state.triggerMode);

  for (const skill of discoveredSkills) {
    settingsList.updateValue(`skill:${skill.name}`, skillCurrentValue(state, skill.name));
  }

  settingsList.invalidate?.();
}

function cloneManagedSkills(skills) {
  return Object.fromEntries(
    Object.entries(skills).map(([skillName, skillConfig]) => [
      skillName,
      { autoTrigger: skillConfig?.autoTrigger === true },
    ]),
  );
}

function wrapSettingsComponent(settingsList, tui) {
  if (typeof settingsList.render === 'function' && typeof settingsList.invalidate === 'function') {
    return {
      render(width) {
        return settingsList.render(width);
      },
      invalidate() {
        settingsList.invalidate();
      },
      handleInput(data) {
        settingsList.handleInput?.(data);
        tui.requestRender?.();
      },
    };
  }

  return {
    render() {
      return [];
    },
    invalidate() {},
    handleInput(data) {
      settingsList.handleInput?.(data);
      tui.requestRender?.();
    },
  };
}

async function loadSettingsListFactory(createSettingsList) {
  if (createSettingsList) {
    return createSettingsList;
  }

  // pi provides these packages at runtime. Native dynamic import() by bare
  // specifier fails when this extension is loaded from a local checkout because
  // Node.js ESM resolution doesn't search pi's global node_modules. The
  // packages are ESM-only (no "require" export condition), so createRequire
  // can't load them either. Fall back to import() with resolved file URLs.
  let piCodingAgent, piTui;
  try {
    [piCodingAgent, piTui] = await Promise.all([
      import('@mariozechner/pi-coding-agent'),
      import('@mariozechner/pi-tui'),
    ]);
  } catch {
    if (!process.argv[1]) {
      throw new Error('Failed to load pi runtime packages: process.argv[1] is not set. Is this running inside pi?');
    }
    try {
      const piRealPath = fs.realpathSync(process.argv[1]);
      const piPkgDir = path.resolve(path.dirname(piRealPath), '..');
      const toURL = (f) => pathToFileURL(f).href;
      [piCodingAgent, piTui] = await Promise.all([
        import(toURL(path.join(piPkgDir, 'dist', 'index.js'))),
        import(toURL(path.join(piPkgDir, 'node_modules', '@mariozechner', 'pi-tui', 'dist', 'index.js'))),
      ]);
    } catch (fallbackError) {
      throw new Error(
        `Failed to load pi runtime packages. Ensure pi-superpowers is installed via 'pi install'. Details: ${fallbackError.message}`,
      );
    }
  }

  const { getSettingsListTheme } = piCodingAgent;
  const { SettingsList } = piTui;

  return (items, height, _theme, onChange, onClose) => new SettingsList(
    items,
    height,
    getSettingsListTheme(),
    onChange,
    onClose,
    { enableSearch: true },
  );
}

async function loadManagedState({ packageRoot, settingsPath }) {
  const discoveredSkills = await listManagedSuperpowersSkills(packageRoot);
  const skillNames = discoveredSkills.map((skill) => skill.name);
  const loaded = await loadSuperpowersSettings(settingsPath, skillNames);

  return {
    ...loaded,
    discoveredSkills,
    skillNames,
  };
}

async function buildDiscoveredResources({ packageRoot, settingsPath, cacheRoot, reason }) {
  const loaded = await loadManagedState({ packageRoot, settingsPath });

  if (loaded.error) {
    logLoadError(loaded.error, settingsPath, reason);
  }

  return buildRuntimeBundle({
    packageRoot,
    cacheRoot,
    triggerMode: loaded.settings.triggerMode,
    skills: loaded.settings.skills,
  });
}

export function createSuperpowersSettingsExtension(options = {}) {
  const packageRoot = resolvePackageRoot(options.packageRoot ?? PACKAGE_ROOT);
  const settingsPath = options.settingsPath ?? defaultSettingsPath();
  const cacheRoot = options.cacheRoot ?? defaultCacheRoot(packageRoot);
  const createSettingsList = options.createSettingsList;
  const saveSettings = options.saveSettings ?? saveSuperpowersSettings;

  return function registerExtension(pi) {
    pi.on('resources_discover', async (event) => {
      const bundle = await buildDiscoveredResources({
        packageRoot,
        settingsPath,
        cacheRoot,
        reason: event.reason,
      });

      return {
        skillPaths: bundle.skillPaths,
        promptPaths: bundle.promptPaths,
      };
    });

    pi.registerCommand('superpowers-settings', {
      description: 'Configure Superpowers auto-trigger settings',
      handler: async (_args, ctx) => {
        if (!ctx.hasUI) {
          throw new Error(
            `The /superpowers-settings command requires interactive UI. Please edit ${DISPLAY_SETTINGS_PATH} manually.`,
          );
        }

        const loaded = await loadManagedState({ packageRoot, settingsPath });

        if (loaded.error) {
          ctx.ui.notify(formatLoadError(loaded.error), 'error');
          return;
        }

        const warnings = [...loaded.warnings];
        const settingsListFactory = await loadSettingsListFactory(createSettingsList);
        const state = {
          triggerMode: loaded.settings.triggerMode,
          skills: { ...loaded.settings.skills },
        };

        if (warnings.length > 0) {
          notifyWarnings(ctx.ui, warnings);
        }

        await ctx.ui.custom(async (tui, theme, _kb, done) => {
          const items = toSettingsItems(loaded.discoveredSkills, state);
          let settingsList;
          let pendingSave = Promise.resolve();
          settingsList = settingsListFactory(
            items,
            Math.min(items.length + 2, 15),
            theme,
            async (id, newValue) => {
              if (id === 'triggerMode') {
                state.triggerMode = newValue === 'auto' ? 'auto' : 'manual';
                state.skills = presetDefaults(state.triggerMode, loaded.skillNames);
              } else if (id.startsWith('skill:')) {
                const skillName = id.slice('skill:'.length);
                if (!loaded.skillNames.includes(skillName)) {
                  return;
                }
                state.skills = {
                  ...state.skills,
                  [skillName]: { autoTrigger: newValue === 'enabled' },
                };
              } else {
                return;
              }

              syncSettingsListValues(settingsList, loaded.discoveredSkills, state);
              tui.requestRender?.();

              const snapshot = {
                triggerMode: state.triggerMode,
                managedSkills: cloneManagedSkills(state.skills),
              };

              const saveTask = pendingSave.then(async () => {
                try {
                  await saveSettings(settingsPath, snapshot);
                } catch (error) {
                  ctx.ui.notify(formatLoadError(error), 'error');
                  return;
                }

                if (warnings.length > 0) {
                  notifyWarnings(ctx.ui, warnings, 'Superpowers settings normalized stored invalid values');
                }

                ctx.ui.notify(
                  `Superpowers settings saved to ${DISPLAY_SETTINGS_PATH}. Run /reload to apply them in this session.`,
                  'info',
                );
              });
              pendingSave = saveTask.catch(() => {});
              await saveTask;
            },
            () => done(undefined),
          );

          return wrapSettingsComponent(settingsList, tui);
        });
      },
    });
  };
}

export default function registerExtension(pi, options = {}) {
  return createSuperpowersSettingsExtension(options)(pi);
}
