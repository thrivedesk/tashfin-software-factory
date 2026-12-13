# The container sandbox

> **Experimental in 0.1.0.** The sandbox narrows what the agent can reach: your home directory, other projects and
> your shell's secrets stay outside. It is not yet a hard security boundary: it does not yet stop an agent inside it
> from tampering with the task's git data or its run directory in ways that can mislead the launcher. A fix is planned
> for 0.2.0. Use it to reduce the blast radius of mistakes, and read [the safety model](safety-model.md).

By default a task's agent session runs on your machine with your user's rights: it can read anything you can, and
the launcher's final check runs the project's tests (code the agent wrote) on your machine too. With `sandbox:` in
`tashfin.yaml`, both run in a container instead.

## What the session sees

| Inside the container | How |
|---|---|
| The task's worktree | read-write, at the same path as on the host |
| The repository's git directory | read-only, except what a commit writes (`objects`, `refs`, `logs`, the worktree's own admin folder). Hooks and config stay read-only, so nothing a session does can make git on the host run its code. Not the main checkout's working files |
| The run directory | read-write; the session's home (`sandbox-home/`) lives in it, so a resumed session finds its history |
| The lane directory (build caches) and the machine lock directory | read-write |
| Tashfin itself | read-only: the gate runs from it |
| Your extra `mounts` | read-only unless `readonly: false` |
| Environment | the lane's variables, `RUN`/`TASK`/`GATE`, your git name and email, and only the names in `pass_env`, passed in an env file the container cannot see (never on a command line) |

Not inside: your home directory, other projects, the main checkout's untracked files (where `.env` files live), SSH
keys, cloud credentials, and every other variable of your shell.

## What the launcher does around it

- The final check on the commit that lands runs in the same image with the same mounts: the agent's code never runs
  on your machine. The launcher reads its result and lands outside ([ADR 3](adr/0003-launcher-is-the-trust-boundary.md)).
- The container runtime runs with your own environment; its config and credential helpers are never in a folder the
  container can write.
- Git on the host runs with hooks and fsmonitor off for a sandboxed task.
- The final check never commits, so for it the whole git directory is read-only.
- After each session and each final check the launcher compares what git on the host trusts about the worktree (its
  `.git` file, and `commondir`, `gitdir` and `config.worktree` in its admin folder; a symlink counts as a change) with
  what it was before, read from the same paths. A change is put back (each file removed, then rewritten, so a planted
  link is never followed), and the run ends with nothing landed.

## Its limits

- It is experimental (see the note at the top): it is not yet a defence against a session that means harm.
- A session that means harm can still write a test that lies about its own result inside the container: the final
  check is only as honest as the code it runs. The sandbox keeps that code off your machine and away from your
  secrets; landing as pull requests (`land.mode: pr`) keeps a person between the agent and `main`.
- The network is open: a session can send what it can read (its worktree) to the internet.
- `docker_socket: true` gives the session your container runtime, and with it your machine. See below.

The network is open by default (`bridge`): the agent needs its API. `none` cuts it off from its own model and is only
useful with a local one. `host` lets it reach services it starts on the lane's ports from the host.

## Setting it up

1. Build an image with the agent CLI, `bun`, `git` and your project's toolchain: start from
   [`examples/sandbox/Dockerfile`](../examples/sandbox/Dockerfile).
2. Give the agent a credential it can use without your keychain: `claude setup-token` prints a token; export it as
   `CLAUDE_CODE_OAUTH_TOKEN` in the shell that runs `tashfin start` (or use `ANTHROPIC_API_KEY`).
3. Add the `sandbox:` block ([`examples/sandbox/tashfin.yaml`](../examples/sandbox/tashfin.yaml)) and run one task:
   `tashfin run <ID>`. The run's `log.jsonl` has a `sandbox` line with the image.

`runtime` is `docker` by default; `podman` works the same way.

## Projects with a compose stack

The final check runs in the container, so checks that start a compose stack need the container runtime there. With
`docker_socket: false` (the default) leave the stack's checks to CI, or set `docker_socket: true`. That mounts the container runtime's socket, and with
it the agent can start any container on your machine, including one that mounts your home directory. Use it only with
an image you trust, and know that the sandbox is then a convenience, not a boundary.
