import { afterAll, describe, expect, it } from "vitest";
import { createKernelRuntime } from "../scripts/kernel-plugin";
import { kernelSnapshotSchema, patientsResponseSchema } from "../src/option1/host/types";

describe("Option 1 native Lean kernel runtime", () => {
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
});
