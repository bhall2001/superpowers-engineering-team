# SET Command Reference

## `/set-init`

**Run once per project** before starting the pipeline.

Detects your tech stack, scaffolds domain specialist agents, augments `CLAUDE.md` with conventions and build commands, and creates required directories.

**What it creates:**
- `.claude/agents/` — specialist agent definitions (DB, UI, API, QA, architect based on detected stack)
- `.claude/plans/` — where task plans are stored
- `docs/superpowers/specs/` — where design specs are saved

**Ownership line:** The `CLAUDE.md` block tells every agent "This codebase is yours: what it's for and how it's built are your call, and you'll keep building on it." (scoped: inside a cycle, the approved spec and acceptance tests are already decided). On by default. Working in a repo that isn't yours? Add `SET: no-ownership` to `CLAUDE.md` and SET will neither write nor re-offer it. `/set-update` offers the line to projects initialized before it existed.

**Safety:** Never overwrites existing files. Shows proposed changes and asks for confirmation.

---

## `/set-design [feature idea]`

**Phase 1 — Design**

Runs the Superpowers collaborative design process for your feature. Works through the idea section by section, stops for human approval at each stage.

**Output:** Design spec saved to `docs/superpowers/specs/`

**Next step:** `/set-plan`

---

## `/set-plan`

**Phase 2 — Plan**

Reads the latest design spec and transposes it into a parallelizable task plan optimized for parallel subagent fan-out.

**Each task in the plan includes:**
- Acceptance criteria ("Done when...")
- Critical area (an entry from the project's `### Critical Areas`, or none)
- Acceptance workflows, only where a new test is warranted (the builder writes them; on a critical-area task a separate agent writes them from the spec after the build)
- Self-review checklist
- Specialist tag (which agent should handle it)
- Dependency links (blockedBy)

**Output:** Plan saved to `.claude/plans/`

**Next step:** `/set-build`

---

## `/set-build`

**Phase 3 — Build**

Executes the plan as a native Agent Team, building against independently authored acceptance tests with a fresh verifier per task.

**Build modes.** By default, `/set-build` compiles the plan into a build brief, then spawns builder teammates — one per task, routed by the task's `Specialist` — plus a dedicated verifier teammate per task that writes no code and checks the work against the rubric. This requires the Agent Teams env flag, which the installer writes by default.

Pass `--use-workflow` to run the same brief as a dynamic workflow instead. That path needs no env flag and is what `/set-build` offers as a fallback if Agent Teams are unavailable. `--use-agent-team` is accepted as a no-op alias for the default.

### Step 1: Isolated Worktree
Creates a `feat/{feature-name}` branch in an isolated worktree. Runs project setup. Verifies tests pass before any implementation begins.

**Disabling worktrees:** If `git worktree` isn't viable on your system, you can skip worktree creation and build on the current branch:

- Per-run: `/set-build --no-worktree`
- Per-run override (force on): `/set-build --worktree`
- Per-project default: add `SET: no-worktree` to CLAUDE.md

Precedence: CLI flag > CLAUDE.md > default (enabled). In no-worktree mode, project setup and baseline tests still run, but on the current branch with no `cd`.

### Step 2–4: Parallel Build and Verify
Spawns one builder teammate per task, each routed by the task's specialist (matched from `.claude/agents/`). Each builder runs the per-task build loop, writing any warranted tests alongside its code. On a task that touches a critical area, a separate agent then writes acceptance tests from the spec, which the builder cannot edit. A dedicated verifier teammate — one that did not write the code — then checks each task against a rubric before it folds back. SET no longer hand-rolls retry or escalation mechanics: the team runs a verify-and-revise loop until each task meets the bar.

**Per-task build loop:**
1. Acceptance tests, if the task has any, are already written (read-only). Run the existing tests for the files you touch. "No new tests needed" is the default: add one only for a critical-area invariant, a bug-fix regression, or logic no other test observes
2. Implement until the acceptance and existing tests pass
3. Refactor while keeping green
4. Lint → typecheck → self-review
5. Commit only when all checks pass

**Per-task verification rubric:**
- Spec compliance (every acceptance criterion verified independently)
- Existing tests pass; on a critical-area task the acceptance tests pass and are unmodified; no existing assertion rewritten just to match new behavior
- The change exercised once the way a caller would, where the project can run it locally
- Throwaway probe tests (added and removed, never committed)
- Lint and typecheck clean
- Advisory: builder-added tests that miss the bar, helper tests a caller's test covers, test-only code in production

The gate report ends with a **New tests** section (`No new tests needed.` or each new test and why), carried into the PR body.

**Agents decide among themselves.** No agent stops to ask the lead or you what a criterion means. A builder facing ambiguity picks the reading closest to the spec and records it as a `SET-Decision:` commit trailer; the verifier judges that assumption against the spec. A builder that believes an acceptance test or a finding is wrong files a dispute: a fresh agent in the disputed role answers, and a deadlock goes to a third fresh agent whose ruling is binding. The lead only spawns and relays. A builder never edits an acceptance test under any outcome. Every recorded decision is listed at the build gate and carried into `/set-review`, and survives `--resume`.

### Wrap Up
Folds completed tasks back, reports worktree location, and suggests `/set-review`.

**Note:** Worktree is preserved for `/set-review` to examine. In no-worktree mode, `/set-review` operates against the current branch instead.

**Next step:** `/set-review`

---

## `/set-review`

**Phase 4 — Review**

A dynamic-workflow fan-out examines all changes across four lenses × the affected modules. Each lens agent is independent — it did not write the code, and it treats the build's verification report as claims to audit rather than facts:

1. **Spec Compliance** — reads design spec + plan, verifies everything was built as designed
2. **Security** — injection, XSS, hardcoded secrets, auth gaps, missing validation
3. **Architecture** — patterns, conventions, abstractions, dependencies
4. **Correctness** — logic errors, edge cases, test coverage

SET synthesizes the findings into a single ship/iterate/block verdict. For small diffs, `/set-review --light` runs four plain parallel subagents instead of the full per-module fan-out.

**Finishing step:** Offers four options (merge to main, create PR, keep branch, discard) via Superpowers' `finishing-a-development-branch`.

**Next step:** `/set-learn`

---

## `/set-learn`

**Phase 5 — Learn**

The self-improving loop. Analyzes the full cycle (design through review) and updates the system.

**Project-level updates (CLAUDE.md):**
- What worked well (patterns to repeat)
- What failed (mistakes to avoid)
- Recurring bugs (things to watch for)
- Build command updates
- Architecture updates

**Agent-level updates (`.claude/agents/*.md`):**
- Domain knowledge gaps revealed by the cycle
- Common mistakes this agent made
- Patterns this agent handled well
- New conventions to follow

Each agent gets updates specific to its performance. Cross-agent learnings go to `CLAUDE.md`.

**Archives** the completed plan.

---

## `/set-update`

**Maintenance**

Updates SET and Superpowers to the latest versions, and migrates project files from earlier SET versions. SET is not in an official Claude marketplace — update by re-running the installer.

```bash
curl -sL https://raw.githubusercontent.com/bhall2001/superpowers-engineering-team/main/install.sh | bash
```

```
/plugin update superpowers@claude-plugins-official
```

Run periodically to get improvements and bug fixes.

**One run is enough from 1.7.1 on.** If the installer brings in a newer version,
`/set-update` reads the newly installed command and applies its project migrations in the
same run. Upgrading **from 1.7.0 or earlier** still takes two runs, because the older
command does not have that step. It ends with "Run /set-update once more"; do that once.
If a later run ever prints that line, run it again too.

---

## Switches

### `--autonomous`

Valid on all five cycle phases. Runs that phase and every remaining phase through
`/set-learn` without stopping at human gates.

On `/set-learn` there is nothing left to chain to, but the flag still suppresses that
phase's own gates — it otherwise asks you to approve the taxonomy, each new domain, and
every agent update. Under the flag it applies them and reports what it applied.

```bash
/set-plan my-feature --autonomous
```

On an `ITERATE` verdict, `/set-review` runs a bounded fix-and-re-review loop: findings
are routed to the specialist owning each domain, then re-reviewed by a fresh four-lens
pass. It stops when the review is clean, when a round turns up no new findings, or after
2 rounds. A `BLOCK` verdict or a failed lens halts immediately.

An autonomous run **never pushes, opens a PR, merges, or claims the work verified.** It
ends by handing you your project's acceptance check and the push decision — whatever
`CLAUDE.md` says decides that a change actually works: running the CLI, hitting the
endpoint, exercising the page, a manual QA pass. Automated tests do not count; the run
already ran those and would be grading its own homework.

Autonomy carries in the session only — nothing is written to disk, so a later manual
command is never silently auto-chained. Runs are not resumable after a crash; re-invoke
from the last completed phase.

### `--verbose`

Valid on all five cycle phases, with or without `--autonomous`.

Default output is one line entering and leaving each phase. `--verbose` adds each agent
spawn and return — useful on a supervised `/set-build`, which otherwise runs an entire
Agent Team silently between spawn and the final gate.

There is no `--quiet`: phase boundaries are the floor, since a supervised run's output is
what you act on at the gate.
