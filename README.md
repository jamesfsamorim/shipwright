# Shipwright

A staged, guarded agent workflow that takes a task from intake to a reviewed pull request, for frontend and backend work alike.

```
task ─▶ plan ─▶ [human approves] ─▶ implement ─▶ verify ─▶ review ─▶ pr ─▶ [human approves] ─▶ draft PR
                                       ▲            │          │
                                       └── fails ───┘          │
                                       └── changes requested ──┘
```

Each stage is a fresh Claude Code session with one persona, a few skills, the task, and the artifacts of earlier stages. Nothing carries over implicitly, so every stage can be inspected and rerun.

## Principles
- **Verify, don't trust.** A stage is finished when its artifact exists on disk, not when the agent says so. `verify` is plain code running the repo's own commands; no model decides whether tests pass.
- **Bounded.** Attempts per stage, review loops and total agent calls all have budgets. When one runs out, the run stops as `blocked` instead of burning tokens.
- **Humans own the irreversible steps.** The agent never pushes or merges. A human approves the plan and the PR draft; Shipwright pushes and opens a draft PR.
- **Isolated.** Every run gets its own git worktree and branch, so runs can go in parallel without touching your checkout.
- **Guarded.** A `PreToolUse` hook blocks writes outside the worktree, pushes, branch switches and destructive commands. It fails closed.
- **Resumable.** Run state is saved atomically after every transition.

## Usage
```bash
npm install && npm run build && npm link   # once

cd your-repo
shipwright init                  # writes shipwright.config.json; fill in "verify"
shipwright run task.md           # or: shipwright run "add a logout button to the header"
shipwright status <run-id>
shipwright approve <run-id>      # after reading .shipwright/runs/<id>/plan.md
shipwright resume <run-id>       # after fixing whatever blocked it
```

`shipwright.config.json`:
```json
{
  "baseBranch": "main",
  "verify": ["npm run lint", "npm run typecheck", "npm test"],
  "budgets": { "attemptsPerStage": 2, "agentCallsTotal": 12, "reviewLoops": 2 },
  "worktreeDir": "../.shipwright-worktrees"
}
```

## Layout
- `src/` the orchestrator (pipeline, state, worktrees, agent runner, CLI)
- `agents/` one persona per stage
- `skills/` reusable instructions composed into prompts (frontend, backend, tests, review...)
- `hooks/guard.mjs` the tool-call guard
- `docs/decisions/` why it works this way

Requires Node 20+, the `claude` CLI, and `gh` for opening PRs.
