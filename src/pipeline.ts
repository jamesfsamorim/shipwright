import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { memoryDigest } from './memory.js';
import { buildPrompt } from './prompt.js';
import { nextStage, stageDef } from './stages.js';
import { log, runDir, saveState } from './state.js';
import type { AgentRunner, CommandRunner, Config, RunState, StageName } from './types.js';

export interface Deps {
  repoRoot: string;
  config: Config;
  agent: AgentRunner;
  shell: CommandRunner;
}

/**
 * Advances a run until it finishes, fails, hits a human gate, or exhausts a budget.
 * Every transition is persisted, so a crash or Ctrl-C resumes from the last saved stage.
 */
export async function advance(state: RunState, deps: Deps): Promise<RunState> {
  while (state.status === 'running') {
    const def = stageDef(state.stage);
    const rec = (state.stages[state.stage] ??= { attempts: 0 });
    const dir = runDir(deps.repoRoot, state.id);
    mkdirSync(dir, { recursive: true });

    if (rec.attempts >= deps.config.budgets.attemptsPerStage) {
      return block(state, deps, `stage ${state.stage} used all ${rec.attempts} attempts: ${rec.lastError ?? ''}`);
    }
    if (def.persona && state.agentCalls >= deps.config.budgets.agentCallsTotal) {
      return block(state, deps, `run used its total budget of ${state.agentCalls} agent calls`);
    }
    const costCap = deps.config.budgets.costUsdTotal;
    if (def.persona && costCap !== undefined && (state.costUsd ?? 0) >= costCap) {
      return block(state, deps, `run spent $${(state.costUsd ?? 0).toFixed(2)}, its cost budget is $${costCap.toFixed(2)}`);
    }

    rec.attempts += 1;
    const result = def.name === 'verify' ? await runVerify(state, deps, dir) : await runAgentStage(state, deps, dir);

    if (result.ok && 'rerouted' in result) {
      saveState(deps.repoRoot, state);
      continue;
    }
    if (!result.ok) {
      rec.lastError = result.error;
      log(state, `${state.stage} attempt ${rec.attempts} failed: ${result.error}`);
      saveState(deps.repoRoot, state);
      continue;
    }

    // Verify, don't trust: a stage is done only when its artifacts exist on disk.
    const missing = def.artifacts.filter((a) => !existsSync(join(dir, a)));
    if (missing.length) {
      rec.lastError = `missing artifacts: ${missing.join(', ')}`;
      log(state, `${state.stage} claimed success but ${rec.lastError}`);
      saveState(deps.repoRoot, state);
      continue;
    }

    log(state, `${state.stage} done`);

    if (state.stage === 'review' && reviewRequestsChanges(dir)) {
      if (state.reviewLoops >= deps.config.budgets.reviewLoops) {
        return block(state, deps, `review still requests changes after ${state.reviewLoops} loops`);
      }
      state.reviewLoops += 1;
      moveTo(state, 'implement');
      saveState(deps.repoRoot, state);
      continue;
    }

    const next = nextStage(state.stage);
    if (def.gate) {
      state.status = 'awaiting-approval';
      log(state, `waiting for human approval after ${state.stage}`);
      if (next) moveTo(state, next);
    } else if (next) {
      moveTo(state, next);
    } else {
      state.status = 'done';
    }
    saveState(deps.repoRoot, state);
  }
  return state;
}

async function runAgentStage(state: RunState, deps: Deps, dir: string) {
  const def = stageDef(state.stage);
  const feedback = state.stage === 'implement' ? readIf(join(dir, 'review.md')) || readIf(join(dir, 'verify.log')) : undefined;
  // Lessons from earlier runs only go to the planner: that is where they change decisions.
  const lessons = state.stage === 'plan' && deps.config.memory ? memoryDigest(deps.repoRoot) : '';
  state.agentCalls += 1;
  const res = await deps.agent.run({ prompt: buildPrompt(def, state, dir, feedback, lessons), cwd: state.worktree, runDir: dir, model: deps.config.model });
  state.costUsd = (state.costUsd ?? 0) + (res.costUsd ?? 0);
  return res.ok ? { ok: true as const } : { ok: false as const, error: res.output.slice(0, 300) };
}

/** Deterministic: the repo's own commands decide. A failure sends the run back to implement. */
async function runVerify(state: RunState, deps: Deps, dir: string) {
  const lines: string[] = [];
  for (const cmd of deps.config.verify) {
    const { code, output } = await deps.shell.run(cmd, state.worktree);
    lines.push(`$ ${cmd}\n${output.trim()}\n(exit ${code})`);
    if (code !== 0) {
      writeFileSync(join(dir, 'verify.log'), lines.join('\n\n'));
      if (state.reviewLoops >= deps.config.budgets.reviewLoops) return { ok: false as const, error: `verify failed: ${cmd}` };
      state.reviewLoops += 1;
      moveTo(state, 'implement');
      log(state, `verify failed on "${cmd}", back to implement`);
      return { ok: true as const, rerouted: true as const };
    }
  }
  writeFileSync(join(dir, 'verify.log'), lines.join('\n\n') || 'no verify commands configured');
  return { ok: true as const };
}

function reviewRequestsChanges(dir: string): boolean {
  return /^verdict:\s*changes/im.test(readIf(join(dir, 'review.md')));
}

function moveTo(state: RunState, stage: StageName) {
  state.stage = stage;
  state.stages[stage] = { attempts: 0 };
}

function block(state: RunState, deps: Deps, reason: string): RunState {
  state.status = 'blocked';
  log(state, `blocked: ${reason}`);
  saveState(deps.repoRoot, state);
  return state;
}

function readIf(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}
