import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_TRIGGER_MODE = 'manual';

const DEFAULT_SKILL_NAMES = ['superpowers-using-superpowers'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeTriggerMode(triggerMode) {
  return triggerMode === 'auto' ? 'auto' : DEFAULT_TRIGGER_MODE;
}

function defaultSettings(skillNames) {
  return {
    triggerMode: DEFAULT_TRIGGER_MODE,
    skills: presetDefaults(DEFAULT_TRIGGER_MODE, skillNames),
  };
}

function invalidSettingsError(code, settingsPath, cause) {
  const error = new Error(`Unable to load Superpowers settings from ${settingsPath}.`);
  error.code = code;
  if (cause) {
    error.cause = cause;
  }
  return error;
}

export function presetDefaults(triggerMode, skillNames = DEFAULT_SKILL_NAMES) {
  const mode = normalizeTriggerMode(triggerMode);
  const defaults = {};

  for (const skillName of skillNames) {
    defaults[skillName] = {
      autoTrigger: mode === 'auto' ? true : skillName !== 'superpowers-using-superpowers',
    };
  }

  return defaults;
}

export function normalizeSuperpowersSettings(raw, skillNames = DEFAULT_SKILL_NAMES) {
  const warnings = [];
  const root = isPlainObject(raw) ? raw : {};
  const superpowers = isPlainObject(root.superpowers)
    ? root.superpowers
    : (root.superpowers === undefined ? undefined : (warnings.push({ code: 'INVALID_SUPERPOWERS_OBJECT' }), undefined));

  let triggerMode = DEFAULT_TRIGGER_MODE;
  if (superpowers?.triggerMode !== undefined) {
    if (superpowers.triggerMode === 'manual' || superpowers.triggerMode === 'auto') {
      triggerMode = superpowers.triggerMode;
    } else {
      warnings.push({ code: 'INVALID_TRIGGER_MODE', value: superpowers.triggerMode });
    }
  }

  let rawSkills = {};
  if (superpowers?.skills !== undefined) {
    if (isPlainObject(superpowers.skills)) {
      rawSkills = superpowers.skills;
    } else {
      warnings.push({ code: 'INVALID_SKILLS_OBJECT' });
    }
  }

  const defaults = presetDefaults(triggerMode, skillNames);
  const skills = {};

  for (const skillName of skillNames) {
    const skillConfig = isPlainObject(rawSkills[skillName]) ? rawSkills[skillName] : undefined;
    const autoTrigger = skillConfig?.autoTrigger;

    if (autoTrigger !== undefined && typeof autoTrigger !== 'boolean') {
      warnings.push({ code: 'INVALID_AUTO_TRIGGER', skill: skillName, value: autoTrigger });
    }

    skills[skillName] = {
      autoTrigger: typeof autoTrigger === 'boolean' ? autoTrigger : defaults[skillName].autoTrigger,
    };
  }

  return {
    settings: {
      triggerMode,
      skills,
    },
    warnings,
  };
}

export async function loadSuperpowersSettings(settingsPath, skillNames = DEFAULT_SKILL_NAMES) {
  let rawText;

  try {
    rawText = await readFile(settingsPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {
        settings: defaultSettings(skillNames),
        warnings: [],
      };
    }
    throw error;
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    return {
      settings: defaultSettings(skillNames),
      warnings: [],
      error: invalidSettingsError('INVALID_JSON', settingsPath, error),
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      settings: defaultSettings(skillNames),
      warnings: [],
      error: invalidSettingsError('INVALID_TOP_LEVEL', settingsPath),
    };
  }

  return {
    ...normalizeSuperpowersSettings(parsed, skillNames),
    raw: parsed,
  };
}

export async function saveSuperpowersSettings(settingsPath, { triggerMode, managedSkills }) {
  let root = {};

  try {
    const rawText = await readFile(settingsPath, 'utf8');
    const parsed = JSON.parse(rawText);

    if (!isPlainObject(parsed)) {
      throw invalidSettingsError('INVALID_TOP_LEVEL', settingsPath);
    }

    root = parsed;
  } catch (error) {
    if (error.code === 'ENOENT') {
      root = {};
    } else if (error instanceof SyntaxError) {
      throw invalidSettingsError('INVALID_JSON', settingsPath, error);
    } else {
      throw error;
    }
  }

  const nextTriggerMode = normalizeTriggerMode(triggerMode);
  const existingSuperpowers = isPlainObject(root.superpowers) ? root.superpowers : {};
  const existingSkills = isPlainObject(existingSuperpowers.skills) ? existingSuperpowers.skills : {};
  const nextSkills = { ...existingSkills };

  for (const [skillName, skillConfig] of Object.entries(managedSkills ?? {})) {
    const existingSkill = isPlainObject(existingSkills[skillName]) ? existingSkills[skillName] : {};
    nextSkills[skillName] = {
      ...existingSkill,
      autoTrigger: skillConfig?.autoTrigger === true,
    };
  }

  const nextRoot = {
    ...root,
    superpowers: {
      ...existingSuperpowers,
      triggerMode: nextTriggerMode,
      skills: nextSkills,
    },
  };

  await mkdir(path.dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, `${JSON.stringify(nextRoot, null, 2)}\n`, 'utf8');

  return nextRoot;
}
