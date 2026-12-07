# The container sandbox

By default a task's agent session runs on your machine with your user's rights: it can read anything you can. With
`sandbox:` in `tashfin.yaml`, the launcher runs the session in a container instead.

## What the session sees

| Inside the container | How |
|---|---|
| The task's worktree | read-write, at the same path as on the host |
| The repository's git directory | read-write (commits write objects there), not the main checkout's working files |
| The run directory | read-write; the session's home (`sandbox-home/`) lives in it, so a resumed session finds its history |
| The lane directory (build caches) and the machine lock directory | read-write |
| Tashfin itself | read-only: the gate runs from it |
| Your extra `mounts` | read-only unless `readonly: false` |
| Environment | the lane's variables, `RUN`/`TASK`/`GATE`, your git name and email, and only the names in `pass_env` |

Not inside: your home directory, other projects, the main checkout's untracked files (where `.env` files live), SSH
keys, cloud credentials, and every other variable of your shell.

## What it does not change

The launcher still runs outside the container. It re-runs every check on the commit that lands and does the landing
itself ([ADR 3](adr/0003-launcher-is-the-trust-boundary.md)). The sandbox limits what a session can read and damage
while it works; it is not what decides that code is good.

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

The end-to-end checks the launcher runs are outside the container and start the stack as before. If the agent itself
must start the stack while it works, set `docker_socket: true`. That mounts the container runtime's socket, and with
it the agent can start any container on your machine, including one that mounts your home directory. Use it only with
an image you trust, and know that the sandbox is then a convenience, not a boundary.
