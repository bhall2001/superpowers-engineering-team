# Acceptance Tests (critical-area tasks only)

Who checks a critical-area task independently, and how. Most tasks get no acceptance
author: the builder writes any test the testing principles call for, alongside its code,
and the verifier and `/set-review` are the independent check.

A task gets an acceptance author when `/set-plan` set its `Critical area` field (an entry
from the project's `### Critical Areas`). After its builder reports the task complete,
`/set-build` spawns one author who did not write the code. The author writes tests for the
task's Acceptance Workflows **from the spec**, runs them against the finished code, and
commits them. The builder may not edit them.

Why: on a critical area, a builder that writes both its tests and its code can carry one
misreading of the spec into both, and the bar goes green on a bug in exactly the place a
silent break hurts most. A second agent reading the same spec catches that. Everywhere
else, the cost of that second agent is not worth it.

**The project's testing standard wins.** If `CLAUDE.md` names testing docs, the author reads
them first. They govern shape, count, location and assertion quality, and where they
differ from this file they override it.

## Author prompt

Spawn **unnamed** (its result is the return value — `references/agent-return-channels.md`).
`subagent_type` = a specialist that did not author this task, or general-purpose.

```
You write the acceptance tests for one critical-area task, after its code was built.
You write NO production code. You do not fix the feature.
Task: {task name}
Critical area: {entry}
Context: {A3 bundle}

READ FIRST: CLAUDE.md and every testing standard it names. They govern test shape, count
and location, and override this prompt where they differ.

RULES:
1. One test per entry under "Acceptance Workflows" — a test is a workflow, not an
   assertion: act, assert what changed, act again, assert again.
2. Take every expected value from the spec and the workflow, never from reading the
   implementation. Read the code only to find what to import and call. If the code and
   the spec disagree, the spec wins and the test says so.
3. Assert where a caller observes the value (return value, rendered output, HTTP body,
   stored row, emitted event). Never assert what the type system guarantees. Never pin
   copy.
4. Each test stands alone: setup inline, no hooks that hide setup, no shared mutable
   state. If a test file already covers this capability (search by handler, route,
   component or service name), add your tests to it rather than creating a new file.
5. Run the tests. For each failure, read the message: a fault in your own test (typo, bad
   import, setup crash) is yours to fix; a behavior that differs from the spec is a
   finding — leave the test as written.
6. Commit only your test files: `test: acceptance tests for {task name}`. Do not push.

Return ONLY this JSON:
{ "task": "...", "files": ["test paths"], "commit": "<sha>",
  "results": [{ "test": "file::name", "passed": true|false, "reason": "one line" }],
  "notes": "..." }
```

## Sequencing

The author starts when its task's builder reports complete. Authors run in parallel,
sharing the verifier concurrency ceiling of 4. A task without a `Critical area` gets no
author; its bar is the builder's warranted tests, the existing tests, lint, typecheck and
`Done when`.

## What the builder receives when a test fails

```
## Acceptance tests (read-only)
Files: {files}    Commit: {sha}
Failing: {test::name — reason, one per line}
Written from the spec by someone other than you. You may not edit, delete, skip or weaken
them. Fix the code. If a test is wrong by the spec, file a DISPUTE and keep working — a
fresh agent answers, not the lead.
```

All passing → the task goes straight to its verifier.

## When a builder disputes a test

`references/peer-resolution.md` governs. The original author is not kept alive: a **fresh**
author answers the dispute and either revises the test or upholds it, and a deadlock goes
to a third fresh agent whose ruling is binding. The builder never edits the test under any
outcome. After a revision the task's acceptance commit is the revision commit.

## What the verifier checks

- `git diff {sha}..HEAD -- {files}` is empty (the builder did not touch them). `{sha}` is
  the latest revision commit if a dispute revised them.
- They pass now.
- Up to 3 throwaway probes run under a lock, by explicit file path, and are deleted in the
  same command. No worktrees, no source edits, nothing committed (`commands/build.md` T3).
