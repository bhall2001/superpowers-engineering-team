# Lean Testing Principles

Adapted from Kent C. Dodds's Kody repo
(https://github.com/kentcdodds/kody): `docs/contributing/writing-tests.md`,
`docs/principles/test-the-workflow.md` and
`docs/principles/no-invasive-test-only-code.md`.

**This file is the single source of truth for SET's testing rules.** Two artifacts
are defined here and copied verbatim into downstream surfaces — edit them here,
then resync every copy (grep the repo for `Lean tests:` and `### Testing
Principles` to find them all; `tests/references-packaging.test.mjs` fails on drift):

- **The fenced block below** — copied verbatim by `/set-init` into a project's
  CLAUDE.md and by `/set-update`'s migration, and inlined verbatim as the
  TESTING RULES section of `references/enhanced-builder-prompt.md`.
- **The digest line** — the one-line summary quoted verbatim wherever the full
  block is too heavy: `build-loop.md` step 1, `plan.md`'s task template,
  `init.md`'s specialist scaffold, `build.md`'s A4 rubric, the QA prompt, and the
  `digest=` value in `update.md`'s agent-file scan (shell-quoted: `'` is written `'\''`).

Digest line:

> Lean tests: "no new tests needed" is the default; add one only for a
> critical-area invariant, a bug-fix regression, or logic no other test observes;
> extend the existing test first; one test per workflow; no shared setup hooks; no
> tautological assertions; no tests for helpers a caller's test already covers.

The block names a project's `### Critical Areas` section. `/set-init` writes that
section from the detected stack and the user's confirmation; it is project-specific,
so it is not part of this block.

```markdown
### Testing Principles (enforced by /set-build for every builder)
The project's own testing standard, if it names one, wins where it differs from these.
1. "No new tests needed" is the normal answer — when existing tests already run
   the changed path; when the change is copy, layout, docs, config, or a refactor
   that keeps behavior; or when a break would show up right away.
2. Add a test only for behavior that could break silently: a denial or invariant
   in a `### Critical Areas` entry; a bug fix (one regression test that fails
   when the fix is reverted); or new logic whose outcome no other test observes.
   When no test runs the changed path yet (a new project or module), its new
   logic qualifies: write the first workflow test for it.
3. Extend the existing test for that capability before creating a new file.
   Otherwise write one workflow test at the highest fast layer that reaches the
   behavior. Mock only what cannot run locally: the network, third parties,
   platform services.
4. One test per behavior/workflow — setup, actions, and the assertions that
   prove it. Multiple related assertions in one test is expected, not a smell.
   Never split one workflow into single-assertion tests.
5. No shared setup hooks — no `beforeEach`/`afterEach`, and no shared fixtures
   or `@BeforeEach` methods holding state reused across tests. Inline setup at
   the top of each test. Per-test framework-managed resources (`tmp_path`,
   `monkeypatch`, `capsys`, `@TempDir`) are fine. A shared plain helper
   function is fine once duplication actually hurts — a hook is not.
6. Prefer flat test files — top-level `test(...)`/`it(...)`, one per workflow.
   A single `describe`/`context` used purely to group is tolerable; nesting
   them, or hanging any setup on them, is not.
7. No tautological assertions — an assertion needs an oracle the production
   code does not share. Work out expected values in the test, so a wrong
   production constant or helper still fails it. Reject identity predicates,
   constant-to-self pins, algorithm echoes, and checks the type system already
   makes.
8. No tests for helpers whose behavior a test of their caller already proves.
   Test a helper directly only when it holds logic no caller-level test reaches.
9. Assert what a caller would notice — returned data, status or error code,
   rendered output, stored rows, emitted events. No copy pinning, no markup or
   style snapshots, no "the mock was called" when the outcome is observable.
10. Absence assertions only when state flips (present → action → absent) —
    not as a lone post-deletion check.
11. Pick the lightest test flavor that can falsify the behavior — unit before
    integration before end-to-end. End-to-end only for a few user-critical
    journeys.
12. No test-only code in production — no test-mode branches, and no exports,
    parameters or routes that exist only so tests can reach them. Would
    production keep it if every test were deleted? If not, it does not belong.
```
