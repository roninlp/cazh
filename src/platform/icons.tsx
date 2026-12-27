import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 20, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  };
}

export function ArrowUpRight({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  );
}

export function ArrowRight({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M4 12h16" />
      <path d="m14 6 6 6-6 6" />
    </svg>
  );
}

export function ArrowLeft({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M20 12H4" />
      <path d="m10 6-6 6 6 6" />
    </svg>
  );
}

export function Play({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })} fill="currentColor" stroke="none">
      <path d="M8.2 5.6a1 1 0 0 1 1.52-.85l9.1 5.7a1.2 1.2 0 0 1 0 2.02l-9.1 5.7a1 1 0 0 1-1.52-.85V5.6Z" />
    </svg>
  );
}

export function Flame({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M12.4 3c.3 2.6-1 4.1-2.3 5.4C8.6 9.9 7 11.4 7 14a5 5 0 0 0 10 0c0-1.6-.7-2.9-1.6-4.2-.6 1-1.4 1.5-2.2 1.8.4-3.2-.2-6.1-.8-8.6Z" />
      <path d="M12 20a2.3 2.3 0 0 0 2.3-2.3c0-1.2-.8-2.1-1.6-3.1-.7.8-1.7 1.5-2.2 2.4A2.5 2.5 0 0 0 12 20Z" />
    </svg>
  );
}

export function VolumeOn({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" />
      <path d="M15 9a4.2 4.2 0 0 1 0 6" />
      <path d="M17.7 6.5a7.8 7.8 0 0 1 0 11" />
    </svg>
  );
}

export function VolumeOff({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M4 9.5v5h3.2l4.3 3.6V5.9L7.2 9.5H4Z" />
      <path d="m15.5 9.5 5 5" />
      <path d="m20.5 9.5-5 5" />
    </svg>
  );
}

export function HelpCircle({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.3a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 2" />
      <path d="M12 16.8h.01" strokeWidth="2.4" />
    </svg>
  );
}

export function Restart({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4" />
      <path d="M4.5 4.5v4h4" />
    </svg>
  );
}

export function Close({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="m6 6 12 12" />
      <path d="M18 6 6 18" />
    </svg>
  );
}

export function Trophy({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M7 4h10v4.5a5 5 0 0 1-10 0V4Z" />
      <path d="M7 6H4.5v1.2A3.3 3.3 0 0 0 7.8 10.5" />
      <path d="M17 6h2.5v1.2a3.3 3.3 0 0 1-3.3 3.3" />
      <path d="M12 13.5V17" />
      <path d="M8.5 20h7" />
      <path d="M9.5 17h5l.7 3h-6.4l.7-3Z" />
    </svg>
  );
}

export function Sparkle({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M12 3.5c.6 4.3 2.2 5.9 6.5 6.5-4.3.6-5.9 2.2-6.5 6.5-.6-4.3-2.2-5.9-6.5-6.5 4.3-.6 5.9-2.2 6.5-6.5Z" />
      <path d="M18.2 15.8c.25 1.7.95 2.4 2.6 2.7-1.65.25-2.35.95-2.6 2.6-.25-1.65-.95-2.35-2.6-2.6 1.65-.3 2.35-1 2.6-2.7Z" />
    </svg>
  );
}

export function Check({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export function MousePointer({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <path d="M5 3.5 19 12l-6.3 1.3L10 19.5 5 3.5Z" />
    </svg>
  );
}

export function Tiles({ size = 20, ...props }: IconProps) {
  return (
    <svg {...base({ size, ...props })}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
    </svg>
  );
}

export function SoundToggle({
  enabled,
  onToggle,
  className = '',
}: {
  enabled: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      onClick={onToggle}
      aria-label={enabled ? 'Mute sound' : 'Turn sound on'}
      aria-pressed={!enabled}
      title={enabled ? 'Sound on' : 'Sound off'}
    >
      {enabled ? <VolumeOn /> : <VolumeOff />}
    </button>
  );
}
