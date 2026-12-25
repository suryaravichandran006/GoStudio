import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ApiErrorDTO } from "@/lib/shared/contracts";
import { getServerEnv } from "./env";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly recoverable: boolean;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    retryable?: boolean;
    recoverable?: boolean;
  }) {
    super(options.message);
    this.name = "AppError";
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable ?? false;
    this.recoverable = options.recoverable ?? false;
  }
}

export function makeCorrelationId(): string {
  return crypto.randomBytes(6).toString("hex");
}

/**
 * Strips credentials, authorization headers, and signed query strings from error strings.
 */
export function sanitizeErrorText(raw: unknown, fallback = "An unexpected error occurred."): string {
  let text = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : fallback;
  if (!text) return fallback;

  const falKey = getServerEnv().falKey;
  if (falKey && falKey.length >= 6) {
    text = text.split(falKey).join("[REDACTED]");
  }

  // Strip common key/bearer patterns and signed URL query params
  text = text
    .replace(/\b(?:Key|Bearer)\s+[A-Za-z0-9._:/-]+/gi, "[REDACTED_AUTH]")
    .replace(/([?&](?:signature|sig|token|key|api_key|x-amz-[a-z-]+)=)[^&\s"'<>]+/gi, "$1[REDACTED]")
    .replace(/https?:\/\/[^\s"'<>]+\?[^\s"'<>]+/gi, (match) => {
      try {
        const u = new URL(match);
        return `${u.origin}${u.pathname}`;
      } catch {
        return "[URL]";
      }
    })
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim();

  if (text.length > 320) {
    text = text.slice(0, 317) + "…";
  }
  return text || fallback;
}

export function toApiErrorPayload(err: unknown, correlationId = makeCorrelationId()): {
  status: number;
  body: ApiErrorDTO;
} {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: {
        code: err.code,
        message: sanitizeErrorText(err.message),
        correlationId,
        retryable: err.retryable,
        recoverable: err.recoverable,
      },
    };
  }

  return {
    status: 500,
    body: {
      code: "INTERNAL_ERROR",
      message: "Something unexpected went wrong on the server. Please try again.",
      correlationId,
      retryable: true,
      recoverable: false,
    },
  };
}

export function toApiErrorResponse(err: unknown): NextResponse<ApiErrorDTO> {
  const correlationId = makeCorrelationId();
  const { status, body } = toApiErrorPayload(err, correlationId);
  if (status >= 500) {
    console.error(`[FRAME:${correlationId}]`, body.code);
  }
  return NextResponse.json(body, { status });
}
