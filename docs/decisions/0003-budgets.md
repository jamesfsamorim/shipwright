# 0003. Every loop has a budget

**Decision.** Three limits: attempts per stage, review/verify loops back to implement, and total agent calls per run. Exhausting any of them sets the run to `blocked` and waits for a human.

**Why.** Retry loops between an implementer and a reviewer can run forever and cost real money. A blocked run with a clear reason is cheaper and more useful than an unbounded one.
