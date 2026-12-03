export type StageName = 'plan' | 'implement' | 'verify' | 'review' | 'pr';

export type RunStatus =
  | 'running'
  | 'awaiting-approval'
  | 'blocked'
  | 'done'
  | 'failed';

export interface StageDef {
  name: StageName;
  /** Persona file in agents/ (omitted for deterministic stages). */
  persona?: string;
  /** Skill files in skills/ appended to the prompt. */
  skills: string[];
  /** Files (relative to the run dir) the stage MUST produce before the pipeline advances. */
  artifacts: string[];
  /** If true, the run pauses for a human `approve` after this stage. */
  gate: boolean;
}

export interface Budgets {
  /** Max agent attempts for a single stage before the run is blocked. */
  attemptsPerStage: number;
  /** Max agent calls across the whole run (hard cost ceiling). */
  agentCallsTotal: number;
  /** Max review → implement round trips. */
  reviewLoops: number;
  /** Max reported model spend (USD) for one run. Checked before every agent call. */
  costUsdTotal?: number;
}

export interface Config {
  baseBranch: string;
  /** Shell commands that must all exit 0 for `verify` to pass. */
  verify: string[];
  budgets: Budgets;
  /** Optional model override passed to the agent CLI. */
  model?: string;
  /** Where worktrees are created, relative to the repo root. */
  worktreeDir: string;
  /** `watch`: how many inbox tasks one poll may start at once. */
  maxParallel: number;
  /** After a run ends, ask an agent for lessons and feed them to future plans. */
  memory: boolean;
}

export interface StageRecord {
  attempts: number;
  lastError?: string;
}

export interface RunState {
  id: string;
  task: string;
  status: RunStatus;
  stage: StageName;
  branch: string;
  worktree: string;
  agentCalls: number;
  reviewLoops: number;
  stages: Partial<Record<StageName, StageRecord>>;
  /** Sum of the cost reported by every agent call in this run. */
  costUsd?: number;
  /** Inbox file this run was started from (watch mode). */
  source?: string;
  /** True once lessons from this run were saved, so they are never extracted twice. */
  learned?: boolean;
  history: { at: string; event: string }[];
}

export interface AgentResult {
  ok: boolean;
  output: string;
  costUsd?: number;
}

/** Anything that can run an agent turn. Injected so the pipeline is testable without a real model. */
export interface AgentRunner {
  run(input: AgentInput): Promise<AgentResult>;
}

export interface AgentInput {
  prompt: string;
  /** The run's worktree; the agent edits code only here. */
  cwd: string;
  /** Where the stage writes its artifacts (outside the worktree, never committed). */
  runDir: string;
  model?: string;
}

export interface CommandRunner {
  run(cmd: string, cwd: string): Promise<{ code: number; output: string }>;
}
