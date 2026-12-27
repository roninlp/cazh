import type { CSSProperties } from 'react';
import type { CoverVariant } from '../../platform/types';
import { Flame } from '../../platform/icons';
import { blockColor } from './palette';
import './cover.css';

/** A believable mid-game board: 44 tiles, no completed lines or boxes. */
export const COVER_PATTERN = [
  '112004555',
  '310604085',
  '330664780',
  '300600788',
  '770002708',
  '077222000',
  '440050110',
  '044550011',
  '000055800',
];

const COVER_CELLS = COVER_PATTERN.flatMap((row) => [...row].map((char) => Number(char)));

const TRAY_PIECES: Array<{ rows: string[]; colorId: number }> = [
  { rows: ['10', '10', '11'], colorId: 1 },
  { rows: ['111'], colorId: 5 },
  { rows: ['11', '11'], colorId: 7 },
];

function MiniPiece({ rows, colorId }: { rows: string[]; colorId: number }) {
  const color = blockColor(colorId);
  const width = rows[0].length;
  const style = {
    gridTemplateColumns: `repeat(${width}, var(--pt))`,
    '--tile-color': color.hex,
    '--tile-light': color.light,
    '--tile-dark': color.dark,
  } as CSSProperties;

  return (
    <span className="cover-piece" style={style}>
      {rows.flatMap((row, y) =>
        [...row].map((cell, x) => (
          <span
            key={`${x}-${y}`}
            className={`cover-piece__tile ${cell === '1' ? 'is-filled' : 'is-blank'}`}
          />
        )),
      )}
    </span>
  );
}

export function BlocksCover({ variant }: { variant: CoverVariant }) {
  return (
    <div className={`blocks-art blocks-art--${variant}`} aria-hidden="true">
      <div className="blocks-art__haze blocks-art__haze--lime" />
      <div className="blocks-art__haze blocks-art__haze--coral" />

      <div className="blocks-art__scene">
        <div className="blocks-art__tilt">
          <div className="cover-board">
            <div className="cover-board__boxes">
              {[0, 1, 2].map((boxRow) => (
                <div className="cover-board__row" key={boxRow}>
                  {[0, 1, 2].map((boxCol) => (
                    <div className="cover-box" key={boxCol}>
                      {[0, 1, 2].flatMap((innerRow) =>
                        [0, 1, 2].map((innerCol) => {
                          const row = boxRow * 3 + innerRow;
                          const col = boxCol * 3 + innerCol;
                          const colorId = COVER_CELLS[row * 9 + col];
                          const color = colorId ? blockColor(colorId) : null;
                          return (
                            <span
                              key={`${innerRow}-${innerCol}`}
                              className={`cover-cell ${color ? 'is-filled' : 'is-empty'}`}
                              style={
                                color
                                  ? ({
                                      '--tile-color': color.hex,
                                      '--tile-light': color.light,
                                      '--tile-dark': color.dark,
                                    } as CSSProperties)
                                  : undefined
                              }
                            />
                          );
                        }),
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="cover-chip cover-chip--combo">
          <span className="cover-chip__gain">+482</span>
          <span className="cover-chip__label">Combo ×2</span>
        </div>

        <div className="cover-chip cover-chip--streak">
          <span className="cover-chip__flame">
            <Flame size={15} />
          </span>
          <span className="cover-chip__streak-copy">
            <small>Streak</small>
            <strong>×3</strong>
          </span>
        </div>

        <div className="cover-tray">
          {TRAY_PIECES.map((piece, index) => (
            <MiniPiece key={index} rows={piece.rows} colorId={piece.colorId} />
          ))}
        </div>
      </div>
    </div>
  );
}
