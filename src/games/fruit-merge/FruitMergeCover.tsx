import type { CSSProperties } from 'react';
import type { CoverVariant } from '../../platform/types';
import { Sparkle } from '../../platform/icons';
import { FRUITS } from './fruitCatalog';
import './cover.css';

interface StackFruit {
  tier: number;
  left: number;
  bottom: number;
  size: number;
  leaf?: boolean;
}

// A top-heavy bowl of flat fruit, drawn with solid CSS discs so it stays light on the shelf.
const STACK: StackFruit[] = [
  { tier: 7, left: 19, bottom: 5, size: 46, leaf: true },
  { tier: 6, left: 56, bottom: 9, size: 35, leaf: true },
  { tier: 4, left: 4, bottom: 24, size: 28, leaf: true },
  { tier: 3, left: 46, bottom: 34, size: 27 },
  { tier: 5, left: 68, bottom: 31, size: 24, leaf: true },
  { tier: 2, left: 27, bottom: 48, size: 22 },
  { tier: 1, left: 51, bottom: 55, size: 19, leaf: true },
  { tier: 0, left: 21, bottom: 62, size: 15, leaf: true },
  { tier: 1, left: 67, bottom: 60, size: 15 },
];

export function FruitMergeCover({ variant }: { variant: CoverVariant }) {
  return (
    <div className={`fm-art fm-art--${variant}`} aria-hidden="true">
      <div className="fm-art__glow fm-art__glow--peach" />
      <div className="fm-art__glow fm-art__glow--lime" />

      <div className="fm-art__scene">
        <div className="fm-art__jar">
          <span className="fm-art__limit" />
          {STACK.map((fruit, index) => {
            const look = FRUITS[fruit.tier];
            const style = {
              left: `${fruit.left}%`,
              bottom: `${fruit.bottom}%`,
              width: `${fruit.size}%`,
              '--c-light': look.light,
              '--c-base': look.base,
              '--c-dark': look.dark,
              '--c-leaf': look.leaf,
            } as CSSProperties;
            return (
              <span
                key={index}
                className={`fm-fruit ${fruit.leaf ? 'fm-fruit--leaf' : ''}`}
                style={style}
              />
            );
          })}
        </div>

        <div className="fm-art__chip">
          <span className="fm-art__chip-plus">+40</span>
          <span className="fm-art__chip-label">Merge!</span>
        </div>
        <span className="fm-art__spark fm-art__spark--a">
          <Sparkle size={18} />
        </span>
        <span className="fm-art__spark fm-art__spark--b">
          <Sparkle size={13} />
        </span>
      </div>
    </div>
  );
}
