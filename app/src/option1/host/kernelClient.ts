import {
  kernelSnapshotSchema,
  patientsResponseSchema,
  rolloutResponseSchema,
  rulesResponseSchema,
  type ClinicalAction,
  type KernelSnapshot,
  type PatientSummary,
  type RolloutResponse,
  type RulePolicy,
  type RulesResponse,
} from "./types";

async function parseError(res: Response): Promise<string> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
      return data.error;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return `Kernel request failed (${res.status})`;
}

export async function fetchPatients(): Promise<PatientSummary[]> {
  const res = await fetch("/__kernel/patients", { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  const data = patientsResponseSchema.parse(await res.json());
  return data.patients;
}

export async function initKernelSession(patientId: string): Promise<KernelSnapshot> {
  const res = await fetch("/__kernel/session/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ patientId }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return kernelSnapshotSchema.parse(await res.json());
}

export async function dispatchKernelAction(
  sessionId: string,
  action: ClinicalAction,
): Promise<KernelSnapshot> {
  const res = await fetch("/__kernel/session/event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, action }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return kernelSnapshotSchema.parse(await res.json());
}

export async function fetchRules(): Promise<RulesResponse> {
  const res = await fetch("/__kernel/rules", { cache: "no-store" });
  if (!res.ok) throw new Error(await parseError(res));
  return rulesResponseSchema.parse(await res.json());
}

export async function saveRules(policy: RulePolicy): Promise<RulesResponse> {
  const res = await fetch("/__kernel/rules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(policy),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return rulesResponseSchema.parse(await res.json());
}

export async function generateRollout(policy: RulePolicy): Promise<RolloutResponse> {
  const res = await fetch("/__kernel/rollout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ policy }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return rolloutResponseSchema.parse(await res.json());
}
