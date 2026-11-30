# Lean Testing Principles

Adapted from Kent C. Dodds's `testing-principles.md`
(https://github.com/kentcdodds/kody/blob/main/docs/contributing/testing-principles.md).

**This file is the single source of truth for SET's testing rules.** Two artifacts
are defined here and copied verbatim into downstream surfaces — edit them here,
then resync every copy (grep the repo for `Lean tests:` and `### Testing
Principles` to find them all):

- **The fenced block below** — copied verbatim by `/set-init` into a project's
  CLAUDE.md and by `/set-update`'s migration, and inlined verbatim as the
  TESTING RULES section of `references/enhanced-builder-prompt.md`.
- **The digest line** — the one-line summary quoted verbatim wherever the full
  block is too heavy: `tdd-loop.md` step 1, `plan.md`'s task template,
  `init.md`'s specialist scaffold, `build.md`'s A4 rubric, and the QA prompt.

Digest line:

> Lean tests: one test per behavior/workflow (not one per assertion); no shared
> setup hooks — inline setup per test; no tautological assertions; high bar to
> add a test.

```markdown
### Testing Principles (enforced by /set-build for every builder)
The project's own testing standard, if it names one, wins where it differs from these.
1. Fewer, longer tests — one test per behavior/workflow, not one per assertion.
   Multiple related assertions in one test is expected, not a smell. Never
   split one workflow into single-assertion tests.
2. No shared setup hooks — no `beforeEach`/`afterEach`, and no shared fixtures
   or `@BeforeEach` methods holding state reused across tests. Inline setup at
   the top of each test. Per-test framework-managed resources (`tmp_path`,
   `monkeypatch`, `capsys`, `@TempDir`) are fine. A shared plain helper
   function is fine once duplication actually hurts — a hook is not.
3. Prefer flat test files — top-level `test(...)`/`it(...)`, one per workflow.
   A single `describe`/`context` used purely to group is tolerable; nesting
   them, or hanging any setup on them, is not.
4. No tautological assertions — an assertion needs an independent oracle.
   Reject identity predicates, constant-to-self pins, algorithm echoes
   (rebuilding `expected` with the same logic as the code under test), and
   self-equality checks.
5. High bar to add a test, especially slow/integration ones — default to
   not adding one; add only when it falsifies real behavior a faster test
   can't reach.
6. No regression tests for improbable bugs unless the flow's importance
   justifies the ongoing maintenance cost.
7. No prose/copy-pinning — don't assert on incidental strings (descriptions,
   warnings). Test behavior and contracts, not copy.
8. Absence assertions only when state flips (present → action → absent) —
   not as a lone post-deletion check.
9. Pick the lightest test flavor that can falsify the behavior — unit
   before integration before end-to-end.
```
