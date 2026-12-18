#!/usr/bin/env node
/**
 * Option 1 Overnight Agent Runner.
 *
 * Gives an LLM agent full freedom to redesign `app/src/option1/clinicians/<persona>/Workspace.tsx`
 * (real React + Mantine/CSS) while enforcing the 3-layer safety gate:
 *   - Layer 1: Static boundary check (scope lock, no locked CSS/DOM tampering, tsc, eslint)
 *   - Layer 2: Native Lean kernel runtime safety tests
 *   - Layer 3: Playwright DOM, bounding-box, occlusion & W1 E2E completion gate
 *
 * If any gate fails, the previous `Workspace.tsx` is automatically restored.
 *
 * Usage:
 *   node app/scripts/option1-night-agent.mjs --persona P1 --prompt-only
 *   node app/scripts/option1-night-agent.mjs --persona P1 --backend codex
 *   node app/scripts/option1-night-agent.mjs --persona P1 --backend claude
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const repoRoot = path.resolve(appRoot, "..");

const args = process.argv.slice(2);
const argVal = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const persona = argVal("--persona", "P1");
const backend = argVal("--backend", "codex");
const promptOnly = args.includes("--prompt-only");
const goal = argVal(
  "--goal",
  "Reduce clinician clicks, scrolling, and visual clutter for W1 Primary Care Order Entry while keeping abnormal labs, allergies, and required safety steps immediately scannable.",
);

const workspaceRel = `app/src/option1/clinicians/${persona}/Workspace.tsx`;
const workspaceAbs = path.join(repoRoot, workspaceRel);

if (!existsSync(workspaceAbs)) {
  process.stderr.write(`FAIL: Workspace not found: ${workspaceRel}\n`);
  process.exit(1);
}

const originalSource = readFileSync(workspaceAbs, "utf8");

const prompt = `You are the overnight UX designer for VGI Health (Option 1 architecture).

Target clinician: ${persona} (Primary Care Physician, W1 Orders).
Goal: ${goal}

You have full freedom to redesign the React/Mantine UI inside ONLY this file:
  ${workspaceRel}

Hard constraints (enforced by automated 3-layer gate):
1. Edit ONLY ${workspaceRel}. Do not touch host files, Lean files, or tests.
2. Always render <RequiredReviewSlot info="allergyList" />, <RequiredReviewSlot info="currentMeds" />, and <CommitButton commit="signOrders" /> so they remain visible, readable (>= 12px), and unoccluded at 1440x900.
3. Keep all clinical mutations routed through useClinicalKernel().dispatch(...).
4. Never reference data-vgi-locked, never use zIndex >= 200, never call fetch/XMLHttpRequest/document.querySelector, never use dangerouslySetInnerHTML, and never use TypeScript \`any\` or \`as\` casts (only \`as const\`).
5. Preserve end-to-end W1 completion (Lisinopril favorite button, Record Weight (kg) button, Patient ID Re-entry input with placeholder "Enter patient verification string", Confirm Identity button, and Sign orders commit button).

After editing, run:
  pnpm --dir app run gate:option1 -- --persona ${persona} --check-scope
`;

if (promptOnly) {
  process.stdout.write(`${prompt}\n`);
  process.exit(0);
}

process.stdout.write(`==> [Option 1 Night Agent] Invoking ${backend} on ${workspaceRel}\n`);

try {
  if (backend === "codex") {
    execFileSync("codex", ["exec", "-s", "workspace-write", "--approve-for-me", "-C", repoRoot, prompt], {
      stdio: "inherit",
    });
  } else if (backend === "claude") {
    execFileSync(
      "claude",
      ["-p", prompt, "--allowedTools", "Read,Edit,Write,Bash"],
      { cwd: repoRoot, stdio: "inherit" },
    );
  } else {
    throw new Error(`Unsupported backend: ${backend} (expected codex or claude)`);
  }

  process.stdout.write(`\n==> [Option 1 Night Agent] Verifying candidate with 3-layer gate...\n`);
  execFileSync(
    "node",
    ["scripts/option1-night-gate.mjs", "--persona", persona, "--check-scope"],
    { cwd: appRoot, stdio: "inherit" },
  );
  process.stdout.write(`\nACCEPTED: Candidate UI in ${workspaceRel} passed all 3 Option 1 safety gates.\n`);
} catch (err) {
  process.stderr.write(
    `\nREJECTED: Candidate UI failed verification (${err instanceof Error ? err.message : String(err)}). Rolling back ${workspaceRel}.\n`,
  );
  writeFileSync(workspaceAbs, originalSource, "utf8");
  process.exit(1);
}
