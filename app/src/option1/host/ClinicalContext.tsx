import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { dispatchKernelAction, fetchPatients, initKernelSession } from "./kernelClient";
import type { ClinicalAction, KernelSnapshot, PatientSummary } from "./types";

interface ClinicalContextValue {
  patients: PatientSummary[];
  snapshot: KernelSnapshot | null;
  busy: boolean;
  error: string | null;
  selectPatient: (patientId: string) => Promise<void>;
  dispatch: (action: ClinicalAction) => Promise<void>;
}

const ClinicalContext = createContext<ClinicalContextValue | null>(null);

export function ClinicalProvider({ children }: { children: ReactNode }) {
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [snapshot, setSnapshot] = useState<KernelSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectPatient = useCallback(async (patientId: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await initKernelSession(patientId);
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setBusy(true);
    fetchPatients()
      .then(async (list) => {
        if (!active) return;
        setPatients(list);
        const first = list[0];
        if (first) {
          const initial = await initKernelSession(first.id);
          if (active) setSnapshot(initial);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const dispatch = useCallback(
    async (action: ClinicalAction) => {
      if (!snapshot) return;
      setBusy(true);
      setError(null);
      try {
        const next = await dispatchKernelAction(snapshot.sessionId, action);
        setSnapshot(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [snapshot],
  );

  return (
    <ClinicalContext.Provider value={{ patients, snapshot, busy, error, selectPatient, dispatch }}>
      {children}
    </ClinicalContext.Provider>
  );
}

export function useClinicalKernel(): ClinicalContextValue {
  const ctx = useContext(ClinicalContext);
  if (!ctx) throw new Error("useClinicalKernel must be used inside ClinicalProvider");
  return ctx;
}
