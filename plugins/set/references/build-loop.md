# Per-Task Build Loop

The bar every SET builder meets, for every task. `/set-init` writes this into a
project's CLAUDE.md; `/set-update` migrates older projects onto it. Both cite this
file, so edit it here and nowhere else.

```markdown
### Per-Task Build Loop (enforced by /set-build for every builder)
0. Read the testing standards this file names, if any, before writing a test — they govern test shape and count and override this loop
1. Start from the task's acceptance tests, if it has any — another agent wrote them, they are read-only, and they fail for the right reason before you begin. Before editing a file, run the existing tests that exercise it. Add a test of your own only when the testing principles call for one and the acceptance tests cannot reach it, and confirm it fails for the right reason first. Lean tests: "no new tests needed" is the default; add one only for a critical-area invariant, a bug-fix regression, or logic no other test observes; extend the existing test first; one test per workflow; no shared setup hooks; no tautological assertions; no tests for helpers a caller's test already covers
2. Implement until the acceptance tests and the existing tests pass
3. Refactor while keeping tests green
4. Run tests — if fail: read error, fix, retry
5. Run linter/type checker — if fail: fix and retry
6. Self-review against acceptance criteria
7. Only mark a task complete when ALL checks pass — a fresh verifier confirms the bar before the work is folded back
```

Step 7 is the load-bearing one: the builder's own pass is self-graded, so a
separate verifier that wrote none of the code confirms it before the work is
folded back.

Step 1 is not TDD and does not claim to be. Instructing an agent to "do TDD" has not
been shown to improve correctness, and a builder that authors both its tests and its
code shares one blind spot. What carries the weight is independent authorship: a task's
acceptance tests are written first by a different agent
(`references/acceptance-tests.md`), the builder cannot edit them, and the verifier probes
beyond them. Most tasks need no test of the builder's own. A task with no workflow to
falsify (scaffolding, types, config) writes no test. The project's own testing standard
always outranks this loop.

Projects initialized before 1.7.0 carry this block under the heading
`### Per-Task TDD Loop`; `/set-update` replaces it.
