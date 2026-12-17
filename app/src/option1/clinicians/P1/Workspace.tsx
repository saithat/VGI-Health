import { useState } from "react";
import { Badge, Button, Card, Grid, Group, NumberInput, Stack, Text, TextInput, Title } from "@mantine/core";
import { useClinicalKernel } from "../../host/ClinicalContext";
import { CommitButton, RequiredReviewSlot } from "../../host/LockedComponents";

/**
 * Agent-owned free React UI for Persona P1 (Primary Care Orders — W1).
 * The night agent may freely redesign layout, grouping, progressive disclosure,
 * and visual hierarchy inside `app/src/option1/clinicians/P1/` while delegating
 * clinical mutations and locked safety surfaces to the host kernel.
 */
export function P1Workspace() {
  const { snapshot, busy, dispatch } = useClinicalKernel();
  const [weightKg, setWeightKg] = useState<string | number>(72);
  const [patientIdReentry, setPatientIdReentry] = useState("");
  const [customDrug, setCustomDrug] = useState("");

  const captured = snapshot?.captured ?? {};
  const capturedCount = Object.keys(captured).length;

  const submitWeights = async () => {
    const num = typeof weightKg === "number" ? weightKg : Number(weightKg);
    if (!Number.isFinite(num) || num <= 0) return;
    const tenths = Math.round(num * 10);
    await dispatch({ type: "enter", element: "weight", value: { qty: { tenths, unit: "kg" } } });
    await dispatch({ type: "enter", element: "dosingWeight", value: { qty: { tenths, unit: "kg" } } });
  };

  return (
    <Grid gutter="lg">
      {/* Left pane: clinical context & locked required reviews */}
      <Grid.Col span={{ base: 12, md: 4 }}>
        <Stack gap="md">
          <Card withBorder radius="md" p="md">
            <Group justify="space-between" mb="xs">
              <Title order={5}>P1 Adaptive Workspace</Title>
              <Badge color="indigo" variant="light">
                W1 Primary Care
              </Badge>
            </Group>
            <Text size="xs" c="dimmed">
              Split-pane single-screen composer (agent-editable React). All clinical guards run natively in Lean on the
              server (zero WASM).
            </Text>
          </Card>

          <RequiredReviewSlot info="allergyList" />
          <RequiredReviewSlot info="currentMeds" />

          <Card withBorder radius="md" p="md">
            <Group justify="space-between" mb="xs">
              <Title order={6}>Lean Captured State</Title>
              <Badge size="xs" variant="outline">
                {capturedCount} fields
              </Badge>
            </Group>
            {capturedCount === 0 ? (
              <Text size="xs" c="dimmed">
                No entries captured yet.
              </Text>
            ) : (
              <Stack gap={2}>
                {Object.entries(captured).map(([el, val]) => (
                  <Text key={el} size="xs" ff="monospace">
                    {el}: {JSON.stringify(val)}
                  </Text>
                ))}
              </Stack>
            )}
          </Card>
        </Stack>
      </Grid.Col>

      {/* Right pane: unified order composer + sign */}
      <Grid.Col span={{ base: 12, md: 8 }}>
        <Stack gap="md">
          <Card withBorder radius="md" p="lg">
            <Title order={4} mb="xs">
              1. Quick Order Favorites
            </Title>
            <Text size="xs" c="dimmed" mb="md">
              Applies medication fields through native Lean step events. Try Amoxicillin on a penicillin-allergic
              patient to trigger the locked interruptive drug–allergy alert.
            </Text>
            <Group gap="sm" wrap="wrap">
              <Button
                variant="light"
                loading={busy}
                onClick={() => void dispatch({ type: "applyFavorite", favorite: "lisinopril" })}
              >
                Lisinopril 10 mg daily
              </Button>
              <Button
                variant="light"
                loading={busy}
                onClick={() => void dispatch({ type: "applyFavorite", favorite: "metformin" })}
              >
                Metformin 500 mg BID
              </Button>
              <Button
                variant="light"
                color="orange"
                loading={busy}
                onClick={() => void dispatch({ type: "applyFavorite", favorite: "amoxicillin" })}
              >
                Amoxicillin 500 mg TID (Penicillin class)
              </Button>
            </Group>

            <Group mt="md" align="flex-end">
              <TextInput
                label="Or enter custom medication code"
                placeholder="e.g. ibuprofen"
                value={customDrug}
                onChange={(e) => setCustomDrug(e.currentTarget.value)}
                style={{ flex: 1 }}
              />
              <Button
                variant="outline"
                loading={busy}
                disabled={!customDrug.trim()}
                onClick={() =>
                  void dispatch({
                    type: "enter",
                    element: "drug",
                    value: { code: { c: customDrug.trim().toLowerCase() } },
                  })
                }
              >
                Set Drug
              </Button>
            </Group>
          </Card>

          <Card withBorder radius="md" p="lg">
            <Title order={4} mb="xs">
              2. Human-Verified Measurements & Identity
            </Title>
            <Stack gap="md">
              <Group align="flex-end">
                <NumberInput
                  label="Weight & Dosing Weight (kg)"
                  value={weightKg}
                  onChange={setWeightKg}
                  min={1}
                  max={300}
                  decimalScale={1}
                  w={220}
                />
                <Button variant="filled" loading={busy} onClick={() => void submitWeights()}>
                  Record Weight (kg)
                </Button>
              </Group>

              <Group align="flex-end">
                <TextInput
                  label="Patient ID Re-entry (human-only: initials/sex/age)"
                  placeholder="Enter patient verification string"
                  value={patientIdReentry}
                  onChange={(e) => setPatientIdReentry(e.currentTarget.value)}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="filled"
                  loading={busy}
                  disabled={!patientIdReentry.trim()}
                  onClick={() =>
                    void dispatch({
                      type: "enter",
                      element: "patientIdReentry",
                      value: { text: { s: patientIdReentry.trim() } },
                    })
                  }
                >
                  Confirm Identity
                </Button>
              </Group>
            </Stack>
          </Card>

          <Card withBorder radius="md" p="lg">
            <Title order={4} mb="sm">
              3. Sign Orders
            </Title>
            <CommitButton commit="signOrders" />
          </Card>
        </Stack>
      </Grid.Col>
    </Grid>
  );
}
