---
name: rs-constitution
description: Write and maintain a short project constitution - the rules every task must respect (definition of done, conventions, things to avoid) - and register it so rs-tasks applies it. Use when asked to create, change or show the project rules or constitution, also in Italian (e.g. "scriviamo la costituzione", "aggiungi una regola", "regole del progetto").
---

# Project constitution

A constitution is a short English Markdown file with the rules every task in
the project must respect. `rs-tasks` reads it before adding or working on a
task when it is registered in `.rs-task/config.md`. It is optional and
independent from Kanban: either can be used without the other.

Keep it short: a page the user can read in a minute. Rules must be concrete
and checkable; drop vague wishes.

## Create a constitution

1. Ask the user, one question at a time and in plain words, only what is
   needed:
   - what the project is and who it is for;
   - when a task counts as finished (the shared definition of done);
   - conventions to follow (style, tools, formats, naming, tone);
   - things to avoid.
   Skip what the user does not care about. Suggest examples only if they ask.
2. Ask where to save it (suggest `docs/constitution.md`).
3. Write it with this structure, leaving out empty sections:

```markdown
# Constitution

Rules every task in this project must respect. Change them only on purpose.

## Purpose
One or two sentences on what the project is and who it is for.

## Definition of done
- Checkable rule that applies to every task.

## Conventions
- Rule.

## Avoid
- Rule.
```

4. Register it: in `.rs-task/config.md` set **Constitution** to the file path
   (create the config first as `rs-tasks` describes, if needed).

## Change or show the constitution

- Add, edit or remove rules only as the user asks, with the smallest edit.
- When a change could make existing open tasks conflict with it, mention it;
  do not edit tasks unless the user asks.
- To stop using it, set **Constitution** to `none`; keep the file unless the
  user asks to delete it.

## Typical requests

- `/rs-constitution create`
- `/rs-constitution add rule: every document is reviewed by a second person`
- `/rs-constitution show`
