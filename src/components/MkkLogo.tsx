import React, { useId } from 'react';

interface MkkLogoProps {
  size?: number;
  showText?: boolean;
  subtitle?: string;
}

export const MkkLogo: React.FC<MkkLogoProps> = ({ size = 36, showText = false, subtitle }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgId = `mkkLogoBg-${uid}`;
  const edgeId = `mkkLogoEdge-${uid}`;

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        aria-label="MKK Logotyp"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0f234c" />
            <stop offset="100%" stopColor="#050914" />
          </linearGradient>
          <linearGradient id={edgeId} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#2563eb" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill={`url(#${bgId})`} />
        <path
          d="M32 10L50 18V31.5C50 42 42 50 32 54C22 50 14 42 14 31.5V18L32 10Z"
          fill="#0b1a3b"
          stroke={`url(#${edgeId})`}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M22 39V25L27.5 32.5L32 26.5L36.5 32.5L42 25V39"
          stroke="#f8fafc"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="20.5" r="2.2" fill="#38bdf8" />
      </svg>
      {showText && (
        <div className="leading-none">
          <span className="font-display font-bold tracking-tight text-lg text-slate-900 dark:text-slate-50 whitespace-nowrap">
            Mitt MKK
          </span>
          {subtitle && (
            <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
