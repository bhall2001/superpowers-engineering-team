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

test("no shipped file mentions TDD", () => {
  const installOutsideRetired =
    INSTALL.slice(0, INSTALL.indexOf(RETIRED_START)) + INSTALL.slice(INSTALL.indexOf(RETIRED_END));
  const offenders = [
    ...shippedFiles().map((f) => [f.replace(REPO, ""), readFileSync(f, "utf8")]),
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
