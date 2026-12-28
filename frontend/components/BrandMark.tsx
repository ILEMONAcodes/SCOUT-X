export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <span className="sx-brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size * 0.72} height={size * 0.72} fill="none" role="presentation">
        <circle cx="24" cy="24" r="19" stroke="currentColor" strokeWidth="3" opacity="0.35" />
        <circle cx="24" cy="24" r="12" stroke="currentColor" strokeWidth="3" opacity="0.65" />
        <path d="M24 24 L38 12" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="24" cy="24" r="4" fill="currentColor" />
        <circle cx="35" cy="31" r="3.2" fill="#ffb59d" />
      </svg>
    </span>
  );
}

export function BrandLockup({ size = 44 }: { size?: number }) {
  return (
    <span className="sx-brand-lockup">
      <BrandMark size={size} />
      <span className="sx-brand-word">
        SCOUT<span className="sx-brand-x">-X</span>
      </span>
    </span>
  );
}
