# 0004. Humans approve the plan and the PR; the agent never pushes

**Decision.** Two human gates: after `plan` and after `pr`. The guard blocks `git push`, PR merge/close and branch switches inside agent sessions. After the final approval, Shipwright itself pushes the branch and opens a draft PR.

**Why.** Approving a plan is the cheapest point to catch a wrong direction. Pushing and opening PRs is visible to the team, so it stays behind an explicit human decision.
