import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { normalizeSuperpowersSettings } from './config.js';

function toDirectoryUrl(packageRoot) {
  if (packageRoot instanceof URL) {
    const directoryUrl = new URL(packageRoot.href);

    if (!directoryUrl.pathname.endsWith('/')) {
      directoryUrl.pathname = `${directoryUrl.pathname}/`;
    }

    return directoryUrl;
  }

  return pathToFileURL(`${path.resolve(packageRoot)}${path.sep}`);
}

async function hasTopLevelSkillFile(skillFile) {
  try {
    const info = await stat(skillFile);
    return info.isFile();
  } catch (error) {
    if (error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

export async function listManagedSuperpowersSkills(packageRootUrl) {
  const packageRoot = toDirectoryUrl(packageRootUrl);
  const skillsDir = new URL('./skills/', packageRoot);
  const entries = await readdir(skillsDir, { withFileTypes: true });
  const skills = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const dir = new URL(`./skills/${entry.name}/`, packageRoot);
    const skillFile = new URL(`./skills/${entry.name}/SKILL.md`, packageRoot);

    if (!(await hasTopLevelSkillFile(skillFile))) {
      continue;
    }

    skills.push({
      name: entry.name,
      dir,
      skillFile,
    });
  }

  return skills.sort((left, right) => left.name.localeCompare(right.name));
}

export async function resolveManagedSkills({ packageRoot, triggerMode, skills }) {
  const managedSkills = await listManagedSuperpowersSkills(packageRoot);
  const normalized = normalizeSuperpowersSettings(
    {
      superpowers: {
        triggerMode,
        skills,
      },
    },
    managedSkills.map((skill) => skill.name),
  );

  return managedSkills.map((skill) => ({
    ...skill,
    autoTrigger: normalized.settings.skills[skill.name].autoTrigger,
  }));
}
