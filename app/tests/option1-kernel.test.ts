import { afterAll, expect, it } from "vitest";
import { withData } from "./data";
import { createKernelRuntime } from "../scripts/kernel-plugin";
import {
  kernelSnapshotSchema,
  patientsResponseSchema,
  rolloutResponseSchema,
  rulesResponseSchema,
} from "../src/option1/host/types";

withData("programs/canonical/v1.json", "fixtures/synthea/index.json").describe(
  "Option 1 native Lean kernel runtime",
  () => {
  const runtime = createKernelRuntime();

  afterAll(() => {
    runtime.close();
  });

  it("lists patients, initializes a native Lean session, and blocks unsafe commits", async () => {
    const listRes = await runtime.handle("GET", "/__kernel/patients");
    expect(listRes.status).toBe(200);
    const { patients } = patientsResponseSchema.parse(listRes.payload);
    expect(patients.length).toBeGreaterThan(0);

    const first = patients[0];
    expect(first).toBeDefined();
    if (!first) return;

    const initRes = await runtime.handle("POST", "/__kernel/session/init", {
      patientId: first.id,
    });
    expect(initRes.status).toBe(200);
    const initSnap = kernelSnapshotSchema.parse(initRes.payload);
    expect(initSnap.mustShow.banner.name.length).toBeGreaterThan(0);
    expect(initSnap.mustShow.commitGuards.signOrders.signed).toBe(false);

    // Attempting to sign with missing entries must be blocked by the native Lean guard
    const commitRes = await runtime.handle("POST", "/__kernel/session/event", {
      sessionId: initSnap.sessionId,
      action: { type: "commit", commit: "signOrders" },
    });
    expect(commitRes.status).toBe(200);
    const commitSnap = kernelSnapshotSchema.parse(commitRes.payload);
    expect(typeof commitSnap.lastResult).toBe("object");
    expect(commitSnap.mustShow.commitGuards.signOrders.signed).toBe(false);

    // Applying a favorite populates order fields via native Lean step
    const favRes = await runtime.handle("POST", "/__kernel/session/event", {
      sessionId: initSnap.sessionId,
      action: { type: "applyFavorite", favorite: "lisinopril" },
    });
    expect(favRes.status).toBe(200);
    const favSnap = kernelSnapshotSchema.parse(favRes.payload);
    expect(favSnap.captured["drug"]).toBeDefined();
    expect(favSnap.mustShow.commitGuards.signOrders.missingEntries.length).toBeLessThan(
      initSnap.mustShow.commitGuards.signOrders.missingEntries.length,
    );
  });

  it("configures hospital rules in Spec JSON and detects broken clinician workflows in rollout", async () => {
    const getRes = await runtime.handle("GET", "/__kernel/rules");
    expect(getRes.status).toBe(200);
    const initial = rulesResponseSchema.parse(getRes.payload);
    expect(initial.policy.requireAntibioticStewardship).toBe(false);

    // Baseline rollout: all clinicians compatible under default v1 policy
    const baseRolloutRes = await runtime.handle("POST", "/__kernel/rollout", {
      policy: initial.policy,
    });
    expect(baseRolloutRes.status).toBe(200);
    const baseRollout = rolloutResponseSchema.parse(baseRolloutRes.payload);
    expect(baseRollout.results.length).toBe(3);
    for (const row of baseRollout.results) {
      expect(row.status).toBe("compatible");
    }

    // Enable a new clinical rule in Spec JSON (zero new Lean proofs)
    const stricterPolicy = {
      ...initial.policy,
      requireAntibioticStewardship: true,
    };
    const saveRes = await runtime.handle("POST", "/__kernel/rules", stricterPolicy);
    expect(saveRes.status).toBe(200);
    const saved = rulesResponseSchema.parse(saveRes.payload);
    expect(saved.summary.signOrdersEntries).toBe(initial.summary.signOrdersEntries + 1);

    // Rollout impact check must detect migration_required with exact native Lean refusal
    const strictRolloutRes = await runtime.handle("POST", "/__kernel/rollout", {
      policy: stricterPolicy,
    });
    expect(strictRolloutRes.status).toBe(200);
    const strictRollout = rolloutResponseSchema.parse(strictRolloutRes.payload);
    for (const row of strictRollout.results) {
      expect(row.status).toBe("migration_required");
      expect(row.blockingReason).toContain("stewardshipJustification");
    }
  });
});
