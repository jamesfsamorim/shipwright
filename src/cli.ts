#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { agentFromEnv, ShellRunner } from './agent.js';
import { CONFIG_FILE, DEFAULT_CONFIG, loadConfig } from './config.js';
import { inboxDir, pollOnce } from './inbox.js';
import { advance } from './pipeline.js';
import { createRun, settle } from './run.js';
import { listRuns, loadState, log, runDir, saveState } from './state.js';
import type { RunState } from './types.js';

const repoRoot = process.cwd();
const [cmd, arg] = process.argv.slice(2);

const usage = `shipwright <command>

  init                 write ${CONFIG_FILE} with defaults in the current repo
  run <task.md|text>   start a run: plan → (approve) → implement → verify → review → pr → (approve)
  watch [--once]       start a run for every new task in .shipwright/inbox/*.md (each task runs once)
  approve <run-id>     pass a human gate and continue
  resume <run-id>      continue a blocked or interrupted run (resets the current stage's attempts)
  status [run-id]      list runs, or show one run's history`;

async function main() {
  const shell = new ShellRunner();
  const deps = () => ({ repoRoot, config: loadConfig(repoRoot), agent: agentFromEnv(), shell });

  switch (cmd) {
    case 'init': {
      if (existsSync(CONFIG_FILE)) return console.log(`${CONFIG_FILE} already exists`);
      writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2) + '\n');
      return console.log(`wrote ${CONFIG_FILE}. Fill in "verify" with your test/lint/typecheck commands.`);
    }
    case 'run': {
      if (!arg) return console.log(usage);
      const task = existsSync(arg) ? readFileSync(arg, 'utf8') : arg;
      const d = deps();
      return report(await settle(await advance(await createRun(task, d), d), d));
    }
    case 'watch': {
      const once = process.argv.includes('--once');
      const every = Number(process.env.SHIPWRIGHT_POLL_SECONDS ?? 15) * 1000;
      mkdirSync(inboxDir(repoRoot), { recursive: true });
      if (!once) console.log(`watching ${inboxDir(repoRoot)} every ${every / 1000}s (Ctrl-C to stop)`);
      for (;;) {
        const runs = await pollOnce(deps());
        for (const r of runs) report(r);
        if (once) {
          if (!runs.length) console.log('no new tasks');
          return;
        }
        await new Promise((r) => setTimeout(r, every));
      }
    }
    case 'approve': {
      const state = loadState(repoRoot, need(arg));
      if (state.status !== 'awaiting-approval') return console.log(`run ${state.id} is ${state.status}, nothing to approve`);
      log(state, 'approved by human');
      if (state.stage === 'pr') {
        // Final gate: the human approved the PR draft. Shipwright (not the agent) pushes and opens it.
        const url = await openPullRequest(shell, state, loadConfig(repoRoot).baseBranch);
        state.status = 'done';
        log(state, `opened draft PR ${url}`);
        saveState(repoRoot, state);
        return report(await settle(state, deps()));
      }
      state.status = 'running';
      saveState(repoRoot, state);
      const d = deps();
      return report(await settle(await advance(state, d), d));
    }
    case 'resume': {
      const state = loadState(repoRoot, need(arg));
      if (state.status === 'done') return console.log(`run ${state.id} is already done`);
      state.status = 'running';
      state.stages[state.stage] = { attempts: 0 };
      log(state, 'resumed by human');
      saveState(repoRoot, state);
      const d = deps();
      return report(await settle(await advance(state, d), d));
    }
    case 'status': {
      if (arg) {
        const s = loadState(repoRoot, arg);
        console.log(`${s.id}  ${s.status}  stage=${s.stage}  agent calls=${s.agentCalls}  cost=$${(s.costUsd ?? 0).toFixed(2)}  branch=${s.branch}`);
        for (const h of s.history) console.log(`  ${h.at}  ${h.event}`);
        return;
      }
      for (const s of listRuns(repoRoot)) console.log(`${s.id}  ${s.status.padEnd(17)} ${s.stage}`);
      return;
    }
    default:
      console.log(usage);
  }
}

async function openPullRequest(shell: ShellRunner, s: RunState, base: string): Promise<string> {
  const draft = readFileSync(join(runDir(repoRoot, s.id), 'pr.md'), 'utf8');
  const [first = '', ...rest] = draft.split('\n');
  const title = first.replace(/^#+\s*/, '').trim() || `shipwright ${s.id}`;
  const bodyFile = join(runDir(repoRoot, s.id), 'pr-body.md');
  writeFileSync(bodyFile, rest.join('\n').trim());
  const push = await shell.run(`git push -u origin ${s.branch}`, s.worktree);
  if (push.code !== 0) throw new Error(`push failed: ${push.output}`);
  const gh = process.env.SHIPWRIGHT_GH ?? 'gh';
  const pr = await shell.run(`${gh} pr create --draft --base ${base} --head ${s.branch} --title ${JSON.stringify(title)} --body-file "${bodyFile}"`, s.worktree);
  if (pr.code !== 0) throw new Error(`gh pr create failed: ${pr.output}`);
  return pr.output.trim().split('\n').at(-1) ?? '';
}

function need(id: string | undefined): string {
  if (!id) throw new Error('missing run id');
  return id;
}

function report(s: RunState) {
  const last = s.history.at(-1)?.event ?? '';
  console.log(`run ${s.id}: ${s.status} at ${s.stage} (${last})`);
  console.log(`artifacts: ${resolve(join(repoRoot, '.shipwright', 'runs', s.id))}`);
  if (s.status === 'awaiting-approval') console.log(`review the artifacts, then: shipwright approve ${s.id}`);
  if (s.status === 'blocked') console.log(`fix the cause, then: shipwright resume ${s.id}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
