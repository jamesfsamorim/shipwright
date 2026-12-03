import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { advance, type Deps } from './pipeline.js';
import { createRun, newRunId, settle } from './run.js';
import type { RunState } from './types.js';

export function inboxDir(repoRoot: string): string {
  return join(repoRoot, '.shipwright', 'inbox');
}

function claimsDir(repoRoot: string): string {
  return join(repoRoot, '.shipwright', 'claims');
}

/** The claim key is the task's content, so the same task under two file names still runs once. */
export function claimKey(task: string): string {
  return createHash('sha256').update(task.trim()).digest('hex').slice(0, 16);
}

/**
 * Atomic claim: mkdir either creates the directory or fails because it exists,
 * so two watchers racing for the same task can never both win.
 */
export function tryClaim(repoRoot: string, key: string, runId: string, source: string): boolean {
  mkdirSync(claimsDir(repoRoot), { recursive: true });
  try {
    mkdirSync(join(claimsDir(repoRoot), key));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw err;
  }
  writeFileSync(join(claimsDir(repoRoot), key, 'claim.json'), JSON.stringify({ runId, source, at: new Date().toISOString() }, null, 2));
  return true;
}

export function pendingTasks(repoRoot: string): { file: string; task: string; key: string }[] {
  const dir = inboxDir(repoRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => {
      const task = readFileSync(join(dir, file), 'utf8');
      return { file, task, key: claimKey(task) };
    })
    .filter((t) => t.task.trim() && !existsSync(join(claimsDir(repoRoot), t.key)));
}

/**
 * One pass over the inbox: claim up to `maxParallel` new tasks, create their worktrees one at a time
 * (git does not like concurrent worktree adds), then advance the runs in parallel.
 */
export async function pollOnce(deps: Deps): Promise<RunState[]> {
  const started: RunState[] = [];
  for (const t of pendingTasks(deps.repoRoot)) {
    if (started.length >= deps.config.maxParallel) break;
    const id = newRunId();
    if (!tryClaim(deps.repoRoot, t.key, id, t.file)) continue;
    started.push(await createRun(t.task, deps, { id, source: t.file }));
  }
  return Promise.all(started.map(async (s) => settle(await advance(s, deps), deps)));
}
