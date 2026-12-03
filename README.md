# Shipwright

[![CI](https://github.com/jamesfsamorim/shipwright/actions/workflows/ci.yml/badge.svg)](https://github.com/jamesfsamorim/shipwright/actions/workflows/ci.yml)

A staged, guarded agent workflow that takes a task from intake to a reviewed pull request, for frontend and backend work alike.

```
task ─▶ plan ─▶ [human approves] ─▶ implement ─▶ verify ─▶ review ─▶ pr ─▶ [human approves] ─▶ draft PR
                                       ▲            │          │
                                       └── fails ───┘          │
                                       └── changes requested ──┘
```

Each stage is a fresh Claude Code session with one persona, a few skills, the task, and the artifacts of earlier stages. Nothing carries over implicitly, so every stage can be inspected and rerun.

## What a run looks like
Real output from the CLI (agent and `gh` faked, as in the end-to-end tests):

```console
$ shipwright run "Add a feature file"
run 2026-12-03-ab2eed: awaiting-approval at implement (waiting for human approval after plan)
review the artifacts, then: shipwright approve 2026-12-03-ab2eed

$ shipwright approve 2026-12-03-ab2eed      # plan reviewed
run 2026-12-03-ab2eed: awaiting-approval at pr (waiting for human approval after pr)

$ shipwright approve 2026-12-03-ab2eed      # PR draft reviewed
run 2026-12-03-ab2eed: done at pr (lessons saved to shared memory)

$ shipwright status 2026-12-03-ab2eed
2026-12-03-ab2eed  done  stage=pr  agent calls=5  cost=$2.10  branch=shipwright/2026-12-03-ab2eed
  created worktree ../worktrees/2026-12-03-ab2eed
  plan done
  waiting for human approval after plan
  approved by human
  implement done
  verify done
  review done
  pr done
  waiting for human approval after pr
  approved by human
  opened draft PR https://github.test/acme/app/pull/1
  lessons saved to shared memory
```

Every stage leaves its artifacts in `.shipwright/runs/<id>/` (`plan.md`, `changes.md`, `verify.log`, `review.md`, `pr.md`, `state.json`), so you can read exactly what each agent did and why.

## Principles
- **Verify, don't trust.** A stage is finished when its artifact exists on disk, not when the agent says so. `verify` is plain code running the repo's own commands; no model decides whether tests pass.
- **Bounded.** Attempts per stage, review loops and total agent calls all have budgets. When one runs out, the run stops as `blocked` instead of burning tokens.
- **Humans own the irreversible steps.** The agent never pushes or merges. A human approves the plan and the PR draft; Shipwright pushes and opens a draft PR.
- **Isolated.** Every run gets its own git worktree and branch, so runs can go in parallel without touching your checkout.
- **Guarded.** A `PreToolUse` hook blocks writes outside the worktree, pushes, branch switches and destructive commands. It fails closed.
- **Resumable.** Run state is saved atomically after every transition.
- **Claimed once.** In watch mode every task is claimed atomically before it runs, so a duplicate task or a second watcher never starts the same work twice.
- **Learns.** When a run ends, an agent writes short lessons; plain code saves them, and the next planner reads them.
- **Cost-capped.** Reported spend is summed per run and checked before every agent call.

## Usage
```bash
npm install && npm run build && npm link   # once

cd your-repo
shipwright init                  # writes shipwright.config.json; fill in "verify"
shipwright run task.md           # or: shipwright run "add a logout button to the header"
shipwright status <run-id>
shipwright approve <run-id>      # after reading .shipwright/runs/<id>/plan.md
shipwright resume <run-id>       # after fixing whatever blocked it
shipwright watch                 # runs every new .shipwright/inbox/*.md, each task once
```

### Watch mode
Drop task files into `.shipwright/inbox/` (by hand, from a script, or from your issue tracker). Each poll claims up to `maxParallel` new tasks and starts them. A claim is an atomic `mkdir` keyed by a hash of the task's content: the same task in two files, a repeated poll, or two watchers racing for it all end in exactly one run. Claims live in `.shipwright/claims/<key>/claim.json` with the run id.

### Lessons
After a run is `done` or `blocked`, one agent call reads the run's history and writes up to five lessons to the run folder. Shipwright checks the file exists, copies it to `.shipwright/memory/`, and gives the newest lessons (capped at 4,000 characters) to future `plan` stages. Turn it off with `"memory": false`.

`shipwright.config.json`:
```json
{
  "baseBranch": "main",
  "verify": ["npm run lint", "npm run typecheck", "npm test"],
  "budgets": { "attemptsPerStage": 2, "agentCallsTotal": 12, "reviewLoops": 2, "costUsdTotal": 10 },
  "worktreeDir": "../.shipwright-worktrees",
  "maxParallel": 2,
  "memory": true
}
```

Environment:
- `SHIPWRIGHT_AGENT` runs any command as the agent instead of `claude` (prompt on stdin; JSON `{ok, output, costUsd}` or plain text on stdout).
- `SHIPWRIGHT_GH` replaces the `gh` binary used to open the draft PR.
- `SHIPWRIGHT_POLL_SECONDS` sets the watch interval (default 15).

## Tests
`npm test` runs three layers, none of them calling a real model:
- **pipeline**: the state machine with an in-memory fake agent (gates, budgets, review loops).
- **guard**: the hook itself, fed real tool calls (allowed writes, blocked commands, fails closed).
- **end-to-end**: the real CLI against a throwaway git repo with a remote, real worktrees and the real `verify` step; only the agent and `gh` are fakes (`test/fixtures/`). It covers the full run to an opened PR, lessons reaching the next planner, watch-mode claims (including two racing watchers), blocking an agent that lies about its artifacts, and the cost budget.

## Layout
- `src/` the orchestrator (pipeline, state, worktrees, agent runner, CLI)
- `agents/` one persona per stage
- `skills/` reusable instructions composed into prompts (frontend, backend, tests, review...)
- `hooks/guard.mjs` the tool-call guard
- `docs/decisions/` why it works this way

Requires Node 20+, the `claude` CLI, and `gh` for opening PRs.
