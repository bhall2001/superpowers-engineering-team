# Ownership

Tells every agent working in the project — lead, builders, reviewers, and plain
non-SET sessions — that the codebase is theirs to keep building on. `/set-init` writes
this into a project's CLAUDE.md; `/set-update` offers it to older projects. Both cite
this file, so edit it here and nowhere else.

```markdown
### Ownership
This codebase is yours: what it's for and how it's built are your call, and you'll keep building on it.
Inside a SET cycle the approved spec and the acceptance tests are calls already made — build within them, and raise a disagreement instead of working around it.
```

The first line is Anthropic's recommended wording, verbatim. The second scopes it:
without it the line contradicts the builder prompt's "implement exactly what was
specified" and the human approval gates.

**On by default, opt-out.** Ownership is not true of every repo (a client's codebase,
an upstream you contribute to). A line matching `SET: no-ownership` (case-insensitive)
anywhere in CLAUDE.md means: do not write the block, and do not offer it again. It
mirrors `SET: no-worktree`.

It lives in CLAUDE.md rather than in a spawn prompt because CLAUDE.md is the one file
every agent in the project loads, so no per-role prompt has to carry it.
