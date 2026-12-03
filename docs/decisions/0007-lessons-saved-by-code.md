# 0007. Lessons are written by an agent and saved by code

**Decision.** When a run ends (`done` or `blocked`), one agent call writes `lessons.md` in the run folder. Shipwright checks the file exists and copies it into `.shipwright/memory/`. Only the `plan` stage receives the newest lessons, capped at 4,000 characters.

**Why.** Judgement (what was worth learning) is the model's job; the required action (persisting it) is code's job, same as everywhere else in Shipwright. The agent keeps write access only to its worktree and run folder. Lessons go to the planner because that is where they change decisions; giving them to every stage would just spend tokens. The cap keeps memory from crowding the task out of the prompt.

**Trade-off.** Lessons are not curated beyond the cap; old ones fall off by age. A run is learned from at most once (`learned: true`).
