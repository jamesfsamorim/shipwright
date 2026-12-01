import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CommandRunner } from './types.js';

/** One worktree and branch per run, so parallel runs never touch each other or the main checkout. */
export async function createWorktree(shell: CommandRunner, repoRoot: string, worktreeDir: string, id: string, base: string) {
  const parent = resolve(repoRoot, worktreeDir);
  mkdirSync(parent, { recursive: true });
  const path = resolve(parent, id);
  const branch = `shipwright/${id}`;
  const { code, output } = await shell.run(`git worktree add -b ${branch} "${path}" ${base}`, repoRoot);
  if (code !== 0) throw new Error(`could not create worktree: ${output}`);
  return { path, branch };
}
