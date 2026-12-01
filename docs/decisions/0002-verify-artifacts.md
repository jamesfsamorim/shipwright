# 0002. Stages are done when their artifacts exist, not when the agent says so

**Decision.** Each stage declares required files. The pipeline checks they exist before advancing; a missing artifact counts as a failed attempt. `verify` runs the repo's commands in code, with no model involved.

**Why.** Agents sometimes report success for work they did not finish. Checking the filesystem and exit codes is cheap and removes that whole class of silent failure.
