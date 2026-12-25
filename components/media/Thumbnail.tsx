import { useState } from "react";
import { Image as ImageIcon } from "lucide-react";

export function Thumbnail({ src, fallback, className }: { src: string; fallback?: string; className: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  const url = [src, fallback].find(value => value && !failed.includes(value));
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center overflow-hidden bg-[var(--bg-subtle)] ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" onError={() => setFailed(prev => [...prev, url])} />
      ) : <ImageIcon className="size-4 text-[var(--text-muted)]" />}
    </span>
  );
}
