# Changelog

## [1.7.4] — `/set-update` no longer flags SET's own lean-tests bullet

### Fixed
- **The agent-file scan skips the `- Lean tests:` bullet, only when it matches the
  digest exactly.** Its wording ("extend the existing test first") matched the test-first
  pattern, so every migrated agent file was reported as still conflicting with the build
  loop, on every run. A bullet whose whitespace-normalized text differs from the digest
  (a declined resync, a second `- Lean tests:` line) is still scanned, as is anything
  nested under it (`-`, `*`, `+`, `1.`, `2)` items).
- **A non-UTF-8 or NUL byte no longer loses scan hits.** The scan runs with `LC_ALL=C`
  and `grep -a`: before, a Latin-1 byte made macOS awk abort, and either byte could make
  grep print "binary file matches" instead of the line. Because the scan counts bytes,
  the mandate window widened from 40 to 80.
- A hit inside a `- Lean tests:` bullet that differs from the digest is offered a resync,
  keep, or not a conflict, never a rewrite of SET's own wording.
- An agent filename containing a colon no longer misroutes the scan.
- Tested on gawk, mawk, one-true-awk (macOS) and busybox awk.
- **Every agent-file write in Step 1b is checked first.** The Edit and Write tools follow
  symlinks, so a committed `.claude/agents -> .` plus `x.md -> settings.json` could turn
  an approved edit into a write to `.claude/settings.json`. Before each write, a read-only
  check passes only a regular file directly in the project's own `.claude/agents/`, with
  no other hard links; anything else is reported as "approved, not written".
- **Step 1b says how to handle a sandbox refusal.** When Claude Code's sandbox blocks an
  approved write under `.claude/agents/`, retry it once with the sandbox disabled: write
  the content to a temp file with the Write tool, then check and copy in a single Bash
  call with both paths single-quoted, repeating the same check. Otherwise, or if refused,
  show the pending edit and report the file as "approved, not written". A table-driven
  test runs both blocks and pins the copy's checks to the pre-write check.

## [1.7.3] — Greenfield projects get a test runner and their first tests

"No new tests needed" was written for a codebase that already has tests. In a new project
nothing set up a runner, and the framing steered builders away from writing the first test.

### Changed
- **`/set-init` proposes a test runner when none is detected** — the stack's conventional
  one, confirmed by the user. It installs nothing: it writes the `Tests:` line marked
  `(planned — not installed yet)`, or records that the user declined.
- **`/set-plan` makes "Set up the test runner" the first task** when the project has no
  harness, blocking every task that lists an acceptance workflow. That task adds no
  placeholder test; the first real test lands with the first logic that calls for one.
- **Testing principle 2 names the greenfield case:** when no test runs the changed path
  yet, new logic qualifies and gets the first workflow test. `/set-plan` lists a workflow
  for new logic in a project with no tests.
- **Build loop step 1:** a builder who finds no existing tests says so, and step 3 then
  calls for the first test.

Existing projects pick up the new principle and loop text on the next `/set-update`
(both blocks are resynced).

## [1.7.2] — `/set-update` agent-file scan: test mandates, false positives, placement

From a real 1.7.1 run on a 10-agent project.

### Fixed
- **Test mandates are flagged.** Rules such as "Every new component MUST have a test" or
  an "Always test:" heading contradict "no new tests needed" without using test-first
  wording, so the 1.7.1 scan missed them. They now get a proposed rewrite to "only when the
  testing principles call for one".
- **False positives can be dismissed for good.** Each hit can be marked "not a conflict";
  the line is recorded in `.claude/set/agent-scan-ignore.txt` and later runs skip it until
  its text changes.
- **The lean-tests bullet lands in the right place.** Placement follows a fixed order:
  `## Conventions`, then a testing conventions or requirements heading, then a standards or
  quality section, else a new `## Conventions` section; the first in file order wins a tie.
  In a section with `###` subsections it goes under a testing subsection or a new
  `### Testing` one, never at the end of an unrelated list. Agents that only coordinate,
  plan, or own design are skipped by default.
- The scan runs the same on Linux, macOS and Windows (Git Bash): no GNU-only regex, and
  agent files with CRLF line endings still match their "not a conflict" entries.
- **Run ids no longer collide.** The random suffix grew from 4 to 8 hex characters; 50 ids
  started in the same second collided about 2% of the time. Existing ids stay valid.

## [1.7.1] — `/set-update` retires test-first wording in agent files; one run is enough

### Changed
- **One `/set-update` run finishes the upgrade.** When the installer brings in a newer
  version, `/set-update` now reads the newly installed command and runs its project
  migrations in the same run, instead of asking for a second run. It still asks for a
  second run if the new command cannot be read or you stop part-way. Upgrading from 1.7.0
  or earlier still takes two runs, since the older command lacks this step.

### Fixed
- **`/set-update` now migrates agent files to the build loop.** 1.7.0 replaced the loop in
  `CLAUDE.md` but never looked at `.claude/agents/*.md`, so migrated projects kept agents
  (frontmatter descriptions included) telling them to write a failing test before the code.
  Step 1b now scans every agent file for test-first wording, proposes a per-file rewrite of
  instruction text, and lists each matching dated learning for the user to retire, keep, or
  edit. The 1d report names every agent file still conflicting with the build loop.
- **The lean-tests bullet no longer needs an exact `## Conventions` heading.** Without one,
  `/set-update` offers a nearby standards, quality, or testing section, else a new
  `## Conventions` section, instead of skipping the file.

## [1.7.0] — No test-first process; "no new tests needed" by default

Follows Kent C. Dodds's current practice in his Kody repo (`docs/contributing/writing-tests.md`,
`docs/principles/test-the-workflow.md`, the PR template and the `control-kody` verification
docs), adapted to SET's own agents — no external bots.

### Changed
- **The test-first process is gone.** Builders implement, then add any test the testing
  principles call for in the same change. No acceptance tests are written before a builder
  starts, there are no throwing stubs and no "must fail first" check. `references/tdd-loop.md`
  is now `references/build-loop.md` (heading `### Per-Task Build Loop`).
- **Independent acceptance tests only for critical areas.** `/set-plan` tags a task with a
  `Critical area` when its behavior touches an entry in the project's `### Critical Areas`.
  After that task's builder finishes, a separate agent writes acceptance tests from the spec
  (never from the implementation) and runs them; the builder fixes the code and cannot edit
  the tests. Every other task gets no second author.
- **The verifier runs the change** once the way a caller would, where `CLAUDE.md` gives a way
  to run it, and **rejects rewritten assertions**: an existing assertion changed only to match
  new behavior is a failing criterion.
- **New tests are the exception.** `references/testing-principles.md` opens with "no new tests
  needed" and adds a test only for a critical-area invariant, a bug-fix regression, or logic no
  other test observes. New rules: extend the existing test first; no tests for helpers a
  caller's test already proves; assert what a caller would notice; no test-only code in
  production.
- **The verdict key `tdd_followed` is now `tests_ok`**, in `/set-build` and in
  `set-guard-agent-name.sh`.
- **The build gate and the PR body carry a "New tests" section.**
- **`/set-review` and QA** flag tests that miss the bar, duplicate helper tests, rewritten
  assertions and test-only production code.

### Added
- **`### Critical Areas` in a project's CLAUDE.md**, proposed by `/set-init` from the detected
  stack and confirmed by the user.
- **`/set-learn` proposes a check instead of prose** when a check can see the violation.
- **Drift and cleanup tests**: every copy of the testing principles and digest is pinned to its
  source; no shipped file mentions the retired process; the installer's cleanup is exercised.

### Notes
- Re-running the installer (which `/set-update` does) **deletes** the retired
  `references/tdd-loop.md` from `~/.claude/commands/`, or empties it if it cannot be deleted.
- `/set-update` replaces any older `### Per-Task … Loop` block in a project's CLAUDE.md,
  resyncs Testing Principles and the agents' `- Lean tests:` bullets, and offers a Critical
  Areas block — each with a diff and confirmation.

## [1.6.1] — Lean testing principles

### Added
- **SET now has default testing rules.** `references/testing-principles.md` (shipped via `install.sh`): one test per behavior/workflow, no shared setup hooks, no tautological assertions, a high bar to add a test. They reach the project's `CLAUDE.md`, specialist scaffolds, the plan template, the builder and QA prompts, and the verifier rubric. Verifier findings on leanness are advisory (`notes`); the verdict schema is unchanged.
- **More ecosystems.** `/set-init` detection and `/set-build` setup now cover PHP, .NET, Ruby, Java/Kotlin, Swift, Dart, Elixir, C/C++ and R, with lockfile-aware JS and Python resolution.

### Changed
- **The project's own testing standard wins** where it differs from these rules.
- **QA disputes, rather than assigns, leanness problems in acceptance tests**, which builders cannot edit.

### Notes
- `/set-update` offers to insert or resync the `### Testing Principles` and TDD loop blocks, with a diff and confirmation.

## [1.6.0] — Tests authored independently, not by ritual

### Changed
- **A builder no longer writes the tests it is graded on.** Recent agentic-testing results (Dan Luu's Zstd experiment, the TDAD paper) show that telling an agent to "do TDD" does not reliably improve correctness; a builder that writes both its tests and its code carries one misreading into both. `/set-plan` now lists **Acceptance Workflows** per task (caller-observable behavior, or an honest `None`), and a new Phase B0 in `/set-build` has a separate agent write them as failing tests — red for the right reason — before any builder starts. Builders receive them read-only. See `references/acceptance-tests.md`.
- **Verifiers probe, not just re-read.** Each verifier checks the acceptance tests are byte-unchanged, then runs up to three throwaway probe tests by explicit file path under a lock, deleting each in the same command. No worktrees are created, no source is edited, and nothing is committed. A failing probe becomes a `failing_criteria` entry.
- **The "NEVER skip TDD / mandatory" ritual language is gone** from the builder prompt. Builders run the existing tests for files they touch, add tests only for what the acceptance tests cannot reach, and write none for scaffolding, types or config.
- **The project's testing standard now outranks the loop.** New step 0 reads whatever testing docs `CLAUDE.md` names; test authors, builders and QA are all told to follow them over SET's defaults, including their limits on test count, shape and config-string pinning.

### Notes
- **The verdict schema is unchanged.** `tdd_followed` keeps its name (the guard hook and Phase C key off it) and now means the acceptance-test conditions above.
- **Cost:** one extra short agent per task with workflows. Existing projects get the new loop text via `/set-update`; a project that customized its own loop section keeps it.
## [1.5.3] — `--autonomous` actually chains

### Fixed
- **An autonomous run stopped at every phase boundary and waited for you.** `--autonomous` was parsed correctly and announced correctly, then each phase finished its work and ended its turn anyway — so you had to retype the flag on `/set-plan`, `/set-build`, `/set-review` and `/set-learn`, which is exactly what the flag exists to avoid. The handoff to the next phase was the one step in the pipeline described only in prose ("reads the next command file and continues"), with no concrete procedure behind it, and it lost every time to the natural instinct to stop and report at the end of a phase. It is now four explicit steps — resolve the next phase from the fixed chain order, read its command file, announce the hop, execute it in the same turn — written into each phase at the point the hop happens rather than only in the shared contract.
- **A broken chain was indistinguishable from a finished phase.** Every hop now prints `⇢ SET chain — build → review [n/N]` before it happens, so a chain that breaks is visible in the transcript at the moment it breaks instead of being inferred later from a phase that simply never ran.
- **Phase counters were wrong.** A run entered at `/set-design` reported `[1/2]` instead of `[1/5]`, and a `/set-review` reached from `/set-build` reported `[3/4]` instead of `[2/3]`. Each phase now carries a precomputed table of its own position for every entry point, so the numbers are looked up rather than derived.
- **Phase-boundary lines were reformatted from memory** (`▶ SET design — starting (autonomous, chain [1/2])` in place of `▶ SET design — starting, autonomous chain [1/5]`). The exact shape is now stated in each phase file, and phases are told to read the autonomous-mode contract before emitting anything rather than after.
- **Prose references to the arguments token rendered as empty backticks** in the expanded commands, so `/set-review` was literally instructed to "check `` for `--light`". Those references are now written as plain words; the two genuine substitution points are unchanged.

### Changed
- **A phase can no longer end an autonomous run because it disagrees with it.** Phases previously halted the chain on judgment — a build that would modify SET's own machinery, a project never `/set-init`'d, tasks with no executable test — which quietly turned a run you asked to be autonomous back into a supervised one. Those concerns are now recorded and carried to the end, where `/set-learn` reports them under **Concerns raised during the run**. Only genuine impossibility stops a chain: a missing command file, a phase with nothing to run on, or a Hard Boundary. A `BLOCK` verdict is explicitly not a stop — the chain still reaches `/set-learn`, because a run that ends without a Final Report is worse than one that reports being blocked.

### Notes
- **Autonomy is still conversation-only and still never written to disk.** Nothing here makes a chain resumable or lets a stale record re-enter autonomous mode; a broken chain is restarted by typing the flag again.
- **The Hard Boundaries are unchanged.** An autonomous run still never pushes, opens a PR, merges, or claims the work is verified.

## [1.5.2] — One-time fix for auto mode blocking updates

### Added
- **SET now tells you how to stop auto mode blocking the installer, instead of only working around it.** If you run Claude Code in auto mode, its classifier denies the installer's `curl … | bash` line, which meant typing that line by hand on every single update. `/set-init` and `/set-update` now detect this and offer to add a one-command exception to your `~/.claude/settings.json`, showing the change first. The installer prints the same guidance, and the README documents it for anyone searching the error text. Nothing appears unless you actually run in auto mode and the exception is missing.

### Fixed
- **`/set-update` claimed no setting could unblock the installer.** One can, and the command now points you at it rather than steering you away.

### Notes
- **The exception is narrow by design.** It names SET's installer only — auto mode stays on and nothing else is loosened. It does mean the classifier stops objecting to an unauthenticated script fetched from a mutable branch, which is the tradeoff you are accepting; declining costs you one `!` line per update and nothing else.
- **On an older SET, break the loop once by hand.** The offer ships in the version you do not have yet, so run the installer line yourself with a leading `!` this one time. After that `/set-update` can make the change for you.
- **Restart Claude Code after adding it** — settings are read at session start.

## [1.5.1] — `/set-update` finishes when the installer is blocked

### Fixed
- **`/set-update` stalled when Claude Code's auto-mode classifier refused to run the installer.** Piping a download into a shell is blocked at the permission gate, not by the sandbox, so disabling the sandbox never helped and the command had no answer for it. It now recognizes that denial, hands you the one line to run yourself with a leading `!`, and carries on — and it will not retry or reword the command to slip past the gate.
- **An installer you ran yourself was reported as unverified, even when it worked.** Output from a `!` line never reaches Claude, so the success banner `/set-update` waited for could not arrive on that path. It now confirms the result from what the installer leaves on disk, and checks that the file is from this run rather than an earlier one — so a line you never ran is not mistaken for a successful update.

## [1.5.0] — Enforcement hooks; Serena removed

### Added
- **Two enforcement hooks make the build's safety rules structural.** `set-deny-push.sh` blocks `git push` / `gh pr create` / `gh pr merge` / `gh api` writes to a pulls endpoint **from agents running inside an active `/set-build`** — including chained (`&&`, `;`, `|`, `&`, newline), wrapped (`sudo`, `env`, `timeout`, `nice`, `xargs`, `nohup`), keyword-bodied (`if … then`, `for … do`), subshell and `sh -c` forms. Quoted text and heredoc bodies are data, so a commit message that mentions `git push` is not a push, and `git commit` is always allowed. `set-guard-agent-name.sh` rejects a **named** verifier spawn, whose verdict would otherwise never arrive. Both fail closed on a bad payload or missing `jq`, and the push gate is built never to exceed its hook timeout (which would fail open).
- **The push gate is scoped to a running build, not to who is asking.** `/set-build` writes `.claude/set/RUN-IN-PROGRESS.md` in its worktree before spawning anyone and deletes it when it finishes; the hook denies only while that marker is live. So asking Claude to push or open a PR in an ordinary session works normally — it is only agents *mid-build* that are stopped. Your own session is allowed either way, and `!git push` bypasses hooks entirely. Scoping is by location, so a build in one repo never gates a push in another. A build that crashes leaves its marker behind, so the marker records the session pid and a start time: once that process is gone — or after 15 minutes with no pid recorded — the gate releases itself. Every ambiguous case (unknown pid, another host, an unparseable marker) keeps the gate **on**, and the denial message names the file to delete.
- **Hooks are registered per project, portably.** `install.sh` places the scripts at `~/.claude/set/hooks/`; `/set-init` and `/set-update` append them to the project's `.claude/settings.json` (idempotent, never touching your other hooks) as the literal `$HOME/.claude/set/hooks/…`, so the committed settings resolve on the host, in a devcontainer, and on a collaborator's machine. They never land in `~/.claude/settings.json`. Remove with `set-hooks.mjs uninstall`, which drops only SET's entries.
- **`/set-update` warns when it upgraded itself mid-run** and lists what is still pending (hook registration, stale bookkeeping), so a one-run upgrade is not mistaken for a complete one.
- **SET-spawned builders carry a `-set` name suffix**, making SET teammates identifiable in hook payloads, transcripts and logs.

### Changed
- **Command specs and context files trimmed.** Duplicated guidance was collapsed to a single source, and rules the new hooks now enforce structurally are stated once rather than restated per command. Behavior is unchanged; the brief each builder receives is smaller. `/set-init` also writes a leaner block into your project's CLAUDE.md.

### Removed
- **Serena integration.** Retrieval is keyword search over the learning shards — the path that already ran by default. Serena was unreachable from the walled environments SET targets and could not serve parallel teammates. **Breaking:** `serena_enabled` is no longer read; `/set-update` removes SET's own bookkeeping (`serena_enabled`, `.serena-migrated`) and leaves `.serena/memories/` untouched.

### Notes
- **Run `/set-update` twice** on an existing project: the first run (your old `/set-update`) fetches this version's files; the second registers the hooks and removes stale Serena bookkeeping. From this version on, `/set-update` warns when it upgraded itself mid-run and lists what is still pending.
- **The push gate is a safety net, not a sandbox.** `eval`, `$var` expansion, git/gh aliases and scripts written to disk are out of scope. The "your own session may push" carve-out is verified for in-process `Agent` spawns (the default `/set-build`); workflow agents (`--use-workflow`, `/set-review`) and separate-process (tmux) teammates were not probed and may present a main-shaped payload. Two cases fail **open** by design and are worth knowing: if `/set-build` dies before writing its marker, that build runs ungated, and a `cwd` outside any git repo reads as "no build running".
- **`.claude/settings.json` is now committed**, so a clone of a SET-managed repo gets the enforcement hooks instead of silently getting none. Cloning such a repo therefore installs hooks that intercept `git push` and `Agent` calls in that project. Personal settings stay in `.claude/settings.local.json`, which is git-ignored along with the transient run marker.
- **Restart Claude Code after updating** — hooks are read at session start.
- To push yourself, type `!git push origin <branch>` — `!` runs in your shell, no tool call, no hook.

## [1.4.0] — Agent Teams now start correctly

### Fixed
- **Configuration issue that kept Agent Teams from initializing.** `/set-build` silently ran on the dynamic-workflow path instead. `install.sh` and `/set-init` now write the right settings; `/set-update` adds them to existing projects.

### Changed
- **`/set-build` halts when Agent Teams are unavailable** instead of quietly switching to the workflow path — the two produce different results, and the substitution was invisible. Use `--use-workflow` to run that path deliberately.

### Notes
- **Restart Claude Code after updating.** These settings are read at session start.

## [1.3.3] — Clearer installer errors in containers

### Fixed
- **The installer failed with an unexplained permission error** when `~/.claude/commands` was read-only. It now explains that SET is installed on the host and inherited by containers, and reports the version currently mounted.

## [1.3.2] — More accurate Agent Team availability check

### Fixed
- **`/set-build` could report Agent Teams as unavailable when they were fine**, and switch to the workflow path. The check is now more reliable and names what actually failed.

## [1.3.1] — Update notes cover every release

### Fixed
- **`/set-update` showed only the newest release's notes**, skipping anything in between. Upgrades spanning several versions now list each one.

## [1.3.0] — Durable autonomous runs

### Added
- **Autonomous runs survive a crash.** `/set-build --resume` picks up where the run stopped, re-dispatching only work that wasn't committed and leaving the working tree intact. Checkpoints are taken at phase boundaries and at meaningful points within a phase. Requires Node 24; degrades gracefully without it.

### Fixed
- **Build verifiers and review lenses reported no results.** Their verdicts were being discarded, so tasks looked unverified even when the work was done.
- **Stalled-task detection** no longer burns polling rounds on a task that already finished.

## [1.2.1] — Acceptance check wording

### Fixed
- Autonomous runs now hand back **this project's** acceptance check rather than assuming a browser check.

## [1.2.0] — Autonomous mode + `--verbose`

### Added
- **`--autonomous` on all five cycle phases.** Runs the rest of the cycle through `/set-learn` without stopping at human gates. Applies to the current conversation only — it is never persisted, so a stale flag cannot leak into a later run.
- **Bounded iterate loop in `/set-review --autonomous`.** Findings are routed to the specialist that owns each one, fixed in fresh contexts, then independently re-reviewed. Exits on a clean review, no new findings, or 2 rounds.
- **`--verbose`** on all five phases. Default output reports phase boundaries; `--verbose` adds per-agent spawn/return.
- **The installer reports what's new** when the version changes, and `/set-update` leads with the same summary.

### Notes
- Autonomous runs never push, open a PR, merge, or claim work is verified — they always end by handing you the acceptance check and the push decision.
- Prefer starting autonomy at `/set-plan` from an approved spec. `--autonomous` on `/set-design` works but has the agent author its own requirements.
- Learnings captured during an autonomous run are tagged `(unverified cycle)`.

## [1.1.0] — Agent Teams by default

### Changed
- **`/set-build` now runs as a native Agent Team by default.** `--use-workflow` runs the same build brief on the dynamic-workflow path instead. `--use-agent-team` still exists as a silent no-op alias for the default.
- **The previous `--use-agent-team` implementation was dead code.** It called a `Teammate` tool with spawn/shutdown/cleanup operations that do not exist in the current Claude Code harness. It has been rewritten against the real API: the `Agent` tool spawns teammates, `SendMessage` coordinates them and requests shutdown, and the shared Task tools track task state. There is no native "coordinator" agent in Claude Code — the lead session is the coordinator.
- **A dedicated verifier teammate per task, capped at a concurrency ceiling of 4, writes no code** — preserving the fresh-verifier bar from the workflow path.
- **A stall timeout (3 unchanged polls, then 3 more)** prevents a lagging task's status from deadlocking its `blockedBy` dependents.
- **An availability gate guards the default path.** `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` is now REQUIRED (a session restart is needed after first write). If Agent Teams are unavailable, `/set-build` prompts to run on the workflow path now or stop and enable Agent Teams.
- **`install.sh` now treats a missing env var as an error, not a warning**, with a diagnostic naming both possible failure causes.
- **`/set-review` is unchanged** — still runs on dynamic workflows.

## [1.0.1] — Fix `/set-update` install reliability

> **Upgrading from pre-1.0?** Run the installer once in your terminal (not via `/set-update`): `curl -sL https://raw.githubusercontent.com/bhall2001/superpowers-engineering-team/main/install.sh | bash`. See the README "Upgrading from a pre-1.0 install" section for why.

### Fixed
- **`/set-update` could silently fail to update the SET commands.** When Claude ran the installer for `/set-update`, it executed inside Claude Code's sandbox, which blocks network access and writes to `~/.claude/` — so every command fetch failed with a misleading `"no local checkout and fetch failed"` while appearing to "run". (This was a latent issue: the pre-1.0 installer also could not write to `~/.claude/commands/` under the sandbox.) `/set-update` now instructs Claude to run the installer **with the sandbox disabled** (one permission prompt), or the user can run the line themselves in a terminal.
- **Installer now downloads the repo once instead of fetching each command file individually.** The no-checkout path resolves a single source (tarball, falling back to `git clone`) and copies all files locally — one network call instead of eleven, far fewer failure points.
- **Installer fails loudly.** It now exits non-zero with a clear ❌ and sandbox/network guidance when commands could not be installed, and asserts the installed commands are current (no stale pre-1.0 leftovers) — so a no-op update can no longer look successful.

## [1.0.0] — Workflow-native build & review (drop Compound Teams)

### Changed — orchestration
- **Dropped the Compound Teams dependency.** `/set-build` and `/set-review` now run on Claude Code's native **dynamic workflows** (the `Workflow` tool). No marketplace to register, no `compound-teams` plugin to install.
- **`/set-build` is now a brief compiler + gatekeeper.** It compiles the approved plan into one build brief (per-task context bundle: spec section, learning shards, specialist referenced by name, acceptance bar) + a global verification rubric + escalation policy, then hands execution to a dynamic workflow that fans out parallel builders (routed by each task's `Specialist` as the subagent `agentType`), runs the per-task TDD loop, and **schema-verifies each task with a fresh verifier** before folding it back.
- **SET no longer implements the Ralph Loop retry/escalation mechanics.** The workflow's native verify-and-revise loop owns that; SET specifies only the bar and the escalation policy.
- **`/set-review` defaults to a dynamic-workflow fan-out** across four independent lenses (spec compliance, security, architecture, correctness) × affected modules, then synthesizes a ship/iterate/block verdict. Each lens is a fresh-context agent that did not write the code and treats the build's verification report as claims to audit. `--light` runs four plain parallel subagents for small diffs.

### Added
- **`/set-build --use-agent-team`** — optional autonomous Agent Team build mode (native Agent Teams). First-class, not a fallback: when run with permissions skipped the team is autonomous, and its good/bad decisions feed `/set-learn`. Requires `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` (written by the installer by default).
- Verification verdicts are returned as structured schema objects so SET can gate ship/iterate programmatically.

### Changed — install & docs
- **`install.sh` no longer embeds command bodies as heredocs.** It installs command files by copying from `plugins/set/commands/` when run from a checkout, or fetching them from GitHub raw under `curl | bash`. The plugin files are now the single source of truth (eliminates the prior plugin-vs-installer divergence).
- `/set-update` updates SET + Superpowers + Serena (Compound Teams removed).
- `/set-init` no longer checks for Compound Teams; it notes that dynamic workflows are built into Claude Code (Pro users enable via `/config`). It still writes the Agent Teams env flag by default for the optional `--use-agent-team` mode.
- Plugin/marketplace metadata bumped to **1.0.0**; docs reworded throughout.

### Migration Notes (for existing users)
- **To reach v1, run the installer once in your own terminal (NOT via `/set-update`):**
  ```bash
  curl -sL https://raw.githubusercontent.com/bhall2001/superpowers-engineering-team/main/install.sh | bash
  ```
  Your installed `/set-update` is the pre-1.0 version; when Claude runs it the installer executes inside Claude Code's sandbox, which blocks the network/writes it needs, so it can't pull the new commands. Running the one-liner in a terminal sidesteps the sandbox. See the README "Upgrading from a pre-1.0 install" section. After this one-time step, `/set-update` works normally from inside Claude Code. You can uninstall the `compound-teams` plugin — SET no longer uses it.
- **`/set-update` now migrates an already-initialized project** (Step 1, before the installer re-run): it reconciles stale SET-generated content on disk — the old `### Ralph Loop (All Teammates Follow This)` block in `CLAUDE.md` and `"specialist on a SET Agent Team"` openers in `.claude/agents/*.md` — showing a diff and applying only on confirmation. Migration runs *before* the reinstall so it executes with known logic and isn't clobbered mid-run. Idempotent; touches only the known stale lines, never user customization.
- The default build/review path needs no setup beyond having dynamic workflows enabled (Pro users: `/config` → Dynamic workflows). The `--use-agent-team` mode needs the Agent Teams env flag, which the installer writes for you.
- Your plans, specs, shards, taxonomy, and `/set-learn` data are unchanged and fully compatible.

## [Unreleased]

### Added — Sharded Learnings + Optional Serena MCP
- Learnings now sharded by free-form domain into `.claude/set/learnings/{domain}.md`. `/set-plan` tags each task with relevant shards; `/set-build` injects only those shards into each task's context. Keeps per-task context small while total learnings grow without bound.
- `.claude/set/taxonomy.md` — project-specific, free-form domain list maintained by `/set-learn`.
- Cross-domain learnings duplicate into each relevant shard (both agents need full context).
- Optional Serena MCP integration: when enabled, `/set-learn` mirrors learnings to `.serena/memories/` w/ domain frontmatter. `/set-build` queries Serena top-5 per task using raw task description; deduped against loaded shards. Shards stay source of truth — Serena is an index.
- Lazy Serena detection in `/set-learn` and `/set-build`: if `config.json` has no `serena_enabled` key, Serena is detected on first run; if found, user is prompted once and answer is persisted. Handles users who install Serena after `/set-init`.
- `/set-update` re-detects Serena and prompts to toggle.

### Changed
- Legacy monolithic `.claude/set/learnings.md` is auto-split on first `/set-learn` run after upgrade: `/set-learn` proposes a taxonomy, user approves, entries are classified into shards, legacy file is deleted.
- `/set-review` loads shards whose domains intersect the diff, not a single flat file.
- `CLAUDE.md` now holds only cross-cutting, universally-applicable learnings (rare) plus structural facts. The vast majority of learnings route to shards.

### Migration Notes (for existing users)
- Run `/set-update` to pick up the new command files.
- On your next `/set-learn`, you'll be prompted to approve a taxonomy and the legacy `learnings.md` will be split automatically.
- If you use Serena MCP, you'll be prompted to enable integration on next `/set-learn` or `/set-build`. You can change your mind later via `/set-update`.

### Added
- `/set-init` — one-time project initialization, stack detection, specialist agent scaffolding
- `/set-update` — update SET + Superpowers + Compound Teams to latest versions
- Git worktree support baked into `/set-build` Step 1 — isolated branch, setup, clean baseline verify
- Two-level learning loop in `/set-learn` — project-level (CLAUDE.md) + agent-level (`.claude/agents/*.md`)
- Domain specialist routing — tasks tagged in `/set-plan`, routed to matching agents in `/set-build`
- Enhanced QA with two-stage review (spec compliance, then code quality)
- Self-review checklist embedded in every task description
- `docs/` directory with user documentation

### Changed
- Final phase renamed from `/set-self-feedback` to `/set-learn`
- `/set-build` now creates isolated worktree before spawning agents (previously manual)
- Team size scaling based on task count (1+QA, 2+QA, 3+QA)
- SET is not in an official Claude marketplace — install and update both go through `install.sh` only
- `/set-update` now re-runs the installer to pull latest SET commands (was previously `/plugin update set`, which failed)
- Docs updated to remove the plugin-marketplace install path for now

## [0.1.0] — Initial Release

### Added
- Core pipeline: `/set-design` → `/set-plan` → `/set-build` → `/set-review`
- TDD Ralph Loop for all builders
- Compound Teams integration for parallel agent execution
- Superpowers integration for spec-first design
