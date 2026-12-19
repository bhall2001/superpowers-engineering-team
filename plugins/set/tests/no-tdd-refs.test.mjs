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

// SET writes the `- Lean tests:` digest into agent files, and its wording ("extend the
// existing test first") matches the test-first pattern. The scan must skip that bullet,
// however it is wrapped, and still catch real instructions right after it. Run on every
// awk the machine has: macOS ships one-true-awk, Debian mawk, others gawk or busybox.
test("/set-update's scan skips SET's own Lean tests bullet on every available awk", () => {
  const block = UPDATE.slice(UPDATE.indexOf(SCAN_START), UPDATE.indexOf(SCAN_END));
  const cmd = block.match(/```bash\n([\s\S]*?)\n```/)[1];
  const principles = readFileSync(join(REPO, "plugins/set/references/testing-principles.md"), "utf8");
  const digest = principles
    .match(/^> Lean tests:[\s\S]*?(?=\n\n)/m)[0]
    .split("\n")
    .map((l) => l.replace(/^> /, ""));
  const wrapped = [`- ${digest[0]}`, ...digest.slice(1).map((l) => `  ${l}`)];
  const oneLine = [`- ${digest.join(" ")}`];
  const files = {
    "wrapped.md": ["## Conventions", "- Use strict types.", ...wrapped].join("\n") + "\n",
    "oneline.md": ["## Conventions", ...oneLine].join("\n") + "\n",
    "crlf.md": ["## Conventions", ...wrapped, ""].join("\r\n"),
    "next-bullet.md": ["## Conventions", ...wrapped, "- Work test-first."].join("\n") + "\n",
    "nested.md": ["## Conventions", ...wrapped, "  - Always test utilities"].join("\n") + "\n",
    "after-blank.md": ["## Conventions", ...wrapped, "", "Follow TDD."].join("\n") + "\n",
  };
  const expected = [
    `.claude/agents/after-blank.md:${wrapped.length + 3}`,
    `.claude/agents/nested.md:${wrapped.length + 2}`,
    `.claude/agents/next-bullet.md:${wrapped.length + 2}`,
  ];

  const awks = [
    ["awk", "awk"],
    ["gawk", "gawk"],
    ["mawk", "mawk"],
    ["original-awk", "original-awk"],
    ["busybox", "busybox awk"],
  ].flatMap(([bin, run]) => {
    // Resolve to an absolute path now: the shim below is named awk and sits first on PATH.
    try {
      const abs = execFileSync("sh", ["-c", `command -v ${bin}`], { encoding: "utf8" }).trim();
      return [[bin, run.replace(bin, abs)]];
    } catch {
      return [];
    }
  });
  assert.ok(awks.length > 0, "no awk found");

  const dir = mkdtempSync(join(tmpdir(), "set-scan-own-"));
  try {
    mkdirSync(join(dir, ".claude/agents"), { recursive: true });
    mkdirSync(join(dir, "bin"));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, ".claude/agents", name), text);
    for (const [bin, run] of awks) {
      writeFileSync(join(dir, "bin/awk"), `#!/bin/sh\nexec ${run} "$@"\n`, { mode: 0o755 });
      const out = execFileSync("bash", ["-c", cmd], {
        cwd: dir,
        encoding: "utf8",
        env: { ...process.env, PATH: `${join(dir, "bin")}:${process.env.PATH}` },
      });
      const hits = out.trim().split("\n").filter(Boolean).map((l) => l.split(":").slice(0, 2).join(":"));
      assert.deepEqual(hits, expected, `scan with ${bin}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
