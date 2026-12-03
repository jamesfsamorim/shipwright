import { randomBytes } from 'node:crypto';
import { learn } from './memory.js';
import type { Deps } from './pipeline.js';
import { log, saveState } from './state.js';
import { createWorktree } from './worktree.js';
import type { RunState } from './types.js';

export function newRunId(): string {
  return `${new Date().toISOString().slice(0, 10)}-${randomBytes(3).toString('hex')}`;
}

/** Creates the worktree and the initial state. Does not call any agent. */
export async function createRun(task: string, deps: Deps, opts: { id?: string; source?: string } = {}): Promise<RunState> {
  const id = opts.id ?? newRunId();
  const wt = await createWorktree(deps.shell, deps.repoRoot, deps.config.worktreeDir, id, deps.config.baseBranch);
  const state: RunState = {
    id, task, status: 'running', stage: 'plan', branch: wt.branch, worktree: wt.path,
    agentCalls: 0, reviewLoops: 0, costUsd: 0, stages: {}, history: [],
  };
  if (opts.source) state.source = opts.source;
  log(state, `created worktree ${wt.path}${opts.source ? ` for inbox task ${opts.source}` : ''}`);
  saveState(deps.repoRoot, state);
  return state;
}

/** Runs the end-of-run steps once a run is finished or blocked. */
export async function settle(state: RunState, deps: Deps): Promise<RunState> {
  if (state.status === 'done' || state.status === 'blocked') {
    await learn(state, deps);
    saveState(deps.repoRoot, state);
  }
  return state;
}
