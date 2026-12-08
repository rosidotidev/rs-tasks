# rs-skills

A small set of **skills** for Claude Code and GitHub Copilot that keeps the
work of a project organized: a plain Markdown task list, an optional Kanban
flow on top of it, optional project rules, and a handoff to resume a session
after `/clear`.

## Why

When you work with an AI assistant, ideas arrive faster than you can act on
them: "also rename those packages", "prepare the slides for Thursday", "check
the supplier quote". If they stay in your head or in the chat, they get
forgotten, or they derail what you are doing now.

rs-skills gives them a place. **Write a backlog first, work on it later.** Each
activity becomes a small task in a Markdown file, with what to do and how you
will know it is done. Nothing is lost, and you pick what to do next whenever
you want: "work on task012", and the assistant does exactly that task.

It is **not an AI SDLC**. There are no phases, roles, specs, gates or
ceremonies to learn, and nothing to configure before you start. It is a
personal tool for your own activities, and those can include development (a
refactoring, a bug, a new endpoint) next to anything else. The minimum path is
three steps: create a task, work on it, close it. Kanban and project rules are
there only if you ask for them.

What a task can be:

- **Code**: a refactoring, a bug fix, a feature, a test plan.
- **Slides and documents**: "write the outline of the Thursday deck", "draft the
  one-page summary". The task says what the deck must contain and when it is
  done; the assistant produces it with whatever tools your session has (for
  example a slides or documents skill) and stops at `review`, so you check it.
- **Planning and organizing**: an event, a trip, a purchase, a research.

Made to be easy: no new tool, no database, no server. Everything is Markdown
files in your project, readable and editable by hand.

![Overview: four skills, one core](assets/overview.svg)

## What is a skill?

A skill is a folder with a `SKILL.md` file: instructions that the AI assistant
loads **only when needed**. You do not run a program. You either type the
skill name as a command (`/rs-tasks ...`) or just ask in your own words ("add a
task to ...", "show the board") and the assistant picks the right skill.

The format (`SKILL.md`, from agentskills.io) is shared, so the same skills work
in Claude Code (`.claude/skills/`) and GitHub Copilot (`.github/skills/`).
Both Italian and English requests work; the files the skills write are in
English.

## The skills

| Skill | What it does | Required |
|---|---|---|
| `rs-tasks` | The core. Creates and maintains a task list (`taskNNN` IDs, statuses, open questions) and works on one task when you ask. Usable alone. | yes |
| `rs-kanban` | Optional Kanban mode on top of `rs-tasks`: board view, WIP limit, "next task", custom columns, an HTML dashboard of the current situation, several tasks in parallel with subagents. | no |
| `rs-constitution` | Optional project rules (definition of done, conventions, things to avoid) in a short file that `rs-tasks` respects. | no |
| `rs-handoff` | Writes `rs-handoff.md`, a summary of the session, so a fresh session can continue after `/clear`. Independent from the others. | no |

Kanban and constitution are independent: use either, both, or neither.
`rs-tasks` works **alone**, **with a constitution**, **in Kanban mode**, or
**with both together**; two switches in `.rs-task/config.md` select the
combination.

![The four ways to run rs-tasks](assets/run-modes.svg)

## Install

There are two ways to install the skills. Both end with the same result: the
skill folders sit in the skills directory of your harness.

| Harness | Skills directory in your project | User-wide |
|---|---|---|
| Claude Code | `.claude/skills/<name>/` | `~/.claude/skills/<name>/` (`%USERPROFILE%\.claude\skills\` on Windows) |
| GitHub Copilot | `.github/skills/<name>/` | |

### Method 1: automatic, with `npx`

Requires Node 18+. Run it in the root of **your project**:

```
npx github:rosidotidev/rs-tasks                       # copies all skills into .claude/skills and .github/skills
npx github:rosidotidev/rs-tasks --target claude       # Claude Code only
npx github:rosidotidev/rs-tasks --skills rs-tasks     # only some skills
```

From a local clone of this repository you can run the same installer; skills
are linked instead of copied, so edits here are picked up at once:

```
node bin/install.mjs --dest ../my-project
```

| Option | Meaning |
|---|---|
| `--target claude\|github\|all` | where to install (default `all`) |
| `--skills a,b` | only these skills (default all) |
| `--mode copy\|link` | copy files or make symbolic links (default: `link` from a clone, `copy` through npx) |
| `--dest <dir>` | the target project (default: current folder) |
| `--force` | replace skills that already exist (otherwise they are skipped) |
| `--dry-run` | show what would happen, change nothing |

On Windows without Developer Mode a symbolic link is not allowed: the installer
falls back to a copy and says so.

### Method 2: manual, from a clone

1. Clone this repository.
2. Copy each skill folder you want from `rs-skills/<name>/` into the skills
   directory of your harness (table above), keeping the folder name:

   | Copy from | To (Claude Code) | To (GitHub Copilot) |
   |---|---|---|
   | `rs-skills/rs-tasks/` | `.claude/skills/rs-tasks/` | `.github/skills/rs-tasks/` |
   | `rs-skills/rs-kanban/` | `.claude/skills/rs-kanban/` | `.github/skills/rs-kanban/` |
   | `rs-skills/rs-constitution/` | `.claude/skills/rs-constitution/` | `.github/skills/rs-constitution/` |
   | `rs-skills/rs-handoff/` | `.claude/skills/rs-handoff/` | `.github/skills/rs-handoff/` |

Copy each folder **whole**: `rs-kanban` also contains `scripts/` (the
dashboard). Node is not needed for the copy; only the dashboard script needs
Node 18+. Want `rs-handoff` in all your projects? Copy it to the user-wide
directory instead.

### Which one?

Use `npx` when you want it quick and repeatable (`--force` updates later).
Use the manual copy when you cannot or do not want to run Node at install time,
or want to pick and adapt the files yourself.

## Quick start

Three steps are enough:

1. **Create the list.** `/rs-tasks create tasks.md in docs`
   The skill creates the file and a small `.rs-task/config.md` that remembers
   where your tasks are.
2. **Add and work.** `/rs-tasks add a task to rename the Java packages`, then
   `/rs-tasks work on task001`. The assistant moves it to `in progress`, asks
   its open questions, does the work, and stops at `review`.
3. **Close it yourself.** Check the result, then `/rs-tasks move task001 to done`.
   Only you move a task to `done`.

## How to use each skill

### `rs-tasks`

```
/rs-tasks create tasks.md in docs
/rs-tasks add a task to rename the Java packages
/rs-tasks work on task012
/rs-tasks move task012 to done
/rs-tasks send task012 back to open: the totals are wrong
/rs-tasks switch to tasks-002.md
```

A task looks like this:

```markdown
### [task012] (2026-12-06 14:32) Rename the Java packages

- **Status**: open
- **Done**: none
- **Description**: goal, scope and expected outcome, written so the task can be done without reading the others.
- **Done when**: 1-3 checkable criteria.
- **Supersedes**: none
- **Open questions**: decisions to settle with you while working, or none.
- **Note**: constraints or details, or none.
```

![Life of a task](assets/task-lifecycle.svg)

Statuses: `open`, `in progress`, `review`, `done`, `blocked`. The assistant
works on a task **only when you ask**, ends in `review` or `blocked`, and never
sets `done`. When you move a task to `done` the assistant records the date and time in `Done`, and the dashboard shows the lead time. When a file passes 30 tasks a new one is started; old tasks stay
where they are.

### `rs-kanban`

```
/rs-kanban enable
/rs-kanban board
/rs-kanban dashboard
/rs-kanban next
/rs-kanban set WIP limit to 3
/rs-kanban set columns to idea, draft, review, published
/rs-kanban run the board with subagents
```

Default columns: `open -> in progress -> review -> done` (plus `blocked`).
The WIP limit (default 2) counts `in progress` and `review`, so work does not
pile up waiting for you: finish before starting. `board` only shows, `next`
proposes a task and starts it only if you agree.

#### Dashboard

`/rs-kanban dashboard` writes `.rs-task/dashboard.html`: one page, no server,
that you open in the browser. It shows the counts, the WIP gauge, the board by
column and, on the right, **what is waiting for you** (tasks to check, blocked
tasks with how long each has been blocked, open questions). Cards open to show description, `Done when` and open
questions. Below the board, a **Metrics** strip (tasks done in the last 7 days,
median lead time, average age of open tasks, WIP against the limit, tasks
waiting for you with the oldest waiting time, blocked tasks with the oldest
blocked time, and unanswered questions) and a **Report** with three charts (tasks per status, created vs done
over 14 days, lead time of the last done tasks) are computed from the task files.
The blocked time is counted from the date written in the task's `Status` line,
in any of the task files. Where data is missing (no `Done` date, no date in the
`Status` of a blocked task, old date-only tasks, no done task yet) a
block shows `n/a` or "not enough data yet" instead of failing. It is read-only;
run it again to refresh.

![The dashboard generated from the demo project](assets/dashboard.png)

The page above is the permanent example in `test/fixtures/demo/.rs-task/dashboard.html`, built from the demo fixture at a fixed time (`--now "2026-12-08 12:30"`) so it never changes by itself; a test fails if it no longer matches the fixture.

It is a small Node script bundled in the skill (`scripts/dashboard.mjs`, Node
18+, no dependencies), so it works from `.claude/skills/` and from
`.github/skills/` alike, and it also works without Kanban mode (the WIP limit
is just left out). You can run it by hand:

```
node .claude/skills/rs-kanban/scripts/dashboard.mjs --dest .        # or .github/skills/...
node .claude/skills/rs-kanban/scripts/dashboard.mjs --dest . --open
node .claude/skills/rs-kanban/scripts/dashboard.mjs --dest . --watch
```

The generated file is rebuilt every time: add `.rs-task/dashboard.html` to
`.gitignore`.

### `rs-constitution`

```
/rs-constitution create
/rs-constitution add rule: every document is reviewed by a second person
```

It asks a few plain questions (purpose, definition of done, conventions,
things to avoid), writes a one-page file (suggested `docs/constitution.md`)
and registers it. From then on `rs-tasks` checks tasks against it and warns you
when a request goes against a rule.

### `rs-handoff`

```
/rs-handoff
```

Before you run `/clear`, it checks the real state of the project and writes
`rs-handoff.md` in the root: objective, verified state, key decisions,
next steps, open questions and a prompt to paste in the new session. The file
is local working state: add it to `.gitignore` (this repository already does).

## What the skills create in your project

| Path | Content |
|---|---|
| `.rs-task/config.md` | Where the tasks are, last ID, mode (standalone or kanban), constitution, WIP limit. Readable and editable by hand. |
| the task file (e.g. `docs/tasks.md`) | The tasks, one `### [taskNNN]` block each. |
| the constitution (optional) | Project rules, e.g. `docs/constitution.md`. |
| `rs-handoff.md` (optional) | Session handoff; do not commit it. |

![File anatomy: config.md, a task block, how the assistant reads](assets/file-anatomy.svg)

Commit `.rs-task/` and the task files: they are the history of your work.

## Principles

- **Easy first.** The minimum path is: create a task, work on it, close it.
- **The user decides.** Skills propose; you decide statuses, files and settings.
- **Self-contained tasks.** Each task carries what is needed to work on it, so
  the context stays small and you rarely need to clear it.
- **Portable.** Skills, plain files and, only when you ask, git. No
  harness-specific features.

## Repository layout

| Path | Content |
|---|---|
| `rs-skills/<name>/SKILL.md` | The skills: the single source, shipped by the installer. |
| `bin/install.mjs` | The installer (Node 18+, no dependencies). |
| `test/` | Tests (`npm test`) and a demo project in `test/fixtures/demo` used for the dashboard screenshot. |
| `assets/` | The architecture sheets (SVG) and the dashboard screenshot used in this README. |
| `LICENSE`, `package.json` | License and npm manifest (`bin` and `rs-skills` are what `npx` ships). |

Not committed (see `.gitignore`): `.claude/skills/` and `.github/skills/` (developers install them locally with `node bin/install.mjs --dest .`), this project's own `.rs-task/` and `dev/` task files, handoff notes.

## License

See `LICENSE`.
