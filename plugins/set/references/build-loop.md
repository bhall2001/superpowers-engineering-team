# Per-Task Build Loop

The bar every SET builder meets, for every task. `/set-init` writes this into a
project's CLAUDE.md; `/set-update` migrates older projects onto it. Both cite this
file, so edit it here and nowhere else.

```markdown
### Per-Task Build Loop (enforced by /set-build for every builder)
0. Read the testing standards this file names, if any, before writing a test — they govern test shape and count and override this loop
1. Before editing a file, run the existing tests that exercise it — they are your regression bar. If none exist yet, say so in your report: new logic there is logic no other test observes, so step 3 calls for its first test
2. Implement the task
3. Add a test only where the testing principles call for one, in the same change as the code it covers. Lean tests: "no new tests needed" is the default; add one only for a critical-area invariant, a bug-fix regression, or logic no other test observes; extend the existing test first; one test per workflow; no shared setup hooks; no tautological assertions; no tests for helpers a caller's test already covers
4. Run tests — if fail: read error, fix, retry
5. Run linter/type checker — if fail: fix and retry
6. Self-review against acceptance criteria
7. Only mark a task complete when ALL checks pass — on a critical-area task another agent then writes acceptance tests from the spec, and a fresh verifier confirms the bar before the work is folded back
```

Step 7 is the load-bearing one: the builder's own pass is self-graded. Two checks the
builder does not control follow it. On a task that touches one of the project's
`### Critical Areas`, a separate agent writes acceptance tests from the spec against the
finished code, and the builder may not edit them (`references/acceptance-tests.md`). On
every task, a verifier that wrote none of the code checks the rubric, runs the change, and
probes for breaks. A task with no behavior that could break silently writes no test. The
project's own testing standard always outranks this loop.
