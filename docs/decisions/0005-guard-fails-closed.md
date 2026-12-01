# 0005. The tool-call guard fails closed

**Decision.** `hooks/guard.mjs` runs before every Bash/Write/Edit call. If it cannot parse the call, it blocks it.

**Why.** The guard is the last line between an agent and your filesystem or remote. A guard that silently allows on error gives a false sense of safety. The trade-off is occasional false blocks, which surface as a failed attempt with a clear message.
