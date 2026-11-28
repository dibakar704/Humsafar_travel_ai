interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={compact ? 30 : 36}
        height={compact ? 30 : 36}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient id="hs-navy" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F2D6B" />
            <stop offset="100%" stopColor="#1E40AF" />
          </linearGradient>
          <linearGradient id="hs-coral" x1="8" y1="6" x2="36" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#EB2026" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="36" height="36" rx="11" fill="url(#hs-navy)" />
        {/* Stylized 'H' horizon + flight arc */}
        <path
          d="M11 11V29M29 13V29"
          stroke="#FFFFFF"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M11 21.5C15.5 18 22.5 17.2 31.5 13.5"
          stroke="url(#hs-coral)"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        {/* Stylistic flight/pin arrow tip */}
        <path
          d="M27.2 10.8L33 13L29.6 18.2"
          stroke="#FB923C"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="11" cy="11" r="2.2" fill="#F97316" />
      </svg>

      {!compact && (
        <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-[20px] font-extrabold tracking-tight text-slate-900">
            Humsafar
          </span>
          <span
            className="inline-flex items-center justify-center rounded-tl-md rounded-br-md rounded-tr-xs rounded-bl-xs bg-gradient-to-br from-[#EB2026] to-[#F97316] px-1.5 py-0.5 text-[11px] font-extrabold italic leading-none text-white tracking-wide shadow-xs -translate-y-0.5"
          >
            AI
          </span>
        </span>
      )}
    </span>
  );
}
