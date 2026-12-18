import { z } from "zod";

export const patientSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  sex: z.string(),
  ageYears: z.number().nullable(),
  allergies: z.number(),
  penicillinAllergy: z.boolean(),
});

export type PatientSummary = z.infer<typeof patientSummarySchema>;

export const patientsResponseSchema = z.object({
  patients: z.array(patientSummarySchema),
});

export const leanValueSchema = z.union([
  z.object({ qty: z.object({ tenths: z.number().int().nonnegative(), unit: z.string().min(1) }) }),
  z.object({ code: z.object({ c: z.string() }) }),
  z.object({ text: z.object({ s: z.string() }) }),
  z.object({ flag: z.object({ b: z.boolean() }) }),
  z.object({ user: z.object({ u: z.string() }) }),
  z.literal("cleared"),
]);

export type LeanValue = z.infer<typeof leanValueSchema>;

export const clinicalActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("enter"), element: z.string(), value: leanValueSchema }),
  z.object({ type: z.literal("markReviewed"), info: z.enum(["allergyList", "currentMeds"]) }),
  z.object({ type: z.literal("ackAlert"), alert: z.string() }),
  z.object({ type: z.literal("commit"), commit: z.literal("signOrders") }),
  z.object({ type: z.literal("applyFavorite"), favorite: z.enum(["amoxicillin", "lisinopril", "metformin"]) }),
]);

export type ClinicalAction = z.infer<typeof clinicalActionSchema>;

export const stepResultSchema = z.union([
  z.literal("ok"),
  z.literal("ignored"),
  z.object({ blocked: z.object({ reason: z.string() }) }),
]);

export type StepResult = z.infer<typeof stepResultSchema>;

export const bannerDataSchema = z.object({
  name: z.string(),
  dob: z.string(),
  mrn: z.string(),
  sex: z.string(),
  ageYears: z.number().nullable(),
  weight: z.string(),
  location: z.string(),
  encounterClass: z.string(),
  identityCode: z.string(),
  allergies: z.array(z.string()),
});

export const interruptiveAlertSchema = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string(),
});

export const requiredReviewSchema = z.object({
  info: z.enum(["allergyList", "currentMeds"]),
  title: z.string(),
  items: z.array(z.string()),
  reviewed: z.boolean(),
});

export const commitGuardSchema = z.object({
  label: z.string(),
  signed: z.boolean(),
  missingEntries: z.array(z.string()),
  missingReviews: z.array(z.string()),
});

export const chartDataSchema = z.object({
  vitals: z.array(z.object({ name: z.string(), value: z.string(), unit: z.string(), date: z.string() })),
  labs: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      unit: z.string(),
      refRange: z.string(),
      abnormal: z.boolean(),
      date: z.string(),
    }),
  ),
  problems: z.array(z.object({ name: z.string(), code: z.string(), status: z.string(), onset: z.string() })),
  notes: z.array(
    z.object({
      id: z.string(),
      noteType: z.string(),
      author: z.string(),
      date: z.string(),
      status: z.string(),
      text: z.string(),
    }),
  ),
  encounters: z.array(
    z.object({
      encType: z.string(),
      encClass: z.string(),
      start: z.string(),
      provider: z.string(),
      location: z.string(),
    }),
  ),
});

export const traceEventSchema = z.object({
  index: z.number(),
  timestampMs: z.number(),
  actionType: z.string(),
  detail: z.string(),
  result: z.string(),
});

export const kernelSnapshotSchema = z.object({
  sessionId: z.string(),
  patientId: z.string(),
  mustShow: z.object({
    banner: bannerDataSchema,
    interruptiveAlert: interruptiveAlertSchema.nullable(),
    requiredReviews: z.array(requiredReviewSchema),
    commitGuards: z.object({
      signOrders: commitGuardSchema,
    }),
  }),
  chart: chartDataSchema,
  trace: z.array(traceEventSchema),
  captured: z.record(z.string(), z.unknown()),
  commits: z.array(z.string()),
  lastResult: stepResultSchema,
});

export type KernelSnapshot = z.infer<typeof kernelSnapshotSchema>;

export const rulePolicySchema = z.object({
  requirePatientIdReentry: z.boolean(),
  requireDosingWeightKg: z.boolean(),
  requireAllergyReview: z.boolean(),
  requireCurrentMedsReview: z.boolean(),
  requireIndication: z.boolean(),
  requireOrderDiagnosis: z.boolean(),
  requireAntibioticStewardship: z.boolean(),
  drugAllergyAlertTier: z.enum(["interruptive", "passive"]),
});

export type RulePolicy = z.infer<typeof rulePolicySchema>;

export const specSummarySchema = z.object({
  totalEntries: z.number(),
  signOrdersEntries: z.number(),
  signOrdersReviews: z.number(),
  totalAlerts: z.number(),
});

export const rulesResponseSchema = z.object({
  policy: rulePolicySchema,
  summary: specSummarySchema,
});

export type RulesResponse = z.infer<typeof rulesResponseSchema>;

export const rolloutResultSchema = z.object({
  clinician: z.string(),
  role: z.string(),
  workspace: z.string(),
  status: z.enum(["compatible", "migration_required"]),
  blockingReason: z.string().nullable(),
  triggeredAlert: z.string().nullable(),
  recommendedAction: z.string(),
});

export const rolloutResponseSchema = z.object({
  policy: rulePolicySchema,
  summary: specSummarySchema,
  samplePatient: z.string(),
  results: z.array(rolloutResultSchema),
});

export type RolloutResponse = z.infer<typeof rolloutResponseSchema>;
