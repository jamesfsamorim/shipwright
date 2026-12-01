import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { advance } from '../src/pipeline.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import type { AgentInput, AgentRunner, CommandRunner, Config, RunState } from '../src/types.js';

function fresh(stage: RunState['stage'] = 'plan'): { root: string; state: RunState } {
  const root = mkdtempSync(join(tmpdir(), 'sw-'));
  return {
    root,
    state: { id: 'r1', task: 't', status: 'running', stage, branch: 'b', worktree: root, agentCalls: 0, reviewLoops: 0, stages: {}, history: [] },
  };
}

/** Fake agent: writes the requested artifacts unless told to lie. */
function agent(opts: { lie?: boolean; review?: string[] } = {}): AgentRunner & { calls: number } {
  const reviews = [...(opts.review ?? [])];
  return {
    calls: 0,
    async run({ prompt, runDir }: AgentInput) {
      this.calls++;
      if (!opts.lie) {
        for (const a of ['plan.md', 'changes.md', 'review.md', 'pr.md']) {
          if (prompt.includes(join(runDir, a))) {
            writeFileSync(join(runDir, a), a === 'review.md' ? `verdict: ${reviews.shift() ?? 'approve'}` : 'ok');
          }
        }
      }
      return { ok: true, output: 'done' };
    },
  };
}

const shell = (codes: number[] = []): CommandRunner => ({ run: async () => ({ code: codes.shift() ?? 0, output: '' }) });
const cfg = (over: Partial<Config> = {}): Config => ({ ...DEFAULT_CONFIG, ...over, budgets: { ...DEFAULT_CONFIG.budgets, ...(over.budgets ?? {}) } });

test('plan stops at the human gate', async () => {
  const { root, state } = fresh();
  const s = await advance(state, { repoRoot: root, config: cfg(), agent: agent(), shell: shell() });
  assert.equal(s.status, 'awaiting-approval');
  assert.equal(s.stage, 'implement');
});

test('a full run ends waiting for approval of the PR draft', async () => {
  const { root, state } = fresh('implement');
  const s = await advance(state, { repoRoot: root, config: cfg(), agent: agent(), shell: shell() });
  assert.equal(s.status, 'awaiting-approval');
  assert.equal(s.stage, 'pr');
});

test('an agent that claims success without artifacts gets blocked by the attempt budget', async () => {
  const { root, state } = fresh();
  const a = agent({ lie: true });
  const s = await advance(state, { repoRoot: root, config: cfg(), agent: a, shell: shell() });
  assert.equal(s.status, 'blocked');
  assert.equal(a.calls, DEFAULT_CONFIG.budgets.attemptsPerStage);
});

test('a failing verify sends the run back to implement, then passes', async () => {
  const { root, state } = fresh('implement');
  const s = await advance(state, { repoRoot: root, config: cfg({ verify: ['npm test'] }), agent: agent(), shell: shell([1, 0]) });
  assert.equal(s.status, 'awaiting-approval');
  assert.equal(s.stage, 'pr');
  assert.equal(s.reviewLoops, 1);
  assert.ok(s.history.some((h) => h.event.includes('back to implement')));
});

test('review loops are capped', async () => {
  const { root, state } = fresh('implement');
  const s = await advance(state, {
    repoRoot: root,
    config: cfg({ budgets: { attemptsPerStage: 2, agentCallsTotal: 50, reviewLoops: 1 } }),
    agent: agent({ review: ['changes', 'changes', 'changes'] }),
    shell: shell(),
  });
  assert.equal(s.status, 'blocked');
  assert.match(s.history.at(-1)!.event, /review still requests changes/);
});

test('the total agent-call budget is a hard ceiling', async () => {
  const { root, state } = fresh('implement');
  const s = await advance(state, {
    repoRoot: root,
    config: cfg({ budgets: { attemptsPerStage: 5, agentCallsTotal: 2, reviewLoops: 5 } }),
    agent: agent({ review: ['changes', 'changes', 'changes'] }),
    shell: shell(),
  });
  assert.equal(s.status, 'blocked');
  assert.equal(s.agentCalls, 2);
});
