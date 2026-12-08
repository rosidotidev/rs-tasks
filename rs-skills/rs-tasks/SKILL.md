---
name: rs-tasks
description: Create and maintain English-language Markdown task lists, move tasks between statuses, and work on a single task. Use when asked to create a task list, add or track tasks, change a task's status, pick or work on a task, also when asked in Italian (e.g. "aggiungi un task", "segna il task come completato", "lavora sul task012", "aggiorna tasks.md").
---

# Managing task lists

Keep a lightweight, traceable task list in Markdown. It works on its own, and
it is the core of the optional Kanban flow (`rs-kanban`) and constitution
(`rs-constitution`). Task lists and their explanatory text are written in
English, even when the user asks in another language. Keep it simple: never
add steps, files or concepts the user did not ask for.

## The metadata folder `.rs-task/`

Every operation starts by reading `.rs-task/config.md` in the project root.
It records where the tasks are and how the project works:

```markdown
# rs-task configuration

- **Task folder**: docs
- **Current file**: tasks.md
- **Task files**: tasks.md
- **Last ID**: task000
- **Mode**: standalone
- **Constitution**: none
- **Rollover limit**: 30

## Kanban

- **Columns**: open → in progress → review → done
- **Extra statuses**: blocked
- **WIP limit**: 2
- **WIP counts**: in progress, review
```

- If `.rs-task/` or `config.md` does not exist, create it with the content
  above. Ask the user for the task folder and file name (suggest `docs` and
  `tasks.md`). If an existing task list is found in the project, offer to use
  it instead of creating a new one.
- If the current file is not set, or the file it names no longer exists, ask
  the user which file to use and update **Current file**.
- Keep `config.md` up to date: **Current file** when the user switches file,
  **Task files** when a file is added, **Last ID** whenever a task is added.
- Change **Mode**, the **Kanban** section and **Constitution** only when the
  user asks (usually through `rs-kanban` or `rs-constitution`).

## Choosing the file to work on

- The user always decides which task file is current. When they say "work on
  `tasks-001.md`", update **Current file** and use it until they change it.
- When adding a task would make the current file hold more tasks than
  **Rollover limit**, create a new task file, choose its name yourself, put
  the task there and tell the user the new file's name.
- When the user asks for a new file, create it at once, whatever the number
  of tasks, with the name they give (if they give none, choose one).
- A new file gets the list header, is added to **Task files** and becomes
  the current file.
- Tasks already in an older file stay there. Never move tasks between files
  unless the user asks.

## Keep the context small

- Do not load whole task files when one task is enough. Search for the task
  heading `### [taskNNN]` and read only that block; for an overview, search
  for the `**Status**` lines.
- To find a task that is not in the current file, search the files listed in
  **Task files** for its heading.
- Take the next ID from **Last ID**; if it looks wrong, check the highest
  `taskNNN` heading in the task files.

## Create a task list

A new file starts with a short English introduction: the file tracks requested
or agreed tasks, IDs are sequential and permanent across all task files, each
task must be understandable on its own, and open questions are resolved with
the user while the task is worked on. Then add this template:

```markdown
### [taskXXX] (YYYY-MM-DD HH:MM) Short title

- **Status**: open
- **Done**: none
- **Description**: goal, scope, and expected outcome.
- **Done when**: 1–3 checkable criteria.
- **Supersedes**: superseded task or decision, or none.
- **Open questions**: decisions to clarify with the user while working, or none.
- **Note**: relevant constraints or details, or none.
```

If the user gave no task to add, include one entry marked `[example]` to show
the format, state that it is not a real task, and do not give it an ID.

## Add tasks

- Use the next sequential ID (**Last ID** plus one, e.g. `task013`) and the
  current local date and time in `YYYY-MM-DD HH:MM`. Read them from the
  system clock (`date '+%Y-%m-%d %H:%M'`), never guess the time. Older tasks
  with a date only stay valid. Never reuse an ID. Append new tasks at the end
  of the current file and update **Last ID**.
- **Every task must be self-contained.** Write the description so someone who
  reads only that task can do the work: name the files, documents, people or
  places involved, and the expected outcome. Never write "see above" or rely
  on another task's text; refer to another task by ID only for context.
- Write **Done when** as checkable criteria in plain words, so it also fits
  work that is not software (e.g. "the quote has been sent to 3 suppliers").
- Record unresolved decisions under **Open questions** instead of guessing.
  When a question is answered, keep it and prefix the decision with
  `Answered:`.
- If a constitution is configured, check the new task against it (see below).

## Change a status

Statuses: `open`, `in progress`, `review`, `done`, `blocked`. In Kanban mode
the statuses are the **Columns** and **Extra statuses** in `config.md`.
Older lists may use `pending` (read it as `open`) and `completed` (read it as
`done`); keep their existing wording unless the user asks to convert it.

- Write the date and a short reason or outcome with the status, e.g.
  `review (2026-12-05: draft ready, criteria met)`.
- **Done timestamp.** When the user moves a task to `done`, set its `Done`
  field to the current local date and time (`YYYY-MM-DD HH:MM`, read from the
  system clock). If the task moves out of `done` again, set `Done` back to
  `none`. Tasks without a `Done` field stay valid.
- **Only the user moves a task to `done`.** Do it when the user explicitly
  asks, never on your own initiative after finishing work.
- **Moving back is the user's call.** When the user sends a task back (e.g.
  from `review` to `open`), record the reason in the status so the next
  attempt knows what to fix.
- In **standalone** mode any move the user asks for is allowed.
- In **kanban** mode:
  - Before moving a task into a status listed in **WIP counts**, count the
    tasks already in those statuses across the task files. If the move would
    exceed **WIP limit**, say so and suggest finishing or reviewing a task
    first, or raising the WIP limit for a while (through `rs-kanban`). Make
    the move anyway only if the user confirms.
- Preserve existing content, IDs, order and formatting. Make the smallest
  necessary edit.

## Work on a task

Do the work described by a task only when the user asks for it (e.g.
"work on task012"). Then:

1. Read only that task's block and, if configured, the constitution.
2. Move it to `in progress` (applying the Kanban rules above). A task is
   ready as soon as it exists, open questions or not.
3. If the user asked for a new branch or worktree, create it first; otherwise
   work where you are. Never create one on your own initiative.
4. If it has unanswered open questions, ask the user and record each answer
   with `Answered:`. Ask new questions the same way when they come up.
5. Do the work and check it against **Done when**.
6. Move it to `review` with a short outcome, or to `blocked` with the reason,
   and tell the user what to check. Leave `done` to the user.

## Constitution

If **Constitution** in `config.md` names a file, read it before adding a task
or working on one, and respect its rules. If a request or a task conflicts
with it, point out the rule and ask the user how to proceed; do not silently
ignore either the request or the rule. Depending on the user's decision,
continue as asked, change the constitution, or both. When the constitution
changes, make the smallest edit and note it in the constitution itself, under
a `## Changes` section at the end (create it if missing):
`- YYYY-MM-DD (taskNNN): what changed and why.`

## Typical requests

- `/rs-tasks create tasks.md in docs`
- `/rs-tasks add a task to rename the Java packages`
- `/rs-tasks work on task012`
- `/rs-tasks move task012 to done`
- `/rs-tasks send task012 back to open: the totals are wrong`
- `/rs-tasks switch to tasks-002.md`
