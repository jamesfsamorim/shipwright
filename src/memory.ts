import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Deps } from './pipeline.js';
import { log, runDir } from './state.js';
import type { RunState } from './types.js';

const LESSONS = 'lessons.md';
const DIGEST_LIMIT = 4000;

export function memoryDir(repoRoot: string): string {
  return join(repoRoot, '.shipwright', 'memory');
}

/** Newest lessons first, capped so memory can never crowd the task out of a prompt. */
export function memoryDigest(repoRoot: string, limit = DIGEST_LIMIT): string {
  const dir = memoryDir(repoRoot);
  if (!existsSync(dir)) return '';
  const parts: string[] = [];
  let size = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md')).sort().reverse()) {
    const body = readFileSync(join(dir, file), 'utf8').trim();
    if (!body) continue;
    if (size + body.length > limit) break;
    parts.push(body);
    size += body.length;
  }
  return parts.join('\n\n');
}

/**
 * After a run ends, one agent call turns its history into short lessons.
 * The agent writes them into the run folder; plain code copies them into shared memory,
 * so the agent never needs write access outside its run.
 */
export async function learn(state: RunState, deps: Deps): Promise<void> {
  if (!deps.config.memory || state.learned) return;
  if (state.agentCalls >= deps.config.budgets.agentCallsTotal) {
    log(state, 'skipped lessons: agent-call budget used up');
    return;
  }
  const dir = runDir(deps.repoRoot, state.id);
  const out = join(dir, LESSONS);
  state.agentCalls += 1;
  const res = await deps.agent.run({ prompt: lessonsPrompt(state, out), cwd: state.worktree, runDir: dir, model: deps.config.model });
  state.costUsd = (state.costUsd ?? 0) + (res.costUsd ?? 0);
  if (!existsSync(out)) {
    log(state, 'no lessons saved: the agent did not write lessons.md');
    return;
  }
  mkdirSync(memoryDir(deps.repoRoot), { recursive: true });
  copyFileSync(out, join(memoryDir(deps.repoRoot), `${state.id}.md`));
  state.learned = true;
  log(state, 'lessons saved to shared memory');
}

function lessonsPrompt(state: RunState, out: string): string {
  const history = state.history.map((h) => `- ${h.event}`).join('\n');
  return [
    '# Persona: Curator',
    'You turn a finished run into lessons for future runs in this repo.',
    '- At most 5 bullets. Each one specific and reusable: a convention, a trap, a command that matters.',
    '- Only what this run actually showed. No generic advice, no secrets, no code.',
    `# Task that was run\n\n${state.task}`,
    `# How it went (status: ${state.status})\n\n${history}`,
    `# Contract\n\nYou are in stage "learn". Do not change any code.\nBefore you finish, write these files: ${out}.\nThe pipeline checks they exist. Saying you wrote them is not enough.`,
  ].join('\n\n');
}
