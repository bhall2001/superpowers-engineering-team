import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, symlinkSync, linkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const REPO = new URL("../../..", import.meta.url).pathname;
const UPDATE = readFileSync(join(REPO, "plugins/set/commands/update.md"), "utf8");

// A /set-update 1b bash block between its markers, as lines, with the placeholder line removed.
function block(name, first) {
  const s = UPDATE.slice(UPDATE.indexOf(`<!-- >>> ${name} -->`), UPDATE.indexOf(`<!-- <<< ${name} -->`));
  const body = s.match(/```bash\n([\s\S]*?)\n\s*```/)[1].split("\n").map((l) => l.replace(/^ {3}/, ""));
  assert.match(body[0], first, `${name} must start with its placeholder line`);
  return body.slice(1);
}
const CHECK = block("agent-write-check", /^FILE='.claude\/agents\/NAME\.md'$/);
const COPY = block("agent-copy", /^FILE='.claude\/agents\/NAME\.md'; TMP=/);

// The retry repeats the pre-write check verbatim; only the last line differs.
test("/set-update's sandbox-off copy repeats the pre-write check exactly", () => {
  assert.deepEqual(COPY.slice(0, -1), CHECK.slice(0, -1));
  assert.match(CHECK.at(-1), /^echo "SAFE: \$FILE"$/);
  assert.match(COPY.at(-1), /^cp -- "\$TMP" "\$FILE" && echo "WRITTEN: \$FILE"$/);
});
const BLOCK = COPY.join("\n");

// Each case builds a project, runs the block on `file`, and checks what was and was not written.
const CASES = [
  { name: "regular file", file: ".claude/agents/a.md", written: true, changed: [".claude/agents/a.md"] },
  {
    name: "shell syntax in the file name does not run",
    file: ".claude/agents/x$(touch PWNED)`touch PWNED2`.md",
    setup: (p) => writeFileSync(join(p, ".claude/agents/x$(touch PWNED)`touch PWNED2`.md"), "old\n"),
    written: true,
    changed: [".claude/agents/x$(touch PWNED)`touch PWNED2`.md"],
    absent: ["PWNED", "PWNED2"],
  },
  {
    name: "symlink to a file outside the project",
    file: ".claude/agents/out.md",
    setup: (p, o) => symlinkSync(join(o, "x.md"), join(p, ".claude/agents/out.md")),
  },
  {
    name: "symlink to a sibling agent",
    file: ".claude/agents/b.md",
    setup: (p) => symlinkSync("a.md", join(p, ".claude/agents/b.md")),
  },
  {
    name: ".claude/agents linked to .claude, file linked to settings.json",
    file: ".claude/agents/x.md",
    fresh: (p) => {
      mkdirSync(join(p, ".claude"));
      writeFileSync(join(p, ".claude/settings.json"), "old\n");
      symlinkSync(".", join(p, ".claude/agents"));
      symlinkSync("settings.json", join(p, ".claude/x.md"));
    },
    kept: [".claude/settings.json"],
  },
  {
    name: ".claude/agents linked outside the project",
    file: ".claude/agents/x.md",
    fresh: (p, o) => {
      mkdirSync(join(p, ".claude"));
      symlinkSync(o, join(p, ".claude/agents"));
    },
  },
  {
    name: "hard link",
    file: ".claude/agents/hard.md",
    setup: (p, o) => linkSync(join(o, "x.md"), join(p, ".claude/agents/hard.md")),
  },
  { name: "path with ..", file: ".claude/agents/../settings.json" },
  { name: "subdirectory", file: ".claude/agents/sub/a.md", setup: (p) => {
      mkdirSync(join(p, ".claude/agents/sub"));
      writeFileSync(join(p, ".claude/agents/sub/a.md"), "old\n");
    } },
  { name: "missing file", file: ".claude/agents/nope.md", absent: [".claude/agents/nope.md"] },
];

for (const c of CASES) {
  test(`/set-update's agent-file check and copy: ${c.name}`, () => {
    const root = mkdtempSync(join(tmpdir(), "set-copy-"));
    const p = join(root, "proj");
    const o = join(root, "outside");
    try {
      mkdirSync(o);
      writeFileSync(join(o, "x.md"), "old\n");
      mkdirSync(p);
      if (c.fresh) c.fresh(p, o);
      else {
        mkdirSync(join(p, ".claude/agents"), { recursive: true });
        writeFileSync(join(p, ".claude/settings.json"), "old\n");
        writeFileSync(join(p, ".claude/agents/a.md"), "old\n");
        c.setup?.(p, o);
      }
      const tmp = join(root, "new.txt");
      writeFileSync(tmp, "NEW\n");
      const q = (s) => `'${s.replaceAll("'", "'\\''")}'`;
      let out;
      try {
        out = execFileSync("bash", ["-c", `FILE=${q(c.file)}; TMP=${q(tmp)}\n${BLOCK}`], { cwd: p, encoding: "utf8" });
      } catch (e) {
        out = e.stdout;
      }
      const check = (() => {
        try {
          return execFileSync("bash", ["-c", `FILE=${q(c.file)}\n${CHECK.join("\n")}`], { cwd: p, encoding: "utf8" });
        } catch (e) {
          return e.stdout;
        }
      })();
      assert.match(check, c.written ? /^SAFE: / : /^NOT WRITTEN, /, `pre-write check: ${check}`);
      const read = (f) => readFileSync(join(p, f), "utf8");
      if (c.written) {
        assert.match(out, /^WRITTEN: /, out);
        for (const f of c.changed) assert.equal(read(f), "NEW\n", f);
      } else {
        assert.match(out, /^NOT WRITTEN, /, out);
        assert.equal(readFileSync(join(o, "x.md"), "utf8"), "old\n", "file outside the project changed");
        for (const f of [".claude/settings.json", ".claude/agents/a.md", ...(c.kept ?? [])])
          if (existsSync(join(p, f))) assert.equal(read(f), "old\n", `${f} changed`);
      }
      for (const f of c.absent ?? []) assert.equal(existsSync(join(p, f)), false, `${f} exists`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
