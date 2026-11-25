import { expect, it } from "vitest";
import { requireBenchmarkCoverage } from "../src/benchmark-coverage.js";

const expected = [{ day: 1, tasks: 2 }, { day: 2, tasks: 3 }];
const pair = { before: { tasks: 5 }, after: { tasks: 5 } };
const report = {
  ships: false,
  reason: "No improvement",
  replay: { ...pair, days: [1, 2], taskCounts: expected, bounded: pair },
};

it("accepts a fully scored non-shipping patch", () => {
  expect(() => requireBenchmarkCoverage(report, expected)).not.toThrow();
});

it("rejects a gate refusal instead of reporting a fast benchmark", () => {
  expect(() => requireBenchmarkCoverage({
    ships: false, reason: "servicePriorAuth", check: { status: "fail" },
  }, expected)).toThrow("both policies: servicePriorAuth");
});

it("rejects estimates, changed daily counts, and missing tasks in either policy", () => {
  const { replay } = report;
  for (const changed of [
    { ...replay, days: [1] },
    { ...replay, taskCounts: [{ day: 1, tasks: 3 }, { day: 2, tasks: 2 }] },
    { ...replay, before: { tasks: 4 } },
    { ...replay, after: { tasks: 4 } },
    { ...replay, bounded: { ...pair, before: { tasks: 4 } } },
    { ...replay, bounded: { ...pair, after: { tasks: 4 } } },
  ]) expect(() => requireBenchmarkCoverage({ ...report, replay: changed }, expected))
    .toThrow("every observed task");
});
