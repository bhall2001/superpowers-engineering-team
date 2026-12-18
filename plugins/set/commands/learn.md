---
description: "Extracts patterns, failures, and insights from the most recent SET cycle and persists them as sharded domain learnings, then evolves agent definitions. Use after /set-review completes, when a user says 'capture learnings', 'run learn', 'update the agents', or 'finish the cycle'. Do NOT use mid-build or when no build/review cycle has completed."
---

# SET Learn — Extract, Learn, Improve

Extract and persist learnings from the most recent SET cycle.

## Input

The command argument string is optional — a feature name or context hint. If empty, analyze the most recent build/review cycle.

Parse `--verbose` per `~/.claude/commands/references/autonomous-mode.md`.

**When `--verbose` appears, or when a Final Report payload arrived from `/set-review`,
read `~/.claude/commands/references/autonomous-mode.md` in full before emitting the
opening boundary line or doing any other work.** That file defines the line's exact
format, the gates this phase suppresses in a chained run, and the Autonomous Final
Report shape this phase is the sole producer of.

**Emit phase-boundary lines on every run**, whether or not this phase was reached via a
chain, in the Verbosity Levels format from that reference: the `▶ SET learn — starting`
line once flags are parsed, and the `◀ SET learn — {shards written}` line as the phase
ends, before the Step 8 report. In a chained run the same lines carry the chain annotation
and `[n/N]`; otherwise omit both. Emit each line once per run. This phase dispatches no
agents, so `--verbose` adds no per-agent lines here.

**The literal opening line, in a chained run** (copy this shape exactly — comma before
`autonomous chain`, brackets last, nothing parenthesized):

```
▶ SET learn — starting, autonomous chain [n/N]
```

`/set-learn` is always the **last** phase, so `n` always equals `N`:

| Entered at | learn's line |
|---|---|
| `design` | `[5/5]` |
| `plan` | `[4/4]` |
| `build` | `[3/3]` |
| `review` | `[2/2]` |
| `learn` (typed directly) | `[1/1]` |

Outside a chain, emit `▶ SET learn — starting` with no chain annotation.

**`--autonomous` is valid here.** `/set-learn` is the last phase, so it chains nowhere —
but this phase asks the user to approve a taxonomy, approve new domains, and approve
agent updates. Those gates need suppressing whether the phase was chained into or invoked
directly with the flag.

`--autonomous` and "reached via an autonomous chain" have the **same effect** on this
phase: apply the taxonomy, new domains, and agent updates without asking, and report
everything applied so the human can review it after. Treat either as sufficient; the rest
of this file says "in an autonomous chain" to mean both.

## Process

### 1. Gather Context

```bash
# Recent commits from this cycle
git diff HEAD~10..HEAD --stat
git log --oneline -10

# Design spec used
ls docs/superpowers/specs/*.md 2>/dev/null | tail -5

# Plan used
ls .claude/plans/*.md 2>/dev/null
```

Read the most recent spec from `docs/superpowers/specs/` and plan from `.claude/plans/` by name. Also read any review findings from `/set-review`.

### 2. Analyze the Cycle

Examine the full arc — design through review — not just the final code:

**What worked — patterns to reinforce:**
- Code patterns that solved problems cleanly
- Libraries or approaches that proved effective
- Task decomposition that enabled good parallelism
- Build orchestration that reduced conflicts (Agent Team coordination, or workflow fan-out in `--use-workflow` runs)

**What failed — patterns to avoid:**
- Approaches tried and abandoned (and WHY they failed)
- Libraries that didn't work as expected
- Wrong assumptions in the design or plan
- Spec ambiguities that led to rework

**Recurring bugs — patterns to prevent:**
- Errors that appeared repeatedly during the per-task build loop
- Common mistakes builder agents made
- Things linter/type checker caught repeatedly
- Review/QA findings that could have been caught earlier

**Process insights — improvements to SET itself:**
- Was task granularity right?
- Did specialist routing work?
- Were acceptance criteria specific enough for QA to verify?

### 3. Update Sharded Learnings in `.claude/set/learnings/`

Learnings are sharded by domain into `.claude/set/learnings/{domain}.md` files. The domain taxonomy lives in `.claude/set/taxonomy.md`.

#### 3a: Migrate monolithic `learnings.md` if present (first-run only)

If `.claude/set/learnings.md` exists, auto-split it:

1. Read the full file
2. Propose a taxonomy (5-15 domains typical) by grouping entries by topic. Use project-specific names — `security`, `pg-drizzle`, `react-components`, etc.
3. Then:
   - **Without an autonomous chain:** show the proposed taxonomy to the user:
     > "Proposed taxonomy from existing learnings:
     > - {domain1}: {short description}
     > ...
     > Approve, edit, or reject."
   - **In an autonomous chain:** adopt the proposed taxonomy without asking, and list the
     domains it created in the Final Report so the human can review them.
4. Then write `.claude/set/taxonomy.md`:
   ```markdown
   # Learning Taxonomy

   Free-form domains for sharded learnings in `.claude/set/learnings/`.

   - {domain1}: {short description}
   ```
5. Classify each entry into one or more domains. Duplicate cross-domain entries (see 3c).
6. Write each to `.claude/set/learnings/{domain}.md` with frontmatter:
   ```markdown
   ---
   domain: {domain}
   description: {short description from taxonomy}
   ---

   # {Domain} Learnings

   ## What Works
   ## What Failed
   ## Recurring Bugs
   ```
7. Delete the old `.claude/set/learnings.md`. Tell the user it was split and deleted.

#### 3b: Classify new learnings against the taxonomy

For each new learning from this cycle:

1. Read `.claude/set/taxonomy.md`. If empty, propose an initial taxonomy from this cycle's learnings (same approval flow as 3a step 3).
2. Match the learning against domain names + descriptions. Pick the best-fit domain(s).
3. If the learning spans multiple domains, assign to ALL relevant domains (duplication is expected — see 3c).
4. If NO existing domain fits, propose a new domain name + description.
   - **Without an autonomous chain:** ask the user to approve before adding it to `taxonomy.md`.
   - **In an autonomous chain:** add it without asking, and name every domain added this
     run in the Final Report.

#### 3c: Duplicate cross-domain learnings

Learnings that apply to multiple domains are **copied into each relevant shard**. A learning about "validating user input on API routes that write to the DB" goes into BOTH `api.md` and `db.md`.

#### 3d: Write to shard files

Append each learning to `.claude/set/learnings/{domain}.md` under the correct section (`## What Works` / `## What Failed` / `## Recurring Bugs`). Create the file with frontmatter if it doesn't exist.

Read `references/learn-entry-format.md` for entry format rules and examples before writing any shard entries.

**Autonomous-cycle tagging.** When reached via an autonomous chain, append
` (unverified cycle)` to each entry's date prefix:

```
[2026-08-13] (unverified cycle) Some learning...
```

The tag exists because `/set-learn` runs before any human has checked the work against
this project's acceptance bar, so a learning captured here may encode a mistake as a
pattern. Tagged entries stay traceable and removable rather than anonymous. Shards are
plain markdown — a human can delete or promote the entry after verifying.

#### 3d-bis: A rule a check can enforce becomes a check, not prose

Before writing a "What Failed" or "Recurring Bugs" entry, ask whether software could catch
it: a lint rule, a type, a test that pins two copies equal, or a script in the project's
validate step. Prose drifts and gets skipped; a failing check does not. If a check can see
the violation in the file without guessing about other code, propose the check instead
(file, rule, and the message it prints, which says why) and record a one-line shard entry
that points at it. If the same review comment appeared twice in this cycle, that is the
signal. Proposing is all this step does — the human approves it like any other change, and
it is built in a later cycle, not here.

#### 3e: Global-importance learnings → CLAUDE.md

A learning that every agent must always apply goes into `CLAUDE.md` instead of (or in addition to) a shard. Bar is high — examples: project-wide security rules, absolute conventions that cause silent bugs if missed. Most learnings do NOT meet this bar. When in doubt, shard.

### 4. Update Build Commands in CLAUDE.md (if needed)

If test/lint/typecheck commands changed or new ones were discovered, update the "Build Commands" section in `CLAUDE.md`.

### 5. Update Architecture in CLAUDE.md (if needed)

If the project structure changed (new directories, new major modules), update `CLAUDE.md`.

### 6. Evolve Agents

#### 6a: Identify participating agents

Derive which agents actually worked this cycle from git log — do NOT read all agent files:

```bash
git log --oneline -20 --format="%s %b" --invert-grep --grep="^checkpoint: "
```

**Exclude checkpoint commits** — the lead authors those during a build, and on a run that
checkpoints often they crowd builder commits out of the 20-commit window, leaving no agents
identifiable and silently skipping agent evolution.

Look for agent names in commit messages (builders sign commits with their agent name or task descriptions reference specialists). Task history may also help — from `TaskList()` on the default Agent Team path, or the workflow's per-task verdicts in a `--use-workflow` run — if available; `git log` is the primary signal.

Only read `.claude/agents/{name}.md` for agents confirmed to have participated. If no agents can be identified from git log, skip to step 7.

For each confirmed participant, look for:
- Verification/QA rejections — what was wrong?
- Review findings in code this agent wrote
- Build-loop struggles — errors hit repeatedly (the verifier or test loop flagged the same issue)
- Scope violations — code modified outside assigned task
- Patterns handled well — clean implementations that passed verification on first attempt

#### 6b: Propose agent updates

For each agent with findings, propose additions to its `.md` file:

**Domain Knowledge** — project-specific patterns:
```
- Always use `prepare: false` when creating postgres connections for Supabase
```

**Conventions** — rules the agent violated:
```
- Never modify logic outside the files listed in your task.
```

**Common Mistakes** — repeated errors:
```
## Common Mistakes (avoid these)
- [2026-03-18] Putting `from copy import copy` inside function bodies instead of at module top
```

**Key Files** — new files relevant to this agent's domain.

#### 6c: Apply updates

- **Without an autonomous chain:** show the user each proposed change before writing.
  Get confirmation.
- **In an autonomous chain:** apply the updates without asking — there is no one to
  confirm. List every agent file changed in the Final Report so the human reviews them
  alongside the shards.
- NEVER remove existing content — only append or update.
- Date new entries with `[YYYY-MM-DD]`.
- If an agent file exceeds ~100 lines, suggest splitting domain knowledge into a referenced file.

#### 6d: Cross-agent learnings

If a finding applies to ALL agents, put it in `CLAUDE.md` or a `conventions` shard. Do NOT duplicate across every agent file.

### 7. Archive Plan

```bash
mkdir -p .claude/plans/archive
mv .claude/plans/{feature}.md .claude/plans/archive/{feature}.md 2>/dev/null
```

### 7b: Verify shards are visible to git

`/set-learn` never commits — that call is the human's. But shards only carry forward to
future cycles if they are *committable*, so verify they are not silently ignored. Many
repos ignore `.claude/` wholesale, which would make every learning written above
invisible to `git status` and lost when a worktree or container is torn down.

```bash
git check-ignore -q .claude/set/learnings/ && echo IGNORED || echo TRACKABLE
```

If it prints `IGNORED`, warn prominently in the report:

> ⚠️  `.claude/set/learnings/` is gitignored — the {N} learnings written this cycle will
> NOT persist. Future agent teams will not see them.
>
> Fix `.gitignore` by excluding `.claude/`'s *contents* rather than the directory, then
> negating `.claude/set/`:
>
> ```
> .claude/*
> !.claude/set/
> ```
>
> The trailing `*` is required. Git will not re-include a path whose parent directory is
> itself excluded, so a bare `.claude/` line makes `!.claude/set/` a silent no-op.

Then list the shard files changed this cycle so the human can review and commit them:

```bash
git status --short .claude/set/
```

### 8. Report to User

- How many new learnings added, broken down by shard (`{domain}: N entries`)
- Any new domains proposed and added to the taxonomy
- Whether a migration from monolithic `learnings.md` happened
- Any updates to `CLAUDE.md` — these should be rare
- **Shard files changed, and whether they are trackable by git** — plus the ignored-path
  warning from 7b if it fired. State plainly that committing them is the user's call.
- Which agents were updated and what was added
- Any patterns that contradict previous ones (update, don't duplicate)
- Process insights about SET itself (task sizing, specialist routing, etc.)
- Suggestions for what to build or fix next

**When reached via an autonomous chain,** emit the Autonomous Final Report from
`~/.claude/commands/references/autonomous-mode.md` instead of the normal report,
filling in every field from the chain: phases run, build results, review verdict,
`rounds_spent`, `exit_condition`, `remaining_findings`, `concerns_raised`, the plan's
unresolved questions, artifact paths, and the shards written this run.

**Render every `concerns_raised` entry** under its own heading in the report. These are
problems an earlier phase saw and deliberately chained past instead of halting on — the
whole reason non-halting is safe is that they surface here. Do not summarize them away,
merge them into review findings, or drop them because the run otherwise succeeded. Each
entry names the phase that raised it and what it saw. If the list is empty, say "none"
rather than omitting the section, so the user can tell the difference between "no concerns"
and "concerns lost in the chain".

**A halted run still reaches you, and still gets a report.** `/set-review` chains here
on every exit — including `BLOCK` and `lens FAILED`. Do NOT treat those as a chain abort
or skip the report. Instead:

- Lead with the halt: name the `exit_condition` and what it means before anything else.
  A `BLOCK` or `lens FAILED` run has unreviewed or fundamentally broken work in it.
- Capture learnings as usual, but only from what actually completed. Do not mine a
  halted phase for patterns — a `lens FAILED` exit means that area was never reviewed,
  so there is nothing verified to learn from.
- Fill the report's remaining fields normally. Say which phase halted and why in place
  of any section the chain never produced.

End with the unchecked handoff items the template carries — this project's acceptance
check, the push decision, and removing the build worktree. Name the acceptance check
concretely from `CLAUDE.md` (run the CLI, hit the endpoint, exercise the page, run the
notebook); never assume a browser. Never present the run as done: no human has verified
it and nothing has been pushed.

## Maintenance Rules

- **Don't duplicate entries.** Search existing learnings first — update if the learning evolved.
- **Remove stale entries.** If tech was removed or pattern superseded, delete the old entry.
- **Keep entries concise.** Noise degrades signal for every agent that reads the file.
- **Contradictions**: If a new learning contradicts an old one, update the old entry with a dated note.
- **No automatic rotation.** Let shard files grow. A future `/set-compact-learnings` command will handle consolidation.
- **Taxonomy maintenance.** If a domain goes stale, the user can prune it manually from `taxonomy.md` and delete the shard. `/set-learn` does not auto-prune.
