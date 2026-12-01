## Skill: backend work
Applies when the change touches APIs, jobs, data or integrations.
- Validate input at the boundary; return errors the client can act on.
- Writes that can be retried must be idempotent; state transitions must be conditional.
- Treat external services as unreliable: timeouts, bounded retries, and a clear state when they fail.
- Migrations are backward compatible with the currently deployed code.
- Log and measure what you would need to debug this at 3 a.m.
