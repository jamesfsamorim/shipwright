## Skill: review a diff
Checklist, in priority order:
1. Does it do what the plan says, and nothing surprising beyond it?
2. Correctness: off-by-one, null/undefined, async races, error handling, retries.
3. Security: authz checks, injection, secrets, PII in logs.
4. Contracts: API shapes, events and DB schema still match every consumer.
5. Tests: would they catch a regression of this change?
6. Simplicity: is there a smaller way to get the same result?
