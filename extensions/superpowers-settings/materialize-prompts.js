import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const PROMPT_DESCRIPTIONS = {
  superpowers: 'Apply the relevant Superpowers workflow skills to the current task',
  brainstorm: 'Start the Superpowers brainstorming workflow for a feature, bug fix, or behavior change',
  'write-plan': 'Use Superpowers to turn an approved spec or requirements into an implementation plan',
  'execute-plan': 'Execute a written Superpowers plan in pi',
};

function resolveBuildDir(cacheDir, buildDir) {
  return path.resolve(buildDir ?? path.join(cacheDir, 'build'));
}

function renderFrontmatter(description) {
  return `---\ndescription: ${description}\n---\n`;
}

function requireRuntimePath(runtimePath, missingMessage) {
  const normalizedPath = typeof runtimePath === 'string' ? runtimePath.trim() : runtimePath;

  if (!normalizedPath) {
    throw new Error(missingMessage);
  }

  return normalizedPath;
}

function requireSkillFile(skillMap, skillName) {
  return requireRuntimePath(
    skillMap?.[skillName]?.skillFile,
    `Missing runtime skill path for ${skillName}`,
  );
}

function isSkillEnabled(skillMap, skillName) {
  return skillMap?.[skillName]?.autoTrigger !== false;
}

function formatCodePath(runtimePath) {
  return `\`${runtimePath}\``;
}

function renderLoadInstruction(skillFile) {
  return `Use the \`read\` tool to load ${formatCodePath(skillFile)}.`;
}

function renderSuperpowersPrompt({ usingSuperpowers, skillIndexPath }) {
  return `${renderFrontmatter(PROMPT_DESCRIPTIONS.superpowers)}${renderLoadInstruction(usingSuperpowers)}
Use the \`read\` tool to load ${formatCodePath(skillIndexPath)} to discover the managed runtime paths for additional Superpowers skills.
Only load and follow skills where \`autoTrigger\` is \`true\` in the index. Skip disabled skills unless the user explicitly requests one by name.

$@
`;
}

function renderBrainstormPrompt({ usingSuperpowers, brainstorming, brainstormingEnabled }) {
  const lines = [renderFrontmatter(PROMPT_DESCRIPTIONS.brainstorm)];
  lines.push(renderLoadInstruction(usingSuperpowers));
  if (brainstormingEnabled) {
    lines.push(renderLoadInstruction(brainstorming));
    lines.push('Follow both for this task:');
  } else {
    lines.push('Note: the `superpowers-brainstorming` skill is currently disabled. Proceed without it unless the user explicitly enables it.');
  }
  lines.push('', '$@', '');
  return lines.join('\n');
}

function renderWritePlanPrompt({ usingSuperpowers, writingPlans, writingPlansEnabled }) {
  const lines = [renderFrontmatter(PROMPT_DESCRIPTIONS['write-plan'])];
  lines.push(renderLoadInstruction(usingSuperpowers));
  if (writingPlansEnabled) {
    lines.push(renderLoadInstruction(writingPlans));
    lines.push('Follow both for this work:');
  } else {
    lines.push('Note: the `superpowers-writing-plans` skill is currently disabled. Proceed without it unless the user explicitly enables it.');
  }
  lines.push('', '$@', '');
  return lines.join('\n');
}

function renderExecutePlanPrompt({ usingSuperpowers, subagentDrivenDevelopment, executingPlans, sddEnabled, executingPlansEnabled }) {
  const lines = [renderFrontmatter(PROMPT_DESCRIPTIONS['execute-plan'])];
  lines.push(`${renderLoadInstruction(usingSuperpowers)}`);
  if (sddEnabled) {
    lines.push('Prefer `superpowers-subagent-driven-development` when subagents are available.');
    lines.push(renderLoadInstruction(subagentDrivenDevelopment));
  }
  if (executingPlansEnabled) {
    if (sddEnabled) {
      lines.push('Otherwise, fall back to `superpowers-executing-plans`.');
    }
    lines.push(renderLoadInstruction(executingPlans));
  }
  if (!sddEnabled && !executingPlansEnabled) {
    lines.push('Note: both `superpowers-subagent-driven-development` and `superpowers-executing-plans` are currently disabled. Proceed without them unless the user explicitly enables one.');
  }
  lines.push('', 'Plan or task:', '$@', '');
  return lines.join('\n');
}

export async function materializeManagedPrompts({
  cacheDir,
  buildDir,
  skillMap,
  skillIndexPath,
}) {
  const runtimeRoot = resolveBuildDir(cacheDir, buildDir);
  const promptsRoot = path.join(runtimeRoot, 'prompts');
  const promptMap = {
    superpowers: path.join(promptsRoot, 'superpowers.md'),
    brainstorm: path.join(promptsRoot, 'brainstorm.md'),
    'write-plan': path.join(promptsRoot, 'write-plan.md'),
    'execute-plan': path.join(promptsRoot, 'execute-plan.md'),
  };

  const usingSuperpowers = requireSkillFile(skillMap, 'superpowers-using-superpowers');
  const brainstorming = requireSkillFile(skillMap, 'superpowers-brainstorming');
  const writingPlans = requireSkillFile(skillMap, 'superpowers-writing-plans');
  const subagentDrivenDevelopment = requireSkillFile(skillMap, 'superpowers-subagent-driven-development');
  const executingPlans = requireSkillFile(skillMap, 'superpowers-executing-plans');
  const requiredSkillIndexPath = requireRuntimePath(
    skillIndexPath,
    'Missing runtime skill index path',
  );

  await mkdir(runtimeRoot, { recursive: true });
  await rm(promptsRoot, { recursive: true, force: true });
  await mkdir(promptsRoot, { recursive: true });

  await writeFile(
    promptMap.superpowers,
    renderSuperpowersPrompt({ usingSuperpowers, skillIndexPath: requiredSkillIndexPath }),
    'utf8',
  );
  await writeFile(
    promptMap.brainstorm,
    renderBrainstormPrompt({
      usingSuperpowers,
      brainstorming,
      brainstormingEnabled: isSkillEnabled(skillMap, 'superpowers-brainstorming'),
    }),
    'utf8',
  );
  await writeFile(
    promptMap['write-plan'],
    renderWritePlanPrompt({
      usingSuperpowers,
      writingPlans,
      writingPlansEnabled: isSkillEnabled(skillMap, 'superpowers-writing-plans'),
    }),
    'utf8',
  );
  await writeFile(
    promptMap['execute-plan'],
    renderExecutePlanPrompt({
      usingSuperpowers,
      subagentDrivenDevelopment,
      executingPlans,
      sddEnabled: isSkillEnabled(skillMap, 'superpowers-subagent-driven-development'),
      executingPlansEnabled: isSkillEnabled(skillMap, 'superpowers-executing-plans'),
    }),
    'utf8',
  );

  return {
    buildDir: runtimeRoot,
    promptPaths: [promptsRoot],
    promptMap,
  };
}
