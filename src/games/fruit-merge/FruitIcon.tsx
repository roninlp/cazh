import { useEffect, useRef } from 'react';
import { drawFruitIcon } from './renderer';

/**
 * Small canvas icon drawn with the exact same glossy fruit renderer as the jar.
 * Used for the "Up next" preview, the best-fruit badge and the merge ladder.
 */
export function FruitIcon({
  tier,
  size = 40,
  className = '',
  title,
}: {
  tier: number;
  size?: number;
  className?: string;
  title?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (ref.current) drawFruitIcon(ref.current, tier, size);
  }, [tier, size]);

  return (
    <canvas
      ref={ref}
      className={`fruit-icon ${className}`}
      style={{ width: size, height: size }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    />
  );
}
