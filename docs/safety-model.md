# Safety model

Tashfin runs coding agents unattended on your machine, and it can land code on your main branch. This page says
plainly what that means, what the factory does to contain it, and what it does not do.

**In short:** by default (host mode) the agent runs with your user's permissions. The guard, the launcher's final
check and the independent review protect against an agent's mistakes and shortcuts: a skipped test, a silenced lint,
a claim that something passes when it does not. They are not a defence against an agent that deliberately sets out to
do harm. The container sandbox narrows what the agent can reach, but in 0.1.0 it is experimental and not yet a hard
security boundary.

## What the agent can do

The builder agent runs with permission prompts turned off, because nobody is there to answer them. Inside its
session it can:

- read and write files the operating system lets your user touch;
- run commands, including network access and package installs;
- use the tools and credentials your agent CLI is configured with.

**Treat a running factory like a trusted contractor at your keyboard.** Do not run it on a machine or account whose
secrets you would not give to one.

## How the factory contains it

| Control | What it does | Status |
|---|---|---|
| Worktree per task | The agent works on its own branch in its own checkout, not your working copy | in use |
| Ports, compose project and caches per lane | Lanes cannot clobber each other's services or builds | in use |
| No pushing, no merging by the agent | Only the launcher lands, and only in the configured mode | in use |
| Launcher's final check | Full checks on the exact commit that lands, plus a review verdict for it | in use |
| Guard | Rejects edits to protected paths and check-weakening changes | in use |
| Read-only reviewers and investigator | Agents that judge cannot change code | in use |
| Decisions boundary | Money, credentials, legal, brand and scope changes stop for you as `blocked` | with `flow.decide: owner` (the default). A rule the builder follows, not a check the code enforces |
| Land as pull request by default | A person (or your CI) sees every change before `main` | `tashfin init` writes `pr` when the project has a remote, else `main`; the queue refuses `--land none` |
| Protected paths on by default | CI config, the factory's config, acceptance tests | on; the guard rejects a task that touches them |
| Secrets files never read | `.env*`, key files and the like are denied to the agent session's read and write tools, and the guard rejects adding one; best effort against a shell command that reads them | on |
| Container sandbox | Optional: run each task's agent session in a container that sees its worktree, run directory and git objects, and only the environment it is given ([the sandbox](sandbox.md)) | **experimental** in 0.1.0; `sandbox:` in `tashfin.yaml` |

## What it does not do

- In the default host mode it does **not** sandbox the agent from your machine. A worktree is a convenience, not a
  security boundary. The agent can read files outside the worktree, use the network and run what your user can run.
- The guard, the final check and the review assume an agent that makes mistakes or takes shortcuts, not one that
  works against you. They do **not** stop a deliberately malicious agent.
- The container sandbox is **experimental** in 0.1.0. It keeps the agent away from your home directory, other
  projects and your shell's secrets, but it does not yet stop an agent inside it from tampering with the task's git
  data or its run directory in ways that can mislead the launcher. A fix is planned for 0.2.0. Until then, treat the
  sandbox as a way to narrow what the agent can reach, not as a security boundary.
- It does **not** make generated code safe. Checks and review lower the risk; they do not remove it. Keep your own
  CI and security scanning.
- It does **not** check your agent vendor's terms for automated use. That is yours to confirm; see
  [your account and Anthropic's terms](costs-and-usage-limits.md#your-account-and-anthropics-terms).

## Recommendations

1. Start with `--land pr` and read the first pull requests yourself.
2. Run the factory under a separate operating-system user, in a virtual machine, or on a machine you can wipe. The
   container sandbox helps, but is experimental in 0.1.0.
3. Keep production credentials off the machine. Use test fixtures and fakes for external services.
4. Put your CI configuration and acceptance tests on the protected list.
5. Write security rules for your project as checks, not only as prompt text.

## Reporting a problem

A way to make the guard pass a weakened check, land an unchecked commit, or reach outside a lane is a security bug.
Report it as described in [SECURITY.md](../SECURITY.md).
