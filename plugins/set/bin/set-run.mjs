#!/usr/bin/env node
// Durable run store CLI. The orchestrator is a model driving a slash command:
// it cannot import these modules, only shell out. This is that entry point.
//
//   set-run.mjs init      --worktree <path> --branch <b> --plan <p> [--spec <s>] [--phase build] [--pid N]
//   set-run.mjs claim     --run <id> --worktree <path>
//   set-run.mjs task      --run <id> --task <slug> --status passed|failed [--note <text>]
//   set-run.mjs checkpoint --run <id> --phase <p> --reason phase-boundary|judgment|backstop
//                          [--rationale <why>] [--decline]
//   set-run.mjs resume    --run <id> --tasks <slug,slug,...>
//   set-run.mjs heartbeat --run <id>
//   set-run.mjs release   --run <id>
//   set-run.mjs list      [--json]
//   set-run.mjs due       --run <id>        # is a backstop checkpoint due?
//
// Every command prints JSON on stdout. Errors print JSON on stderr and exit non-zero.

import "./quiet-sqlite-warning.mjs";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { openStore } from "./store.mjs";
import { initRun, heartbeat, listRuns, canonicalPath } from "./run.mjs";
import { claimWorktree, probeHolders, releaseRun } from "./claim.mjs";
import {
  recordVerdict,
  markRunning,
  takeCheckpoint,
  declineCheckpoint,
  minutesSinceCheckpoint,
} from "./checkpoint.mjs";
import { planResume } from "./resume.mjs";

const DEFAULT_STORE = join(homedir(), ".claude", "set-runs", "runs.db");

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i++;
    }
  }
  return { command, flags };
}

function require_(flags, ...names) {
  const missing = names.filter((name) => flags[name] === undefined);
  if (missing.length > 0) {
    throw new Error(`missing required flag${missing.length > 1 ? "s" : ""}: --${missing.join(", --")}`);
  }
  // `--branch` with no value parses as boolean true and would bind as a
  // non-bindable JS boolean, surfacing as "cannot be bound to SQLite parameter 5"
  // — a message naming a positional index tells no one which flag was wrong.
  const valueless = names.filter((name) => flags[name] === true);
  if (valueless.length > 0) {
    throw new Error(`missing value for flag${valueless.length > 1 ? "s" : ""}: --${valueless.join(", --")}`);
  }
}

function oneOf(flags, name, allowed, fallback = undefined) {
  const value = flags[name] ?? fallback;
  if (!allowed.includes(value)) {
    throw new Error(`--${name} must be ${allowed.join("|")}, got: ${flags[name]}`);
  }
  return value;
}

function positiveNumber(flags, name, fallback) {
  const raw = flags[name] ?? fallback;
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`--${name} must be a non-negative number, got: ${flags[name]}`);
  }
  return value;
}

function assertRunExists(db, runId) {
  const row = db.prepare("SELECT 1 FROM run WHERE run_id = ?").get(runId);
  if (!row) throw new Error(`no such run: ${runId}`);
}

function storePath(flags) {
  return flags.store ?? process.env.SET_RUN_STORE ?? DEFAULT_STORE;
}

/** Run artifacts live beside the store, so an overridden store keeps them together. */
function storeRoot(flags) {
  return dirname(storePath(flags));
}

function openAt(flags) {
  const path = storePath(flags);
  mkdirSync(dirname(path), { recursive: true });
  return openStore(path);
}

const COMMANDS = {
  init(db, flags) {
    require_(flags, "worktree", "branch", "plan");

    // A live holder is reported with the recovery command; a dead one is cleared.
    // Either way the partial index must never surface as a raw UNIQUE violation.
    const holders = probeHolders(db, flags.worktree);
    const live = holders.filter((holder) => !holder.dead);
    if (live.length > 0) {
      const holder = live[0].row;
      throw new Error(
        `worktree is held by run ${holder.run_id} (pid ${holder.session_pid} on ${holder.hostname}, ` +
          `last seen ${holder.updated_at}). Release it with: set-run.mjs release ${holder.run_id}`,
      );
    }
    for (const stale of holders) {
      releaseRun(db, stale.runId, "crashed");
    }

    const runId = initRun(db, {
      projectPath: flags.project ?? flags.worktree,
      worktreePath: flags.worktree,
      branch: flags.branch,
      planPath: flags.plan,
      specPath: flags.spec ?? null,
      entryPhase: flags.phase ?? "build",
      // Never default to process.pid: this CLI exits immediately, so its pid is
      // dead by the next invocation and every liveness probe would report the
      // run crashed. --pid carries the orchestrator's session pid; without it
      // liveness is unknown, which is safer recorded as NULL than as a lie.
      sessionPid: flags.pid ? Number.parseInt(flags.pid, 10) : null,
    });
    return { run_id: runId, session_pid: flags.pid ? Number.parseInt(flags.pid, 10) : null };
  },

  claim(db, flags) {
    require_(flags, "run", "worktree");
    const dead = probeHolders(db, flags.worktree)
      .filter((holder) => holder.dead)
      .map((holder) => ({ runId: holder.runId, updatedAt: holder.updatedAt }));
    claimWorktree(db, { worktreePath: flags.worktree, runId: flags.run, deadRunIds: dead });
    return { claimed: flags.run, cleared: dead.map((d) => d.runId) };
  },

  task(db, flags) {
    require_(flags, "run", "task", "status");
    // Unvalidated, `--status pass` records a PASSING task as failed and reports
    // the typo back as accepted — its work is then redone on resume.
    oneOf(flags, "status", ["passed", "failed", "running"]);
    if (flags.status === "running") {
      markRunning(db, flags.run, flags.task);
      return { task: flags.task, status: "running" };
    }
    recordVerdict(
      db,
      flags.run,
      flags.task,
      { passed: flags.status === "passed" },
      { note: flags.note ?? null },
    );
    return { task: flags.task, status: flags.status };
  },

  checkpoint(db, flags) {
    require_(flags, "run", "phase");
    // Validate BEFORE any git call. takeCheckpoint commits to git and only then
    // inserts the row, which is safe for a crash but not for a caller error: an
    // invalid reason left a trailer-bearing commit on the branch that
    // resolveSkipSet counts as durable, while the DB had no checkpoint at all.
    oneOf(flags, "reason", ["phase-boundary", "judgment", "backstop"], "judgment");
    if (flags.decline) {
      require_(flags, "rationale");
      const declined = declineCheckpoint(db, flags.run, {
        phase: flags.phase,
        rationale: flags.rationale,
        reason: flags.reason ?? "judgment",
      });
      return { taken: false, sequence: declined.sequence };
    }
    const run = db.prepare("SELECT worktree_path FROM run WHERE run_id = ?").get(flags.run);
    if (!run) throw new Error(`no such run: ${flags.run}`);
    // --cwd must stay inside the run's own worktree. Unchecked, a checkpoint
    // re-roots its pathspecs to another repository and commits there, bypassing
    // the worktree claim entirely (the lock is keyed on worktree_path).
    if (flags.cwd && canonicalPath(flags.cwd) !== canonicalPath(run.worktree_path)) {
      throw new Error(
        `--cwd ${flags.cwd} is outside run ${flags.run}'s worktree (${run.worktree_path})`,
      );
    }
    return takeCheckpoint(db, flags.run, {
      phase: flags.phase,
      reason: flags.reason ?? "judgment",
      rationale: flags.rationale ?? null,
      cwd: flags.cwd ?? run.worktree_path,
      files: flags.files
        ? String(flags.files)
            .split(",")
            .map((path) => path.trim())
            .filter(Boolean)
        : null,
    });
  },

  due(db, flags) {
    require_(flags, "run");
    // NaN made `elapsed >= limit` always false, so the backstop silently never
    // fired for the rest of the run — the exact failure it exists to prevent.
    const limit = positiveNumber(flags, "minutes", "30");
    const elapsed = minutesSinceCheckpoint(db, flags.run);
    return { minutes_since: Math.round(elapsed * 10) / 10, backstop: limit, due: elapsed >= limit };
  },

  resume(db, flags) {
    require_(flags, "run", "tasks");
    const planTasks = String(flags.tasks)
      .split(",")
      .map((slug) => slug.trim())
      .filter(Boolean);
    const run = db.prepare("SELECT worktree_path FROM run WHERE run_id = ?").get(flags.run);
    if (!run) throw new Error(`no such run: ${flags.run}`);

    const plan = planResume(db, flags.run, {
      cwd: flags.cwd ?? run.worktree_path,
      planTasks,
      force: Boolean(flags.force),
    });
    return {
      run_id: flags.run,
      durable: [...plan.skip].sort(),
      redispatch: plan.redispatch,
      unknown: plan.unknown,
      reverted: plan.reverted,
      rewritten: plan.rewritten,
      checkpoint_sha: plan.advisory.checkpointSha,
      dirty_files: plan.advisory.files,
      dirty_total: plan.advisory.total ?? plan.advisory.files.length,
      dirty_truncated: Boolean(plan.advisory.truncated),
    };
  },

  heartbeat(db, flags) {
    require_(flags, "run");
    // A bare UPDATE on a typo'd id reported ok:true forever while the real run
    // went stale and lost its worktree — the silent failure the heartbeat exists
    // to detect, defeated by the API surface.
    assertRunExists(db, flags.run);
    heartbeat(db, flags.run);
    return { run_id: flags.run, ok: true };
  },

  release(db, flags) {
    require_(flags, "run");
    assertRunExists(db, flags.run);
    const status = oneOf(flags, "status", ["complete", "crashed"], "complete");
    releaseRun(db, flags.run, status);
    return { run_id: flags.run, status };
  },

  /**
   * Where a builder writes its working notes. Advisory: resume hands the file to
   * a re-dispatched agent as unverified claims, and nothing ever parses it.
   */
  scratch(db, flags) {
    require_(flags, "run", "task");
    const run = db.prepare("SELECT project_slug FROM run WHERE run_id = ?").get(flags.run);
    if (!run) throw new Error(`no such run: ${flags.run}`);

    const dir = join(storeRoot(flags), run.project_slug, flags.run, "tasks");
    mkdirSync(dir, { recursive: true });
    return { path: join(dir, `${flags.task}.md`) };
  },

  list(db) {
    return { runs: listRuns(db) };
  },
};

function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (!command || flags.help || command === "help") {
    process.stdout.write(`${import.meta.filename ?? "set-run.mjs"}: ${Object.keys(COMMANDS).join(", ")}\n`);
    process.exit(command ? 0 : 2);
  }

  const handler = COMMANDS[command];
  if (!handler) {
    process.stderr.write(JSON.stringify({ error: `unknown command: ${command}` }) + "\n");
    process.exit(2);
  }

  let db;
  try {
    db = openAt(flags);
    const result = handler(db, flags);
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch (err) {
    process.stderr.write(JSON.stringify({ error: err.message, name: err.name }) + "\n");
    process.exitCode = 1;
  } finally {
    db?.close();
  }
}

main();
