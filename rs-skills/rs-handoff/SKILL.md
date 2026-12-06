---
name: rs-handoff
description: Write a handoff file (rs-handoff.md) that summarizes the current session so work can resume cleanly in a fresh session after /clear. Use when the user asks for a handoff, wants to save the session state before clearing the context, or says e.g. "fai l'handoff", "scrivi il file di passaggio", "salva lo stato prima di /clear".
---

# Session handoff

Write a file named `rs-handoff.md` (the default; use another name or folder
only if the user asks) in the current project's root directory, overwriting it
if it already exists. Its purpose: let a future session with
**zero memory of this conversation** pick up exactly where this one left off,
right after the user clears the context. Write for your future self, who must
resume the work with no other context, not for a human skimming out of
curiosity.

Before writing, review the actual current state of the project (git status
and diff if it is a git repo, the relevant files otherwise). Do not rely on
what you remember saying: confirm it against what is really on disk.

## Structure

Use exactly this structure, in this order:

### 1. Objective
One or two sentences: the overall goal of the session, in the user's own
terms.

### 2. Current state (verified, not assumed)
What is true right now: files changed, tests passing or failing, build
status, what is implemented and what is still planned. State only what you
verified in this session (e.g. "ran `mvnw test`, 28/28 passing", not "tests
should pass"). If something is uncertain or unverified, say so explicitly.

### 3. Key decisions and why
Bullets of non-obvious choices and the reasoning behind them, especially the
ones the user corrected or chose between alternatives. Include the *why*, so
settled questions are not re-opened. Skip what is obvious from the code.

### 4. Next steps
A concrete, ordered list, from the most immediate action to longer-term
items. Separate clearly "the user asked for this next" from "floated as a
possible direction, not committed to".

### 5. Open questions / things to watch out for
Anything unresolved, ambiguous or risky that a fresh session should know
before touching anything: gotchas found in this session (build quirks, stale
caches, naming traps), questions still unanswered, constraints the user
stated that are not visible in the code.

### 6. Resume prompt
End with a ready-to-paste block for a fresh session, phrased as an
instruction to the next assistant, e.g.:

> Read `rs-handoff.md` in this project's root, then continue from "Next
> steps". Do not re-ask questions already answered in "Key decisions".

## Style

Keep the file dense and skimmable: short paragraphs, real bullets, no filler.
Prefer precision (file paths, exact names, exact commands run) over narrative.

When done, tell the user in one line that `rs-handoff.md` was written and
that the session can now be cleared safely.

## Notes

- The handoff is local working state: the project's `.gitignore` should list
  `rs-handoff.md`. If it does not, tell the user instead of editing it.
- If the project uses `rs-tasks`, mention in "Current state" the current task
  file and the tasks that are `in progress` or `review`, but do not copy the
  task list.

## Typical requests

- `/rs-handoff`
- `/rs-handoff save it as docs/handoff-sprint3.md`
- "write the handoff, I am about to clear the context"
