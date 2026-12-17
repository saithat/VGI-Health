#!/usr/bin/env node
/**
 * Post-hoc held-out user-model sensitivity evaluation (zero LLM calls).
 *
 * Rescores a completed run's paired `no-agent` vs `agent` traces (days 2..N)
 * under multiple alternative KLM operator-weight profiles to verify that
 * reported modeled-time savings are not an artifact of one simulator
 * parameterization (e.g., hotkey discounts, slow pointer, or scroll weights).
 *
 * Usage:
 *   node scripts/sensitivity-eval.mjs runs/<run-id> [--days 2-10]
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const PROFILES = [
  {
    name: 'default-klm',
    desc: 'Lean Metrics.lean defaults',
    ms: { key: 200, point: 1100, click: 100, home: 400, think: 1350, scan: 1500, scroll: 1100, wait: 0 },
    stripHotkeyDiscount: false,
  },
  {
    name: 'no-hotkey-discount',
    desc: 'Every single-key activation priced as point+click',
    ms: { key: 200, point: 1100, click: 100, home: 400, think: 1350, scan: 1500, scroll: 1100, wait: 0 },
    stripHotkeyDiscount: true,
  },
  {
    name: 'fast-pointer',
    desc: 'Fast mouse (point 600ms, scroll 600ms, home 200ms)',
    ms: { key: 200, point: 600, click: 100, home: 200, think: 1350, scan: 1500, scroll: 600, wait: 0 },
    stripHotkeyDiscount: false,
  },
  {
    name: 'slow-pointer',
    desc: 'Slow mouse/trackpad (point 1600ms, scroll 1500ms, home 500ms)',
    ms: { key: 250, point: 1600, click: 150, home: 500, think: 1350, scan: 1500, scroll: 1500, wait: 0 },
    stripHotkeyDiscount: false,
  },
  {
    name: 'high-cognitive',
    desc: 'Higher mental operator (think 2000ms, scan 2000ms)',
    ms: { key: 200, point: 1100, click: 100, home: 400, think: 2000, scan: 2000, scroll: 1100, wait: 0 },
    stripHotkeyDiscount: false,
  },
  {
    name: 'scroll-discounted',
    desc: 'Cheap scrolling (scroll 300ms — tests if gains survive without scroll savings)',
    ms: { key: 200, point: 1100, click: 100, home: 400, think: 1350, scan: 1500, scroll: 300, wait: 0 },
    stripHotkeyDiscount: false,
  },
];

function deviceOf(op) {
  if (op === 'key') return 'kbd';
  if (op === 'point' || op === 'click' || op === 'scroll') return 'mouse';
  return null;
}

function normalizeOps(ev, stripHotkeyDiscount) {
  const ops = ev.ops ?? [];
  if (!stripHotkeyDiscount) return ops;
  // If an event activated a control with a hotkey (`key` without `point`/`click`
  // on click/confirm/selectTab, or leading `key` on enter without `point`),
  // replace that leading activation `key` with `point, click`.
  const kind = ev.event && typeof ev.event === 'object' ? Object.keys(ev.event)[0] : null;
  if (kind === 'click' || kind === 'confirm' || kind === 'selectTab') {
    if (!ops.includes('point') && ops.includes('key')) {
      const idx = ops.indexOf('key');
      return [...ops.slice(0, idx), 'point', 'click', ...ops.slice(idx + 1)];
    }
  } else if (kind === 'enter') {
    if (!ops.includes('point') && ops.includes('key')) {
      const idx = ops.indexOf('key');
      return [...ops.slice(0, idx), 'point', 'click', ...ops.slice(idx + 1)];
    }
  }
  return ops;
}

function scoreTaskTrace(events, profile) {
  let ms = 0;
  let lastDev = null;
  for (const ev of events) {
    const ops = normalizeOps(ev, profile.stripHotkeyDiscount);
    for (const op of ops) {
      const dev = deviceOf(op);
      if (dev && lastDev && dev !== lastDev) ms += profile.ms.home;
      if (dev) lastDev = dev;
      ms += profile.ms[op] ?? 0;
    }
  }
  return ms;
}

function groupByTask(trace) {
  const map = new Map();
  for (const ev of trace ?? []) {
    let arr = map.get(ev.task);
    if (!arr) {
      arr = [];
      map.set(ev.task, arr);
    }
    arr.push(ev);
  }
  return map;
}

function parseDays(arg, maxDays) {
  if (!arg) return Array.from({ length: maxDays - 1 }, (_, i) => i + 2);
  if (arg.includes('-')) {
    const [a, b] = arg.split('-').map(Number);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  return arg.split(',').map(Number);
}

const args = process.argv.slice(2);
const runDir = args[0];
if (!runDir) {
  console.error('Usage: node scripts/sensitivity-eval.mjs <run-dir> [--days 2-10]');
  process.exit(1);
}
const daysIdx = args.indexOf('--days');
const manifest = JSON.parse(readFileSync(path.join(runDir, 'manifest.json'), 'utf8'));
const days = parseDays(daysIdx >= 0 ? args[daysIdx + 1] : null, manifest.days ?? 10);
const personas = manifest.personas ?? ['P1', 'P2', 'P3', 'P4', 'P5'];

console.log(`Sensitivity evaluation: ${manifest.runId ?? runDir} (days ${days.join(', ')})`);
console.log('Paired completed tasks only; zero LLM calls.\n');

const header = ['Profile', ...personas, 'Overall'];
console.log(`| ${header.join(' | ')} |`);
console.log(`|${header.map((_, i) => (i === 0 ? '---' : '---:')).join('|')}|`);

for (const profile of PROFILES) {
  const cells = [];
  let totBefore = 0;
  let totAfter = 0;
  for (const p of personas) {
    let pBefore = 0;
    let pAfter = 0;
    for (const d of days) {
      const dd = String(d).padStart(2, '0');
      const aPath = path.join(runDir, 'days', `day-${dd}`, `${p}.json`);
      const vPath = path.join(runDir, 'no-agent', 'days', `day-${dd}`, `${p}.json`);
      if (!existsSync(aPath) || !existsSync(vPath)) continue;
      const aDay = JSON.parse(readFileSync(aPath, 'utf8'));
      const vDay = JSON.parse(readFileSync(vPath, 'utf8'));
      const aOk = new Set((aDay.tasks ?? []).filter((t) => t.completed).map((t) => t.task));
      const vOk = new Set((vDay.tasks ?? []).filter((t) => t.completed).map((t) => t.task));
      const aTraces = groupByTask(aDay.trace);
      const vTraces = groupByTask(vDay.trace);
      for (const tid of aOk) {
        if (!vOk.has(tid)) continue;
        pBefore += scoreTaskTrace(vTraces.get(tid) ?? [], profile);
        pAfter += scoreTaskTrace(aTraces.get(tid) ?? [], profile);
      }
    }
    totBefore += pBefore;
    totAfter += pAfter;
    const pct = pBefore > 0 ? ((pBefore - pAfter) / pBefore) * 100 : 0;
    cells.push(`${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`);
  }
  const overall = totBefore > 0 ? ((totBefore - totAfter) / totBefore) * 100 : 0;
  cells.push(`**${overall >= 0 ? '+' : ''}${overall.toFixed(1)}%**`);
  console.log(`| ${profile.name} | ${cells.join(' | ')} |`);
}
