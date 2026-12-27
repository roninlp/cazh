export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      className="brand__mark"
      width={size}
      height={size}
      viewBox="0 0 36 36"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="14" height="14" rx="4.5" fill="var(--lime)" />
      <rect x="20" y="2" width="14" height="14" rx="4.5" fill="var(--coral)" />
      <rect x="2" y="20" width="14" height="14" rx="4.5" fill="var(--cream)" />
      <rect
        x="20.5"
        y="20.5"
        width="13"
        height="13"
        rx="4.2"
        fill="var(--blue)"
        transform="rotate(8 27 27)"
      />
    </svg>
  );
}

export function Brand({ href = '#/', small = false }: { href?: string; small?: boolean }) {
  return (
    <a href={href} className={`brand ${small ? 'brand--small' : ''}`} aria-label="cazh — home">
      <BrandMark size={small ? 26 : 32} />
      <span className="brand__word">cazh</span>
    </a>
  );
}
