## Skill: implement a change safely
- Small, reviewable commits; one idea per commit.
- Keep public contracts stable unless the plan says otherwise; if a contract changes, update every caller and its tests.
- Handle the unhappy path explicitly: invalid input, timeouts, empty states, retries that must not double-apply.
- No secrets, no debug leftovers, no commented-out code.
