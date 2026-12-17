#!/usr/bin/env node
/**
 * Unified Option 1 Night-Agent Verification Gate.
 *
 * Runs all three safety layers before an agent's React/Tailwind UI edits ship:
 *   Layer 1: Static & Boundary Gate (scope, no locked CSS overrides, tsc, eslint)
 *   Layer 2: Native Lean Kernel Unit Test (server-authoritative step guards)
 *   Layer 3: Playwright DOM / Bounding-Box / Occlusion & W1 E2E Completion Gate
 *
 * Usage:
 *   node app/scripts/option1-night-gate.mjs [--persona P1] [--check-scope]
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const args = process.argv.slice(2);

function run(label, cmd, cmdArgs, extraEnv = {}) {
  process.stdout.write(`\n==> [Option 1 Gate] ${label}\n`);
  execFileSync(cmd, cmdArgs, {
    cwd: appRoot,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
}

run("Layer 1a: Boundary & CSS/DOM safety check", "node", ["scripts/option1-boundary-check.mjs", ...args]);
run("Layer 1b: TypeScript typecheck", "pnpm", ["run", "typecheck"]);
run("Layer 1c: ESLint (zero warnings)", "pnpm", ["run", "lint"]);
run("Layer 2: Native Lean kernel runtime test", "pnpm", ["exec", "vitest", "run", "tests/option1-kernel.test.ts"]);
run(
  "Layer 3: Playwright DOM, bounding-box, occlusion & W1 E2E gate",
  "pnpm",
  ["exec", "playwright", "test", "e2e/option1-gate.spec.ts", "--project=desktop"],
  { APP_TEST_PREVIEW: "0" },
);

process.stdout.write("\nALL OPTION 1 SAFETY GATES PASSED.\n");
