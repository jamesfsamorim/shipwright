import type { StageDef, StageName } from './types.js';

/**
 * The fixed shape of every run. Order matters; `review` can send the run back to `implement`.
 * Deterministic stages (verify) have no persona: code decides, not a model.
 */
export const STAGES: StageDef[] = [
  { name: 'plan', persona: 'planner', skills: ['plan-task', 'read-codebase'], artifacts: ['plan.md'], gate: true },
  { name: 'implement', persona: 'implementer', skills: ['implement-change', 'frontend', 'backend', 'write-tests'], artifacts: ['changes.md'], gate: false },
  { name: 'verify', skills: [], artifacts: ['verify.log'], gate: false },
  { name: 'review', persona: 'reviewer', skills: ['review-diff'], artifacts: ['review.md'], gate: false },
  { name: 'pr', persona: 'shipper', skills: ['open-pr'], artifacts: ['pr.md'], gate: true },
];

export function stageDef(name: StageName): StageDef {
  const def = STAGES.find((s) => s.name === name);
  if (!def) throw new Error(`unknown stage: ${name}`);
  return def;
}

export function nextStage(name: StageName): StageName | null {
  const i = STAGES.findIndex((s) => s.name === name);
  return STAGES[i + 1]?.name ?? null;
}
