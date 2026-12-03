# AGENTS.md: working on Shipwright itself

- TypeScript, Node 20+, ESM. `npm test` must pass before every commit; tests use a fake agent, never a real model.
- The pipeline core (`src/pipeline.ts`) is pure orchestration: anything that talks to a model or a shell goes through the injected `AgentRunner` / `CommandRunner`.
- Changing a stage's contract (artifacts, gate, persona) means updating `src/stages.ts`, its persona in `agents/`, the tests, and a decision record in `docs/decisions/`.
- Personas and skills are prompts: keep them short, concrete and testable. Prefer a checklist over prose.
- New behaviour needs an end-to-end test in `test/e2e.test.ts` when it shows up in the CLI. Extend `test/fixtures/fake-agent.mjs` instead of adding mocks inside the pipeline.
