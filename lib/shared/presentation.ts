import type { ObservationState, ResponseStatus } from "./contracts";

export function isTerminalStatus(status: ResponseStatus): boolean {
  return status === "completed" || status === "incomplete" || status === "failed" || status === "cancelled";
}

export function isActiveStatus(status: ResponseStatus): boolean {
  return (
    status === "starting" ||
    status === "queued" ||
    status === "in_progress" ||
    status === "waiting_for_input" ||
    status === "cancelling"
  );
}

export function formatStatusLabel(status: ResponseStatus, observationState: ObservationState): string {
  if (observationState === "pending_submission") {
    return "Answer saved; resume needed";
  }
  if (observationState === "expired") {
    return "Result no longer available";
  }
  if (observationState === "interrupted" && !isTerminalStatus(status)) {
    return "Connection interrupted";
  }
  switch (status) {
    case "starting":
      return "Starting your request…";
    case "queued":
      return "Waiting to start";
    case "in_progress":
      return "Creating your media";
    case "waiting_for_input":
      return "One detail before I continue";
    case "cancelling":
      return "Stopping…";
    case "completed":
      return "Complete";
    case "incomplete":
      return "Incomplete";
    case "failed":
      return "Could not complete";
    case "cancelled":
      return "Stopped";
    default:
      return "Working";
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatElapsed(startedAtIso: string, endedAtIso?: string | null, nowMs?: number): string {
  const start = Date.parse(startedAtIso);
  if (Number.isNaN(start)) return "";
  const end = endedAtIso ? Date.parse(endedAtIso) : (nowMs ?? Date.now());
  const seconds = Math.max(0, Math.floor((end - start) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

export function groupConversationsByDate<T extends { updatedAt: string }>(
  items: T[],
  nowMs: number = Date.now(),
): Array<{ label: string; items: T[] }> {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const yesterdayMs = todayMs - 86_400_000;
  const weekAgoMs = todayMs - 6 * 86_400_000;

  const groups: Record<string, T[]> = {
    Today: [],
    Yesterday: [],
    "Previous 7 days": [],
    Earlier: [],
  };

  for (const item of items) {
    const ts = Date.parse(item.updatedAt);
    if (Number.isNaN(ts) || ts < weekAgoMs) {
      groups["Earlier"]!.push(item);
    } else if (ts >= todayMs) {
      groups["Today"]!.push(item);
    } else if (ts >= yesterdayMs) {
      groups["Yesterday"]!.push(item);
    } else {
      groups["Previous 7 days"]!.push(item);
    }
  }

  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, items: list }));
}

export const STARTER_PROMPTS = [
  {
    id: "ceramic-product",
    label: "Product photograph",
    prompt: "Create a product photograph of a handmade blue ceramic mug on a sand-colored studio backdrop.",
    kind: "image" as const,
  },
  {
    id: "botanical-poster",
    label: "Editorial poster",
    prompt: "Create an editorial poster for a fictional botanical exhibition, with bold composition and no text.",
    kind: "image" as const,
  },
  {
    id: "studio-sunlight",
    label: "Short video shot",
    prompt: "Create a short cinematic shot of sunlight moving across a quiet studio window.",
    kind: "video" as const,
  },
];
