import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from './types.js';

export const DEFAULT_CONFIG: Config = {
  baseBranch: 'main',
  verify: [],
  budgets: { attemptsPerStage: 2, agentCallsTotal: 12, reviewLoops: 2, costUsdTotal: 10 },
  worktreeDir: '../.shipwright-worktrees',
  maxParallel: 2,
  memory: true,
};

export const CONFIG_FILE = 'shipwright.config.json';

export function loadConfig(repoRoot: string): Config {
  const file = join(repoRoot, CONFIG_FILE);
  if (!existsSync(file)) return DEFAULT_CONFIG;
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<Config>;
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    budgets: { ...DEFAULT_CONFIG.budgets, ...(raw.budgets ?? {}) },
  };
}
