import { z } from "zod";

export const MAX_PROMPT_CHARS = 4_000;
export const MAX_ATTACHMENTS = 2;
export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB
export const DEFAULT_MAX_VIDEO_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MiB
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
]);
export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/wav",
]);
export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_VIDEO_MIME_TYPES,
  ...ALLOWED_AUDIO_MIME_TYPES,
]);

export const uuidSchema = z.string().uuid();

export const conversationTitleSchema = z
  .string()
  .trim()
  .min(1, "Title cannot be empty.")
  .max(100, "Title must be 100 characters or fewer.");

export const patchConversationSchema = z.object({
  title: conversationTitleSchema.optional(),
  archived: z.boolean().optional(),
}).strict();

export const creativeIntentSchema = z.enum(["auto", "image", "video", "audio", "3d"]);

export const generationSettingsSchema = z.object({
  model: z.string().trim().min(1).max(160).nullable().optional(),
  aspectRatio: z.enum(["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"]).nullable().optional(),
  resolution: z.enum(["720p", "1080p", "2K", "4K"]).nullable().optional(),
  duration: z.number().int().min(1).max(60).nullable().optional(),
  generateAudio: z.boolean().nullable().optional(),
  reviewBeforeGenerating: z.boolean().nullable().optional(),
  skills: z.array(z.string().trim().min(1).max(64)).max(5).optional(),
}).strict();

export const registerAccountSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(180),
  displayName: z.string().trim().min(1, "Enter your name.").max(60, "Name must be 60 characters or fewer."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
}).strict();

export const loginAccountSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(180),
  password: z.string().min(1, "Enter your password.").max(128),
}).strict();

export const selectFinalArtifactsSchema = z.object({
  artifactIds: z.array(uuidSchema).min(1, "Select at least one plate.").max(12),
  expectedSequenceNumber: z.number().int().min(0),
}).strict();

export const updatePlanSchema = z.object({
  conversationId: uuidSchema,
  expectedRevision: z.number().int().min(0),
  title: z.string().trim().max(120).optional(),
  steps: z.array(
    z.object({
      id: z.string().trim().min(1).max(100).optional(),
      label: z.string().trim().min(1, "Step label cannot be empty.").max(160),
      endpointId: z.string().trim().max(160).nullable().optional(),
      modelPinned: z.boolean().default(false),
      requiresApproval: z.boolean().default(false),
    }).strict(),
  ).min(1, "A plan needs at least one step.").max(20),
}).strict();

export const createShareCommentSchema = z.object({
  authorName: z.string().trim().min(1, "Enter your name.").max(60),
  body: z.string().trim().min(1, "Write a comment before posting.").max(1000),
}).strict();

export const createRecipeSchema = z.object({
  name: z.string().trim().min(1, "Give this recipe a short name.").max(60, "Name must be 60 characters or fewer."),
  prompt: z.string().trim().min(1, "Enter a prompt to save.").max(MAX_PROMPT_CHARS, `Prompt must be ${MAX_PROMPT_CHARS} characters or fewer.`),
  intent: creativeIntentSchema.default("auto"),
}).strict();

export const updateRecipeSchema = z.object({
  name: z.string().trim().min(1, "Name cannot be empty.").max(60, "Name must be 60 characters or fewer.").optional(),
  prompt: z.string().trim().min(1, "Prompt cannot be empty.").max(MAX_PROMPT_CHARS, `Prompt must be ${MAX_PROMPT_CHARS} characters or fewer.`).optional(),
  intent: creativeIntentSchema.optional(),
}).strict();

export const sessionRequestSchema = z
  .object({
    accessCode: z.string().trim().max(200).optional(),
  }).strict()
  .optional();

/**
 * Validates user-supplied external media reference URLs.
 * - HTTPS only
 * - No embedded credentials
 * - Blocks localhost, .local, and obvious private/link-local IP ranges
 */
export function validateReferenceUrl(raw: string): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Reference URL cannot be empty." };
  }
  if (trimmed.length > 2048) {
    return { ok: false, reason: "Reference URL is too long (max 2,048 characters)." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "Enter a valid HTTPS URL." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Only HTTPS reference URLs are supported." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "URLs with embedded credentials are not allowed." };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (
    (!hostname.includes(".") && !hostname.startsWith("[")) ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname === "0.0.0.0" ||
    hostname === "::1" ||
    hostname === "[::1]"
  ) {
    return { ok: false, reason: "Local or private network URLs are not allowed." };
  }

  // Block private IPv4 literals
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const isPrivate =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168);
    if (isPrivate) {
      return { ok: false, reason: "Private IP addresses are not allowed." };
    }
  }

  // Block IPv6 ULA/link-local literals
  if (hostname.startsWith("[")) {
    const bare = hostname.slice(1, -1);
    if (
      bare.startsWith("fc") ||
      bare.startsWith("fd") ||
      /^fe[89ab]/.test(bare) ||
      bare.startsWith("::") ||
      bare.startsWith("ff")
    ) {
      return { ok: false, reason: "Private IPv6 addresses are not allowed." };
    }
  }

  return { ok: true, url: parsed.toString() };
}

export const referenceUrlSchema = z.string().superRefine((val, ctx) => {
  const res = validateReferenceUrl(val);
  if (!res.ok) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: res.reason });
  }
});

export const sendMessageAttachmentSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("upload"),
    uploadId: uuidSchema,
  }).strict(),
  z.object({
    kind: z.literal("url"),
    url: referenceUrlSchema,
    label: z.string().trim().max(120).optional(),
  }).strict(),
  z.object({
    kind: z.literal("artifact"),
    artifactId: uuidSchema,
  }).strict(),
]);

export const sendMessageSchema = z.object({
  commandId: uuidSchema,
  text: z.string().trim().max(MAX_PROMPT_CHARS, `Prompt must be ${MAX_PROMPT_CHARS} characters or fewer.`),
  attachments: z.array(sendMessageAttachmentSchema).max(MAX_ATTACHMENTS, `You can attach up to ${MAX_ATTACHMENTS} items.`).default([]),
  settings: generationSettingsSchema.optional(),
}).strict().superRefine((val, ctx) => {
  if (!val.text && val.attachments.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Enter a creative instruction or attach a reference.",
      path: ["text"],
    });
  }
  if (val.attachments.length > 0 && !val.text) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Describe what you want to do with your attached reference.",
      path: ["text"],
    });
  }
});

export const answerInputSchema = z.object({
  commandId: uuidSchema,
  answer: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("question"),
      inputId: z.string().min(1).max(200),
      answers: z
        .array(
          z.object({
            questionId: z.string().min(1).max(200),
            selectedOptionIds: z.array(z.string().min(1).max(200)).max(20),
            freeText: z.string().trim().max(1000).optional(),
          }).strict(),
        )
        .min(1)
        .max(20),
    }).strict(),
    z.object({
      kind: z.literal("approval"),
      inputId: z.string().min(1).max(200),
      decision: z.enum(["approve", "reject"]),
      reason: z.string().trim().max(500).optional(),
    }).strict(),
  ]),
}).strict();

/**
 * Inspects file magic bytes to confirm actual supported raster image format.
 * Rejects SVG, HTML, executables, and mismatched declarations.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Inspects file magic bytes for supported V2 multimodal attachments:
 * PNG, JPEG, WebP, MP4 (ftyp), WebM (EBML), MP3 (ID3 / MPEG sync), and WAV (RIFF....WAVE).
 */
export function detectMediaMimeFromBytes(
  bytes: Uint8Array,
): "image/png" | "image/jpeg" | "image/webp" | "video/mp4" | "video/webm" | "audio/mpeg" | "audio/wav" | null {
  const img = detectImageMimeFromBytes(bytes);
  if (img) return img;
  if (bytes.length < 12) return null;

  // MP4 / ISO BMFF: bytes 4..7 == "ftyp"
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "video/mp4";
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return "video/webm";
  }

  // WAV: RIFF....WAVE
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return "audio/wav";
  }

  // MP3: ID3 tag or MPEG Layer III frame sync (FF FB / FF F3 / FF F2)
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2))
  ) {
    return "audio/mpeg";
  }

  return null;
}

/**
 * Strips path separators and control characters for safe display/download filenames.
 */
export function sanitizeDisplayFilename(raw: string, fallback = "media"): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

export function deriveConversationTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New conversation";
  if (cleaned.length <= 52) return cleaned;
  const slice = cleaned.slice(0, 52);
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 24 ? slice.slice(0, lastSpace) : slice).trimEnd() + "…";
}

export function safeExternalMediaUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (validateReferenceUrl(parsed.origin).ok && !parsed.username && !parsed.password) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function extensionForMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    case "audio/mpeg":
      return "mp3";
    case "audio/wav":
      return "wav";
    case "model/gltf-binary":
      return "glb";
    case "model/gltf+json":
      return "gltf";
    default:
      return "bin";
  }
}
