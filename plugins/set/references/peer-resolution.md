# Peer Resolution

Cited by `/set-build`, the builder and QA prompts, and `references/acceptance-tests.md`.
How agents settle ambiguity and disagreement among themselves, without a lead or a human
in the loop. This file is the single definition; the prompts do not restate it.

Applies on **both** execution paths and **whether or not `--autonomous` is set**. A
supervised run sees the same decisions, at the gate, after they were made.

## The three rules

1. **Decide and record. Never ask and wait.** An agent facing ambiguity picks the reading
   closest to the approved spec, records it, and keeps working.
2. **Peers settle disputes. The lead dispatches; it never rules.** On the team path the
   lead is the only agent that can spawn, so it spawns the respondent and the arbiter — and
   that is all it does. It does not weigh the arguments, pick a side, or edit the ruling.
3. **Independence is not negotiable.** No ruling ever lets a builder edit an acceptance
   test, or a verifier grade its own work. A test changes only by the hand of an agent that
   did not write the code under it.

## Decide and record

When "Done when", a workflow, or the spec admits two readings:

1. Pick the reading closest to the spec. If the spec is silent, pick the one that is
   cheapest to reverse.
2. Record it **at once**, before building on it (format below).
3. Continue. Do not message anyone to ask.

The verifier reads every recorded assumption for its task and judges each against the
spec. An assumption the spec contradicts is a `failing_criteria` entry; one the spec
permits is not, however much the verifier would have chosen otherwise.

## The record

Decisions live in git, as a trailer on a commit on the build branch — the same place the
run store keeps completion (`references/run-store.md`: git wins).

```
SET-Decision: {task-slug} | {assumption|upheld|revised} | {one line: what was decided and why}
```

Put it on the commit that carries the work it governs. With nothing to commit yet, make an
empty one — `--only` keeps anyone's staged content out of it:

```bash
git commit --only --allow-empty -m "set: decision for {task-slug}

SET-Decision: {task-slug} | assumption | empty cart returns 200 with [] — spec says 'list', not 'error'"
```

Read them back (lead at resume and gate-back, verifier per task):

```bash
git log --format='%(trailers:key=SET-Decision,valueonly)' {base}..HEAD | grep -v '^$'
```

Recorded decisions are **settled**. A re-dispatched builder on a resumed run receives its
task's decisions and builds on them; it does not reopen one.

## Disputes

A dispute is one agent holding that another role's artifact is wrong: a builder against an
acceptance test, a builder against a verifier or QA finding.

**One dispute per artifact, ever.** The challenger keeps working on everything the dispute
does not block.

1. **File.** `DISPUTE {task-slug} | {test file::test name, or the finding} | {argument,
   citing the spec or "Done when"}`. "It is hard to pass" is not an argument.
2. **Respondent.** A **fresh, unnamed** agent in the role that produced the artifact
   answers — the original author is gone, and is not kept alive for this (memory and
   token cost). It gets the task bundle, the artifact, and the argument, and returns:
   ```
   { "task": "...", "ruling": "revised" | "upheld", "reason": "...", "commit": "<sha or null>" }
   ```
   `revised` on a test means the respondent edited it, confirmed it fails or passes for the
   right reason, and committed with the `SET-Decision` trailer. QA is the exception to the
   respawn: it is alive and named, so the builder messages it directly.
3. **Accept or rebut.** `upheld` goes back to the challenger with the reason. It accepts
   and proceeds, or rebuts **once** with an argument the respondent has not already
   answered. Repeating the first argument is acceptance.
4. **Arbiter.** A rebuttal goes to a **third fresh, unnamed** agent — a specialist that is
   neither party's, or general-purpose. It gets the spec, the task bundle, the artifact,
   and both arguments, and rules on the spec alone:
   ```
   { "task": "...", "ruling": "stands" | "revised", "reason": "...", "commit": "<sha or null>" }
   ```
   If it rules against a test, the arbiter revises and commits it itself. **Binding. No
   appeal.** Every ruling is recorded as `upheld` or `revised`.

After any test revision the task's acceptance commit **is the revision commit**: the
verifier's `git diff {sha}..HEAD -- {files}` check uses the new sha.

Respondents and arbiters count toward the verifier concurrency ceiling of 4.

### Team path

The challenger `SendMessage`s the `DISPUTE` line to the lead and keeps working. The lead
spawns the respondent (unnamed `Agent` — its result is the return value,
`references/agent-return-channels.md`), relays the ruling verbatim, and on a rebuttal
spawns the arbiter. It updates the acceptance sha it hands the verifier. It adds no
opinion at any step.

### Workflow path

Workflow agents cannot message each other, so the script carries the procedure. A builder
`agent({schema})` returns `disputes: [{ artifact, argument }]` and
`assumptions: [string]` beside its result. For each dispute the script calls a respondent
`agent({schema})`; on `upheld` it re-invokes the builder with the reason and reads
`accept` or a rebuttal; on a rebuttal it calls an arbiter `agent({schema})`. The script
branches on the returned `ruling` field only — it contains no judgment of its own.

## Stuck is a report, not a question

A builder that cannot get a task green changes approach after 3 failures on the same
error, and may put one question to the peer whose domain covers it — while working on
something else. At 5, it stops, sends `BLOCKED {task-slug} | {error} | {what was tried}`,
and takes the next task. The lead marks the blocked one failed per the A5 escalation
policy. No one waits on an answer.

## What still reaches a human

Only what peers cannot decide: a spec that contradicts itself (the arbiter says so in
`reason`, rules for the cheaper-to-reverse reading, and the lead raises it at the gate or
in `concerns_raised`), and the gates themselves on a supervised run.
