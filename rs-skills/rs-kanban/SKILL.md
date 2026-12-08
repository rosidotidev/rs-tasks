---
name: rs-kanban
description: Turn on and manage a simple Kanban flow on top of rs-tasks - columns, WIP limit, board view, an HTML dashboard of the current situation, picking the next task, and optionally working several tasks with subagents. Use when asked to enable Kanban, change columns or the WIP limit, show the board, build or open the dashboard, pick the next task, or run the board, also in Italian (e.g. "attiva il kanban", "mostra la board", "mostrami la dashboard", "prendi il prossimo task", "cambia le colonne").
---

# Simple Kanban for rs-tasks

`rs-kanban` adds a light workflow to the task lists kept by `rs-tasks`. It
never replaces `rs-tasks`: every task edit and status change follows the
`rs-tasks` rules, and settings live in `.rs-task/config.md`. Keep it simple;
add nothing the user did not ask for.

The rules that matter most:

- **Only the user moves a task to `done`.** Agents stop at `review`.
- **Finish before starting.** The WIP limit keeps unfinished work low; tasks
  waiting in `review` count toward it, so work does not pile up unchecked.
- **The user decides.** Columns, the WIP limit and the files to use change
  only when the user asks.

## Turn Kanban on or off

- If `.rs-task/config.md` does not exist, create it as `rs-tasks` describes.
- Set **Mode** to `kanban` (or back to `standalone` when asked).
- Make sure the **Kanban** section holds the defaults unless the user chose
  otherwise:
  - **Columns**: open → in progress → review → done
  - **Extra statuses**: blocked
  - **WIP limit**: 2
  - **WIP counts**: in progress, review
- Tell the user, in two or three lines, what changes: the WIP limit is
  checked on every move, and `done` stays theirs.

## Change columns or the WIP limit

- Update the **Kanban** section with what the user asked for, e.g.
  `idea → draft → review → published` for a writing project.
- The first column is where new tasks start; the last column is the "done"
  column that only the user can move tasks into. Tell the user if a change
  would remove either.
- If tasks use a status that no longer exists, list them and ask the user how
  to map them. Do not rename statuses in task files without confirmation.
- Update **WIP counts** if the columns it names were renamed.

## Show the board

On "show the board", read only the `**Status**` lines and headings of the task
files (all files in **Task files**, or just the current one if the user says
so) and print a summary in the chat, grouped by column:

```
open (3)         task014 Book the venue · task015 … · task016 …
in progress (1)  task012 Draft the invitation
review (1)       task011 Price list          ← waiting for you
blocked (1)      task009 Catering (no reply from supplier)
WIP 2/2
```

Do not change any file when showing the board.

## Dashboard (HTML)

On "dashboard" (or "show me the situation in the browser"), generate a
read-only HTML page of the whole task list with the bundled script. It works
in `standalone` mode too: it never changes **Mode** and, without Kanban, it
just leaves out the WIP limit.

1. Run, from the project root (Node 18+ is needed):

   ```
   node <this skill's folder>/scripts/dashboard.mjs --dest <project root>
   ```

   `<this skill's folder>` is the folder that holds this `SKILL.md`. The script
   does not depend on the folder it is started from, because `--dest` names
   the project. Installed copies live at
   `.claude/skills/rs-kanban/scripts/dashboard.mjs` or
   `.github/skills/rs-kanban/scripts/dashboard.mjs`.
2. It reads `.rs-task/config.md` and every file in **Task files**, and writes
   `.rs-task/dashboard.html`. That is the only file it writes. It is
   regenerated each time, so the project's `.gitignore` can list it.
3. Tell the user the path of the file, and add `--open` if they want it opened
   in the browser. `--watch` rebuilds it when a task file changes, and the page
   reloads itself every few seconds.
4. The page shows the counts, the WIP gauge, the board by column, what is
   waiting for the user (`review`, `blocked` with how long each has been
   blocked, open questions), the constitution if one is registered, and below
   the board a Metrics strip (throughput, median lead time, average age, WIP,
   waiting, blocked with the oldest blocked time) and a Report with three small
   charts. The blocked time comes from the date in the task's `**Status**`
   line. Missing data shows `n/a`, never an error.
   Do not describe the whole page back to the user: give the path.

If the command cannot run (no Node, no terminal, a permission was refused), say
so and give the user the exact command to run themselves. If `config.md` is
missing, the script says so: create the task list with `rs-tasks` first.

## Pick the next task

On "next" or "pick the next task":

1. If WIP is at the limit, say so and point to the tasks in `review` that
   the user could check, or the `in progress` ones to finish; the user may
   also raise the WIP limit for a while. Stop.
2. Otherwise choose the first task in the first column (file order) and
   propose it. Open questions do not hold it back: they are asked while the
   task is worked on.
3. Start it only if the user agrees, using the `rs-tasks` "Work on a task"
   steps.

## Work several tasks at once (optional)

Only when the user asks to run the board with several agents, and only if the
harness can start subagents:

- You are the coordinator. You are the only one who edits task files and
  `.rs-task/`. Subagents do not touch them.
- Start at most as many subagents as the free WIP slots. Give each one only
  its task block, the constitution if configured, and the folder to work in.
- Run tasks in parallel only if they clearly touch different files or
  material. If unsure, run them one after the other. Use separate branches or
  worktrees only if the user asked for them.
- Each subagent reports: done (with how **Done when** was checked), blocked
  (with the reason) or a question. Move the task to `review` or `blocked`;
  for a question, ask the user, record the answer with `Answered:` in the
  task and let the work go on. Then fill the freed slot.
- Stop when WIP is full of tasks in `review`: they are waiting for the user.
- Without subagents, work the tasks one at a time with the same rules.

## Typical requests

- `/rs-kanban enable`
- `/rs-kanban board`
- `/rs-kanban dashboard`
- `/rs-kanban dashboard and open it`
- `/rs-kanban next`
- `/rs-kanban set WIP limit to 3`
- `/rs-kanban set columns to idea, draft, review, published`
- `/rs-kanban run the board with subagents`
