import { ClinicalShell } from "./host/LockedComponents";
import { P1Workspace } from "./clinicians/P1/Workspace";

export function Option1App() {
  return (
    <ClinicalShell>
      <P1Workspace />
    </ClinicalShell>
  );
}
