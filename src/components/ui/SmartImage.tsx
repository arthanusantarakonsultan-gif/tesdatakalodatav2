import { useEffect, useMemo, useState } from 'react';
import { Package } from 'lucide-react';
import { api } from '../../lib/api';
import { isAllowedMediaCdnUrl } from '../../lib/media-parsers';

interface SmartImageProps {
  src: string;
  candidates?: string[];
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SmartImage({
  src,
  candidates,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
}: SmartImageProps) {
  const urlQueue = useMemo(() => {
    const rawList: string[] = [];
    const addRaw = (u?: string) => {
      const s = String(u || '').trim();
      if (!s) return;
      if (!rawList.includes(s)) rawList.push(s);
    };
    addRaw(src);
    if (Array.isArray(candidates)) {
      for (const c of candidates) addRaw(c);
    }

    const queue: Array<{ url: string; proxy: boolean }> = [];
    for (const u of rawList) {
      queue.push({ url: u, proxy: false });
    }
    for (const u of rawList) {
      if (isAllowedMediaCdnUrl(u)) {
        queue.push({ url: u, proxy: true });
      }
    }
    return queue;
  }, [src, candidates]);

  const queueKey = useMemo(
    () => urlQueue.map((item) => `${item.proxy ? 'p' : 'd'}:${item.url}`).join('|'),
    [urlQueue]
  );
  const [attemptIdx, setAttemptIdx] = useState(0);

  useEffect(() => {
    setAttemptIdx(0);
  }, [queueKey]);

  const entry = attemptIdx < urlQueue.length ? urlQueue[attemptIdx] : null;
  const activeSrc = entry
    ? entry.proxy
      ? api.buildProxyImageUrl(entry.url)
      : entry.url
    : '';

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-surface-elevated via-surface to-promo-container/40 text-on-surface-muted p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Package className="w-7 h-7 text-promo/70 shrink-0" />
        <span className="text-[11px] font-medium leading-tight line-clamp-2 max-w-[140px]">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      className={className}
      onError={() => {
        setAttemptIdx((prev) => prev + 1);
      }}
    />
  );
}
