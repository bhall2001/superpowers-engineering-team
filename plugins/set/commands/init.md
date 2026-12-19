---
description: "Sets up a project for the SET workflow: detects stack, scaffolds domain specialist agents, augments CLAUDE.md, and creates required directories. Use when starting SET on a new project, when a user says 'initialize SET', 'set up SET', or 'prepare this project for SET'. Do NOT use when SET is already initialized in this project or when the user just wants to run a design/plan/build cycle."
---

# SET Init — Project Initialization

Initialize this project for the SET workflow.

**Safety first:** NEVER overwrite existing files. Only append or create new. ALWAYS show changes to the user before writing. Get confirmation before each major step.

## Step 1: Check Prerequisites

```bash
# Check for Superpowers
ls ~/.claude/plugins/cache/*/superpowers/ 2>/dev/null && echo "Superpowers: installed" || echo "Superpowers: NOT FOUND"
```

If Superpowers is missing, tell the user how to install it (`bash install.sh`) and stop.

**Dynamic Workflows:** `/set-review` and `/set-build --use-workflow` use the native `Workflow` tool. It ships with Claude Code (Pro/Max/Team/Enterprise). Pro users may need to enable it once via `/config` → "Dynamic workflows". No plugin install required.

## Step 2: Audit Current State

```bash
echo "=== CLAUDE.md ==="
ls -la CLAUDE.md .claude/CLAUDE.md 2>/dev/null || echo "No CLAUDE.md found"

echo "=== Settings ==="
cat .claude/settings.json 2>/dev/null || echo "No settings.json"

echo "=== Existing commands ==="
ls .claude/commands/ 2>/dev/null || echo "No commands directory"

echo "=== Existing agents ==="
ls .claude/agents/ 2>/dev/null || echo "No agents directory"

echo "=== Plans directory ==="
ls .claude/plans/ 2>/dev/null || echo "No plans directory"

echo "=== Superpowers specs ==="
ls docs/superpowers/specs/ 2>/dev/null || echo "No specs directory"

echo "=== Git status ==="
git status --short 2>/dev/null | head -5 || echo "Not a git repo"
```

Report findings to the user before proceeding.

## Step 3: Ensure learning shards are committable

Shards only carry forward to future cycles if git can see them. Many repos ignore
`.claude/` wholesale, which would silently discard every learning SET produces:

```bash
git check-ignore -q .claude/set/ && echo IGNORED || echo TRACKABLE
```

If `IGNORED`, tell the user and offer to fix `.gitignore` by excluding `.claude/`'s
*contents* rather than the directory itself:

```
.claude/*
!.claude/set/
```

The trailing `*` is required — git will not re-include a path whose parent directory is
excluded, so a bare `.claude/` line makes `!.claude/set/` a silent no-op. Show the change
and get confirmation before writing.

## Step 4: Enable Agent Teams (required for the default `/set-build` path)

`/set-build` runs as a native Agent Team and REQUIRES **both** variables below (a
session restart is needed after first write). Write them by default so the build path
works out of the box.

- **`CLAUDE_CODE_ENABLE_TODO_TOOLS: "true"`** — registers `TaskCreate`, `TaskList`,
  `TaskUpdate`, `TaskGet`. This is the one that actually matters: without it the team
  has no task list and the build cannot run at all.
- **`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: "1"`** — the experimental team flag.

Writing only `EXPERIMENTAL_AGENT_TEAMS` is the mistake SET shipped through 1.3.3: it is
a recognized variable but does not register the task tools, so every build silently
failed the availability check. `CLAUDE_CODE_ENABLE_TASKS` looks like the right lever and
is **not** — it does not work.

Check `.claude/settings.json`:
- If it **doesn't exist**: create it with
  `{ "env": { "CLAUDE_CODE_ENABLE_TODO_TOOLS": "true", "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1" } }`
- If it **exists but lacks either**: add the missing one(s), preserving all other settings
- If it **already has both**: skip, tell user it's already enabled

Show the user the change before writing.

## Step 4a: Auto-mode allowlist for the installer (user settings)

Only relevant when the user runs Claude Code in **auto mode**. Check:

```bash
jq -r '.permissions.defaultMode // "default"' ~/.claude/settings.json 2>/dev/null
```

If that prints anything other than `auto`, **skip this step silently** — it does not apply.

Under auto mode, shell commands are routed through the permission classifier, and
`/set-update`'s installer line (`curl … | bash`) is the shape it denies. Nothing is broken
right now — `/set-init` does not run the network installer — but the user's first
`/set-update` will stall until they run the line by hand. An `autoMode.allow` entry in
**`~/.claude/settings.json`** prevents that. It is a **user-level** setting, not a project
one: auto mode is a per-user preference and the entry must apply in every repo where they
run SET.

Skip silently if it is already there:

```bash
jq -e '[.autoMode.allow[]? | select(test("superpowers-engineering-team.*install\\.sh"))] | length > 0' \
  ~/.claude/settings.json &>/dev/null && echo "present" || echo "absent"
```

If `absent`, show the exact change and offer to apply it:

```json
"autoMode": {
  "allow": [
    "$defaults",
    "Bash(curl -sL https://raw.githubusercontent.com/bhall2001/superpowers-engineering-team/main/install.sh | bash)"
  ]
}
```

Explain what it does: it names SET's installer as an expected command so `/set-update` is
not blocked later. It does not disable auto mode or loosen anything else. Declining is
fine — the only cost is running one `!` line by hand at each update.

**`"$defaults"` must be the first element** — it inherits the built-in classifier rules,
and an `allow` list without it silently replaces them all instead of adding this one entry.
Merge into any existing `autoMode` block rather than replacing it; `soft_deny`,
`hard_deny`, and `environment` keys must survive untouched.

**The write itself may be classifier-denied** — editing the classifier's own config is what
it guards. If that happens, do not retry or route around it: print the JSON, name the file,
and let the user paste it. Takes effect next session either way.

## Step 4b: Install SET enforcement hooks (project settings)

SET ships two PreToolUse hooks that make the build's safety rules structural instead of
prose:

| Hook | Matcher | Enforces |
|---|---|---|
| `set-deny-push.sh` | `Bash` | No agent-initiated `git push` / `gh pr create` / `gh pr merge`. The human's own session may push; every spawned agent is denied. `git commit` stays allowed. |
| `set-guard-agent-name.sh` | `Agent` | A **named** spawn with a verifier-shaped prompt is denied — a named verifier's verdict never arrives (mailbox receipt), so `/set-build` would stall. |

The scripts live centrally at `~/.claude/set/hooks/` (placed by `install.sh`); the
project's `.claude/settings.json` references them as **`$HOME/.claude/set/hooks/…`** —
the literal string, not your expanded home directory. Claude Code runs hook commands
through a shell, so `$HOME` resolves on every machine that opens the repo: your host, a
devcontainer that bind-mounts `~/.claude` at a different absolute path, a collaborator's
checkout. SET's target is autonomous teams in devcontainers, so this portability is the
default — an expanded `/Users/you/...` path would leave the hooks silently absent exactly
where the team runs. Registration is **per project**, never in `~/.claude/settings.json` —
hooks apply only to SET-managed repos.

Show the user the two entries that will be appended to `hooks.PreToolUse`, then run
exactly this (the single quotes around `$HOME` are load-bearing — they stop your shell
from expanding it):

```bash
node ~/.claude/set/hooks/set-hooks.mjs install --settings .claude/settings.json --hooks-dir '$HOME/.claude/set/hooks'
```

It prints `{"installed": [...], "skipped": [...]}`. **If it prints nothing, or errors,
the hooks are NOT registered** — say so; never report success from silence.

Idempotent: re-running adds nothing when the entries are present. It **appends** to
`hooks.PreToolUse` and never rewrites `hooks` wholesale — any hooks the user already has
(SessionStart, other PreToolUse matchers) survive untouched. It creates
`.claude/settings.json` if Step 4 did not. Requires `jq` (already required by SET).

If `~/.claude/set/hooks/set-hooks.mjs` is absent, SET was installed by an older
`install.sh`: tell the user to run `/set-update` (which re-runs the installer, then
registers the hooks) and continue.

Tell the user:
- Hooks are read at session start, so they take effect on the next session.
- To push themselves they type `!git push origin <branch>` — `!` runs in their shell, no
  tool call, no hook.
- The "your own session may push" carve-out is verified for agents spawned in-process
  via the `Agent` tool (the default `/set-build`). It is **not yet verified** for
  `--use-workflow` / `/set-review` workflow agents or for teammates run as separate
  processes (tmux / split-pane teammate mode) — those may present a main-shaped payload.
  Until re-probed, treat the gate as a safety net there, not a guarantee.
- To remove the hooks later:
  `node ~/.claude/set/hooks/set-hooks.mjs uninstall --settings .claude/settings.json --hooks-dir '$HOME/.claude/set/hooks'`
  — it removes only SET's entries (matched by that prefix) and leaves every other hook alone.

## Step 5: Detect Project Stack

**Detect, do not assume.** A finding counts only if a command below printed
something. Never infer a language, framework, or layer from the project's name,
its README prose, or from what similar projects usually have. In particular: a
project has a UI only if this step finds UI framework evidence — an API-only
service and a CLI have none.

### 5a: Languages and dependency manifests

```bash
echo "=== Manifests ==="
ls package.json deno.json jsr.json 2>/dev/null                                   # JS/TS
ls pyproject.toml setup.py setup.cfg requirements*.txt Pipfile 2>/dev/null       # Python
ls composer.json 2>/dev/null                                                     # PHP
ls *.csproj *.fsproj *.sln Directory.Packages.props packages.config 2>/dev/null  # .NET
ls Gemfile *.gemspec 2>/dev/null                                                 # Ruby
ls pom.xml build.gradle build.gradle.kts settings.gradle* 2>/dev/null            # Java/Kotlin
ls go.mod 2>/dev/null                                                            # Go
ls Cargo.toml 2>/dev/null                                                        # Rust
ls Package.swift *.xcodeproj 2>/dev/null                                         # Swift
ls pubspec.yaml 2>/dev/null                                                      # Dart/Flutter
ls mix.exs 2>/dev/null                                                           # Elixir
ls CMakeLists.txt Makefile meson.build 2>/dev/null                               # C/C++
ls DESCRIPTION 2>/dev/null                                                       # R
```

Manifests can be nested (a monorepo, or `src/` / `backend/` / `services/`), so if the
root looks empty, widen once before concluding:

```bash
find . -maxdepth 3 \( -name node_modules -o -name vendor -o -name .git -o -name target \
  -o -name dist -o -name build -o -name .venv -o -name venv \) -prune -o \
  -type f \( -name package.json -o -name pyproject.toml -o -name requirements.txt \
  -o -name composer.json -o -name Gemfile -o -name go.mod -o -name Cargo.toml \
  -o -name pom.xml -o -name 'build.gradle*' -o -name '*.csproj' -o -name mix.exs \
  -o -name pubspec.yaml \) -print 2>/dev/null | head -20
```

As a last resort, when no manifest is found anywhere, fall back to source-file counts —
and say so in the report, because a language without a manifest usually means no
dependency layer to route tasks around:

```bash
git ls-files 2>/dev/null | sed -n 's/.*\.\([A-Za-z0-9]\{1,10\}\)$/\1/p' | sort | uniq -c | sort -rn | head -15
```

### 5b: Lockfiles / package manager

```bash
ls pnpm-lock.yaml yarn.lock bun.lock bun.lockb package-lock.json 2>/dev/null
ls poetry.lock uv.lock Pipfile.lock pdm.lock 2>/dev/null
ls composer.lock Gemfile.lock go.sum Cargo.lock packages.lock.json mix.lock 2>/dev/null
```

### 5c: Frameworks — read each manifest that 5a actually found

Only run the greps for manifests that exist. Each command below is scoped to one
ecosystem; do not treat a hit in one as evidence about another.

```bash
# JS/TS
grep -E '"(next|react|react-native|vue|nuxt|svelte|@angular/core|solid-js|astro|remix|qwik|lit|htmx|express|fastify|hono|nestjs|koa|@tanstack)' package.json 2>/dev/null | head -8

# Python
grep -iE '(django|flask|fastapi|starlette|litestar|pyramid|tornado|aiohttp|sanic|streamlit|dash|celery|pydantic|sqlalchemy)' pyproject.toml requirements*.txt setup.py Pipfile 2>/dev/null | head -8

# PHP
grep -E '"(laravel/|symfony/|slim/|cakephp/|yiisoft/|laminas/|drupal/|wordpress|livewire|inertiajs)' composer.json 2>/dev/null | head -8

# .NET — find, not **/: globstar needs bash 4+ and macOS ships bash 3.2
find . -maxdepth 4 -name '*.csproj' -not -path '*/bin/*' -not -path '*/obj/*' -exec grep -hoE 'Include="(Microsoft\.AspNetCore[^"]*|Microsoft\.EntityFrameworkCore[^"]*|Blazor[^"]*|MassTransit|Dapper|MediatR)"' {} + 2>/dev/null | sort -u | head -8
find . -maxdepth 4 -name '*.csproj' -not -path '*/bin/*' -not -path '*/obj/*' -exec grep -E '<(Project Sdk|TargetFramework|OutputType)' {} + 2>/dev/null | head -5

# Ruby
grep -E "gem ['\"](rails|sinatra|hanami|grape|roda|rack|sidekiq|rspec)" Gemfile 2>/dev/null | head -8

# Java/Kotlin
grep -oE '(spring-boot[a-z-]*|quarkus[a-z-]*|micronaut[a-z-]*|jakarta\.[a-z]+|ktor[a-z-]*)' pom.xml build.gradle build.gradle.kts 2>/dev/null | sort -u | head -8

# Go / Rust / Elixir / Dart
grep -E '(gin-gonic|echo|fiber|chi|gorilla|gorm|sqlc|ent\.)' go.mod 2>/dev/null | head -5
grep -E '^(axum|actix-web|rocket|warp|tokio|diesel|sqlx|leptos|yew|tauri|bevy)' Cargo.toml 2>/dev/null | head -8
grep -E '[:{](phoenix|ecto|plug|absinthe)' mix.exs 2>/dev/null | head -5
grep -E '^\s+(flutter|dio|riverpod|bloc):' pubspec.yaml 2>/dev/null | head -5
```

### 5d: UI presence — decide explicitly, and default to "none"

The project has a UI **only** if one of these prints something. An API service, a
CLI, a library, a data pipeline, and a worker all legitimately have no UI, and
scaffolding a UI specialist for one is a defect, not a harmless extra.

The counting probes print `0` when there is no evidence — read the number, not the
mere presence of output:

```bash
echo "=== UI evidence ==="
echo -n "component/template files: "
git ls-files 2>/dev/null | grep -icE '\.(jsx|tsx|vue|svelte|astro|razor|cshtml|blade\.php|erb|haml|slim|hbs|mustache|twig|jinja2?|html?|xaml|storyboard)$'
echo -n "stylesheets: "
git ls-files 2>/dev/null | grep -icE '\.(css|scss|sass|less|styl)$'
echo -n "js ui deps: "
grep -cE '"(react|react-native|vue|svelte|@angular/core|solid-js|astro|lit|htmx)"' package.json 2>/dev/null || echo 0
echo "template dirs:"; ls -d templates/ views/ resources/views/ app/views/ Pages/ Views/ Components/ 2>/dev/null
echo "asset roots:";   ls -d public/ static/ wwwroot/ assets/ 2>/dev/null
```

Weigh the counts. A handful of `.html` files is a coverage report, a docs page, or
an email template — not a UI. Stylesheets or an `assets/` directory alone prove
nothing. What proves a UI is a body of component/template files, or a declared UI
framework dependency.

Classify the project as exactly one of, and state which in the report:

- **UI present** — component/template files or a UI framework dependency found.
  Note *which kind*: client-side SPA, server-rendered templates, mobile, or desktop.
- **API/service only** — HTTP handlers, RPC, or message consumers, but no UI evidence.
- **CLI / library / job** — neither.

### 5e: Test runner, linter, type checker, formatter

```bash
echo "=== Test ==="
ls jest.config* vitest.config* playwright.config* cypress.config* karma.conf* 2>/dev/null
ls pytest.ini conftest.py tox.ini nose.cfg 2>/dev/null
ls phpunit.xml phpunit.xml.dist pest.php 2>/dev/null
ls .rspec spec/spec_helper.rb 2>/dev/null
ls -d test/ tests/ spec/ __tests__/ 2>/dev/null
grep -E '"test"' package.json 2>/dev/null | head -1
grep -E '\[tool\.(pytest|hatch\.envs)' pyproject.toml 2>/dev/null | head -3
grep -E '"scripts"' composer.json 2>/dev/null | head -1

echo "=== Lint / format / types ==="
ls .eslintrc* eslint.config* biome.json .prettierrc* 2>/dev/null
ls .ruff.toml ruff.toml .flake8 .pylintrc mypy.ini setup.cfg 2>/dev/null
ls .php-cs-fixer*.php phpcs.xml* phpstan.neon* psalm.xml 2>/dev/null
ls .rubocop.yml .editorconfig .golangci.yml rustfmt.toml clippy.toml 2>/dev/null
ls tsconfig.json jsconfig.json Directory.Build.props 2>/dev/null
find . -maxdepth 4 -name '*.csproj' -not -path '*/bin/*' -not -path '*/obj/*' -exec grep -E '<(Nullable|TreatWarningsAsErrors|EnableNETAnalyzers)>' {} + 2>/dev/null | head -3
```

### 5f: Data layer

```bash
ls drizzle.config* prisma/schema.prisma alembic.ini 2>/dev/null                  # JS/Python
ls -d migrations/ db/migrate/ database/migrations/ Migrations/ priv/repo/ 2>/dev/null
grep -lE '(drizzle|prisma|typeorm|sequelize|knex|mongoose)' package.json 2>/dev/null
grep -liE '(sqlalchemy|alembic|django\.db|tortoise|psycopg|asyncpg|pymongo)' pyproject.toml requirements*.txt 2>/dev/null
grep -lE '(doctrine/|illuminate/database|eloquent)' composer.json 2>/dev/null
grep -lE '(EntityFrameworkCore|Dapper|NHibernate)' *.csproj 2>/dev/null
grep -lE 'gem ["'"'"'](activerecord|sequel|mongoid)' Gemfile 2>/dev/null
docker compose config --services 2>/dev/null | head -10
```

### 5g: API layer

```bash
ls -d src/routes/ src/api/ app/api/ pages/api/ routes/ api/ Controllers/ app/Http/Controllers/ 2>/dev/null
ls openapi.* swagger.* *.proto 2>/dev/null
git ls-files 2>/dev/null | grep -icE '(controller|handler|endpoint|resolver|router)s?\.[a-z]+$'
```

### 5h: CI and container

```bash
ls .github/workflows/*.y*ml .gitlab-ci.yml azure-pipelines.yml Jenkinsfile .circleci/config.yml 2>/dev/null | head -5
ls Dockerfile* docker-compose*.y*ml .devcontainer/devcontainer.json 2>/dev/null
```

### 5i: Report

Report only what the commands actually printed, in this shape:

```
Languages:    {from manifests found, with the manifest that proved each}
Frameworks:   {per ecosystem, or "none detected"}
Project type: {UI present (kind) | API/service only | CLI/library/job}
Tests:        {runner + command, or "none detected"}
Lint/types:   {tools, or "none detected"}
Data layer:   {ORM/migrations, or "none detected"}
API layer:    {routes/controllers/proto, or "none detected"}
CI:           {workflows, or "none detected"}
```

Write "none detected" rather than guessing. If a detection looks wrong to the user,
they correct it here — Steps 6 and 7 consume this report, so a wrong entry becomes a
wrong specialist.

## Step 6: Augment CLAUDE.md

Append missing sections only. NEVER overwrite.

This block is what SET adds to someone else's project, so it stays minimal: the
pipeline, the build commands SET cannot detect at runtime, the build loop, the testing bar and
the areas whose tests are never cut. Anything
discoverable from the project itself — the agent roster in `.claude/agents/`, the
shards under `.claude/set/learnings/` — is not restated here.

If CLAUDE.md doesn't exist, create a minimal one. Append only the missing sections:

```markdown

---

## SET Workflow

This project uses the Superpowers Engineering Team workflow:
`/set-design` → `/set-plan` → `/set-build` → `/set-review` → `/set-learn`

Specialists live in `.claude/agents/`; dated learnings in `.claude/set/learnings/{domain}.md`.

### Ownership
This codebase is yours: what it's for and how it's built are your call, and you'll keep building on it.
Inside a SET cycle the approved spec and the acceptance tests are calls already made — build within them, and raise a disagreement instead of working around it.

### Per-Task Build Loop (enforced by /set-build for every builder)
0. Read the testing standards this file names, if any, before writing a test — they govern test shape and count and override this loop
1. Before editing a file, run the existing tests that exercise it — they are your regression bar. If none exist yet, say so in your report: new logic there is logic no other test observes, so step 3 calls for its first test
2. Implement the task
3. Add a test only where the testing principles call for one, in the same change as the code it covers. Lean tests: "no new tests needed" is the default; add one only for a critical-area invariant, a bug-fix regression, or logic no other test observes; extend the existing test first; one test per workflow; no shared setup hooks; no tautological assertions; no tests for helpers a caller's test already covers
4. Run tests — if fail: read error, fix, retry
5. Run linter/type checker — if fail: fix and retry
6. Self-review against acceptance criteria
7. Only mark a task complete when ALL checks pass — on a critical-area task another agent then writes acceptance tests from the spec, and a fresh verifier confirms the bar before the work is folded back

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

### Critical Areas
A denial or invariant here always gets a test, and no test here is deleted without a surviving guard:
- [AREA]: [PATHS OR MODULES]

### Build Commands
- Tests: `[DETECTED_TEST_COMMAND]`
- Lint: `[DETECTED_LINT_COMMAND]`
- Type check: `[DETECTED_TYPECHECK_COMMAND]`
- Format: `[DETECTED_FORMAT_COMMAND]`
- Dev server: `[DETECTED_DEV_COMMAND]`
```

The build loop above is copied verbatim from `references/build-loop.md` — read it from
there rather than retyping it, so this block and `/set-update`'s migration stay
identical. The Testing Principles block is copied verbatim from
`references/testing-principles.md` the same way.

The Ownership block is likewise copied verbatim from `references/ownership.md`. It is on
by default: **omit it** when CLAUDE.md already contains a line matching `SET: no-ownership`
(case-insensitive), or already contains `This codebase is yours`. When showing the block
for confirmation, tell the user the opt-out in one line: "Not your codebase (client repo,
upstream)? Say so and I'll write `SET: no-ownership` instead." If they opt out, write that
line in place of the Ownership block.

**Critical Areas is the one block you write from evidence, not copy.** Propose entries
from what Step 5 found — an auth or session library, payment or billing code, database
migrations, access-control or permission checks, secrets and credential handling,
soft delete / restore / backups, anything that publishes or deploys — each with the paths
that implement it. Ask the user to confirm, edit or add to the list. Keep it short: an
area belongs here when a silent break would hurt users or their data before anyone
noticed. If the user names none, omit the block; `/set-update` offers it again later.

**No test runner detected → propose one.** A new project has no tests, so the first
logic a builder writes is logic no other test observes — and the first test needs a runner
to land in. Rather than leave that choice to whichever builder hits it first, propose the
stack's conventional runner here: the toolchain's built-in where there is one (`go test
./...`, `cargo test`, `dotnet test`, `mix test`, `deno test`), otherwise its most common
choice (Vitest for a Vite or TypeScript project, Jest for other Node, pytest for Python,
PHPUnit or Pest for PHP, RSpec or Minitest for Ruby). Name it and its command, and ask the
user to confirm, pick another, or decline. Do not install anything here.

- **Confirmed** → write the `Tests:` line with that command, marked as not yet set up:
  ``- Tests: `vitest run` (planned — not installed yet)``. `/set-plan` sees the marker and
  makes installing it the first task of the next plan.
- **Declined** → write `- Tests: none yet (declined at /set-init)`. `/set-plan` then
  schedules no setup task, and builders report where a test was called for but had no
  runner.

Replace `[DETECTED_*]` placeholders with actual commands from Step 5. Omit any line
whose command was not detected — an empty placeholder is worse than an absent line
(the `Tests:` line is the exception: it follows the no-runner rule above).
"Dev server" in particular does not exist for a library, CLI, or worker; drop the
line rather than inventing one. Write each command in the project's own idiom
(`pytest`, `composer test`, `dotnet test`, `bundle exec rspec`, `go test ./...`,
`mix test`, `./gradlew test`) — never normalize to an `npm run` form.

Show the user exactly what will be appended. Get confirmation before writing.

## Step 7: Scaffold Domain Specialist Agents

### 7a: Check for existing agents

```bash
ls .claude/agents/ 2>/dev/null
```

If agents exist, read each and report what domains are covered. Identify gaps based on detected stack.

### 7b: Determine which specialists to scaffold

Drive this table **only** from the Step 5i report. Each row's trigger names the
evidence that must be present; if Step 5 wrote "none detected" for that evidence,
the row does not fire.

| Trigger (from Step 5i) | Agent to scaffold | Covers |
|---|---|---|
| Data layer detected (any ORM, migrations dir, or schema file) | `db-specialist.md` | Schema, migrations, queries, ORM patterns |
| Project type is **UI present** | `ui-specialist.md` | Components/templates, state, styling, accessibility |
| API layer detected (routes, controllers, handlers, `.proto`, OpenAPI) | `api-specialist.md` | Endpoints, validation, error handling, auth |
| Test runner detected | `qa-specialist.md` | Test strategy, lean coverage, integration tests, spec compliance |
| Any typed language, or a type checker / static analyzer configured | `architect.md` | Type design, module boundaries, dependency direction |

**The UI row is the one that goes wrong.** Scaffold `ui-specialist` only when Step 5d
classified the project as *UI present*. An API-only service, a CLI, a library, a data
pipeline, and a worker each get **no** UI specialist — an idle specialist is not
harmless, because `/set-plan` will route tasks to it and `/set-build` will spawn it.
If you scaffold one, name in the proposal the file or dependency that proved the UI,
and match the agent to the *kind* found: an SPA specialist is wrong for a Blade,
Razor, ERB, or Jinja codebase, and both are wrong for Flutter or SwiftUI.

Name and describe every agent after the **detected** stack, not a default one:
`django-api`, `laravel-eloquent`, `efcore-data`, `fastapi-service`, `rails-views`
all beat a generic label. Nothing about the roster is fixed — these five rows are a
floor, not a ceiling. Propose an extra specialist when Step 5 surfaced a substantial
domain the table misses (infrastructure/IaC, data pipeline, ML, mobile, embedded,
game, CLI/DX, messaging), and skip a listed row whose domain is trivial in this
project.

Present the proposed roster with its evidence and let the user cut or add before
anything is written:

```
Proposed specialists (from detection):
  ✓ {agent}  ← {the Step 5 evidence that triggered it}
  ✗ {agent}  ← not scaffolded: {what was absent}
```

Only propose agents for domains actually present. Do NOT scaffold agents for absent
domains, and never scaffold a full default roster "just in case".

### 7c: Write agent files

For each proposed agent, create a starter file in `.claude/agents/`:

```markdown
---
name: {agent-slug}
description: {one line — when SET should route a task to this specialist}
model: sonnet
tools: [Read, Edit, Write, Bash, Grep, Glob]
---

You are a {domain} specialist agent in the SET workflow. You have deep expertise in {specific technologies detected}.

## Domain Knowledge

- {Project-specific patterns from CLAUDE.md}
- {Key files and directories for this domain}
- {Conventions to follow}

## Key Files
- {List specific files/directories this specialist should know about}

## Conventions
- {Domain-specific conventions from CLAUDE.md or detected patterns}
- Lean tests: "no new tests needed" is the default; add one only for a
  critical-area invariant, a bug-fix regression, or logic no other test observes;
  extend the existing test first; one test per workflow; no shared setup hooks; no
  tautological assertions; no tests for helpers a caller's test already covers.
```

**Frontmatter rules (these make the agent spawnable — do not skip):**
- `name:` **MUST equal the filename stem** — `db-specialist.md` → `name: db-specialist`, `architect.md` → `name: architect`. This is the `agentType` that `/set-plan` tags as a task's `Specialist` and `/set-build` spawns. If `name:` and the stem diverge, routing silently falls back to the generic agent.
- `description:` — one line stating when SET should route a task to this specialist.
- `model:` — replaces the old `## Model` section; keep it in frontmatter only (no `## Model` body heading).
- `tools:` — `[Read, Edit, Write, Bash, Grep, Glob]` for every specialist (builders write code, run tests, search). `qa-specialist` uses the same list; QA independence comes from `/set-build` using a fresh verifier agent, not from tool restriction.
- Do NOT add `skills:` or `mcpServers:` keys — the Workflow tool does not apply them.

Read CLAUDE.md and any existing shards in `.claude/set/learnings/` to populate with real project-specific content — NOT generic placeholders. Show each file before writing. Get confirmation.

### 7d: Suggest customization

Tell the user: "These are starter agents based on your detected stack. Review and customize them — the more project-specific knowledge you add, the better SET routes tasks."

## Step 8: Create Directory Structure

```bash
mkdir -p .claude/plans/archive
mkdir -p .claude/set
mkdir -p .claude/set/learnings
mkdir -p .claude/set/learnings-archive
mkdir -p docs/superpowers/specs
```

Create `.claude/set/taxonomy.md` if it does not already exist (NEVER overwrite):

```markdown
# Learning Taxonomy

Free-form list of domains used to shard learnings in `.claude/set/learnings/`. Populated and maintained by `/set-learn`. Format: one domain per line, `- name: short description`.

<!-- populated on first /set-learn run -->
```

If `.claude/set/learnings.md` exists (legacy monolithic file), leave it — `/set-learn` will auto-split it into shards on its next run.

## Step 9: Summary

```
SET initialized!

Pipeline: /set-design → /set-plan → /set-build → /set-review → /set-learn

Stack detected:
  Languages:    [detected]
  Framework:    [detected]
  Project type: [UI present (kind) | API/service only | CLI/library/job]
  Test runner:  [detected | planned: {runner} — /set-plan sets it up | none (declined)]
  Linter:       [detected]
  Type checker: [detected]

Execution:   Agent Teams (default for /set-build) — dynamic workflows available via /set-build --use-workflow
Learnings:   [✓ .claude/set/ is trackable by git | ⚠ gitignored — learnings will not persist]
Domain specialists scaffolded:
  [one line per agent actually written, with the evidence that triggered it —
   list nothing for domains this project does not have]

Directories created:
  .claude/plans/                  — Implementation plans
  .claude/plans/archive/          — Completed plans
  .claude/set/                    — SET state
  .claude/set/learnings/          — Sharded, domain-scoped learnings
  .claude/set/learnings-archive/  — Archived/compacted learnings
  docs/superpowers/specs/         — Design specifications

Files created:
  .claude/set/taxonomy.md         — Learning domain taxonomy (populated on first /set-learn)

Enforcement hooks (.claude/settings.json → hooks.PreToolUse):
  set-deny-push.sh        [✓ installed | ⚠ skipped — run /set-update]  — agents cannot push / open or merge PRs
  set-guard-agent-name.sh [✓ installed | ⚠ skipped — run /set-update]  — named verifier spawns are rejected
  (active from the next session; you push with `!git push origin <branch>`)

CLAUDE.md augmented with:
  - SET pipeline reference
  - Ownership line [✓ written | – opted out (SET: no-ownership)]
  - Per-task build loop and testing principles
  - Critical areas [✓ {n} areas | – none named]
  - Build commands
  - Domain specialists list

Next step: /set-design <your feature idea>
```

## Safety Rules
- NEVER overwrite existing files — only append or create new
- ALWAYS show changes to user before writing
- PRESERVE all existing CLAUDE.md content
- If a conflict is found, present both versions and let user choose
- Agent files are starters — encourage the user to customize them
