import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Grid, Group, Select, Stack, Switch, Table, Text, Title } from "@mantine/core";
import { fetchRules, generateRollout, saveRules } from "../host/kernelClient";
import type { RolloutResponse, RulePolicy, RulesResponse } from "../host/types";

export function RuleEditor() {
  const [policy, setPolicy] = useState<RulePolicy | null>(null);
  const [summary, setSummary] = useState<RulesResponse["summary"] | null>(null);
  const [rollout, setRollout] = useState<RolloutResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchRules()
      .then((res) => {
        if (!active) return;
        setPolicy(res.policy);
        setSummary(res.summary);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    if (!policy) return;
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const updated = await saveRules(policy);
      setPolicy(updated.policy);
      setSummary(updated.summary);
      setStatusMessage("Updated live Lean Spec — all subsequent clinical steps enforce these rules (zero new Lean proofs needed).");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRollout = async () => {
    if (!policy) return;
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const report = await generateRollout(policy);
      setRollout(report);
      setSummary(report.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!policy) {
    return (
      <Card withBorder radius="md" p="lg">
        <Text size="sm">{error ?? "Loading hospital rule policy from native Lean kernel…"}</Text>
      </Card>
    );
  }

  return (
    <Stack gap="lg">
      {error ? (
        <Alert color="red" title="Rule Editor Error">
          {error}
        </Alert>
      ) : null}
      {statusMessage ? (
        <Alert color="green" title="Live Spec Updated">
          {statusMessage}
        </Alert>
      ) : null}

      <Grid gutter="lg">
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder radius="md" p="lg">
            <Group justify="space-between" mb="sm">
              <Title order={4}>Hospital Clinical Rule Editor (`Spec`)</Title>
              <Badge color="blue" variant="light">
                Universal Lean Proofs (∀ Spec)
              </Badge>
            </Group>
            <Text size="xs" c="dimmed" mb="md">
              Configure clinical guard rules for medication order signing (`signOrders`). Changes compile directly into
              the JSON `Spec` evaluated by the native Lean kernel.
            </Text>

            <Stack gap="sm">
              <Switch
                label="Require human-only Patient ID re-entry before signing"
                checked={policy.requirePatientIdReentry}
                onChange={(e) => setPolicy({ ...policy, requirePatientIdReentry: e.currentTarget.checked })}
              />
              <Switch
                label="Require dosing weight in kg (lb rejected by Lean unit guard)"
                checked={policy.requireDosingWeightKg}
                onChange={(e) => setPolicy({ ...policy, requireDosingWeightKg: e.currentTarget.checked })}
              />
              <Switch
                label="Require Allergy List review or valid receipt"
                checked={policy.requireAllergyReview}
                onChange={(e) => setPolicy({ ...policy, requireAllergyReview: e.currentTarget.checked })}
              />
              <Switch
                label="Require Current Medications review or valid receipt"
                checked={policy.requireCurrentMedsReview}
                onChange={(e) => setPolicy({ ...policy, requireCurrentMedsReview: e.currentTarget.checked })}
              />
              <Switch
                label="Require clinical indication"
                checked={policy.requireIndication}
                onChange={(e) => setPolicy({ ...policy, requireIndication: e.currentTarget.checked })}
              />
              <Switch
                label="Require associated ICD-10 diagnosis"
                checked={policy.requireOrderDiagnosis}
                onChange={(e) => setPolicy({ ...policy, requireOrderDiagnosis: e.currentTarget.checked })}
              />
              <Switch
                label="New hospital policy: Require human-only Antibiotic Stewardship justification"
                description="Demonstrates adding a new clinical rule that triggers automatic UI migration in rollout impact checks."
                checked={policy.requireAntibioticStewardship}
                onChange={(e) => setPolicy({ ...policy, requireAntibioticStewardship: e.currentTarget.checked })}
              />
              <Select
                label="Drug–Allergy Alert Tier"
                value={policy.drugAllergyAlertTier}
                onChange={(val) => {
                  if (val === "interruptive" || val === "passive") {
                    setPolicy({ ...policy, drugAllergyAlertTier: val });
                  }
                }}
                data={[
                  { value: "interruptive", label: "Interruptive (blocking modal)" },
                  { value: "passive", label: "Passive (inline notice)" },
                ]}
              />
            </Stack>

            <Group mt="lg">
              <Button loading={busy} onClick={() => void handleSave()}>
                Apply Rules to Live Lean Kernel
              </Button>
              <Button variant="light" color="indigo" loading={busy} onClick={() => void handleRollout()}>
                Generate Rollout Impact Report
              </Button>
            </Group>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder radius="md" p="lg">
            <Title order={4} mb="sm">
              Active Lean `Spec` Summary
            </Title>
            {summary ? (
              <Group gap="md" mb="md">
                <Badge size="lg" variant="light">
                  signOrders entries: {summary.signOrdersEntries}
                </Badge>
                <Badge size="lg" variant="light" color="teal">
                  signOrders reviews: {summary.signOrdersReviews}
                </Badge>
                <Badge size="lg" variant="light" color="orange">
                  Total alerts: {summary.totalAlerts}
                </Badge>
              </Group>
            ) : null}

            <Title order={5} mt="md" mb="xs">
              Rollout Impact Report
            </Title>
            {!rollout ? (
              <Text size="sm" c="dimmed">
                Click &ldquo;Generate Rollout Impact Report&rdquo; to replay each clinician&apos;s workflow through the
                native Lean kernel under your configured rules.
              </Text>
            ) : (
              <Stack gap="sm">
                <Text size="xs" c="dimmed">
                  Evaluated natively on synthetic patient: <strong>{rollout.samplePatient}</strong>
                </Text>
                <Table striped withTableBorder>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>Clinician</Table.Th>
                      <Table.Th>Status</Table.Th>
                      <Table.Th>Native Lean Finding / Next Step</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {rollout.results.map((row) => (
                      <Table.Tr key={row.clinician}>
                        <Table.Td>
                          <Text size="sm" fw={600}>
                            {row.clinician}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {row.role}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Badge color={row.status === "compatible" ? "green" : "red"}>
                            {row.status === "compatible" ? "Compatible" : "Migration required"}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          {row.blockingReason ? (
                            <Text size="xs" c="red.8" fw={600}>
                              Lean guard: {row.blockingReason}
                            </Text>
                          ) : null}
                          {row.triggeredAlert ? (
                            <Text size="xs" c="orange.8">
                              Triggered alert: {row.triggeredAlert}
                            </Text>
                          ) : null}
                          <Text size="xs" c="dimmed">
                            {row.recommendedAction}
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Stack>
            )}
          </Card>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
