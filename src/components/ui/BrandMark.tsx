interface BrandMarkProps {
  size?: 'sm' | 'md';
  showText?: boolean;
}

export function BrandMark({ size = 'md', showText = true }: BrandMarkProps) {
  const dim = size === 'sm' ? 'w-7 h-7' : 'w-8 h-8';
  return (
    <span className="inline-flex items-center gap-2 shrink-0 whitespace-nowrap select-none">
      <svg className={`${dim} shrink-0`} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" rx="8" className="fill-promo-container" />
        <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" className="stroke-promo/40" />
        <path
          d="M9 21V15M14 21V11M19 21V13M23 9L18 14L14 11L9 16"
          className="stroke-promo"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="23" cy="9" r="2" className="fill-promo" />
      </svg>
      {showText && (
        <span className="font-headline text-[18px] font-bold tracking-tight text-on-canvas">
          Laris<span className="text-promo">Data</span>
        </span>
      )}
    </span>
  );
}
