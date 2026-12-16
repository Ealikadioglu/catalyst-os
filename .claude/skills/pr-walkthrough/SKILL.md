---
name: pr-walkthrough
description: Write a pull request description as a guided walkthrough, in reading order, with the few lines of code that matter embedded. Use when /seal-spec opens a PR, after pushing fixes to one, or when asked to explain a PR or branch.
---

# PR Walkthrough

> **When to invoke:** Phase 7 of `spec-approval`, after pushing to a PR that already has a walkthrough, or when the user asks for one on any PR or branch.
> **Used by:** the session that opens the PR. No extra agent.
> **Type:** Rigid on the format, flexible on the number of sections.

## Purpose

The reader will not read the diff. Explain the change the way its author would at a teammate's desk: what it does, then the code in the order that makes it understandable, showing only the lines worth seeing.

A list of everything that was done is not a walkthrough. Neither is a list of files.

## Process

`walkthrough.js` lives in the project root's `.catalyst/bin/`. Run it from inside the repo being shipped (the worktree, or each member repo in a multirepo), by its full path if needed.

1. **Map.** `node .catalyst/bin/walkthrough.js map --base origin/{base}` prints the changed files by kind, largest first. For a PR that is already merged, pass its `baseRefOid` and `headRefOid` (`gh pr view {n} --json baseRefOid,headRefOid`) as `--base` and `--head`.
2. **Read.** `handoff.md`, `validation.md`, the Requirements and Technical Approach of `spec.md`, and the source files that carry the change. Do not read the whole diff. Size is a hint, not the criterion: a 12-line permission check outranks a 900-line form.
3. **Order.** Pick the sections: one per idea, three to seven. Start where the behaviour is decided, then what feeds it, then what shows it. Tests last.
4. **Draft** to a temp file outside the repo, using the template.
5. **Render.** After the push: `node .catalyst/bin/walkthrough.js render {draft} --base origin/{base} --out {body}`. It turns each reference into embedded code, and appends the changed files you did not mention. It exits 1 and lists every bad reference; fix the draft and run it again.
6. **Check the leftovers.** If a source file in that list changes behaviour, it belongs in a section. Leave the rest: the list is there so nothing is hidden.
7. Pass `{body}` to `gh pr create --body-file`. Never retype it.

## Template

Leave out any section with nothing to say. Do not write "None". The diagram has its own rule below.

````markdown
{Two to four sentences. What was wrong or missing, what happens now, and the one idea that makes the rest make sense. No heading above it.}

**Before you merge:** {deploy order, manual migration, a PR that must go first. Only when there is one.}

**Short on time?** Read section {n}. {What goes wrong if that part is wrong.}

## What changes for people using it

| Before | Now |
|---|---|
| {what a user or API caller saw} | {what they see} |

## How it fits together

```mermaid
flowchart LR
  ...
```

## The walkthrough

### 1. {What this part does, as a plain sentence}

{One short paragraph: the problem this code solves and how.}

[[app/services/example.py:40-62]]

{Anything the lines do not say: why this way, what would break.}

**Check:** {the judgment a person has to make here.}

### {last}. How it is tested

{What the tests prove, in behaviours, and what they do not. Name the folder as `tests/people/**`.}

## Under the hood

- {schema, API contract, flag, performance, security: only what no section covered}

## Verified

{What was run and what it returned, in one to three lines. What was not run.}

Spec: `{spec-slug}`
````

## Rules

**Code references**
- `[[path:from-to]]`, alone on its line, path from the repo root. At most 40 lines; aim for 10 to 25. Read the file for the numbers, do not estimate them.
- One or two per section. Pick the lines where the decision happens, not imports, types or boilerplate.
- When the point is what changed, not what is there now, or the code was deleted, use a ` ```diff ` block of at most 15 lines instead.
- Supporting files get one sentence with the path in backticks. A folder of similar files gets `` `path/**` ``. Say what is in it. A folder does not cover a source file with more than 50 changed lines; that one stays in the leftovers list until you name it.

**Text**
- Follow `unslop`. The text a person reads, without code, fits in five minutes (about 800 words) whatever the size of the diff.
- Say what a thing does before you name it. A reader who has not seen the spec must follow every sentence.
- No REQ, AC, task or phase IDs, no agent names, no commit list, no RED/GREEN history, no file counts. They describe your process, not the change.
- Every **Check** is a real question with a place to look ("Is 15 minutes longer than the slowest real search?"). "Make sure it works" is not one. A section without one has none.
- Known gaps, open questions and tests that did not run go in, plainly. This is where the reviewer decides.

**Diagram**
- Draw one by default from 150 added source lines up. Show how data or a request moves between the parts, so the reader sees the main idea before the code.
- At most ten nodes, named as the text names them, labels in quotes. Mark the new ones.
- Skip it only when fewer than three parts are involved. Then say so in your report to the user, in one sentence with the reason. Never skip it silently.

## Size

| Added source lines | Write |
|---|---|
| Under 150 | The opening, the Before/Now table if behaviour changed, one or two references, Verified. No numbered sections, no diagram |
| 150 to 3,000 | The template with its diagram, three to five sections |
| Over 3,000 | The template with its diagram, up to seven sections. Each explains one idea, not one folder. The rest goes to the leftovers list |

A PR that only promotes a branch (`release: development to main`) lists the PRs it carries, one line each, and the deploy steps. No walkthrough.

## After another push

The description must match the code. After pushing to a PR that has a walkthrough:

1. `gh pr view {n} --json body -q .body > {draft}`
2. Edit only the sections whose code or behaviour changed. Describe the code as it is now, not what the review changed.
3. Render again. Links to files that did not change stay valid. A link to a file that did change fails the render until you re-read it and replace the link with a fresh `[[path:from-to]]`.
4. `gh pr edit {n} --body-file {body}`
