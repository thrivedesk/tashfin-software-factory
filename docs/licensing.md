# Licensing: options for "free to use, commercial use pays"

> Status: **the owner's decision, not made yet.** Until a `LICENSE` file is added, all rights are reserved.

## What the owner wants

Anyone can use Tashfin; commercial use must pay.

## Why MIT does not do that

MIT (like Apache-2.0 and BSD) lets **anyone use the software for any purpose, commercial included, for free**, as
long as they keep the copyright notice. Nobody would owe anything. Copyleft licences (GPL, AGPL) don't do it either:
they require sharing changes, not paying, and for a tool that runs on the user's own machine even AGPL's network
clause rarely applies.

"Free for non-commercial use, paid for commercial use" needs a **source-available** licence plus a separate
**commercial licence** that you sell.

## Options

| Option | Who uses it free | Who pays | Notes |
|---|---|---|---|
| **PolyForm Noncommercial 1.0.0 + commercial licence** (recommended) | individuals for personal use, hobby projects, research, education, charities, public bodies | any business use, including building a commercial product with it | Short, written by lawyers for this exact model, widely recognised |
| PolyForm Small Business 1.0.0 + commercial licence | the above, plus companies under 100 people and about US$1M revenue | larger companies | Friendlier to startups; less revenue from small agencies |
| Business Source License 1.1 (or Functional Source License) | everyone except the production use you exclude | the excluded use | Each version turns into an open-source licence after 2–4 years |
| MIT or Apache-2.0 | everyone, commercial included | nobody | Most adoption; revenue only from services or a hosted offer |
| AGPL-3.0 + commercial licence | everyone who shares their changes | those who won't share | Open source; weak for a local tool, as above |

## What a source-available licence changes

- **Wording.** It is not "open source" by the OSI definition. The README and announcement say "source-available" or
  "free for non-commercial use", never "open source".
- **Contributions.** To sell commercial licences that include contributors' code, contributors sign a contributor
  licence agreement (CLA) or assign copyright. [CONTRIBUTING.md](../CONTRIBUTING.md) says so.
- **A way to pay.** A page with the commercial licence terms and price, and where to buy it.
- **Defining "commercial".** PolyForm's text does this. Say plainly in the README: using Tashfin at or for a business,
  or to build a product that is sold, needs a commercial licence.
- **Enforcement** rests mostly on honesty and on companies' legal teams, who do read licences.

## Next steps once chosen

1. Add `LICENSE` (the licence text, unmodified) and `COMMERCIAL.md` (who needs a commercial licence, the price or
   "contact us", how to buy).
2. Update the README's licence section and `package.json`'s `license` field.
3. Set up the CLA (for example CLA Assistant on GitHub).
4. Mark the item done on the [launch checklist](launch-checklist.md).

This page is not legal advice; have a lawyer read the final choice and the commercial terms.
