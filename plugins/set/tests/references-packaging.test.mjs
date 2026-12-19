import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const REPO = new URL("../../..", import.meta.url).pathname;
const REF_DIR = join(REPO, "plugins/set/references");
const installer = readFileSync(join(REPO, "install.sh"), "utf8");

// install.sh ships reference docs by name, from a single hand-maintained list. A file
// added to references/ but not to that list is silently absent on every installed
// machine — and a command that cites it then points at nothing. That is how
// the build loop reference was first added.
function installedReferences() {
  const m = installer.match(/^SET_REFERENCES="([^"]*)"/m);
  assert.ok(m, "SET_REFERENCES not found in install.sh");
  return m[1].trim().split(/\s+/).filter(Boolean);
}

function repoReferences() {
  return readdirSync(REF_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.replace(/\.md$/, ""));
}

test("every reference doc in the repo is shipped by install.sh", () => {
  const missing = repoReferences().filter((r) => !installedReferences().includes(r));
  assert.deepEqual(
    missing,
    [],
    `references/ files absent from SET_REFERENCES (they would never install): ${missing.join(", ")}`,
  );
});

test("every reference install.sh ships exists in the repo", () => {
  const absent = installedReferences().filter((r) => !existsSync(join(REF_DIR, `${r}.md`)));
  assert.deepEqual(
    absent,
    [],
    `SET_REFERENCES names files that do not exist: ${absent.join(", ")}`,
  );
});

// The build loop is written into a project's CLAUDE.md by /set-init and migrated onto by
// /set-update. references/build-loop.md is the single source of truth; init.md inlines a
// copy because it appends that text verbatim during a run. Two copies, so pin them equal.
test("the build loop in init.md is byte-identical to references/build-loop.md", () => {
  // The loop is the heading plus its numbered steps. In build-loop.md it is a standalone
  // fenced block; in init.md it sits inside the larger CLAUDE.md block, so stop at the
  // first line that is neither a step nor blank rather than at the next fence.
  const fence = (src, file) => {
    const lines = src.slice(src.indexOf("### Per-Task Build Loop")).split("\n");
    assert.ok(lines[0].startsWith("### Per-Task Build Loop"), `build loop heading not found in ${file}`);
    const out = [lines[0]];
    for (const line of lines.slice(1)) {
      if (!/^\d+\. /.test(line)) break;
      out.push(line);
    }
    assert.ok(out.length > 1, `build loop in ${file} has no numbered steps`);
    return out.join("\n");
  };

  const canonical = fence(readFileSync(join(REF_DIR, "build-loop.md"), "utf8"), "build-loop.md");
  const inInit = fence(
    readFileSync(join(REPO, "plugins/set/commands/init.md"), "utf8"),
    "init.md",
  );

  assert.equal(
    inInit,
    canonical,
    "init.md's build loop has drifted from references/build-loop.md — update init.md to match",
  );
});

test("update.md defers to the canonical loop instead of carrying its own copy", () => {
  const update = readFileSync(join(REPO, "plugins/set/commands/update.md"), "utf8");
  assert.match(update, /references\/build-loop\.md/, "update.md must cite the canonical loop");
  assert.match(update, /\^### Per-Task \.\* Loop/, "update.md must still recognize pre-1.7.0 loop headings to migrate them");
  assert.doesNotMatch(
    update,
    /Before editing a file, run the existing tests that exercise it/,
    "update.md re-inlined the loop; it should read references/build-loop.md instead",
  );
});

// Same two-copy arrangement as the build loop: init.md inlines, update.md cites.
test("the Ownership block in init.md is byte-identical to references/ownership.md", () => {
  const block = (src, file) => {
    const at = src.indexOf("### Ownership\n");
    assert.notEqual(at, -1, `Ownership heading not found in ${file}`);
    return src.slice(at).split("\n").slice(0, 3).join("\n");
  };
  const canonical = block(readFileSync(join(REF_DIR, "ownership.md"), "utf8"), "ownership.md");
  assert.match(
    canonical,
    /\nThis codebase is yours: what it's for and how it's built are your call, and you'll keep building on it\.\n/,
    "the recommended ownership sentence must stay verbatim",
  );
  assert.equal(
    block(readFileSync(join(REPO, "plugins/set/commands/init.md"), "utf8"), "init.md"),
    canonical,
    "init.md's Ownership block has drifted from references/ownership.md",
  );
});

test("init and update both honor the SET: no-ownership opt-out and update cites the canonical block", () => {
  for (const f of ["init.md", "update.md"]) {
    const src = readFileSync(join(REPO, "plugins/set/commands", f), "utf8");
    assert.match(src, /SET: no-ownership/, `${f} must honor the opt-out`);
    assert.match(src, /references\/ownership\.md/, `${f} must cite the canonical block`);
  }
  const update = readFileSync(join(REPO, "plugins/set/commands/update.md"), "utf8");
  assert.doesNotMatch(update, /what it's for and how it's built/, "update.md re-inlined the block");
});

// Peer resolution replaced lead-as-judge. A prompt that drifts back to "the lead decides"
// re-creates the single blocking point, and one that drops the citation loses the procedure.
test("agents settle ambiguity and disputes among themselves, per peer-resolution.md", () => {
  const read = (f) => readFileSync(join(REPO, "plugins/set", f), "utf8");
  for (const f of ["commands/build.md", "references/acceptance-tests.md"]) {
    assert.match(read(f), /peer-resolution\.md/, `${f} must cite references/peer-resolution.md`);
  }
  const builder = read("references/enhanced-builder-prompt.md");
  const qa = read("references/enhanced-qa-prompt.md");
  for (const [name, src] of [["builder", builder], ["qa", qa], ["acceptance-tests", read("references/acceptance-tests.md")]]) {
    assert.doesNotMatch(src, /the lead decides|escalate to team lead|message team lead BEFORE implementing/i, `${name} prompt routes a decision through the lead`);
    assert.match(src, /DISPUTE/, `${name} prompt must name the dispute channel`);
  }
  assert.match(builder, /SET-Decision: \{task-slug\} \| assumption \|/, "builder prompt must carry the decision trailer format");
  assert.match(qa, /SET-Decision/, "QA must read recorded assumptions");

  const rules = read("references/peer-resolution.md");
  assert.match(rules, /never rules/, "the lead's dispatcher-only role must stay stated");
  assert.match(rules, /git commit --only --allow-empty/, "--only keeps a human's staged content out of a decision commit");
  const build = read("commands/build.md");
  assert.match(build, /Settled decisions/, "resume must hand recorded decisions to re-dispatched builders");
  assert.match(build, /disputes: \[\{ artifact, argument \}\]/, "the workflow path must carry disputes in the builder schema");
});

// The loop defers to the project's testing standard first, and the acceptance-test
// contract is cited from every file that depends on it. A command that drops the citation
// silently reverts to builder-authored tests.
test("the build loop reads project testing standards first and runs existing tests before editing", () => {
  const loop = readFileSync(join(REF_DIR, "build-loop.md"), "utf8");
  assert.match(loop, /^0\. Read the testing standards this file names/m, "step 0 (project standards first) missing");
  assert.match(loop, /^1\. Before editing a file, run the existing tests that exercise it/m);
});

// testing-principles.md defines two artifacts that are copied, not cited: the fenced
// block (into init.md and, under a TESTING RULES banner, the builder prompt) and the
// one-line digest (into seven places). A copy edited in place drifts silently.
test("every copy of the testing principles block and digest matches testing-principles.md", () => {
  const src = readFileSync(join(REF_DIR, "testing-principles.md"), "utf8");
  const start = src.indexOf("```markdown\n") + "```markdown\n".length;
  const block = src.slice(start, src.indexOf("\n```", start));
  const rules = block.split("\n").slice(1).join("\n");
  const digest = src
    .match(/^> Lean tests:[\s\S]*?(?=\n\n)/m)[0]
    .split("\n")
    .map((l) => l.replace(/^> /, ""))
    .join(" ")
    .replace(/\.$/, "");
  const flat = (s) => s.replace(/\s+/g, " ");
  const read = (f) => readFileSync(join(REPO, "plugins/set", f), "utf8");

  assert.ok(read("commands/init.md").includes(block), "init.md's Testing Principles block drifted");
  assert.ok(
    read("references/enhanced-builder-prompt.md").includes(`TESTING RULES (apply to every test you write):\n${rules}\n`),
    "the builder prompt's TESTING RULES drifted",
  );
  for (const f of [
    "references/build-loop.md",
    "commands/plan.md",
    "commands/init.md",
    "commands/build.md",
    "references/enhanced-qa-prompt.md",
  ]) {
    const text = flat(read(f).replace(/^\s*(?:-|#|>)?\s*/gm, ""));
    assert.ok(text.includes(flat(digest)), `${f} lacks the current Lean tests digest`);
  }
  assert.ok(
    !Object.values({ plan: read("commands/plan.md"), build: read("commands/build.md") }).some((t) =>
      t.includes("high bar to add a test"),
    ),
    "a pre-1.7.0 digest is still present",
  );
});

test("plan, build and the builder prompt all cite the acceptance-test contract", () => {
  for (const f of ["commands/plan.md", "commands/build.md", "references/build-loop.md"]) {
    const src = readFileSync(join(REPO, "plugins/set", f), "utf8");
    assert.match(src, /acceptance-tests\.md/, `${f} must cite references/acceptance-tests.md`);
  }
  const builder = readFileSync(join(REF_DIR, "enhanced-builder-prompt.md"), "utf8");
  assert.match(builder, /NEVER (touch|edit)[^\n]*acceptance test/i, "builder prompt must forbid editing acceptance tests");
});

test("the per-task verdict schema is unchanged", () => {
  const build = readFileSync(join(REPO, "plugins/set/commands/build.md"), "utf8");
  const schema = "{ task: string, passed: boolean, tests_ok: boolean, spec_compliant: boolean,\n  lint_pass: boolean, typecheck_pass: boolean, failing_criteria: string[], notes: string }";
  assert.ok(build.includes(schema), "verdict schema in build.md changed — the guard hook and Phase C key off it");
});

// A new project has no tests and no runner. Without these, "no new tests needed" plus
// "extend the existing test first" leaves the first test with nowhere to go.
test("greenfield projects get a runner proposed at init and set up first in the plan", () => {
  const read = (f) => readFileSync(join(REPO, "plugins/set", f), "utf8");
  const init = read("commands/init.md");
  const plan = read("commands/plan.md");
  assert.match(init, /\*\*No test runner detected → propose one\.\*\*/, "init must propose a runner when none is detected");
  assert.ok(init.includes("(planned — not installed yet)"), "init must mark a proposed runner as not installed");
  assert.ok(plan.includes("(planned — not installed yet)"), "plan must recognize init's planned-runner marker");
  assert.match(plan, /\*\*No test harness yet → setting it up is the first task\.\*\*/, "plan must schedule harness setup first");
  assert.match(read("references/testing-principles.md"), /When no test runs the changed path yet/, "principle 2 must name the greenfield case");
  assert.match(read("references/build-loop.md"), /If none exist yet, say so/, "build loop step 1 must cover a project with no tests");
});
