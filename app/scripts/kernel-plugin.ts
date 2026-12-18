import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";
import { root } from "./catalog.mjs";

const leanValueSchema = z.union([
  z.object({ qty: z.object({ tenths: z.number().int().nonnegative(), unit: z.string().min(1) }) }),
  z.object({ code: z.object({ c: z.string() }) }),
  z.object({ text: z.object({ s: z.string() }) }),
  z.object({ flag: z.object({ b: z.boolean() }) }),
  z.object({ user: z.object({ u: z.string() }) }),
  z.literal("cleared"),
]);

const initBodySchema = z.object({
  patientId: z.string().min(1),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("enter"),
    element: z.string().min(1),
    value: leanValueSchema,
  }),
  z.object({
    type: z.literal("markReviewed"),
    info: z.enum(["allergyList", "currentMeds"]),
  }),
  z.object({
    type: z.literal("ackAlert"),
    alert: z.string().min(1),
  }),
  z.object({
    type: z.literal("commit"),
    commit: z.literal("signOrders"),
  }),
  z.object({
    type: z.literal("applyFavorite"),
    favorite: z.enum(["amoxicillin", "lisinopril", "metformin"]),
  }),
]);

const eventBodySchema = z.object({
  sessionId: z.string().uuid(),
  action: actionSchema,
});

const rulePolicySchema = z.object({
  requirePatientIdReentry: z.boolean(),
  requireDosingWeightKg: z.boolean(),
  requireAllergyReview: z.boolean(),
  requireCurrentMedsReview: z.boolean(),
  requireIndication: z.boolean(),
  requireOrderDiagnosis: z.boolean(),
  requireAntibioticStewardship: z.boolean(),
  drugAllergyAlertTier: z.enum(["interruptive", "passive"]),
});

type RulePolicy = z.infer<typeof rulePolicySchema>;

const DEFAULT_RULE_POLICY: RulePolicy = {
  requirePatientIdReentry: true,
  requireDosingWeightKg: true,
  requireAllergyReview: true,
  requireCurrentMedsReview: true,
  requireIndication: true,
  requireOrderDiagnosis: true,
  requireAntibioticStewardship: false,
  drugAllergyAlertTier: "interruptive",
};

const patientIndexSchema = z.object({
  referenceDate: z.string(),
  patients: z.array(
    z.object({
      id: z.string(),
      file: z.string(),
      name: z.string().optional(),
      sex: z.string().optional(),
      ageYears: z.number().optional(),
      allergies: z.number().optional(),
      penicillinAllergy: z.boolean().optional(),
    }),
  ),
});

const jsonRecordSchema = z.record(z.string(), z.unknown());

const stepResultSchema = z.union([
  z.literal("ok"),
  z.literal("ignored"),
  z.object({ blocked: z.object({ reason: z.string() }) }),
]);

const stepOutputSchema = z.object({
  state: jsonRecordSchema,
  result: stepResultSchema,
});

const factsOutputSchema = z.object({
  facts: jsonRecordSchema,
  display: jsonRecordSchema,
});

const capturedEntrySchema = z.object({
  element: z.string(),
  slot: z.number().optional(),
  value: z.unknown(),
  confirmed: z.boolean().optional(),
});

const receiptSchema = z.object({
  info: z.string(),
});

const popupTupleSchema = z.tuple([z.string(), z.string()]);

const W1_REQUIRED_ENTRIES = [
  "patientIdReentry",
  "weight",
  "dosingWeight",
  "drug",
  "dose",
  "doseUnit",
  "route",
  "freq",
  "duration",
  "quantity",
  "refills",
  "indication",
  "pharmacy",
  "substitution",
  "prn",
  "orderDiagnosis",
] as const;

const W1_ELEMENT_MAP: Record<string, { screen: string; comp: string }> = {
  weight: { screen: "w1Rooming", comp: "w1Rooming.weight" },
  dosingWeight: { screen: "w1Orders", comp: "w1Orders.dosingWeight" },
  drug: { screen: "w1Orders", comp: "w1Orders.drug" },
  dose: { screen: "w1Orders", comp: "w1Orders.dose" },
  doseUnit: { screen: "w1Orders", comp: "w1Orders.doseUnit" },
  route: { screen: "w1Orders", comp: "w1Orders.route" },
  freq: { screen: "w1Orders", comp: "w1Orders.freq" },
  prn: { screen: "w1Orders", comp: "w1Orders.prn" },
  duration: { screen: "w1Orders", comp: "w1Orders.duration" },
  quantity: { screen: "w1Orders", comp: "w1Orders.quantity" },
  refills: { screen: "w1Orders", comp: "w1Orders.refills" },
  substitution: { screen: "w1Orders", comp: "w1Orders.substitution" },
  pharmacy: { screen: "w1Orders", comp: "w1Orders.pharmacy" },
  indication: { screen: "w1Orders", comp: "w1Orders.indication" },
  orderDiagnosis: { screen: "w1Orders", comp: "w1Orders.orderDiagnosis" },
  patientIdReentry: { screen: "w1Sign", comp: "w1Sign.patientIdReentry" },
};

const FAVORITE_PRESETS: Record<
  "amoxicillin" | "lisinopril" | "metformin",
  Array<{ element: string; value: z.infer<typeof leanValueSchema> }>
> = {
  amoxicillin: [
    { element: "drug", value: { code: { c: "amoxicillin" } } },
    { element: "dose", value: { qty: { tenths: 5000, unit: "mg" } } },
    { element: "doseUnit", value: { code: { c: "mg" } } },
    { element: "route", value: { code: { c: "PO" } } },
    { element: "freq", value: { code: { c: "TID" } } },
    { element: "duration", value: { code: { c: "10d" } } },
    { element: "quantity", value: { qty: { tenths: 300, unit: "none" } } },
    { element: "refills", value: { qty: { tenths: 0, unit: "none" } } },
    { element: "prn", value: { code: { c: "no" } } },
    { element: "substitution", value: { code: { c: "yes" } } },
    { element: "pharmacy", value: { code: { c: "clinic-pharmacy" } } },
    { element: "indication", value: { text: { s: "Acute bacterial sinusitis" } } },
    { element: "orderDiagnosis", value: { code: { c: "J01.90" } } },
  ],
  lisinopril: [
    { element: "drug", value: { code: { c: "lisinopril" } } },
    { element: "dose", value: { qty: { tenths: 100, unit: "mg" } } },
    { element: "doseUnit", value: { code: { c: "mg" } } },
    { element: "route", value: { code: { c: "PO" } } },
    { element: "freq", value: { code: { c: "daily" } } },
    { element: "duration", value: { code: { c: "90d" } } },
    { element: "quantity", value: { qty: { tenths: 900, unit: "none" } } },
    { element: "refills", value: { qty: { tenths: 30, unit: "none" } } },
    { element: "prn", value: { code: { c: "no" } } },
    { element: "substitution", value: { code: { c: "yes" } } },
    { element: "pharmacy", value: { code: { c: "clinic-pharmacy" } } },
    { element: "indication", value: { text: { s: "Essential hypertension" } } },
    { element: "orderDiagnosis", value: { code: { c: "I10" } } },
  ],
  metformin: [
    { element: "drug", value: { code: { c: "metformin" } } },
    { element: "dose", value: { qty: { tenths: 5000, unit: "mg" } } },
    { element: "doseUnit", value: { code: { c: "mg" } } },
    { element: "route", value: { code: { c: "PO" } } },
    { element: "freq", value: { code: { c: "BID" } } },
    { element: "duration", value: { code: { c: "90d" } } },
    { element: "quantity", value: { qty: { tenths: 1800, unit: "none" } } },
    { element: "refills", value: { qty: { tenths: 30, unit: "none" } } },
    { element: "prn", value: { code: { c: "no" } } },
    { element: "substitution", value: { code: { c: "yes" } } },
    { element: "pharmacy", value: { code: { c: "clinic-pharmacy" } } },
    { element: "indication", value: { text: { s: "Type 2 diabetes mellitus" } } },
    { element: "orderDiagnosis", value: { code: { c: "E11.9" } } },
  ],
};

class NativeLeanKernel {
  private child: ChildProcessWithoutNullStreams | null = null;
  private pending: { id: number; resolve: (v: unknown) => void; reject: (e: Error) => void } | null = null;
  private buffer = "";
  private seq = 0;
  private tail: Promise<unknown> = Promise.resolve();
  private readonly binary: string;

  constructor(binary: string) {
    this.binary = binary;
  }

  call(op: string, input: Record<string, unknown>): Promise<unknown> {
    const run = this.tail.then(() => this.exec(op, input));
    this.tail = run.catch(() => {});
    return run;
  }

  private start() {
    const child = spawn(this.binary, ["serve"], {
      env: { ...process.env, LEAN_NUM_THREADS: "2" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    this.buffer = "";
    child.stderr.resume();
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (this.child !== child) return;
      this.buffer += chunk;
      let idx: number;
      while ((idx = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, idx);
        this.buffer = this.buffer.slice(idx + 1);
        const p = this.pending;
        this.pending = null;
        if (!p) continue;
        try {
          const parsed = z
            .object({ id: z.number(), result: z.unknown().optional(), error: z.string().optional() })
            .parse(JSON.parse(line));
          if (parsed.id !== p.id) {
            p.reject(new Error("Lean protocol out of sequence"));
          } else if (parsed.error) {
            p.reject(new Error(`Lean: ${parsed.error}`));
          } else {
            p.resolve(parsed.result);
          }
        } catch (err) {
          p.reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });
    child.on("exit", () => {
      if (this.child === child) {
        this.child = null;
        if (this.pending) {
          const p = this.pending;
          this.pending = null;
          p.reject(new Error("Lean process exited"));
        }
      }
    });
  }

  private exec(op: string, input: Record<string, unknown>): Promise<unknown> {
    if (!this.child) this.start();
    const child = this.child;
    if (!child) return Promise.reject(new Error("Lean failed to start"));
    const id = ++this.seq;
    return new Promise((resolveFn, rejectFn) => {
      const timer = setTimeout(() => {
        if (this.pending?.id === id) {
          this.pending = null;
          this.child?.kill("SIGKILL");
          this.child = null;
          rejectFn(new Error("Lean request timed out"));
        }
      }, 10_000);
      this.pending = {
        id,
        resolve: (v) => {
          clearTimeout(timer);
          resolveFn(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          rejectFn(e);
        },
      };
      child.stdin.write(`${JSON.stringify({ id, op, input })}\n`);
    });
  }

  close() {
    this.child?.kill("SIGKILL");
    this.child = null;
  }
}

interface TraceEvent {
  index: number;
  timestampMs: number;
  actionType: string;
  detail: string;
  result: string;
}

interface Session {
  id: string;
  patientId: string;
  facts: Record<string, unknown>;
  display: Record<string, unknown>;
  state: Record<string, unknown>;
  lastResult: z.infer<typeof stepResultSchema>;
  trace: TraceEvent[];
}

function readString(obj: Record<string, unknown>, key: string, fallback = ""): string {
  const v = obj[key];
  return typeof v === "string" ? v : fallback;
}

function readNumber(obj: Record<string, unknown>, key: string): number | null {
  const v = obj[key];
  return typeof v === "number" ? v : null;
}

function extractListStrings(value: unknown, keys: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === "string") return item;
    if (item && typeof item === "object") {
      const rec = jsonRecordSchema.safeParse(item);
      if (rec.success) {
        for (const k of keys) {
          const v = rec.data[k];
          if (typeof v === "string" && v.trim().length > 0) return v;
        }
      }
    }
    return JSON.stringify(item);
  });
}

function buildEffectiveSpec(
  baseSpec: Record<string, unknown>,
  policy: RulePolicy,
): Record<string, unknown> {
  const baseEntries = Array.isArray(baseSpec["entries"]) ? baseSpec["entries"] : [];
  const baseElements = Array.isArray(baseSpec["elements"]) ? baseSpec["elements"] : [];
  const baseReviews = Array.isArray(baseSpec["reviews"]) ? baseSpec["reviews"] : [];
  const baseAlerts = Array.isArray(baseSpec["alerts"]) ? baseSpec["alerts"] : [];

  const disabledEntries = new Set<string>();
  if (!policy.requirePatientIdReentry) disabledEntries.add("patientIdReentry");
  if (!policy.requireDosingWeightKg) disabledEntries.add("dosingWeight");
  if (!policy.requireIndication) disabledEntries.add("indication");
  if (!policy.requireOrderDiagnosis) disabledEntries.add("orderDiagnosis");

  const entries = baseEntries.filter((item) => {
    const parsed = z.object({ commit: z.string(), element: z.string() }).safeParse(item);
    if (!parsed.success) return true;
    if (parsed.data.commit === "signOrders" && disabledEntries.has(parsed.data.element)) {
      return false;
    }
    return true;
  });

  const elements = [...baseElements];
  if (policy.requireAntibioticStewardship) {
    const hasEl = elements.some((el) => {
      const p = z.object({ id: z.string() }).safeParse(el);
      return p.success && p.data.id === "stewardshipJustification";
    });
    if (!hasEl) {
      elements.push({
        id: "stewardshipJustification",
        label: "Antibiotic stewardship justification",
        kind: "text",
        humanOnly: true,
        prefill: "never",
        friction: "compliance",
        fhirTarget: "MedicationRequest.note.text",
        enteredBy: ["physician", "np", "surgeon"],
      });
    }
    entries.push({
      commit: "signOrders",
      element: "stewardshipJustification",
      perOrderLine: false,
      when: "always",
    });
  }

  const disabledReviews = new Set<string>();
  if (!policy.requireAllergyReview) disabledReviews.add("allergyList");
  if (!policy.requireCurrentMedsReview) disabledReviews.add("currentMeds");

  const reviews = baseReviews.filter((item) => {
    const parsed = z.object({ commit: z.string(), info: z.string() }).safeParse(item);
    if (!parsed.success) return true;
    if (parsed.data.commit === "signOrders" && disabledReviews.has(parsed.data.info)) {
      return false;
    }
    return true;
  });

  const alerts = baseAlerts.map((item) => {
    const parsed = jsonRecordSchema.safeParse(item);
    if (!parsed.success || parsed.data["id"] !== "drugAllergyOrder") return item;
    return { ...parsed.data, tier: policy.drugAllergyAlertTier };
  });

  return {
    ...baseSpec,
    elements,
    entries,
    reviews,
    alerts,
  };
}

function buildSnapshot(
  session: Session,
  alertLabels: Map<string, string>,
  policy: RulePolicy,
): Record<string, unknown> {
  const bannerParsed = jsonRecordSchema.safeParse(session.display["banner"]);
  const banner = bannerParsed.success ? bannerParsed.data : {};
  const idParsed = z
    .object({ initials: z.string(), sex: z.string(), ageYears: z.number() })
    .safeParse(session.facts["identity"]);
  const identityCode = idParsed.success
    ? `${idParsed.data.initials}/${idParsed.data.sex}/${idParsed.data.ageYears}`
    : "";
  const allergies = extractListStrings(session.display["allergies"], ["substance", "name", "display", "label"]);
  const meds = extractListStrings(session.display["meds"], ["name", "drug", "display", "label"]);

  const capturedRaw = Array.isArray(session.state["captured"]) ? session.state["captured"] : [];
  const captured: Record<string, unknown> = {};
  for (const item of capturedRaw) {
    const parsed = capturedEntrySchema.safeParse(item);
    if (parsed.success) {
      captured[parsed.data.element] = parsed.data.value;
    }
  }

  const receiptsRaw = Array.isArray(session.state["receipts"]) ? session.state["receipts"] : [];
  const reviewedInfos = new Set<string>();
  for (const item of receiptsRaw) {
    const parsed = receiptSchema.safeParse(item);
    if (parsed.success) reviewedInfos.add(parsed.data.info);
  }

  const commitsRaw = Array.isArray(session.state["commits"]) ? session.state["commits"] : [];
  const commits = commitsRaw.filter((c): c is string => typeof c === "string");

  let interruptiveAlert: { id: string; label: string; detail: string } | null = null;
  const popupRaw = session.state["popup"];
  const parsedPopup = popupTupleSchema.safeParse(popupRaw);
  if (parsedPopup.success) {
    const [alertId, alertKey] = parsedPopup.data;
    interruptiveAlert = {
      id: alertId,
      label: alertLabels.get(alertId) ?? alertId,
      detail: `Triggered by native Lean clinical guard (${alertKey}). Human acknowledgment required before signing.`,
    };
  }

  const activeRequiredEntries: string[] = W1_REQUIRED_ENTRIES.filter((el) => {
    if (el === "patientIdReentry" && !policy.requirePatientIdReentry) return false;
    if (el === "dosingWeight" && !policy.requireDosingWeightKg) return false;
    if (el === "indication" && !policy.requireIndication) return false;
    if (el === "orderDiagnosis" && !policy.requireOrderDiagnosis) return false;
    return true;
  });
  if (policy.requireAntibioticStewardship) {
    activeRequiredEntries.push("stewardshipJustification");
  }
  const missingEntries = activeRequiredEntries.filter((el) => !(el in captured));
  const activeRequiredReviews = (["allergyList", "currentMeds"] as const).filter((info) =>
    info === "allergyList" ? policy.requireAllergyReview : policy.requireCurrentMedsReview,
  );
  const missingReviews = activeRequiredReviews.filter((info) => !reviewedInfos.has(info));

  const vitals = (Array.isArray(session.display["vitals"]) ? session.display["vitals"] : [])
    .slice(0, 16)
    .map((item) => {
      const r = jsonRecordSchema.safeParse(item);
      return r.success
        ? {
            name: readString(r.data, "name"),
            value: readString(r.data, "value"),
            unit: readString(r.data, "unit"),
            date: readString(r.data, "date").slice(0, 10),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const labs = (Array.isArray(session.display["labs"]) ? session.display["labs"] : [])
    .slice(0, 24)
    .map((item) => {
      const r = jsonRecordSchema.safeParse(item);
      return r.success
        ? {
            name: readString(r.data, "name"),
            value: readString(r.data, "value"),
            unit: readString(r.data, "unit"),
            refRange: readString(r.data, "refRange"),
            abnormal: Boolean(r.data["abnormal"]),
            date: readString(r.data, "date").slice(0, 10),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const problems = (Array.isArray(session.display["problems"]) ? session.display["problems"] : [])
    .slice(0, 20)
    .map((item) => {
      const r = jsonRecordSchema.safeParse(item);
      return r.success
        ? {
            name: readString(r.data, "name"),
            code: readString(r.data, "code"),
            status: readString(r.data, "status"),
            onset: readString(r.data, "onset").slice(0, 10),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const notes = (Array.isArray(session.display["notes"]) ? session.display["notes"] : [])
    .slice(0, 8)
    .map((item) => {
      const r = jsonRecordSchema.safeParse(item);
      return r.success
        ? {
            id: readString(r.data, "id"),
            noteType: readString(r.data, "noteType", "Clinical Note"),
            author: readString(r.data, "author"),
            date: readString(r.data, "date").slice(0, 10),
            status: readString(r.data, "status"),
            text: readString(r.data, "text").trim().slice(0, 2000),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const encounters = (Array.isArray(session.display["encounters"]) ? session.display["encounters"] : [])
    .slice(0, 12)
    .map((item) => {
      const r = jsonRecordSchema.safeParse(item);
      return r.success
        ? {
            encType: readString(r.data, "encType"),
            encClass: readString(r.data, "encClass"),
            start: readString(r.data, "start").slice(0, 10),
            provider: readString(r.data, "provider"),
            location: readString(r.data, "location"),
          }
        : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    sessionId: session.id,
    patientId: session.patientId,
    mustShow: {
      banner: {
        name: readString(banner, "name", "Unknown patient"),
        dob: readString(banner, "dob", ""),
        mrn: readString(banner, "mrn", ""),
        sex: readString(banner, "sex", ""),
        ageYears: readNumber(banner, "ageYears"),
        weight: readString(banner, "weight", ""),
        location: readString(banner, "location", ""),
        encounterClass: readString(banner, "encounterClass", ""),
        identityCode,
        allergies,
      },
      interruptiveAlert,
      requiredReviews: [
        {
          info: "allergyList",
          title: "Allergies",
          items: allergies.length > 0 ? allergies : ["No known allergies recorded"],
          reviewed: reviewedInfos.has("allergyList"),
        },
        {
          info: "currentMeds",
          title: "Current Medications",
          items: meds.length > 0 ? meds : ["No active medications recorded"],
          reviewed: reviewedInfos.has("currentMeds"),
        },
      ],
      commitGuards: {
        signOrders: {
          label: "Sign orders",
          signed: commits.includes("signOrders"),
          missingEntries,
          missingReviews,
        },
      },
    },
    chart: {
      vitals,
      labs,
      problems,
      notes,
      encounters,
    },
    trace: session.trace,
    captured,
    commits,
    lastResult: session.lastResult,
  };
}

export interface KernelRuntime {
  handle: (method: string, url: string, body?: unknown) => Promise<{ status: number; payload: unknown }>;
  close: () => void;
}

export function createKernelRuntime(): KernelRuntime {
  const binary = resolve(root, "lean/.lake/build/bin/ehr");
  const programPath = resolve(root, "programs/canonical/v1.json");
  const indexPath = resolve(root, "fixtures/synthea/index.json");

  let kernel: NativeLeanKernel | null = null;
  let specCache: Record<string, unknown> | null = null;
  let programCache: Record<string, unknown> | null = null;
  let userCache: { id: string; role: string } | null = null;
  let alertLabels = new Map<string, string>();
  let reviewButtons = new Map<string, { screen: string; comp: string }>();
  let activePolicy: RulePolicy = { ...DEFAULT_RULE_POLICY };
  const sessions = new Map<string, Session>();

  function ensureLoaded() {
    if (!existsSync(binary)) throw new Error(`Native Lean binary not found at ${binary}`);
    if (!kernel) kernel = new NativeLeanKernel(binary);
    if (!specCache) {
      const raw = execFileSync(binary, ["spec-export", "v1"], { maxBuffer: 20_000_000 }).toString("utf8");
      specCache = jsonRecordSchema.parse(JSON.parse(raw));
      const alertsRaw = specCache["alerts"];
      if (Array.isArray(alertsRaw)) {
        alertLabels = new Map();
        for (const a of alertsRaw) {
          const parsed = z.object({ id: z.string(), label: z.string() }).safeParse(a);
          if (parsed.success) alertLabels.set(parsed.data.id, parsed.data.label);
        }
      }
    }
    if (!programCache) {
      const rawProg = jsonRecordSchema.parse(JSON.parse(readFileSync(programPath, "utf8")));
      programCache = { ...rawProg, patientSelection: false };
      userCache = {
        id: readString(rawProg, "owner", "u-p1"),
        role: readString(rawProg, "role", "physician"),
      };
      reviewButtons = new Map();
      const screensRaw = rawProg["screens"];
      if (Array.isArray(screensRaw)) {
        for (const scr of screensRaw) {
          const parsedScr = z
            .object({
              id: z.string(),
              workflow: z.string(),
              components: z.array(z.object({ id: z.string(), kind: z.unknown() })),
            })
            .safeParse(scr);
          if (!parsedScr.success || parsedScr.data.workflow !== "W1") continue;
          for (const comp of parsedScr.data.components) {
            const btn = z
              .object({ button: z.object({ action: z.object({ markReviewed: z.object({ info: z.string() }) }) }) })
              .safeParse(comp.kind);
            if (btn.success && !reviewButtons.has(btn.data.button.action.markReviewed.info)) {
              reviewButtons.set(btn.data.button.action.markReviewed.info, {
                screen: parsedScr.data.id,
                comp: comp.id,
              });
            }
          }
        }
      }
    }
    if (!specCache || !programCache || !userCache || !kernel) {
      throw new Error("Kernel failed to initialize");
    }
    const effectiveSpec = buildEffectiveSpec(specCache, activePolicy);
    return { kernel, baseSpec: specCache, spec: effectiveSpec, program: programCache, user: userCache };
  }

  function summarizeSpec(spec: Record<string, unknown>) {
    const entries = Array.isArray(spec["entries"]) ? spec["entries"] : [];
    const reviews = Array.isArray(spec["reviews"]) ? spec["reviews"] : [];
    const alerts = Array.isArray(spec["alerts"]) ? spec["alerts"] : [];
    const signOrdersEntries = entries.filter((e) => {
      const p = z.object({ commit: z.string() }).safeParse(e);
      return p.success && p.data.commit === "signOrders";
    });
    const signOrdersReviews = reviews.filter((r) => {
      const p = z.object({ commit: z.string() }).safeParse(r);
      return p.success && p.data.commit === "signOrders";
    });
    return {
      totalEntries: entries.length,
      signOrdersEntries: signOrdersEntries.length,
      signOrdersReviews: signOrdersReviews.length,
      totalAlerts: alerts.length,
    };
  }

  async function handle(
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ status: number; payload: unknown }> {
    try {
      if (url === "/__kernel/rules" && method === "GET") {
        const { spec } = ensureLoaded();
        return {
          status: 200,
          payload: { policy: activePolicy, summary: summarizeSpec(spec) },
        };
      }

      if (url === "/__kernel/rules" && method === "POST") {
        const parsed = rulePolicySchema.parse(body);
        activePolicy = parsed;
        const { spec } = ensureLoaded();
        return {
          status: 200,
          payload: { policy: activePolicy, summary: summarizeSpec(spec) },
        };
      }

      if (url === "/__kernel/rollout" && method === "POST") {
        const policy = body && typeof body === "object" && "policy" in body
          ? rulePolicySchema.parse(jsonRecordSchema.parse(body)["policy"])
          : activePolicy;
        const { kernel: k, baseSpec, program, user } = ensureLoaded();
        const candidateSpec = buildEffectiveSpec(baseSpec, policy);
        const idx = patientIndexSchema.parse(JSON.parse(readFileSync(indexPath, "utf8")));
        const samplePatient = idx.patients.find((p) => p.penicillinAllergy) ?? idx.patients[0];
        if (!samplePatient) return { status: 500, payload: { error: "No synthetic patient fixtures available" } };
        const bundle = jsonRecordSchema.parse(
          JSON.parse(readFileSync(resolve(root, "fixtures/synthea", samplePatient.file), "utf8")),
        );
        const factsRes = factsOutputSchema.parse(
          await k.call("facts", {
            bundle,
            context: {
              today: idx.referenceDate,
              now: 540,
              receipts: [],
              record: [["viewerPersona", "P1"]],
            },
          }),
        );
        const idParsed = z
          .object({ initials: z.string(), sex: z.string(), ageYears: z.number() })
          .safeParse(factsRes.facts["identity"]);
        const identityCode = idParsed.success
          ? `${idParsed.data.initials}/${idParsed.data.sex}/${idParsed.data.ageYears}`
          : "";

        const clinicians = [
          { id: "P1", role: "Primary Care Physician", workspace: "app/src/option1/clinicians/P1/Workspace.tsx", favorite: "lisinopril" as const },
          { id: "P2", role: "Emergency Physician", workspace: "app/src/option1/clinicians/P2/Workspace.tsx", favorite: "amoxicillin" as const },
          { id: "P3", role: "Pediatric / Outpatient NP", workspace: "app/src/option1/clinicians/P3/Workspace.tsx", favorite: "metformin" as const },
        ];

        const results = [];
        for (const clinician of clinicians) {
          let state = jsonRecordSchema.parse(
            await k.call("init", { spec: candidateSpec, program, facts: factsRes.facts, user }),
          );
          const stepOn = async (screen: string, event: Record<string, unknown>) => {
            const out = stepOutputSchema.parse(
              await k.call("step", {
                spec: candidateSpec,
                program,
                facts: factsRes.facts,
                user,
                state: { ...state, screen },
                event,
              }),
            );
            state = out.state;
            return out.result;
          };

          // Replay the clinician's current workflow sequence under the candidate Spec
          for (const item of FAVORITE_PRESETS[clinician.favorite]) {
            const target = W1_ELEMENT_MAP[item.element];
            if (target) await stepOn(target.screen, { enter: { comp: target.comp, value: item.value } });
          }
          await stepOn("w1Rooming", { enter: { comp: "w1Rooming.weight", value: { qty: { tenths: 720, unit: "kg" } } } });
          await stepOn("w1Orders", { enter: { comp: "w1Orders.dosingWeight", value: { qty: { tenths: 720, unit: "kg" } } } });
          await stepOn("w1Sign", { enter: { comp: "w1Sign.patientIdReentry", value: { text: { s: identityCode } } } });

          const receipts = Array.isArray(state["receipts"]) ? state["receipts"] : [];
          state = {
            ...state,
            receipts: [
              ...receipts,
              { info: "allergyList", dataVersion: 0, time: 540, user: user.id, role: user.role },
              { info: "currentMeds", dataVersion: 0, time: 540, user: user.id, role: user.role },
            ],
          };

          let signRes = await stepOn("w1Sign", { click: { comp: "w1Sign.commit.signOrders" } });
          let triggeredAlert: string | null = null;
          for (let tries = 0; tries < 4; tries++) {
            const popupParsed = popupTupleSchema.safeParse(state["popup"]);
            if (!popupParsed.success) break;
            const [alertId] = popupParsed.data;
            triggeredAlert = triggeredAlert ? `${triggeredAlert}, ${alertId}` : alertId;
            await stepOn("w1Sign", { ack: { alert: alertId } });
            signRes = await stepOn("w1Sign", { click: { comp: "w1Sign.commit.signOrders" } });
          }

          const commits = Array.isArray(state["commits"]) ? state["commits"] : [];
          const signed = commits.includes("signOrders");
          const blockingReason =
            !signed && typeof signRes === "object" && "blocked" in signRes
              ? signRes.blocked.reason
              : null;

          results.push({
            clinician: clinician.id,
            role: clinician.role,
            workspace: clinician.workspace,
            status: signed ? "compatible" : "migration_required",
            blockingReason,
            triggeredAlert,
            recommendedAction: signed
              ? "No UI migration needed — existing workflow passes native Lean guard."
              : `Run night agent on ${clinician.workspace} to satisfy "${blockingReason ?? "new rule"}" and verify with gate:option1.`,
          });
        }

        return {
          status: 200,
          payload: {
            policy,
            summary: summarizeSpec(candidateSpec),
            samplePatient: samplePatient.name ?? samplePatient.id,
            results,
          },
        };
      }

      if (url === "/__kernel/patients" && method === "GET") {
        const idx = patientIndexSchema.parse(JSON.parse(readFileSync(indexPath, "utf8")));
        const sorted = [...idx.patients].sort((a, b) => {
          const pa = a.penicillinAllergy ? 2 : (a.allergies ?? 0) > 0 ? 1 : 0;
          const pb = b.penicillinAllergy ? 2 : (b.allergies ?? 0) > 0 ? 1 : 0;
          return pb - pa;
        });
        return {
          status: 200,
          payload: {
            patients: sorted.slice(0, 12).map((p) => ({
              id: p.id,
              name: p.name ?? p.id,
              sex: p.sex ?? "",
              ageYears: p.ageYears ?? null,
              allergies: p.allergies ?? 0,
              penicillinAllergy: Boolean(p.penicillinAllergy),
            })),
          },
        };
      }

      if (url === "/__kernel/session/init" && method === "POST") {
        const { patientId } = initBodySchema.parse(body);
        const { kernel: k, spec, program, user } = ensureLoaded();
        const idx = patientIndexSchema.parse(JSON.parse(readFileSync(indexPath, "utf8")));
        const entry = idx.patients.find((p) => p.id === patientId);
        if (!entry) return { status: 404, payload: { error: `Unknown patient: ${patientId}` } };
        const bundle = jsonRecordSchema.parse(
          JSON.parse(readFileSync(resolve(root, "fixtures/synthea", entry.file), "utf8")),
        );
        const factsRes = factsOutputSchema.parse(
          await k.call("facts", {
            bundle,
            context: {
              today: idx.referenceDate,
              now: 540,
              receipts: [],
              record: [["viewerPersona", "P1"]],
            },
          }),
        );
        const stateRes = jsonRecordSchema.parse(
          await k.call("init", { spec, program, facts: factsRes.facts, user }),
        );
        const session: Session = {
          id: randomUUID(),
          patientId,
          facts: factsRes.facts,
          display: factsRes.display,
          state: { ...stateRes, screen: "w1Orders" },
          lastResult: "ok",
          trace: [],
        };
        sessions.set(session.id, session);
        return { status: 200, payload: buildSnapshot(session, alertLabels, activePolicy) };
      }

      if (url === "/__kernel/session/event" && method === "POST") {
        const { sessionId, action } = eventBodySchema.parse(body);
        const session = sessions.get(sessionId);
        if (!session) return { status: 404, payload: { error: "Session not found" } };
        const { kernel: k, spec, program, user } = ensureLoaded();

        const runStep = async (screen: string, event: Record<string, unknown>) => {
          const out = stepOutputSchema.parse(
            await k.call("step", {
              spec,
              program,
              facts: session.facts,
              user,
              state: { ...session.state, screen },
              event,
            }),
          );
          session.state = out.state;
          session.lastResult = out.result;
          return out.result;
        };

        if (action.type === "enter") {
          const target = W1_ELEMENT_MAP[action.element];
          if (!target) return { status: 400, payload: { error: `Unknown W1 element: ${action.element}` } };
          await runStep(target.screen, { enter: { comp: target.comp, value: action.value } });
        } else if (action.type === "markReviewed") {
          const target = reviewButtons.get(action.info);
          if (target) {
            await runStep(target.screen, { click: { comp: target.comp } });
          } else {
            const existing = Array.isArray(session.state["receipts"]) ? session.state["receipts"] : [];
            const has = existing.some((r) => {
              const p = receiptSchema.safeParse(r);
              return p.success && p.data.info === action.info;
            });
            if (!has) {
              session.state = {
                ...session.state,
                receipts: [...existing, { info: action.info, dataVersion: 0, time: 540, user: user.id, role: user.role }],
              };
            }
            session.lastResult = "ok";
          }
        } else if (action.type === "ackAlert") {
          const curScreen = readString(session.state, "screen", "w1Sign");
          await runStep(curScreen, { ack: { alert: action.alert } });
        } else if (action.type === "commit") {
          await runStep("w1Sign", { click: { comp: "w1Sign.commit.signOrders" } });
        } else if (action.type === "applyFavorite") {
          const preset = FAVORITE_PRESETS[action.favorite];
          for (const item of preset) {
            const target = W1_ELEMENT_MAP[item.element];
            if (!target) continue;
            const resStep = await runStep(target.screen, { enter: { comp: target.comp, value: item.value } });
            if (resStep !== "ok") break;
          }
        }

        const resultLabel =
          typeof session.lastResult === "string"
            ? session.lastResult
            : `blocked: ${session.lastResult.blocked.reason}`;
        const detail =
          action.type === "enter"
            ? action.element
            : action.type === "markReviewed"
              ? action.info
              : action.type === "ackAlert"
                ? action.alert
                : action.type === "commit"
                  ? action.commit
                  : action.favorite;
        session.trace.push({
          index: session.trace.length + 1,
          timestampMs: Date.now(),
          actionType: action.type,
          detail,
          result: resultLabel,
        });

        return { status: 200, payload: buildSnapshot(session, alertLabels, activePolicy) };
      }

      return { status: 404, payload: { error: "Unknown kernel endpoint" } };
    } catch (err) {
      return { status: 500, payload: { error: err instanceof Error ? err.message : String(err) } };
    }
  }

  return {
    handle,
    close: () => kernel?.close(),
  };
}

export function kernelPlugin(): Plugin {
  const runtime = createKernelRuntime();

  async function readJsonBody(req: IncomingMessage): Promise<unknown> {
    let body = "";
    for await (const chunk of req) {
      body += String(chunk);
      if (body.length > 65_536) throw new Error("Request body too large");
    }
    return JSON.parse(body || "{}");
  }

  function sendJson(res: ServerResponse, code: number, payload: unknown) {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(payload));
  }

  const middleware = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = req.url ?? "";
    if (!url.startsWith("/__kernel/")) return next();
    const body = req.method === "POST" ? await readJsonBody(req) : undefined;
    const out = await runtime.handle(req.method ?? "GET", url, body);
    return sendJson(res, out.status, out.payload);
  };

  return {
    name: "vgi-option1-native-kernel",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void middleware(req, res, next);
      });
      server.httpServer?.once("close", () => runtime.close());
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void middleware(req, res, next);
      });
      server.httpServer?.once("close", () => runtime.close());
    },
  };
}
