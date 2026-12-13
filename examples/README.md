# examples

| Example | What it shows |
|---|---|
| [`tutorial/`](tutorial/) | The tutorial's project ([docs/tutorial.md](../docs/tutorial.md)): a tiny Bun library, three tasks, lands on your local main; needs nothing but Bun and git |
| [`minimal/`](minimal/) | A small Node/TypeScript service: the node preset's checks, `AGENTS.md`, a decisions file, two tasks, pull requests |
| [`rust-react/`](rust-react/) | A Rust workspace with a React web app and a Docker stack, the shape of the first product Tashfin built: the rust preset plus the web app's checks, a UI rule pack, a project review lens, builder notes, end-to-end tests selected by a map, a compose project and port block per lane |
| [`sandbox/`](sandbox/) | An agent image and the `sandbox:` block that runs each session in a container |

Each folder is what a project adds to its own repository; `tashfin init --example <name>` copies one into yours.
`tests/examples.test.ts` loads every example (config, plan, rule packs, end-to-end map) so they stay valid.
