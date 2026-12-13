# Security policy

Tashfin runs coding agents on your machine and can land code on a main branch, so security problems in it can reach
every project that uses it. Thank you for reporting them responsibly.

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | yes |
| older | no |

Security fixes go into the latest 0.1.x release.

## Reporting a vulnerability

**Do not open a public issue, discussion or pull request for a vulnerability.** Report it privately through GitHub:
the repository's **Security** tab, then **Report a vulnerability** (GitHub's private vulnerability reporting).
Include:

- what an attacker (or a misbehaving agent) can do, and under which configuration;
- steps to reproduce, ideally a minimal repository and `tashfin.yaml`;
- the version (`tashfin --version`) or commit.

What happens next:

- We acknowledge your report within **7 days**.
- For a high-severity problem, we aim to release a fix within **30 days** of the report. We agree the disclosure date
  with you.
- Credit is given in the advisory unless you prefer otherwise.

## What counts

In scope, among others:

- landing a commit the launcher did not fully check, or a review verdict applied to a different commit;
- passing the guard with a weakened check or an edit to a protected path;
- an agent reaching outside its lane (another lane's worktree, ports or files) through the factory's own behaviour;
- the factory reading or logging files on the secrets list, or leaking credentials into run records;
- the dashboard exposing data or control beyond the local machine.

Out of scope: what an agent can do with the permissions the [safety model](docs/safety-model.md) says it has (in the
default host mode, your user's permissions), the limits of the experimental container sandbox that the safety model
already lists, and bugs in the agent CLI or a project's own checks (report those to their owners).
