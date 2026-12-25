import { expect, it } from "vitest";
import { pickPrimaryFile, thumbnail } from "@/lib/shared/media";

it("keeps posters out of playback and video files out of image previews", () => {
  const video = { mimeType: "video/mp4", role: "media", url: "https://example.org/video" };
  const poster = { mimeType: "image/jpeg", role: "poster", url: "https://example.org/poster" };
  const preview = { ...poster, role: "preview", url: "https://example.org/preview" };
  expect(pickPrimaryFile([preview, video, poster], "video")).toBe(video);
  expect(thumbnail([preview, video, poster])).toEqual(poster.url);
  expect(thumbnail([video])).toBeUndefined();
  expect(pickPrimaryFile([], "image")).toBeNull();
});
