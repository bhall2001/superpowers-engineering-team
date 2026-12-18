// Node 22 prints an ExperimentalWarning to stderr when node:sqlite loads. set-run.mjs
// promises one JSON object on stderr per error, so that line would break every caller
// that parses it. Must be imported before anything that imports node:sqlite.
process.removeAllListeners("warning");
process.on("warning", (warning) => {
  if (warning.name === "ExperimentalWarning" && /SQLite/i.test(warning.message)) return;
  process.stderr.write(`${warning.name}: ${warning.message}\n`);
});
