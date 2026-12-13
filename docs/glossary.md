# Glossary

| Word | Meaning |
|---|---|
| **Brief** | What the agent is told about a task: problem, outcome, invariants, acceptance criteria and checks, built from the plan. |
| **Checkpoint** | A point where the owner approves before work goes on: the PRD, the plan, a release. |
| **Check** | A deterministic command that passes or fails, declared in the project config (formatting, lint, tests, build, custom rules). Also called a gate. |
| **Fast checks** | Only the checks and packages a change touches, run on the working tree while building. |
| **Full checks** | Every check that applies, run on a committed, clean tree. |
| **CTO** | The planning agent that owns how the product is built: architecture, SDLC, the plan and `tashfin.yaml`. |
| **Guard** | A built-in check that blocks edits to protected paths and changes that weaken other checks. |
| **Investigator** | A read-only agent that traces the root cause of repeated red rounds and writes a fix plan. |
| **Journey** | A milestone's closing end-to-end test that walks a user's path through the real running app. |
| **Kickoff** | The skill that starts a project: interview, research, docs, plan, config, two checkpoints, start. |
| **Lane** | One slot for a running task: its worktree, port block, compose project and warm build cache. |
| **Launcher** | The process that runs one task and owns the final check and landing. The trust boundary. |
| **Ladder** | The bounded sequence of fix rounds, one investigation and the final `stuck` outcome. |
| **Land** | Put a task's commit on `main` (squash), open a pull request, or keep the branch, per the land mode. |
| **Lean / thorough** | The two flows. Lean (default): one reviewer for normal tasks, short plan, `flow.fix_rounds` fix rounds (3 by default). Thorough: every lens, full checks before every round, one more fix round and a restart rung. |
| **Lens** | One angle of review: code, seams, tests, errors, async, perf, security, secrets, UI, docs, or a project-specific one. |
| **Milestone** | A group of tasks that ends with a closing task; it triggers a full end-to-end run. |
| **Plan** | The task file: ids, titles, dependencies, milestones, risk and acceptance criteria. |
| **Preset** | Default checks, caches and test runners for a stack (Rust, Node/TypeScript, Python). |
| **Product owner** | The planning agent that owns what is built and why: vision, personas, the PRD, the release plan. |
| **Queue** | The loop that picks ready tasks, starts lanes, retries once and writes the report. It ends when nothing more can start. |
| **Ready** | A task whose dependencies are all on the base branch (pull requests merged) and that nothing is running. |
| **Run directory** | Where one run's artifacts go, outside the repository. |
| **Stuck** | The honest outcome when the ladder runs out: not landed, with the reason. |
| **Tier** | How deep review goes for a task: normal or high, from the plan or from risk rules. |
| **Verdict** | A reviewer's pass or fail for one named commit. |
| **Watchdog** | Runs inside the dashboard. Restarts the queue when its heartbeat goes stale; the new queue adopts running lanes. |
