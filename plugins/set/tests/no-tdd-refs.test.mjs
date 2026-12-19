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

// The digest's own "test first" must not flag, on any awk; everything else still must.
test("/set-update's scan skips only an exact Lean tests digest, on every available awk", () => {
  const block = UPDATE.slice(UPDATE.indexOf(SCAN_START), UPDATE.indexOf(SCAN_END));
  const cmd = block.match(/```bash\n([\s\S]*?)\n```/)[1];
  const principles = readFileSync(join(REPO, "plugins/set/references/testing-principles.md"), "utf8");
  const digest = principles
    .match(/^> Lean tests:[\s\S]*?(?=\n\n)/m)[0]
    .split("\n")
    .map((l) => l.replace(/^> /, ""));
  assert.ok(
    cmd.includes(`-v digest='${digest.join(" ").replaceAll("'", "'\\''")}'`),
    "the scan's digest= copy drifted from testing-principles.md",
  );
  const wrapped = [`- ${digest[0]}`, ...digest.slice(1).map((l) => `  ${l}`)];
  const after = (...extra) => ["## Conventions", ...wrapped, ...extra].join("\n") + "\n";
  const tail = wrapped.length + 2; // first line after the bullet
  const files = {
    "wrapped.md": ["## Conventions", "- Use strict types.", ...wrapped].join("\n") + "\n",
    "oneline.md": `## Conventions\n- ${digest.join(" ")}\n`,
    "crlf.md": ["## Conventions", ...wrapped, ""].join("\r\n"),
    "next-bullet.md": after("- Work test-first."),
    "nested-dash.md": after("  - Always test utilities"),
    "nested-tab.md": after("  -\tAlways test utilities"),
    "nested-plus.md": after("  + Always test utilities"),
    "nested-num.md": after("  1. Always test utilities"),
    "nested-paren.md": after("  2) Always test utilities"),
    "after-blank.md": after("", "Follow TDD."),
    "declined.md": "## Conventions\n- Lean tests: always write a failing test first.\n",
    "latin1.md": Buffer.concat([Buffer.from("Caf"), Buffer.from([0xe9]), Buffer.from(" notes\nCaf"), Buffer.from([0xe9]), Buffer.from(": follow TDD.\n")]),
    "co:lon.md": "Follow TDD.\n",
    "zz-last.md": "Follow TDD.\n",
  };
  const expected = [
    `.claude/agents/after-blank.md:${tail + 1}`,
    ".claude/agents/co:lon.md:1",
    ".claude/agents/declined.md:2",
    ".claude/agents/latin1.md:2",
    ...["dash", "num", "paren", "plus", "tab"].map((k) => `.claude/agents/nested-${k}.md:${tail}`),
    `.claude/agents/next-bullet.md:${tail}`,
    ".claude/agents/zz-last.md:1",
  ];

  const awks = [
    ["awk", "awk"],
    ["gawk", "gawk"],
    ["mawk", "mawk"],
    ["original-awk", "original-awk"],
    ["busybox", "busybox awk"],
  ].flatMap(([bin, run]) => {
    // Absolute path: the shim below is named awk and sits first on PATH.
    try {
      const abs = execFileSync("sh", ["-c", `command -v ${bin}`], { encoding: "utf8" }).trim();
      return [[bin, run.replace(bin, abs)]];
    } catch {
      return [];
    }
  });
  assert.ok(awks.length > 0, "no awk found");

  // A UTF-8 locale is what makes a Latin-1 byte break grep and awk without LC_ALL=C.
  const utf8 = execFileSync("sh", ["-c", "locale -a 2>/dev/null || true"], { encoding: "utf8" })
    .split("\n")
    .find((l) => /utf-?8/i.test(l));
  const dir = mkdtempSync(join(tmpdir(), "set-scan-own-"));
  try {
    mkdirSync(join(dir, ".claude/agents"), { recursive: true });
    mkdirSync(join(dir, "bin"));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, ".claude/agents", name), text);
    for (const [bin, run] of awks) {
      writeFileSync(join(dir, "bin/awk"), `#!/bin/sh\nexec ${run} "$@"\n`, { mode: 0o755 });
      const out = execFileSync("bash", ["-c", cmd], {
        cwd: dir,
        encoding: "latin1",
        env: { ...process.env, LC_ALL: utf8 ?? "", PATH: `${join(dir, "bin")}:${process.env.PATH}` },
      });
      const hits = out.trim().split("\n").filter(Boolean).map((l) => l.match(/^(.*?\.md:\d+):/)[1]);
      assert.deepEqual([...hits].sort(), [...expected].sort(), `scan with ${bin}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
