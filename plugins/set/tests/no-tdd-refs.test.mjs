import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const REPO = new URL("../../..", import.meta.url).pathname;
const INSTALL = readFileSync(join(REPO, "install.sh"), "utf8");
const RETIRED_START = "# >>> retired-references";
const RETIRED_END = "# <<< retired-references";

// SET has no test-first process. CHANGELOG.md is history, not a live reference; the
// installer's retired-references block must name the file it deletes.
function shippedFiles() {
  const out = [join(REPO, "CLAUDE.md"), join(REPO, "README.md")];
  for (const sub of ["commands", "references", "hooks", "bin"]) {
    const dir = join(REPO, "plugins/set", sub);
    for (const f of readdirSync(dir)) if (/\.(md|sh|mjs)$/.test(f)) out.push(join(dir, f));
  }
  for (const f of readdirSync(join(REPO, "docs"))) if (f.endsWith(".md")) out.push(join(REPO, "docs", f));
  return out;
}

const SCAN_START = "<!-- >>> legacy-test-first-scan -->";
const SCAN_END = "<!-- <<< legacy-test-first-scan -->";
const UPDATE = readFileSync(join(REPO, "plugins/set/commands/update.md"), "utf8");

// update.md's migration scan must name the wording it retires.
function withoutScanBlock(text) {
  const i = text.indexOf(SCAN_START);
  return i < 0 ? text : text.slice(0, i) + text.slice(text.indexOf(SCAN_END));
}

test("no shipped file mentions TDD", () => {
  const installOutsideRetired =
    INSTALL.slice(0, INSTALL.indexOf(RETIRED_START)) + INSTALL.slice(INSTALL.indexOf(RETIRED_END));
  const offenders = [
    ...shippedFiles().map((f) => [f.replace(REPO, ""), withoutScanBlock(readFileSync(f, "utf8"))]),
    ["install.sh", installOutsideRetired],
  ]
    .map(([f, text]) => [f, text.split("\n").filter((l) => /tdd/i.test(l)).length])
    .filter(([, n]) => n > 0);
  assert.deepEqual(offenders, [], `TDD still referenced in:\n${offenders.map(([f, n]) => `  ${f}: ${n}`).join("\n")}`);
});

test("the installer deletes a retired reference file and leaves current ones", () => {
  const block = INSTALL.slice(INSTALL.indexOf(RETIRED_START), INSTALL.indexOf(RETIRED_END));
  const dir = mkdtempSync(join(tmpdir(), "set-retired-"));
  try {
    mkdirSync(join(dir, "references"));
    writeFileSync(join(dir, "references", "tdd-loop.md"), "old loop");
    writeFileSync(join(dir, "references", "build-loop.md"), "current loop");
    execFileSync("bash", ["-euo", "pipefail", "-c", block], { env: { ...process.env, COMMANDS_DIR: dir } });
    assert.equal(existsSync(join(dir, "references", "tdd-loop.md")), false);
    assert.equal(readFileSync(join(dir, "references", "build-loop.md"), "utf8"), "current loop");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("/set-update's scan flags test-first and test-mandate wording, spares the build loop, and honors not-a-conflict", () => {
  const block = UPDATE.slice(UPDATE.indexOf(SCAN_START), UPDATE.indexOf(SCAN_END));
  const cmd = block.match(/```bash\n([\s\S]*?)\n```/)[1];
  const dir = mkdtempSync(join(tmpdir(), "set-scan-"));
  try {
    mkdirSync(join(dir, ".claude/agents"), { recursive: true });
    writeFileSync(
      join(dir, ".claude/agents/builder.md"),
      [
        "---",
        "description: Follows TDD and project DRY/type-safety conventions.",
        "---",
        "- [2026-03-01] Writing implementation before its failing test. Run and paste the red output before writing code.",
        "- [2026-04-02] Write the failing test before the code, and run it; mutations do not replace it.",
        "- Every new component MUST have a `__tests__/*.test.tsx` file",
        "### Always test:",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, ".claude/agents/current.md"),
      [
        "---",
        "description: Follows the SET build loop and project conventions.",
        "---",
        "Run existing tests before editing. Add a test only where the testing principles call for one.",
        "A failing test means fix the code, not the assertion.",
        "### When a test is warranted, prioritize:",
        "- Add a test for a new component only when the testing principles call for one.",
      ].join("\n"),
    );
    writeFileSync(join(dir, ".claude/agents/windows.md"), "---\r\ndescription: Follows TDD.\r\n---\r\n");
    const scan = () =>
      execFileSync("bash", ["-c", cmd], { cwd: dir, encoding: "utf8" })
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => l.split(":").slice(0, 2).join(":"));
    assert.deepEqual(scan(), [
      ...[2, 4, 5, 6, 7].map((n) => `.claude/agents/builder.md:${n}`),
      ".claude/agents/windows.md:2",
    ]);

    mkdirSync(join(dir, ".claude/set"));
    const line4 = readFileSync(join(dir, ".claude/agents/builder.md"), "utf8").split("\n")[3];
    writeFileSync(
      join(dir, ".claude/set/agent-scan-ignore.txt"),
      `.claude/agents/builder.md:${line4}\n.claude/agents/windows.md:description: Follows TDD.\n`,
    );
    assert.deepEqual(scan(), [2, 5, 6, 7].map((n) => `.claude/agents/builder.md:${n}`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
