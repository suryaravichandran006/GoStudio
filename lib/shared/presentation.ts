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
    return "Resume your saved answer";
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

export interface StarterPromptItem {
  id: string;
  frameNo: string;
  category: string;
  label: string;
  prompt: string;
  kind: "image" | "video";
  imageUrl: string;
  alt: string;
  note?: string;
}

export const STARTER_PROMPTS: StarterPromptItem[] = [
  {
    id: "ceramic-product",
    frameNo: "01",
    category: "Product campaign",
    label: "Product photograph",
    prompt: "Create a minimalist studio product photograph of a handmade speckled blue ceramic mug on a warm travertine plinth with morning window shadows against a pale sand backdrop.",
    kind: "image",
    imageUrl: "/inspiration/product-campaign.jpg",
    alt: "Example inspiration: blue ceramic mug on a travertine plinth in morning light",
  },
  {
    id: "botanical-poster",
    frameNo: "02",
    category: "Editorial poster",
    label: "Type & illustration",
    prompt: "Design a vermilion exhibition poster titled “Field Notes” in oversized black italic lettering over an apricot sun, with a cut-paper silhouette of dried eucalyptus.",
    kind: "image",
    imageUrl: "/inspiration/field.svg",
    alt: "Example inspiration: Field Notes poster in black and vermilion",
  },
  {
    id: "lunar-tide",
    frameNo: "03",
    category: "Surreal landscape",
    label: "Dream in blue",
    prompt: "Illustrate a dark stone arch rising from a cobalt sea, framing an enormous apricot moon at dusk. Use a screen print palette and broken reflections.",
    kind: "image",
    imageUrl: "/inspiration/tides.svg",
    alt: "Example inspiration: an arch framing a giant moon over the sea",
  },
  {
    id: "studio-sunlight",
    frameNo: "04",
    category: "Cinematic motion",
    label: "Short video shot",
    prompt: "Create a short cinematic shot of late-afternoon sunlight moving slowly across a quiet minimalist concrete and pale oak studio interior, crisp window-mullion shadows, 35mm film aesthetic.",
    kind: "video",
    imageUrl: "/inspiration/cinematic-motion.jpg",
    alt: "Example inspiration: sunlight casting window shadows across a quiet studio",
    note: "Motion study",
  },
];

export function formatPromptWithIntent(prompt: string, intent: "auto" | "image" | "video" | "audio" | "3d"): string {
  const trimmed = prompt.trim();
  if (!trimmed || intent === "auto") return trimmed;
  if (intent === "image") {
    return /\b(image|photo|photograph|poster|illustration|still life|render)\b/i.test(trimmed)
      ? trimmed
      : `Create an image: ${trimmed}`;
  }
  if (intent === "video") {
    return /\b(video|clip|shot|animation|animate|motion|footage)\b/i.test(trimmed)
      ? trimmed
      : `Create a short video: ${trimmed}`;
  }
  if (intent === "audio") {
    return /\b(audio|music|sound|voice|narration|track|sfx|soundscape)\b/i.test(trimmed)
      ? trimmed
      : `Create audio: ${trimmed}`;
  }
  return /\b(3d|model|mesh|glb|sculpt|asset)\b/i.test(trimmed)
    ? trimmed
    : `Create a 3D model: ${trimmed}`;
}
