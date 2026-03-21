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

function formatCodePath(runtimePath) {
  return `\`${runtimePath}\``;
}

function renderSuperpowersPrompt({ usingSuperpowers, skillIndexPath }) {
  return `${renderFrontmatter(PROMPT_DESCRIPTIONS.superpowers)}Use the \`read\` tool to load ${formatCodePath(usingSuperpowers)} first.
Use the \`read\` tool to load ${formatCodePath(skillIndexPath)} to discover the managed runtime paths for additional Superpowers skills.
When another Superpowers skill applies, use the runtime path from that index to load and follow that skill with the \`read\` tool, even if that skill is hidden from \`<available_skills>\`.

$@
`;
}

function renderBrainstormPrompt({ usingSuperpowers, brainstorming }) {
  return `${renderFrontmatter(PROMPT_DESCRIPTIONS.brainstorm)}Use the \`read\` tool to load ${formatCodePath(usingSuperpowers)}.
Use the \`read\` tool to load ${formatCodePath(brainstorming)}.
Follow both for this task:

$@
`;
}

function renderWritePlanPrompt({ usingSuperpowers, writingPlans }) {
  return `${renderFrontmatter(PROMPT_DESCRIPTIONS['write-plan'])}Use the \`read\` tool to load ${formatCodePath(usingSuperpowers)}.
Use the \`read\` tool to load ${formatCodePath(writingPlans)}.
Follow both for this work:

$@
`;
}

function renderExecutePlanPrompt({ usingSuperpowers, subagentDrivenDevelopment, executingPlans }) {
  return `${renderFrontmatter(PROMPT_DESCRIPTIONS['execute-plan'])}Use the \`read\` tool to load ${formatCodePath(usingSuperpowers)} first.
Prefer \`subagent-driven-development\` when subagents are available.
Use the \`read\` tool to load ${formatCodePath(subagentDrivenDevelopment)} when subagents are available.
Otherwise, fall back to \`executing-plans\`.
Use the \`read\` tool to load ${formatCodePath(executingPlans)} when subagents are unavailable.

Plan or task:
$@
`;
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

  const usingSuperpowers = requireSkillFile(skillMap, 'using-superpowers');
  const brainstorming = requireSkillFile(skillMap, 'brainstorming');
  const writingPlans = requireSkillFile(skillMap, 'writing-plans');
  const subagentDrivenDevelopment = requireSkillFile(skillMap, 'subagent-driven-development');
  const executingPlans = requireSkillFile(skillMap, 'executing-plans');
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
    }),
    'utf8',
  );
  await writeFile(
    promptMap['write-plan'],
    renderWritePlanPrompt({
      usingSuperpowers,
      writingPlans,
    }),
    'utf8',
  );
  await writeFile(
    promptMap['execute-plan'],
    renderExecutePlanPrompt({
      usingSuperpowers,
      subagentDrivenDevelopment,
      executingPlans,
    }),
    'utf8',
  );

  return {
    buildDir: runtimeRoot,
    promptPaths: [promptsRoot],
    promptMap,
  };
}
