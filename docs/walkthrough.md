# Walkthrough: from a plan to "Completed"

The way most people will use Tashfin: you already work with Claude Code, you have (or make) a plan, and you ask
Claude to build it with Tashfin. Claude converts the plan, starts the factory, and you watch the dashboard until it
says **Completed**.

This walkthrough uses a plan written with the [superpowers](https://github.com/obra/superpowers) plugin's
brainstorming and writing-plans skills. Any written plan works: a spec with a task list, an issue list, a design doc.

## 1. Make the plan

In Claude Code, in your project:

```text
I want a small bookmarks service: save a URL with tags, list and search them, a JSON API and a one-page web view.
Use superpowers to brainstorm it with me and write the implementation plan.
```

Brainstorming asks you about the goal and the approaches, writes a design document, and the writing-plans skill turns
it into `docs/superpowers/plans/<date>-bookmarks.md`: a header (goal, architecture, tech stack, global constraints)
and tasks like this one:

```markdown
### Task 3: Search by tag

**Files:** Modify `src/store.ts`, `src/routes.ts`; Test `tests/search.test.ts`
**Interfaces:** Consumes `Store.save` (Task 2). Produces `GET /bookmarks?tag=<t>` → `Bookmark[]`

- [ ] Write the failing test: `search returns only bookmarks with the tag`, `tag match ignores case` …
```

When writing-plans asks how to execute the plan, answer: **with Tashfin**.

## 2. Hand it to Tashfin

```text
Use Tashfin to build this plan. Land each task as a pull request.
```

Claude follows the plugin's [`operate`](../plugin/skills/operate/SKILL.md) skill:

1. `tashfin init` writes `tashfin.yaml` for the stack it finds (here Node/TypeScript), with the checks: lint,
   typecheck, tests, build.
2. It converts the plan into `plan/tasks.yaml`. The header's goal, stack and constraints go into `AGENTS.md`, which
   every session reads. Each plan task becomes one task: what it delivers as the `outcome`, its tests and their
   exact values as `acceptance`, its files, and `deps` from what it consumes. Task 3 becomes:

   ```yaml
   - id: BM-3
     title: Search by tag
     milestone: API
     deps: [BM-2]
     problem: Saved bookmarks cannot be found by tag.
     outcome: GET /bookmarks?tag=<t> returns exactly the bookmarks carrying that tag, matched without case.
     acceptance:
       - "search returns only bookmarks with the tag"
       - "tag match ignores case: ?tag=Work finds a bookmark tagged work"
     files: [src/store.ts, src/routes.ts, tests/search.test.ts]
     docs: ["docs/superpowers/plans/2026-12-08-bookmarks.md", "docs/superpowers/specs/2026-12-08-bookmarks-design.md"]
   ```

   The plan's step-by-step instructions are not copied: each task's builder plans its own steps from the outcome and
   the acceptance.
3. `tashfin plan check` and `tashfin gate --list` must pass. Claude then shows you the milestones (here API, then
   Web, each closed by a journey test), the number of tasks, the high-risk ones and how they land, and waits for your
   OK.

## 3. Start

```text
Looks good. Start it.
```

Claude runs `tashfin start`:

```text
queue: started (pid 41532); log ~/.tashfin/projects/bookmarks/queue.out
dashboard: started (pid 41540)
open http://127.0.0.1:7777
check progress: tashfin status   ·   pause: tashfin queue --pause   ·   stop: tashfin stop
```

It gives you the link and runs `tashfin wait` in the background, so it is woken when the build is done and does not
use your session in the meantime.

## 4. Watch

Open http://127.0.0.1:7777. The header says **Working** with a progress bar. For each lane you see the task, its steps
(plan, build, checks, review, final check, land), the checks it ran, what the review found and how it was fixed, and
the decisions it took on its own. The health panel says in plain words whether it is really moving. With `land: pr`
each task opens a pull request. Merge them as they come: while the queue is still running other tasks, the tasks that
depend on a merged one start on its next turn. If only tasks waiting for merges are left, the queue ends and the
header says **Finished**: merge the open pull requests, then run `tashfin start` again.

Ask Claude "how is it going?" at any time; it answers from `tashfin status`.

## 5. Completed

When the last task lands, the queue ends, the header says **Completed · all 9 tasks landed**, and a green card under
the header says every task has landed, with a link to the task reports: where the time went per task, what review caught,
and what the final check ran on each landed commit. Claude tells you the same.

If something needs you, the header says **Finished · 7 of 9 landed, 2 need you** instead. Claude tells you which tasks
and why (a decision only you can make, a task that got stuck, or a pull request waiting for you to merge it), asks the
one question it needs, and once you have answered, rearms the tasks (`echo <ID> >> ~/.tashfin/projects/<project>/queue.rearm`)
and runs `tashfin start` again.
