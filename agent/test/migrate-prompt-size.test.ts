import { it, expect } from 'vitest';
import { fakeCanonical, fakeSpec } from '../src/fake/fixtures.js';
import { FAKE_PERSONAS } from '../src/fake/world.js';
import { HISTORY_PATCH_CHARS, migratePrompt, type HistoryItem } from '../src/prompts.js';
import type { JsonPatchOp } from '../src/schema.js';
import { z } from 'zod';

const params = z.custom<(typeof FAKE_PERSONAS)[number]>((v) => v !== undefined).parse(FAKE_PERSONAS[0]);
const bulky = (n: number): JsonPatchOp[] =>
  Array.from({ length: n }, (_, i) => ({ op: 'replace', path: `/screens/${i % 7}/components/${i}/label`, value: 'x'.repeat(200) }));
const item = (night: number, patch: JsonPatchOp[]): HistoryItem => ({ night, mode: 'hillclimb', outcome: 'deployed', chosen: [], patch });

// Night 6 of a 10-day run sent 1.41M characters (backend limit 1,048,576), 900k of
// them full hill-climb layout rewrites whose effect the current program already shows.
it('summarizes oversized deployed patches in the migration history and keeps small ones verbatim', () => {
  const small = bulky(3);
  const history = [1, 2, 3, 4].map((n) => item(n, bulky(1200))).concat(item(5, small));
  const prompt = migratePrompt({
    night: 6, persona: { id: params.id, userId: 'u1', params }, spec: fakeSpec('v3'), program: fakeCanonical('v2'),
    releaseId: 'v3', notes: '', specDiff: {}, leanSpecSource: null, vendorChanges: [],
    recheck: { status: 'fail', property: null, message: null, counterexample: null, screens: null, verdict: null }, history, attempt: 1, maxAttempts: 3, previousFailures: [],
  }).prompt;
  const block = prompt.slice(prompt.indexOf("## This user's customization history"), prompt.indexOf('## Task'));
  const entries = block.split('\n').slice(1).filter((l) => l.startsWith('{')).map((l) => z.object({ patch: z.unknown() }).parse(JSON.parse(l)));
  expect(entries).toHaveLength(5);
  for (const e of entries.slice(0, 4)) expect(e.patch).toMatchObject({ omitted: expect.stringMatching(/1200 operations/), paths: expect.arrayContaining(['/screens/0']) });
  expect(entries[4]?.patch).toEqual(small);
  expect(block.length).toBeLessThan(5 * HISTORY_PATCH_CHARS);
});
