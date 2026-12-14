import React from 'react';

interface VisaDeskLogoProps {
  variant?: 'sidebar' | 'light';
  className?: string;
}

export function VisaDeskLogo({ variant = 'light', className = '' }: VisaDeskLogoProps) {
  if (variant === 'sidebar') {
    return (
      <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
        <svg
          width="30"
          height="24"
          viewBox="0 0 64 50"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="shrink-0"
        >
          {/* Left obsidian-indigo arm matching the VisaDesk V monogram */}
          <path d="M2 4H18L28 29L20 46L2 4Z" fill="#312C68" />
          {/* Right iris arm with clean diagonal split */}
          <path d="M44 4H62L36 46H22L44 4Z" fill="#5944DF" />
        </svg>
        <span className="font-[var(--font-display)] text-[19px] font-extrabold tracking-tight text-white leading-none">
          Visa<span className="text-[#B8AEFF]">Desk</span>
        </span>
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/visadesk-logo.png"
      alt="VisaDesk"
      className={`h-8 w-auto object-contain select-none ${className}`}
    />
  );
}
