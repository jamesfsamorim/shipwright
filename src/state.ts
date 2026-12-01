import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunState } from './types.js';

export function runsDir(repoRoot: string): string {
  return join(repoRoot, '.shipwright', 'runs');
}

export function runDir(repoRoot: string, id: string): string {
  return join(runsDir(repoRoot), id);
}

/** Atomic write: a crash mid-write never leaves a half-written state file. */
export function saveState(repoRoot: string, state: RunState): void {
  const dir = runDir(repoRoot, state.id);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, 'state.json.tmp');
  writeFileSync(tmp, JSON.stringify(state, null, 2));
  renameSync(tmp, join(dir, 'state.json'));
}

export function loadState(repoRoot: string, id: string): RunState {
  const file = join(runDir(repoRoot, id), 'state.json');
  if (!existsSync(file)) throw new Error(`no run with id ${id}`);
  return JSON.parse(readFileSync(file, 'utf8')) as RunState;
}

export function listRuns(repoRoot: string): RunState[] {
  const dir = runsDir(repoRoot);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((id) => existsSync(join(dir, id, 'state.json')))
    .map((id) => loadState(repoRoot, id));
}

export function log(state: RunState, event: string): void {
  state.history.push({ at: new Date().toISOString(), event });
}
