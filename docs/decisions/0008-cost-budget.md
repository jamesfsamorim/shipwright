# 0008. A run has a cost budget, not just a call budget

**Decision.** Every agent result's reported cost is added to the run's `costUsd`. Before each agent call the pipeline compares it with `budgets.costUsdTotal` (default $10) and blocks the run if it has been reached.

**Why.** Call counts (0003) bound loops, but calls are not equally expensive: one stage on a large repo can cost more than ten small ones. The check runs before the call, so the budget can be overshot by at most one call, never by a loop.
