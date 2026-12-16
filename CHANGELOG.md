# Changelog

## 3.17.0

- `/seal-spec` writes the PR description as a walkthrough instead of a summary with TDD stats and file counts. It opens with what the change does and which section to read when short on time, shows Before/Now behaviour, draws how the parts connect (by default from 150 added source lines), then explains the code in reading order with tests last. Each section embeds only the lines it explains and says what the reviewer has to judge. The rules are in the new `pr-walkthrough` skill, which also works on any existing PR or branch. No new agent.
- New `.catalyst/bin/walkthrough.js`. `map` lists a diff's files by kind, so the writer reads the source that matters and not the whole diff. `render` turns `[[path:10-40]]` into permalinks that GitHub shows as code, rejects wrong paths and line ranges, and appends every changed file the text does not mention.
- After a fix is pushed, the description is updated: `render` fails on a link whose file changed since. The `/forge-wave` fix prompt asks for this.

## 3.16.0

- Seer reports overlap at spec start. Its output has a new `Overlap & Consolidation` section: what the planned work finds already built (extend it), near-duplicates in the files the feature touches (consolidate them in this spec), and patterns in scope not to copy. The `/catalyze-spec` Seer prompt asks for it. No new agent or turn.
- `/challenge-spec` ranks branches by expected pain: how likely the answer changes later × how hard it is to change once built. It asks the user only about high-pain branches (schemas, migrations, API contracts, auth). It decides low-pain ones itself and logs each as one line.
- `unslop` defines slop: text that cost less effort to produce than it costs the reader to understand. Agents check that before handing prose over.

## 3.15.1

- `/forge-wave` runs under herdr desktop. herdr desktop does not set `HERDR_ENV` and drives terminals through `hc` (herdr-core), so preflight refused to start. The `wave-orchestration` skill now picks a backend at preflight: hc when `HC_TERMINAL_ID` is set and `hc` is on PATH, otherwise the herdr CLI when `HERDR_ENV=1`. Each stage names an operation (start, send, read) with the command for both backends, so machines on the older herdr CLI keep working.
- `autopilot.builder` picks the agent `/forge-wave` starts for each spec: `pi` (default), `claude`, or `codex`. `autopilot.builder_args` passes extra flags, such as a provider and model. Preflight checks that the builder is on PATH and that Catalyst is installed for it. Projects without the key keep using pi.
- The installer warns when neither `hc` nor `herdr` is on PATH: `/forge-wave` needs one; nothing else does.

## 3.15.0

- New `/forge-wave <id>` runs one roadmap wave unattended. It builds the specs one after another, so each spec is catalyzed against the code the previous one merged. For each spec the session writes a brief, opens a fresh herdr tab with a pi agent, has pi run `/catalyze-spec --from` and `/forge-spec-worktree`, gates the spec and the PR, and merges into `autopilot.branch`. It refuses to start without herdr, pi, `gh`, a non-protected `autopilot.branch`, `autopilot.auto_merge: true`, or a clean checkout on that branch. State and the morning report live in `.catalyst/waves/wave-<id>.md`. The process is the new `wave-orchestration` skill.
- `roadmap.md` has an optional `## 🌊 Waves` section that `/plan-project` writes: a numbered wave with a one- or two-sentence goal and its specs in build order. `board.js` marks each spec's state there and on the dashboard. `board.js --wave <id>` prints one wave: the specs in order, their state, the next command, and what each waits on.
- `/roadmap-json` and `roadmap.json` are gone; waves in `roadmap.md` replace them. The installer now deletes files that earlier versions installed and later ones dropped, starting with the `roadmap-json` command and `roadmap.json`.
- `/catalyze-spec --from` keeps the slug the plan names, so the board and `/forge-wave` find the spec.

## 3.14.1

- The installer writes the installed version to `.catalyst/bin/VERSION` and rewrites it on every install. `cat .catalyst/bin/VERSION` shows which Catalyst version a project runs.

## 3.14.0

- Requirements in `spec.md` now carry GIVEN/WHEN/THEN scenarios. Each requirement has at least one `AC-n` scenario, numbered across the spec and never reused. The separate Acceptance Criteria list is gone. Requirements describe observable behaviour only; class, file and library names go in Technical Approach. A refactor writes `No behaviour change.` with one guard AC.
- Tests carry the AC ID in their name, and Forger rows name the ACs they cover.
- `/audit-spec` now checks the code against the spec. Enforcer fails the audit when an AC has no test. Inquisitor fails it when the code contradicts a scenario, and flags approach decisions missing from the code. When spec and code disagree and the code is right, Scribe updates the spec before seal.
- `/update-spec` asks three questions to decide between updating the spec and starting a new one. `/catalyze-spec` ends with a four-question plan review.

## 3.13.1

- Every command now carries a `$ARGUMENTS` placeholder. Pi and Codex drop arguments that a prompt template never references, so `/catalyze-spec "..."` and ten other commands lost their input there. `npm run validate` now fails on a command without the placeholder.

## 3.13.0

- Agents no longer pin a model. The `model:` field is gone from every agent's frontmatter, and the workflow docs no longer name a model per agent. Subagents now run on the parent session's model instead of Sonnet, and Catalyst works on hosts that don't recognise `opus` / `sonnet` (such as pi with Gemini).
