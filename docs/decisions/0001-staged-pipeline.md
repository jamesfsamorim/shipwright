# 0001. A fixed staged pipeline instead of one long agent session

**Decision.** Work moves through fixed stages (plan, implement, verify, review, pr), each a separate agent session with its own persona and a written artifact.

**Why.** One long session drifts, mixes concerns and is hard to audit or resume. Separate stages give a checkpoint after each step, let a human gate the plan before code is written, and make failures local: a bad review reruns review, not everything.

**Cost.** More sessions and re-reading of context. Mitigated by passing only the earlier artifacts, not whole transcripts.
