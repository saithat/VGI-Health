import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  Grid,
  Group,
  NumberInput,
  ScrollArea,
  Select,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useClinicalKernel } from "../../host/ClinicalContext";
import { CommitButton, RequiredReviewSlot } from "../../host/LockedComponents";

/**
 * Agent-owned free React EHR workspace for Persona P1 (Primary Care — W1).
 * The night agent may freely redesign layout, tabs, progressive disclosure,
 * and visual hierarchy inside `app/src/option1/clinicians/P1/` while delegating
 * clinical mutations and locked safety surfaces to the host kernel.
 */
export function P1Workspace() {
  const { snapshot, busy, dispatch } = useClinicalKernel();
  const [weightKg, setWeightKg] = useState<string | number>(72);
  const [patientIdReentry, setPatientIdReentry] = useState("");
  const [customDrug, setCustomDrug] = useState("");
  const [doseVal, setDoseVal] = useState<string | number>(10);
  const [route, setRoute] = useState<string>("PO");
  const [freq, setFreq] = useState<string>("daily");
  const [indication, setIndication] = useState("");
  const [diagnosis, setDiagnosis] = useState("I10");

  const chart = snapshot?.chart;
  const trace = snapshot?.trace ?? [];
  const captured = snapshot?.captured ?? {};
  const abnormalLabs = chart?.labs.filter((l) => l.abnormal) ?? [];

  const submitWeights = async () => {
    const num = typeof weightKg === "number" ? weightKg : Number(weightKg);
    if (!Number.isFinite(num) || num <= 0) return;
    const tenths = Math.round(num * 10);
    await dispatch({ type: "enter", element: "weight", value: { qty: { tenths, unit: "kg" } } });
    await dispatch({ type: "enter", element: "dosingWeight", value: { qty: { tenths, unit: "kg" } } });
  };

  const submitCustomOrder = async () => {
    if (!customDrug.trim()) return;
    const doseNum = typeof doseVal === "number" ? doseVal : Number(doseVal);
    await dispatch({ type: "enter", element: "drug", value: { code: { c: customDrug.trim().toLowerCase() } } });
    if (Number.isFinite(doseNum) && doseNum > 0) {
      await dispatch({ type: "enter", element: "dose", value: { qty: { tenths: Math.round(doseNum * 10), unit: "mg" } } });
      await dispatch({ type: "enter", element: "doseUnit", value: { code: { c: "mg" } } });
    }
    await dispatch({ type: "enter", element: "route", value: { code: { c: route } } });
    await dispatch({ type: "enter", element: "freq", value: { code: { c: freq } } });
    if (indication.trim()) {
      await dispatch({ type: "enter", element: "indication", value: { text: { s: indication.trim() } } });
    }
    if (diagnosis.trim()) {
      await dispatch({ type: "enter", element: "orderDiagnosis", value: { code: { c: diagnosis.trim() } } });
    }
  };

  return (
    <Grid gutter="md">
      {/* Left Patient Storyboard Sidebar */}
      <Grid.Col span={{ base: 12, md: 4 }}>
        <Stack gap="md">
          <RequiredReviewSlot info="allergyList" />
          <RequiredReviewSlot info="currentMeds" />

          <Card withBorder radius="md" p="md">
            <Group justify="space-between" mb="xs">
              <Title order={5}>Active Problems</Title>
              <Badge size="xs" variant="light">
                {chart?.problems.length ?? 0}
              </Badge>
            </Group>
            {!chart || chart.problems.length === 0 ? (
              <Text size="xs" c="dimmed">
                No recorded problems.
              </Text>
            ) : (
              <Stack gap={4}>
                {chart.problems.slice(0, 6).map((p, i) => (
                  <Group key={`${p.code}-${i}`} justify="space-between" wrap="nowrap" gap="xs">
                    <Text size="xs" lineClamp={1}>
                      {p.name}
                    </Text>
                    <Badge size="xs" color={p.status === "active" ? "blue" : "gray"} variant="light">
                      {p.code || p.status}
                    </Badge>
                  </Group>
                ))}
              </Stack>
            )}
          </Card>

          <Card withBorder radius="md" p="md">
            <Group justify="space-between" mb="xs">
              <Title order={5}>Recent Vitals</Title>
              <Badge size="xs" color="teal" variant="light">
                {chart?.vitals.length ?? 0}
              </Badge>
            </Group>
            {!chart || chart.vitals.length === 0 ? (
              <Text size="xs" c="dimmed">
                No recent vitals.
              </Text>
            ) : (
              <Stack gap={4}>
                {chart.vitals.slice(0, 5).map((v, i) => (
                  <Group key={`${v.name}-${i}`} justify="space-between" wrap="nowrap">
                    <Text size="xs" lineClamp={1}>
                      {v.name}
                    </Text>
                    <Text size="xs" fw={600}>
                      {v.value} {v.unit}
                    </Text>
                  </Group>
                ))}
              </Stack>
            )}
          </Card>
        </Stack>
      </Grid.Col>

      {/* Main Chart Tabs & Order Composer */}
      <Grid.Col span={{ base: 12, md: 8 }}>
        <Card withBorder radius="md" p="md">
          <Tabs defaultValue="orders">
            <Tabs.List mb="md">
              <Tabs.Tab value="orders">Orders & Sign</Tabs.Tab>
              <Tabs.Tab value="labs">
                Labs{" "}
                {abnormalLabs.length > 0 ? (
                  <Badge size="xs" color="red" ml={4}>
                    {abnormalLabs.length} abn
                  </Badge>
                ) : null}
              </Tabs.Tab>
              <Tabs.Tab value="notes">Notes ({chart?.notes.length ?? 0})</Tabs.Tab>
              <Tabs.Tab value="history">Vitals & Encounters</Tabs.Tab>
              <Tabs.Tab value="trace">Trace ({trace.length})</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="orders">
              <Stack gap="md">
                <Card withBorder radius="sm" p="md" bg="#fafbfc">
                  <Group justify="space-between" mb="xs">
                    <Title order={5}>Order Favorites</Title>
                    <Badge size="xs" color="indigo" variant="light">
                      {Object.keys(captured).length} fields captured by Lean
                    </Badge>
                  </Group>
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
                </Card>

                <Card withBorder radius="sm" p="md">
                  <Title order={5} mb="sm">
                    Custom Medication Order
                  </Title>
                  <Grid gutter="sm">
                    <Grid.Col span={{ base: 12, sm: 5 }}>
                      <TextInput
                        label="Medication"
                        placeholder="e.g. lisinopril, amoxicillin"
                        value={customDrug}
                        onChange={(e) => setCustomDrug(e.currentTarget.value)}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 6, sm: 2 }}>
                      <NumberInput
                        label="Dose (mg)"
                        value={doseVal}
                        onChange={setDoseVal}
                        min={1}
                        max={5000}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 6, sm: 2 }}>
                      <Select
                        label="Route"
                        value={route}
                        onChange={(v) => {
                          if (v) setRoute(v);
                        }}
                        data={["PO", "IV", "IM", "SubQ"]}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 3 }}>
                      <Select
                        label="Frequency"
                        value={freq}
                        onChange={(v) => {
                          if (v) setFreq(v);
                        }}
                        data={["daily", "BID", "TID", "QID", "PRN"]}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 7 }}>
                      <TextInput
                        label="Clinical Indication"
                        placeholder="e.g. Essential hypertension"
                        value={indication}
                        onChange={(e) => setIndication(e.currentTarget.value)}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 5 }}>
                      <Group align="flex-end" wrap="nowrap">
                        <TextInput
                          label="ICD-10"
                          value={diagnosis}
                          onChange={(e) => setDiagnosis(e.currentTarget.value)}
                          style={{ flex: 1 }}
                        />
                        <Button
                          variant="outline"
                          loading={busy}
                          disabled={!customDrug.trim()}
                          onClick={() => void submitCustomOrder()}
                        >
                          Stage Order
                        </Button>
                      </Group>
                    </Grid.Col>
                  </Grid>
                </Card>

                <Card withBorder radius="sm" p="md">
                  <Title order={5} mb="sm">
                    Human-Verified Safety Steps
                  </Title>
                  <Stack gap="sm">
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

                <Card withBorder radius="sm" p="md">
                  <CommitButton commit="signOrders" />
                </Card>
              </Stack>
            </Tabs.Panel>

            <Tabs.Panel value="labs">
              <ScrollArea h={480}>
                <Table striped withTableBorder>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Lab</Table.Th>
                      <Table.Th>Result</Table.Th>
                      <Table.Th>Ref Range</Table.Th>
                      <Table.Th>Date</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {(chart?.labs ?? []).map((lab, idx) => (
                      <Table.Tr key={`${lab.name}-${idx}`}>
                        <Table.Td>{lab.name}</Table.Td>
                        <Table.Td>
                          <Group gap="xs">
                            <Text size="sm" fw={lab.abnormal ? 700 : 400} c={lab.abnormal ? "red.8" : "dark"}>
                              {lab.value} {lab.unit}
                            </Text>
                            {lab.abnormal ? (
                              <Badge size="xs" color="red">
                                Abnormal
                              </Badge>
                            ) : null}
                          </Group>
                        </Table.Td>
                        <Table.Td>{lab.refRange || "—"}</Table.Td>
                        <Table.Td>{lab.date}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </ScrollArea>
            </Tabs.Panel>

            <Tabs.Panel value="notes">
              <ScrollArea h={480}>
                <Stack gap="sm">
                  {(chart?.notes ?? []).map((note, idx) => (
                    <Card key={`${note.id}-${idx}`} withBorder radius="sm" p="sm">
                      <Group justify="space-between" mb={4}>
                        <Text size="sm" fw={600}>
                          {note.noteType} — {note.date}
                        </Text>
                        <Badge size="xs" variant="light">
                          {note.author || note.status}
                        </Badge>
                      </Group>
                      <Text size="xs" style={{ whiteSpace: "pre-wrap" }}>
                        {note.text}
                      </Text>
                    </Card>
                  ))}
                </Stack>
              </ScrollArea>
            </Tabs.Panel>

            <Tabs.Panel value="history">
              <ScrollArea h={480}>
                <Stack gap="md">
                  <Title order={6}>Recent Encounters</Title>
                  <Table striped withTableBorder>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Date</Table.Th>
                        <Table.Th>Class</Table.Th>
                        <Table.Th>Type</Table.Th>
                        <Table.Th>Provider</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {(chart?.encounters ?? []).map((enc, idx) => (
                        <Table.Tr key={`${enc.start}-${idx}`}>
                          <Table.Td>{enc.start}</Table.Td>
                          <Table.Td>{enc.encClass}</Table.Td>
                          <Table.Td>{enc.encType}</Table.Td>
                          <Table.Td>{enc.provider}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Stack>
              </ScrollArea>
            </Tabs.Panel>

            <Tabs.Panel value="trace">
              <Text size="xs" c="dimmed" mb="sm">
                Live server-recorded clinician interaction trace (used by the Option 1 overnight agent).
              </Text>
              <Table striped withTableBorder>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>#</Table.Th>
                    <Table.Th>Action</Table.Th>
                    <Table.Th>Target</Table.Th>
                    <Table.Th>Lean Kernel Verdict</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {trace.map((ev) => (
                    <Table.Tr key={ev.index}>
                      <Table.Td>{ev.index}</Table.Td>
                      <Table.Td>{ev.actionType}</Table.Td>
                      <Table.Td>{ev.detail}</Table.Td>
                      <Table.Td>
                        <Badge size="xs" color={ev.result === "ok" ? "green" : "orange"}>
                          {ev.result}
                        </Badge>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Tabs.Panel>
          </Tabs>
        </Card>
      </Grid.Col>
    </Grid>
  );
}
