import { useState } from "react";
import { Group, SegmentedControl } from "@mantine/core";
import { ClinicalShell } from "./host/LockedComponents";
import { P1Workspace } from "./clinicians/P1/Workspace";
import { RuleEditor } from "./rules/RuleEditor";

export function Option1App() {
  const [tab, setTab] = useState<"workspace" | "rules">(() =>
    new URLSearchParams(location.search).get("tab") === "rules" ? "rules" : "workspace",
  );

  return (
    <ClinicalShell>
      <Group justify="flex-end" mb="md">
        <SegmentedControl
          value={tab}
          onChange={(val) => {
            if (val === "workspace" || val === "rules") setTab(val);
          }}
          data={[
            { value: "workspace", label: "Clinical Workspace (P1)" },
            { value: "rules", label: "Rule Editor & Rollouts" },
          ]}
        />
      </Group>
      {tab === "rules" ? <RuleEditor /> : <P1Workspace />}
    </ClinicalShell>
  );
}
