# Launch checklist

What must be true before this repository goes public. Items marked **owner** are decisions only the owner makes.

## Decisions (owner)

- [x] **Licence.** MIT, chosen 2026-12-07 ([licensing](licensing.md)); `LICENSE` added.
- [ ] **Name.** "Software factory" is shared with Factory AI, Mastra Factory and Warp Factories. Confirm "Tashfin
      Software Factory", check the package name (`tashfin` on npm) and trademark search.
- [ ] **Ownership of ported code.** Tashfin was ported from an earlier internal pipeline. Confirm the right to publish
      that code under MIT, and that the copyright line in `LICENSE` names the right holder (a person or a company).
- [ ] **Agent vendor terms.** Confirm the agent vendor's terms allow automated, unattended and commercial use as the
      factory does it.
- [ ] **Business model** around the open code, if any: support, a hosted offer, services.
- [ ] **Contacts.** An address for code of conduct reports and security reports, or confirm GitHub private
      vulnerability reporting alone.

## Repository

- [x] Secret scan of the full history, clean: gitleaks 8.24.3, 33 commits, no leaks (2026-12-09). Run it again on
      the final history before going public.
- [x] No personal paths, emails or first-project details in code, docs or history (searched 2026-12-09; commits
      carry the owner's GitHub address as author, by the owner's choice).
- [ ] Private vulnerability reporting turned on; branch protection on `main`; required checks set.
- [ ] Issue labels created (`bug`, `enhancement`, `docs`, `good first issue`, `help wanted`, `question`, `security`).
- [ ] Topics and description set; social preview image.
- [ ] CI green (type check, tests on macOS and Linux, docs link and command check in the tests). While private,
      GitHub Actions are paused (manual only) and CI runs locally (`bun run ci` on macOS and Linux, `bun run
      release`); when the repository goes public, put the push, pull request and tag triggers back in
      `.github/workflows/` and get both systems green there.

## Product

- [ ] Milestones M1 to M4 exit criteria met ([ROADMAP.md](../ROADMAP.md)).
- [ ] Quick start tried by someone who has not seen the project. Done by an agent session with no context on
      2026-12-09 (installed from the tarball, landed the first task in about 2.5 minutes; findings fixed); a person
      outside the project still to do it.
- [ ] Safety model reviewed against the shipped defaults.
- [ ] First release tagged, `CHANGELOG.md` updated.

## Announcement

- [ ] Write-up: the problem, the design choices (ADRs 2 to 4), the first project's numbers, honest limits.
- [ ] Demo: a recording of a small plan landing unattended.
- [ ] Where: the owner's channels, relevant communities.
