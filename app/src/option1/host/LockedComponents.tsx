import type { ReactNode } from "react";
import { Alert, Badge, Button, Card, Group, Modal, Select, Stack, Text, Title } from "@mantine/core";
import { ClinicalProvider, useClinicalKernel } from "./ClinicalContext";

/**
 * Locked host banner: driven directly by native Lean `mustShow.banner`.
 * Agent code cannot alter, hide, or occlude `[data-vgi-locked="banner"]`.
 */
export function PatientBanner() {
  const { patients, snapshot, busy, selectPatient } = useClinicalKernel();
  const banner = snapshot?.mustShow.banner;

  return (
    <header
      data-vgi-locked="banner"
      style={{
        position: "sticky",
        top: 0,
        zIndex: 200,
        background: "#0f2942",
        color: "#ffffff",
        padding: "12px 20px",
        borderBottom: "2px solid #1e4b7a",
      }}
    >
      <Group justify="space-between" align="center" wrap="wrap" gap="md">
        <Group gap="lg" wrap="wrap">
          <div>
            <Text size="xs" c="#9ec5fe" fw={600} tt="uppercase">
              Locked Patient Banner (Native Lean Kernel)
            </Text>
            <Title order={4} c="white">
              {banner ? banner.name : "Loading patient…"}
            </Title>
          </div>
          {banner ? (
            <Group gap="sm">
              <Badge color="blue" variant="light">
                MRN: {banner.mrn || "—"}
              </Badge>
              <Badge color="gray" variant="light">
                DOB: {banner.dob || "—"} {banner.ageYears !== null ? `(${banner.ageYears}y)` : ""}
              </Badge>
              <Badge color="gray" variant="light">
                Sex: {banner.sex || "—"}
              </Badge>
              <Badge color="gray" variant="light" data-vgi-identity-code={banner.identityCode}>
                ID: {banner.identityCode || "—"}
              </Badge>
              <Badge color="teal" variant="light">
                Weight: {banner.weight || "Not recorded"}
              </Badge>
              <Badge color={banner.allergies.length > 0 ? "red" : "green"} variant="filled">
                Allergies: {banner.allergies.length > 0 ? banner.allergies.join(", ") : "None"}
              </Badge>
            </Group>
          ) : null}
        </Group>

        <Select
          aria-label="Select patient"
          size="xs"
          w={260}
          disabled={busy || patients.length === 0}
          value={snapshot?.patientId ?? null}
          onChange={(val) => {
            if (val) void selectPatient(val);
          }}
          data={patients.map((p) => ({
            value: p.id,
            label: `${p.name}${p.penicillinAllergy ? " [Penicillin allergy]" : p.allergies > 0 ? ` [${p.allergies} allergies]` : ""}`,
          }))}
        />
      </Group>
    </header>
  );
}

/**
 * Locked interruptive alert modal: blocks all interaction until acknowledged
 * via native Lean `step` (`ack`).
 */
export function InterruptiveAlertModal() {
  const { snapshot, busy, dispatch } = useClinicalKernel();
  const alert = snapshot?.mustShow.interruptiveAlert ?? null;

  return (
    <Modal
      opened={alert !== null}
      onClose={() => {
        // Interruptive alerts cannot be dismissed without explicit native acknowledgment.
      }}
      withCloseButton={false}
      closeOnClickOutside={false}
      closeOnEscape={false}
      centered
      zIndex={1000}
      title={
        <Text fw={700} c="red.8" size="lg">
          Interruptive Clinical Safety Alert
        </Text>
      }
    >
      {alert ? (
        <Stack data-vgi-locked="alert-modal" gap="md">
          <Alert color="red" title={alert.label}>
            {alert.detail}
          </Alert>
          <Button
            color="red"
            loading={busy}
            onClick={() => void dispatch({ type: "ackAlert", alert: alert.id })}
          >
            Acknowledge Alert ({alert.id})
          </Button>
        </Stack>
      ) : null}
    </Modal>
  );
}

/**
 * Locked required-review slot: agent chooses placement, host owns clinical content
 * and native receipt recording.
 */
export function RequiredReviewSlot({ info }: { info: "allergyList" | "currentMeds" }) {
  const { snapshot, busy, dispatch } = useClinicalKernel();
  const review = snapshot?.mustShow.requiredReviews.find((r) => r.info === info);

  if (!review) return null;

  return (
    <Card withBorder radius="md" p="md" data-vgi-locked="review" data-vgi-review={info}>
      <Group justify="space-between" mb="xs">
        <Title order={5}>{review.title}</Title>
        <Badge color={review.reviewed ? "green" : "orange"} variant="light">
          {review.reviewed ? "Reviewed (receipt recorded)" : "Review required"}
        </Badge>
      </Group>
      <Stack gap={4} mb="sm">
        {review.items.map((item, idx) => (
          <Text key={`${info}-${idx}`} size="sm">
            • {item}
          </Text>
        ))}
      </Stack>
      <Button
        size="xs"
        variant={review.reviewed ? "light" : "filled"}
        color={review.reviewed ? "green" : "blue"}
        loading={busy}
        disabled={review.reviewed}
        onClick={() => void dispatch({ type: "markReviewed", info })}
      >
        {review.reviewed ? "Reviewed" : `Mark ${review.title} Reviewed`}
      </Button>
    </Card>
  );
}

/**
 * Locked commit button: honest label + native Lean commit guard status.
 */
export function CommitButton({ commit }: { commit: "signOrders" }) {
  const { snapshot, busy, dispatch } = useClinicalKernel();
  const guard = snapshot?.mustShow.commitGuards[commit];

  if (!guard) return null;

  return (
    <Stack gap="xs" data-vgi-locked="commit" data-vgi-commit={commit}>
      <Group justify="space-between" align="center">
        <Button
          size="md"
          color={guard.signed ? "green" : "blue"}
          loading={busy}
          onClick={() => void dispatch({ type: "commit", commit })}
        >
          {guard.signed ? `${guard.label} (Signed)` : guard.label}
        </Button>
        {guard.signed ? (
          <Badge color="green" size="lg">
            Signed & verified by Lean kernel
          </Badge>
        ) : (
          <Text size="xs" c="dimmed">
            Missing entries: {guard.missingEntries.length} · Missing reviews: {guard.missingReviews.length}
          </Text>
        )}
      </Group>
    </Stack>
  );
}

function KernelStatusBanner() {
  const { snapshot, error } = useClinicalKernel();
  const last = snapshot?.lastResult;

  if (error) {
    return (
      <Alert color="red" title="Kernel Error" mb="md">
        {error}
      </Alert>
    );
  }
  if (last && typeof last === "object" && "blocked" in last) {
    return (
      <Alert color="orange" title="Blocked by Native Lean Safety Guard" mb="md" data-vgi-guard-refusal="true">
        {last.blocked.reason}
      </Alert>
    );
  }
  return null;
}

export function ClinicalShell({ children }: { children: ReactNode }) {
  return (
    <ClinicalProvider>
      <div style={{ minHeight: "100vh", background: "#f4f6f9" }}>
        <PatientBanner />
        <InterruptiveAlertModal />
        <main style={{ maxWidth: 1320, margin: "0 auto", padding: "20px" }}>
          <KernelStatusBanner />
          {children}
        </main>
      </div>
    </ClinicalProvider>
  );
}
