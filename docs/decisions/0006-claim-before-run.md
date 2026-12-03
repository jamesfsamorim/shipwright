# 0006. Claim a task before running it

**Decision.** Watch mode claims every inbox task with an atomic `mkdir` under `.shipwright/claims/`, keyed by a hash of the task's content, before it creates a worktree or calls an agent. A task whose claim exists is skipped.

**Why.** A poller sees the same task many times, and two pollers can see it at once. Without a claim, the same work runs twice and costs twice; a duplicate review is the classic case. Keying by content, not file name, also catches the same task filed twice. `mkdir` is atomic on every filesystem we care about, so no lock server is needed.

**Trade-off.** A claimed task whose run crashed before creating its worktree stays claimed. That is deliberate: a human looks at it and deletes the claim, instead of the system retrying blindly.
