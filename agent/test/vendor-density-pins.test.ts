import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { sha256, stableStringify } from '../src/program.js';
import { REPO_ROOT } from '../src/util.js';

const read = (file: string): unknown => JSON.parse(readFileSync(path.join(REPO_ROOT, file), 'utf8'));
const snapshotSchema = z.object({ measurements: z.record(z.string(), z.object({ vendorProgramSha256: z.string() })) });

// lean-screencheck refuses a release Program whose recorded density snapshot was
// measured on a different Program; a vendor release edit must re-pin it here,
// not surface as a mid-run abort on the first release night.
it('every recorded vendor density snapshot is pinned to the current release Program', () => {
  const { measurements } = snapshotSchema.parse(read('docs/methods/lean-screen-density.json'));
  const stale = Object.entries(measurements).filter(([key, m]) => {
    const [version, persona] = z.tuple([z.string(), z.string()]).parse(key.split('/'));
    const vendor = z.record(z.string(), z.unknown()).parse(read(`releases/${version}/personas/${persona}.json`));
    return sha256(stableStringify({ ...vendor, id: persona, owner: persona })) !== m.vendorProgramSha256;
  }).map(([key]) => key);
  expect(stale).toEqual([]);
});
