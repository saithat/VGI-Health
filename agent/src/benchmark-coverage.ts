import { z } from "zod";

const counts = z.object({ tasks: z.number().int().nonnegative() });
const pair = z.object({ before: counts, after: counts });
const coverage = z.object({
  replay: pair.extend({
    days: z.array(z.number().int()),
    taskCounts: z.array(z.object({ day: z.number().int(), tasks: z.number().int() })),
    bounded: pair,
  }),
});

/** A fast gate refusal is not a completed measurement benchmark. Shipping is
 * immaterial here: a fully scored patch may legitimately have no improvement. */
export function requireBenchmarkCoverage(
  report: unknown,
  expected: readonly { day: number; tasks: number }[],
) {
  const parsed = coverage.safeParse(report);
  const tasks = expected.reduce((sum, day) => sum + day.tasks, 0);
  if (parsed.success) {
    const { replay } = parsed.data;
    if (
      JSON.stringify(replay.days) === JSON.stringify(expected.map((d) => d.day)) &&
      JSON.stringify(replay.taskCounts) === JSON.stringify(expected) &&
      [replay.before, replay.after, replay.bounded.before, replay.bounded.after]
        .every((row) => row.tasks === tasks)
    ) return;
  }
  const reason = z.object({ reason: z.string() }).safeParse(report);
  throw Error(
    "Benchmark did not score every observed task under both policies" +
      (reason.success ? `: ${reason.data.reason}` : ""),
  );
}
