import type { ArtifactDTO, ArtifactFileDTO } from "./contracts";

export function pickPrimaryFile(files: ArtifactFileDTO[], kind: ArtifactDTO["kind"]) {
  const matching = files.filter(file => file.mimeType.startsWith(kind + "/"));
  const candidates = matching.length ? matching : files;
  for (const role of ["primary", "output", "original", kind, "preview"]) {
    const match = candidates.find(file => file.role.toLowerCase() === role);
    if (match) return match;
  }
  return candidates.find(file => !/thumb/i.test(file.role)) ?? candidates[0] ?? null;
}

export function thumbnail(files: ArtifactFileDTO[]) {
  const images = files.filter(file => file.mimeType.startsWith("image/"));
  return (images.find(file => /thumbnail|poster/i.test(file.role)) ?? pickPrimaryFile(images, "image"))?.url;
}
