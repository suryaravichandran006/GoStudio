import { describe, expect, it } from "vitest";
import {
  deriveConversationTitle,
  detectImageMimeFromBytes,
  MAX_PROMPT_CHARS,
  sanitizeDisplayFilename,
  sendMessageSchema,
  validateReferenceUrl,
} from "@/lib/shared/validation";
import { formatStatusLabel, groupConversationsByDate } from "@/lib/shared/presentation";

describe("validation helpers", () => {
  it("accepts a valid trimmed prompt and rejects empty or oversized prompts", () => {
    const ok = sendMessageSchema.safeParse({
      commandId: "11111111-1111-4111-8111-111111111111",
      text: "  Ceramic mug on sand backdrop  ",
      attachments: [],
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.text).toBe("Ceramic mug on sand backdrop");
    }

    const empty = sendMessageSchema.safeParse({
      commandId: "11111111-1111-4111-8111-111111111111",
      text: "   ",
      attachments: [],
    });
    expect(empty.success).toBe(false);

    const tooLong = sendMessageSchema.safeParse({
      commandId: "11111111-1111-4111-8111-111111111111",
      text: "a".repeat(MAX_PROMPT_CHARS + 1),
      attachments: [],
    });
    expect(tooLong.success).toBe(false);
  });

  it("requires instruction text when attachments are supplied and caps attachment count", () => {
    const noText = sendMessageSchema.safeParse({
      commandId: "11111111-1111-4111-8111-111111111111",
      text: "",
      attachments: [{ kind: "url", url: "https://example.com/photo.jpg" }],
    });
    expect(noText.success).toBe(false);

    const tooMany = sendMessageSchema.safeParse({
      commandId: "11111111-1111-4111-8111-111111111111",
      text: "Combine these",
      attachments: [
        { kind: "url", url: "https://example.com/1.jpg" },
        { kind: "url", url: "https://example.com/2.jpg" },
        { kind: "url", url: "https://example.com/3.jpg" },
      ],
    });
    expect(tooMany.success).toBe(false);
  });

  it("validates HTTPS reference URLs and rejects unsafe/private targets", () => {
    expect(validateReferenceUrl("https://images.example.com/mug.png").ok).toBe(true);
    expect(validateReferenceUrl("http://images.example.com/mug.png").ok).toBe(false);
    expect(validateReferenceUrl("javascript:alert(1)").ok).toBe(false);
    expect(validateReferenceUrl("https://user:pass@example.com/mug.png").ok).toBe(false);
    expect(validateReferenceUrl("https://localhost:3000/a.png").ok).toBe(false);
    expect(validateReferenceUrl("https://127.0.0.1/a.png").ok).toBe(false);
    expect(validateReferenceUrl("https://10.0.0.5/a.png").ok).toBe(false);
    expect(validateReferenceUrl("https://192.168.1.10/a.png").ok).toBe(false);
    expect(validateReferenceUrl("https://169.254.169.254/latest/meta-data").ok).toBe(false);
    expect(validateReferenceUrl("https://service.internal/a.png").ok).toBe(false);
  });

  it("detects PNG, JPEG, and WebP magic bytes and rejects SVG/HTML", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    expect(detectImageMimeFromBytes(png)).toBe("image/png");

    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(detectImageMimeFromBytes(jpeg)).toBe("image/jpeg");

    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(detectImageMimeFromBytes(webp)).toBe("image/webp");

    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(detectImageMimeFromBytes(svg)).toBeNull();
  });

  it("sanitizes filenames and derives concise conversation titles", () => {
    expect(sanitizeDisplayFilename("../../etc/passwd\n.png")).toBe("passwd.png");
    expect(sanitizeDisplayFilename("", "fallback.png")).toBe("fallback.png");
    expect(deriveConversationTitle("Create a minimalist poster for a pottery workshop in Bengaluru")).toMatch(/…$/);
    expect(deriveConversationTitle("Blue mug")).toBe("Blue mug");
  });
});

describe("presentation helpers", () => {
  it("distinguishes pending submission, interrupted, waiting, and terminal labels", () => {
    expect(formatStatusLabel("waiting_for_input", "pending_submission")).toBe("Answer saved; resume needed");
    expect(formatStatusLabel("in_progress", "interrupted")).toBe("Connection interrupted");
    expect(formatStatusLabel("waiting_for_input", "idle")).toBe("One detail before I continue");
    expect(formatStatusLabel("cancelling", "live")).toBe("Stopping…");
    expect(formatStatusLabel("cancelled", "idle")).toBe("Stopped");
  });

  it("groups conversations by relative date buckets", () => {
    const now = Date.parse("2026-12-25T12:00:00Z");
    const groups = groupConversationsByDate(
      [
        { updatedAt: "2026-12-25T10:00:00Z" },
        { updatedAt: "2026-12-24T10:00:00Z" },
        { updatedAt: "2026-12-21T10:00:00Z" },
        { updatedAt: "2026-11-01T10:00:00Z" },
      ],
      now,
    );
    expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday", "Previous 7 days", "Earlier"]);
  });
});
