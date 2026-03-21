import { chmod, copyFile, mkdir, readFile, readdir, readlink, rm, stat, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveManagedSkills } from './skill-index.js';

function resolveBuildDir(cacheDir, buildDir) {
  return path.resolve(buildDir ?? path.join(cacheDir, 'build'));
}

function splitSkillFrontmatter(source) {
  const match = source.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)(\r?\n?)([\s\S]*)$/);

  if (!match) {
    return null;
  }

  return {
    newline: match[1].includes('\r\n') ? '\r\n' : '\n',
    frontmatter: match[2],
    body: match[5],
  };
}

export function rewriteSkillFrontmatter(source, autoTrigger) {
  const parsed = splitSkillFrontmatter(source);

  if (!parsed) {
    if (autoTrigger) {
      return source;
    }

    return `---\ndisable-model-invocation: true\n---\n${source}`;
  }

  const lines = parsed.frontmatter
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('disable-model-invocation:'));

  if (!autoTrigger) {
    lines.push('disable-model-invocation: true');
  }

  const nextFrontmatter = `---${parsed.newline}${lines.join(parsed.newline)}${parsed.newline}---`;
  return `${nextFrontmatter}${parsed.newline}${parsed.body}`;
}

function parseSkillDescription(source) {
  const parsed = splitSkillFrontmatter(source);

  if (!parsed) {
    return '';
  }

  const descriptionLine = parsed.frontmatter.match(/^description:\s*(.+)$/m);

  if (!descriptionLine) {
    return '';
  }

  const description = descriptionLine[1].trim();

  if (
    (description.startsWith('"') && description.endsWith('"'))
    || (description.startsWith("'") && description.endsWith("'"))
  ) {
    return description.slice(1, -1);
  }

  return description;
}

async function mirrorSymlink(sourcePath, destinationPath) {
  const target = await readlink(sourcePath);

  if (path.isAbsolute(target)) {
    await symlink(target, destinationPath);
    return;
  }

  const resolvedTarget = path.resolve(path.dirname(sourcePath), target);
  const targetInfo = await stat(resolvedTarget);

  if (targetInfo.isDirectory()) {
    await mirrorDirectoryContents(resolvedTarget, destinationPath);
    return;
  }

  await copyFile(resolvedTarget, destinationPath);
  await chmod(destinationPath, targetInfo.mode);
}

async function mirrorDirectoryContents(sourceDir, destinationDir) {
  const entries = await readdir(sourceDir, { withFileTypes: true });
  const sourceInfo = await stat(sourceDir);

  await mkdir(destinationDir, { recursive: true, mode: sourceInfo.mode });
  await chmod(destinationDir, sourceInfo.mode);

  for (const entry of entries) {
    if (entry.name === 'SKILL.md') {
      continue;
    }

    const sourcePath = path.join(sourceDir, entry.name);
    const destinationPath = path.join(destinationDir, entry.name);

    if (entry.isDirectory()) {
      await mirrorDirectoryContents(sourcePath, destinationPath);
      continue;
    }

    if (entry.isSymbolicLink()) {
      await mirrorSymlink(sourcePath, destinationPath);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const info = await stat(sourcePath);
    await copyFile(sourcePath, destinationPath);
    await chmod(destinationPath, info.mode);
  }
}

export async function materializeManagedSkills({
  packageRoot,
  cacheDir,
  triggerMode,
  skills,
  buildDir,
}) {
  const runtimeRoot = resolveBuildDir(cacheDir, buildDir);
  const skillsRoot = path.join(runtimeRoot, 'skills');
  const skillIndexPath = path.join(runtimeRoot, 'skill-index.json');
  const resolvedSkills = await resolveManagedSkills({ packageRoot, triggerMode, skills });

  await mkdir(runtimeRoot, { recursive: true });
  await rm(skillsRoot, { recursive: true, force: true });
  await rm(skillIndexPath, { force: true });
  await mkdir(skillsRoot, { recursive: true });

  const skillMap = {};
  const skillPaths = [];
  const skillIndex = {};

  for (const skill of resolvedSkills) {
    const sourceDir = fileURLToPath(skill.dir);
    const sourceSkillFile = fileURLToPath(skill.skillFile);
    const skillDir = path.join(skillsRoot, skill.name);
    const skillFile = path.join(skillDir, 'SKILL.md');
    const sourceBody = await readFile(sourceSkillFile, 'utf8');

    await mirrorDirectoryContents(sourceDir, skillDir);
    await writeFile(skillFile, rewriteSkillFrontmatter(sourceBody, skill.autoTrigger), 'utf8');

    skillMap[skill.name] = {
      name: skill.name,
      skillDir,
      skillFile,
      autoTrigger: skill.autoTrigger,
    };
    skillPaths.push(skillDir);
    skillIndex[skill.name] = {
      autoTrigger: skill.autoTrigger,
      skillFile,
      description: parseSkillDescription(sourceBody),
    };
  }

  await writeFile(skillIndexPath, `${JSON.stringify(skillIndex, null, 2)}\n`, 'utf8');

  return {
    buildDir: runtimeRoot,
    skillPaths,
    skillIndexPath,
    skillMap,
  };
}
