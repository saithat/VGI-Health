#!/usr/bin/env node
/**
 * Layer 1 Static & Boundary Gate for Option 1 agent-owned UIs.
 *
 * Verifies that `app/src/option1/clinicians/<persona>/`:
 *  1. Contains no forbidden DOM/network/CSS-override patterns that could tamper
 *     with or occlude locked host safety components (`[data-vgi-locked]`).
 *  2. Does not import `kernelClient` directly (must go through host hooks).
 *  3. (When `--check-scope` is passed) Only files under the persona directory
 *     were modified in the working tree.
 *
 * Usage:
 *   node app/scripts/option1-boundary-check.mjs [--persona P1] [--check-scope]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, "..");
const repoRoot = path.resolve(appRoot, "..");

const args = process.argv.slice(2);
const personaIdx = args.indexOf("--persona");
const persona = personaIdx >= 0 && args[personaIdx + 1] ? args[personaIdx + 1] : "P1";
const checkScope = args.includes("--check-scope");

const personaRel = `app/src/option1/clinicians/${persona}`;
const personaDir = path.join(repoRoot, personaRel);

if (!existsSync(personaDir)) {
  process.stderr.write(`FAIL: Persona workspace not found: ${personaRel}\n`);
  process.exit(1);
}

const FORBIDDEN_PATTERNS = [
  { name: "locked-attr-selector", re: /data-vgi-locked/i, msg: "Cannot reference or style data-vgi-locked elements" },
  { name: "kernel-client-import", re: /kernelClient/i, msg: "Cannot import kernelClient directly; use host hooks" },
  { name: "direct-fetch", re: /\bfetch\s*\(/, msg: "Direct network calls are forbidden in clinician workspaces" },
  { name: "xhr", re: /\bXMLHttpRequest\b/, msg: "Direct XMLHttpRequest is forbidden" },
  { name: "raw-html", re: /\bdangerouslySetInnerHTML\b/, msg: "Raw HTML injection is forbidden" },
  { name: "dom-tamper", re: /\bdocument\.(querySelector|querySelectorAll|getElementById|getElementsBy)/, msg: "Direct DOM queries/tampering are forbidden" },
  { name: "high-z-index-css", re: /z-index\s*:\s*([2-9]\d{2}|\d{4,})/i, msg: "z-index >= 200 is reserved for locked banner/alert overlays" },
  { name: "high-z-index-js", re: /\bzIndex\s*:\s*([2-9]\d{2}|\d{4,})/, msg: "zIndex >= 200 is reserved for locked banner/alert overlays" },
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|js|jsx|css|scss)$/.test(entry)) out.push(full);
  }
  return out;
}

const violations = [];

for (const file of walk(personaDir)) {
  const rel = path.relative(repoRoot, file).replaceAll("\\", "/");
  const text = readFileSync(file, "utf8");
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(text)) {
      violations.push(`${rel}: [${rule.name}] ${rule.msg}`);
    }
  }
}

if (checkScope) {
  const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: repoRoot })
    .toString("utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3).trim());
  for (const file of dirty) {
    if (!file.startsWith(`${personaRel}/`)) {
      violations.push(`scope: Modified file outside ${personaRel}/: ${file}`);
    }
  }
}

if (violations.length > 0) {
  process.stderr.write(`FAIL: Option 1 boundary check (${persona}) found ${violations.length} violation(s):\n`);
  for (const v of violations) process.stderr.write(`  - ${v}\n`);
  process.exit(1);
}

process.stdout.write(`PASS: Option 1 boundary check (${persona}) — ${walk(personaDir).length} file(s) clean.\n`);
