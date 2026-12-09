/** MediBox mark: a rounded box with an opening lid and a plus — "a safe place for health". */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="2" y="10" width="36" height="28" rx="9" fill="#0b7a6b" />
      <path d="M6 10c0-3.3 2.7-6 6-6h16c3.3 0 6 2.7 6 6v2H6v-2z" fill="#095e54" />
      <rect x="17.5" y="17" width="5" height="16" rx="2.2" fill="#fff" />
      <rect x="12" y="22.5" width="16" height="5" rx="2.2" fill="#fff" />
      <circle cx="33" cy="6" r="3" fill="#e9a23b" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      <span className="font-display text-[22px] font-semibold tracking-tight text-teal-900">MediBox</span>
    </span>
  );
}
