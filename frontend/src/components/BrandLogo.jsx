import { useId } from 'react';

/**
 * Geometric FinTrack brand mark (rounded squircle with ascending ledger bars & trend pulse).
 * Designed for crisp rendering at 16px (favicon/footer) through 48px+ (auth/sidebar).
 */
export function BrandMark({ className = 'w-9 h-9' }) {
  const uid = useId().replace(/:/g, '');
  const gradId = `fintrack-mark-bg-${uid}`;
  const sheenId = `fintrack-mark-sheen-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} shrink-0`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5944E" />
          <stop offset="55%" stopColor="#E87935" />
          <stop offset="100%" stopColor="#C85D1A" />
        </linearGradient>
        <linearGradient id={sheenId} x1="16" y1="1" x2="16" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Squircle Base */}
      <rect x="1.5" y="1.5" width="29" height="29" rx="8.5" fill={`url(#${gradId})`} />
      {/* Top Specular Glass Sheen */}
      <rect x="2" y="2" width="28" height="14" rx="8" fill={`url(#${sheenId})`} />
      {/* Subtle Rim */}
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="8.5"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="1"
      />

      {/* Geometric Ascending Ledger Bars + Trend Pulse */}
      <rect x="8" y="17.5" width="3.5" height="6.5" rx="1.4" fill="#FFFFFF" fillOpacity="0.88" />
      <rect x="14.25" y="13.5" width="3.5" height="10.5" rx="1.4" fill="#FFFFFF" fillOpacity="0.95" />
      <rect x="20.5" y="9" width="3.5" height="15" rx="1.4" fill="#FFFFFF" />
      <path
        d="M8.5 13.25L14.5 8.75L18.25 11.25L23.25 6.75"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.25" cy="6.75" r="1.5" fill="#FFFFFF" />
    </svg>
  );
}

/**
 * Unified FinTrack Brand Logo across Auth, Sidebar, Super Admin, and Footer.
 */
export default function BrandLogo({
  variant = 'sidebar',
  badge = 'PRO',
  subtitle = 'Smart Expense Ledger',
  className = '',
}) {
  if (variant === 'auth') {
    return (
      <div className={`flex flex-col items-center text-center ${className}`}>
        <div className="inline-flex items-center justify-center p-1.5 rounded-2xl glass-elevated mb-3 shadow-sm">
          <BrandMark className="w-11 h-11" />
        </div>
        <div className="flex items-center justify-center gap-2">
          <span className="text-2xl font-black text-[#263238] tracking-tight leading-none">
            FinTrack
          </span>
          {badge && (
            <span className="text-[10px] font-bold uppercase tracking-wider bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/45 px-1.5 py-0.5 rounded-md leading-none">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="mt-1.5 text-xs text-[#7B8490] font-medium">{subtitle}</p>
        )}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className={`inline-flex items-center gap-2 ${className}`}>
        <BrandMark className="w-5 h-5" />
        <span className="font-bold text-[#263238] tracking-tight">FinTrack</span>
      </div>
    );
  }

  // Default: 'sidebar'
  return (
    <div className={`flex items-center gap-3 min-w-0 ${className}`}>
      <BrandMark className="w-9 h-9 transition-transform duration-200 group-hover:scale-[1.03]" />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-extrabold text-base tracking-tight text-[#263238] leading-tight">
            FinTrack
          </span>
          {badge && (
            <span className="text-[9.5px] font-bold uppercase tracking-wider bg-[#FFF4EA] text-[#C85D1A] border border-[#F2A65A]/45 px-1.5 py-0.5 rounded-md leading-none">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <p className="text-[11px] font-medium text-[#7B8490] truncate mt-0.5 leading-tight">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
