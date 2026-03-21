import crypto from 'node:crypto';
import { lstat, mkdir, readdir, readlink, rename, rm, symlink } from 'node:fs/promises';
import path from 'node:path';

import { materializeManagedPrompts } from './materialize-prompts.js';
import { materializeManagedSkills } from './materialize-skills.js';

function buildId() {
  return `${BUILD_PREFIX}${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function toStablePath(currentRoot, buildDir, entryPath) {
  return path.join(currentRoot, path.relative(buildDir, entryPath));
}

const BUILD_PREFIX = 'build-';
const NEXT_POINTER_PREFIX = 'current.next-';
const STALE_ENTRY_GRACE_MS = 60_000;

const defaultFsOps = {
  lstat,
  readdir,
  readlink,
  rename,
  rm,
  symlink,
};

function directoryLinkType(platform = process.platform) {
  return platform === 'win32' ? 'junction' : 'dir';
}

function directoryLinkTarget(buildDir, platform = process.platform) {
  return platform === 'win32' ? buildDir : path.basename(buildDir);
}

async function currentPointerType(fsOps, currentRoot) {
  try {
    const stats = await fsOps.lstat(currentRoot);
    return stats.isSymbolicLink() ? 'symlink' : 'other';
  } catch (error) {
    if (error.code === 'ENOENT') {
      return 'missing';
    }

    throw error;
  }
}

async function swapCurrentPointer(cacheRoot, buildDir, fsOps = defaultFsOps, platform = process.platform) {
  const currentRoot = path.join(cacheRoot, 'current');
  const nextPointer = path.join(cacheRoot, `${NEXT_POINTER_PREFIX}${crypto.randomBytes(4).toString('hex')}`);

  await fsOps.rm(nextPointer, { recursive: true, force: true });
  await fsOps.symlink(directoryLinkTarget(buildDir, platform), nextPointer, directoryLinkType(platform));

  const currentType = await currentPointerType(fsOps, currentRoot);
  if (currentType === 'other' || (platform === 'win32' && currentType === 'symlink')) {
    // Windows cannot atomically rename over an existing junction, so clear the pointer first.
    await fsOps.rm(currentRoot, { recursive: true, force: true });
  }

  await fsOps.rename(nextPointer, currentRoot);

  return currentRoot;
}

async function pruneCacheRoot(cacheRoot, currentRoot, fsOps = defaultFsOps) {
  const activeBuildRoot = path.resolve(cacheRoot, await fsOps.readlink(currentRoot));
  const entries = await fsOps.readdir(cacheRoot);
  const now = Date.now();

  for (const entryName of entries) {
    if (!entryName.startsWith(BUILD_PREFIX) && !entryName.startsWith(NEXT_POINTER_PREFIX)) {
      continue;
    }

    const entryPath = path.join(cacheRoot, entryName);
    if (entryPath === activeBuildRoot) {
      continue;
    }

    let stats;
    try {
      stats = await fsOps.lstat(entryPath);
    } catch (error) {
      if (error.code === 'ENOENT') {
        continue;
      }

      throw error;
    }

    if (now - stats.mtimeMs < STALE_ENTRY_GRACE_MS) {
      continue;
    }

    await fsOps.rm(entryPath, { recursive: true, force: true });
  }
}

export async function buildRuntimeBundle({
  packageRoot,
  cacheRoot,
  triggerMode,
  skills,
  fsOps = defaultFsOps,
  platform = process.platform,
}) {
  const runtimeFsOps = { ...defaultFsOps, ...fsOps };

  await mkdir(cacheRoot, { recursive: true });

  const buildDir = path.join(cacheRoot, buildId());
  await mkdir(buildDir, { recursive: true });

  try {
    const skillBundle = await materializeManagedSkills({
      packageRoot,
      cacheDir: cacheRoot,
      buildDir,
      triggerMode,
      skills,
    });
    const promptBundle = await materializeManagedPrompts({
      cacheDir: cacheRoot,
      buildDir,
      skillMap: skillBundle.skillMap,
      skillIndexPath: skillBundle.skillIndexPath,
    });

    const currentRoot = await swapCurrentPointer(cacheRoot, buildDir, runtimeFsOps, platform);
    await pruneCacheRoot(cacheRoot, currentRoot, runtimeFsOps);

    const skillMap = Object.fromEntries(
      Object.entries(skillBundle.skillMap).map(([skillName, skillInfo]) => [
        skillName,
        {
          ...skillInfo,
          skillDir: toStablePath(currentRoot, buildDir, skillInfo.skillDir),
          skillFile: toStablePath(currentRoot, buildDir, skillInfo.skillFile),
        },
      ]),
    );

    return {
      buildDir: currentRoot,
      skillIndexPath: toStablePath(currentRoot, buildDir, skillBundle.skillIndexPath),
      skillPaths: skillBundle.skillPaths.map((skillPath) => toStablePath(currentRoot, buildDir, skillPath)),
      promptPaths: promptBundle.promptPaths.map((promptPath) => toStablePath(currentRoot, buildDir, promptPath)),
      skillMap,
    };
  } catch (error) {
    await rm(buildDir, { recursive: true, force: true });
    throw error;
  }
}
