import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RunState, StageDef } from './types.js';

const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function read(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : '';
}

/**
 * Builds the prompt for one stage: persona + skills + task + artifacts from earlier stages.
 * Each stage gets only what it needs; nothing carries over implicitly between sessions.
 */
export function buildPrompt(stage: StageDef, state: RunState, runDirPath: string, feedback?: string, lessons?: string): string {
  const persona = stage.persona ? read(join(PKG_ROOT, 'agents', `${stage.persona}.md`)) : '';
  const skills = stage.skills.map((s) => read(join(PKG_ROOT, 'skills', `${s}.md`))).filter(Boolean);
  const prior = ['plan.md', 'changes.md', 'verify.log', 'review.md']
    .map((f) => ({ f, body: read(join(runDirPath, f)) }))
    .filter((x) => x.body);

  return [
    persona,
    skills.length ? `# Skills\n\n${skills.join('\n\n---\n\n')}` : '',
    `# Task\n\n${state.task}`,
    lessons ? `# Lessons from earlier runs in this repo\n\nUse them when they apply; ignore the ones that don't.\n\n${lessons}` : '',
    prior.length ? `# Earlier stages\n\n${prior.map((p) => `## ${p.f}\n\n${p.body}`).join('\n\n')}` : '',
    feedback ? `# Feedback to address\n\n${feedback}` : '',
    `# Contract\n\nYou are in stage "${stage.name}". Work only inside the current directory (a git worktree on branch ${state.branch}).\n` +
      `Before you finish, write these files: ${stage.artifacts.map((a) => join(runDirPath, a)).join(', ')}.\n` +
      `The pipeline checks they exist. Saying you wrote them is not enough.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
