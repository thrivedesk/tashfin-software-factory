# Security policy

Tashfin runs coding agents with wide permissions and can land code on a main branch, so security problems in it can
reach every project that uses it. Thank you for reporting them responsibly.

## Supported versions

There is no release yet. Once there is, the latest minor release gets security fixes.

| Version | Supported |
|---|---|
| unreleased (`main`) | yes |

## Reporting a vulnerability

**Do not open a public issue.** Use GitHub's private vulnerability reporting: the repository's **Security** tab,
then **Report a vulnerability**. (While the repository is private, GitHub does not offer this; contact the
maintainer listed in [GOVERNANCE.md](GOVERNANCE.md) directly.) Include:

- what an attacker (or a misbehaving agent) can do, and under which configuration;
- steps to reproduce, ideally a minimal repository and `tashfin.yaml`;
- the version or commit.

We aim to acknowledge a report within 3 working days and to agree a disclosure date with you. Credit is given in the
advisory unless you prefer otherwise.

## What counts

In scope, among others:

- landing a commit the launcher did not fully check, or a review verdict applied to a different commit;
- passing the guard with a weakened check or an edit to a protected path;
- an agent reaching outside its lane (another lane's worktree, ports or files) through the factory's own behaviour;
- the factory reading or logging files on the secrets list, or leaking credentials into run records;
- the dashboard exposing data or control beyond the local machine.

Out of scope: what an agent can do with the permissions the [safety model](docs/safety-model.md) says it has, and
bugs in the agent CLI or a project's own checks (report those to their owners).
