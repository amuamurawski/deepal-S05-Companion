/* Controlled exit-code check for the Control Center runner (DR-03, section 6).
   Run in a fresh process: node tests/test_runner_exit.cjs
   It injects the three failure paths and reads the real exit code of tests/test_browser.cjs. */
const { spawnSync } = require("child_process");
const path = require("path");

const RUNNER = path.join(__dirname, "test_browser.cjs");
const CASES = [
  ["an injected check failure", { RUNNER_SELFTEST_FAIL: "1" }],
  ["a browser close that does not finish", { RUNNER_SELFTEST_FAIL: "1", RUNNER_SELFTEST_CLOSE: "fail" }],
  ["a watchdog timeout", { RUNNER_WATCHDOG_MS: "400" }],
];

let failed = 0;
for (const [name, env] of CASES) {
  const result = spawnSync(process.execPath, [RUNNER], { env: { ...process.env, ...env }, encoding: "utf8", timeout: 180000 });
  const code = result.status;
  const ok = code === 1;
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}: ${name} -> exit ${code}${ok ? "" : " (expected 1)"}`);
  const output = (result.stdout || "") + (result.stderr || "");
  if (!/injected failure|TEST CLEANUP|TEST TIMEOUT/.test(output)) {
    failed += 1;
    console.log("FAIL: the runner did not report the controlled failure");
  }
}
console.log(`TEST RUNNER EXIT: ${failed ? "FAILED" : "all checks passed"}`);
process.exit(failed ? 1 : 0);
