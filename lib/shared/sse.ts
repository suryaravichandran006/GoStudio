import type { StreamEventPayload } from "./contracts";

export function encodeSseEvent(event: StreamEventPayload): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`;
}

export interface ParsedSseFrame {
  event: string;
  data: string;
}

/**
 * Stateful SSE parser safe across arbitrary chunk boundaries and multi-event buffers.
 */
export class SseFrameParser {
  private buffer = "";

  push(chunk: string): ParsedSseFrame[] {
    this.buffer += chunk;
    const frames: ParsedSseFrame[] = [];

    // Normalize CRLF without losing partial trailing \r
    const normalized = this.buffer.replace(/\r\n/g, "\n");
    let delimiterIndex = normalized.indexOf("\n\n");
    let remainder = normalized;

    while (delimiterIndex !== -1) {
      const rawFrame = remainder.slice(0, delimiterIndex);
      remainder = remainder.slice(delimiterIndex + 2);
      const parsed = parseSingleFrame(rawFrame);
      if (parsed) {
        frames.push(parsed);
      }
      delimiterIndex = remainder.indexOf("\n\n");
    }

    this.buffer = remainder;
    return frames;
  }

  flush(): ParsedSseFrame[] {
    const trimmed = this.buffer.trim();
    this.buffer = "";
    if (!trimmed) return [];
    const parsed = parseSingleFrame(trimmed);
    return parsed ? [parsed] : [];
  }
}

function parseSingleFrame(rawFrame: string): ParsedSseFrame | null {
  const lines = rawFrame.split("\n");
  let event = "message";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    if (field === "event") {
      event = value;
    } else if (field === "data") {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join("\n") };
}

export function decodeStreamEvent(frame: ParsedSseFrame): StreamEventPayload | null {
  if (
    frame.event !== "snapshot" &&
    frame.event !== "observation_error" &&
    frame.event !== "heartbeat" &&
    frame.event !== "end"
  ) {
    return null;
  }
  try {
    const data = JSON.parse(frame.data) as unknown;
    return { type: frame.event, data } as StreamEventPayload;
  } catch {
    return null;
  }
}
