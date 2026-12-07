# Launch checklist

What must be true before this repository goes public. Items marked **owner** are decisions only the owner makes.

## Decisions (owner)

- [ ] **Licence.** Intended model: free for non-commercial use, paid for commercial use. MIT does not do that (it
      makes commercial use free); see [licensing](licensing.md) for the options (recommended: PolyForm
      Noncommercial + a commercial licence). Add `LICENSE`, `COMMERCIAL.md`, a CLA, and update the README.
- [ ] **Commercial licence terms and price**, and where to buy.
- [ ] **Name.** "Software factory" is shared with Factory AI, Mastra Factory and Warp Factories. Confirm "Tashfin
      Software Factory", check the package name (`tashfin` on npm) and trademark search.
- [ ] **Ownership of ported code.** Tashfin was ported from an earlier internal pipeline. Confirm the right to publish
      that code under the chosen licence.
- [ ] **Agent vendor terms.** Confirm the agent vendor's terms allow automated, unattended and commercial use as the
      factory does it.
- [ ] **Price and model.** Free and open, open core, or paid; any hosted offer.
- [ ] **Contacts.** An address for code of conduct reports and security reports, or confirm GitHub private
      vulnerability reporting alone.

## Repository

- [ ] Secret scan of the full history (for example `gitleaks detect`), clean.
- [ ] No personal paths, emails or first-project details in code, docs or history.
- [ ] Private vulnerability reporting turned on; branch protection on `main`; required checks set.
- [ ] Issue labels created (`bug`, `enhancement`, `docs`, `good first issue`, `help wanted`, `question`, `security`).
- [ ] Topics and description set; social preview image.
- [ ] CI green (lint, tests on macOS and Linux, docs link check).

## Product

- [ ] Milestones M1 to M4 exit criteria met ([ROADMAP.md](../ROADMAP.md)).
- [ ] Quick start tried by someone who has not seen the project.
- [ ] Safety model reviewed against the shipped defaults.
- [ ] First release tagged, `CHANGELOG.md` updated.

## Announcement

- [ ] Write-up: the problem, the design choices (ADRs 2 to 4), the first project's numbers, honest limits.
- [ ] Demo: a recording of a small plan landing unattended.
- [ ] Where: the owner's channels, relevant communities.
