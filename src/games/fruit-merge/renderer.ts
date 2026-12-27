import { FRUITS, TIER_COUNT, type FruitLook } from './fruitCatalog';
import {
  JAR_HEIGHT,
  JAR_WIDTH,
  OVERFLOW_Y,
  type FruitBody,
  type MergeEvent,
} from './engine';

const TAU = Math.PI * 2;
const FONT_DISPLAY = "'Bricolage Grotesque Variable', 'Trebuchet MS', sans-serif";

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-size, 0);
  ctx.quadraticCurveTo(-size * 0.08, -size * 0.64, size, 0);
  ctx.quadraticCurveTo(-size * 0.08, size * 0.64, -size, 0);
  ctx.fill();

  ctx.save();
  ctx.globalAlpha *= 0.32;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(-size * 0.08, -size * 0.16, size * 0.56, size * 0.12, -0.08, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
  ctx.lineWidth = Math.max(0.8, size * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-size * 0.76, 0);
  ctx.quadraticCurveTo(0, size * 0.06, size * 0.72, 0);
  ctx.stroke();
  ctx.restore();
}

function drawTwinkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  rotation = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.16, -size * 0.16, size, 0);
  ctx.quadraticCurveTo(size * 0.16, size * 0.16, 0, size);
  ctx.quadraticCurveTo(-size * 0.16, size * 0.16, -size, 0);
  ctx.quadraticCurveTo(-size * 0.16, -size * 0.16, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTendril(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  dir: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(size * 0.72, -size * 0.38, size * 1.08, size * 0.3, size * 0.55, size * 0.52);
  ctx.bezierCurveTo(size * 0.22, size * 0.66, size * 0.02, size * 0.26, size * 0.32, size * 0.14);
  ctx.stroke();
  ctx.restore();
}

function drawBlossom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  petal: string,
  centre: string,
  rotation = 0,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = petal;
  for (let i = 0; i < 5; i += 1) {
    ctx.save();
    ctx.rotate((i * TAU) / 5);
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.56, size * 0.32, size * 0.52, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = centre;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.24, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// Normalised berry positions for the tier-2 grape cluster, in units of the fruit radius.
const GRAPE_BERRIES: Array<[number, number, number]> = [
  [-0.39, -0.39, 0.38],
  [0.39, -0.39, 0.38],
  [-0.51, 0.06, 0.41],
  [0.0, 0.0, 0.43],
  [0.51, 0.06, 0.41],
  [-0.27, 0.51, 0.37],
  [0.27, 0.51, 0.37],
];

/** Build the circular body path; the fruit rolls around its centre with `angle`. */
function traceBodyPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
}

function drawTopper(
  ctx: CanvasRenderingContext2D,
  tier: number,
  look: FruitLook,
  cx: number,
  cy: number,
  r: number,
  angle: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (angle !== 0) ctx.rotate(angle);
  const stemWidth = Math.max(1.4, r * 0.1);
  ctx.lineCap = 'round';

  if (tier === 0) {
    // Cherry: long curling stem with a pair of jaunty leaves.
    ctx.strokeStyle = '#74402a';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.84);
    ctx.bezierCurveTo(r * 0.02, -r * 1.3, r * 0.56, -r * 1.34, r * 0.62, -r * 1.02);
    ctx.stroke();
    drawLeaf(ctx, r * 0.64, -r * 1.06, r * 0.34, -0.42, look.leaf);
    drawLeaf(ctx, r * 0.14, -r * 1.08, r * 0.22, -2.4, look.leaf);
  } else if (tier === 1) {
    ctx.strokeStyle = look.leaf;
    ctx.lineWidth = stemWidth * 0.9;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.82);
    ctx.quadraticCurveTo(r * 0.02, -r * 1.0, r * 0.1, -r * 1.12);
    ctx.stroke();
  } else if (tier === 2) {
    ctx.strokeStyle = '#6f4a2e';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.quadraticCurveTo(-r * 0.06, -r * 0.96, r * 0.02, -r * 1.08);
    ctx.stroke();
    drawLeaf(ctx, r * 0.55, -r * 0.96, r * 0.32, -0.55, look.leaf);
    drawTendril(ctx, -r * 0.08, -r * 1.02, r * 0.25, look.leaf, -1);
  } else if (tier === 3) {
    ctx.strokeStyle = '#6f4a2e';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.74);
    ctx.quadraticCurveTo(r * 0.02, -r * 0.96, -r * 0.04, -r * 1.06);
    ctx.stroke();
    drawLeaf(ctx, r * 0.5, -r * 1.0, r * 0.34, -0.5, look.leaf);
    drawLeaf(ctx, -r * 0.36, -r * 0.98, r * 0.25, -2.55, look.leaf);
  } else if (tier === 4) {
    ctx.strokeStyle = '#74432b';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.74);
    ctx.quadraticCurveTo(r * 0.06, -r * 0.96, r * 0.1, -r * 1.08);
    ctx.stroke();
    drawLeaf(ctx, r * 0.4, -r * 1.02, r * 0.34, -0.48, look.leaf);
  } else if (tier === 5) {
    ctx.strokeStyle = '#74432b';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.76);
    ctx.quadraticCurveTo(r * 0.04, -r * 0.98, r * 0.1, -r * 1.08);
    ctx.stroke();
    drawLeaf(ctx, r * 0.38, -r * 1.03, r * 0.32, -0.5, look.leaf);
  } else if (tier === 6) {
    ctx.strokeStyle = '#74432b';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.74);
    ctx.quadraticCurveTo(r * 0.04, -r * 0.96, r * 0.08, -r * 1.06);
    ctx.stroke();
    drawLeaf(ctx, r * 0.42, -r * 1.0, r * 0.33, -0.45, look.leaf);
    drawLeaf(ctx, -r * 0.34, -r * 0.98, r * 0.24, -2.55, look.leaf);
  } else if (tier === 7) {
    ctx.strokeStyle = '#357a34';
    ctx.lineWidth = stemWidth;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.bezierCurveTo(r * 0.04, -r * 0.98, r * 0.36, -r * 1.08, r * 0.54, -r * 0.98);
    ctx.stroke();
    drawLeaf(ctx, r * 0.42, -r * 1.0, r * 0.32, -0.5, look.leaf);
    drawTendril(ctx, -r * 0.08, -r * 1.02, r * 0.26, look.leaf, -1);
  }
  ctx.restore();
}

function drawFrontFlair(
  ctx: CanvasRenderingContext2D,
  tier: number,
  look: FruitLook,
  cx: number,
  cy: number,
  r: number,
  angle: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (angle !== 0) ctx.rotate(angle);

  if (tier === 1) {
    // Strawberry calyx: a leafy crown hugging the top.
    const topY = -r * 0.8;
    for (const leafAngle of [-2.9, -2.25, -1.57, -0.89, -0.24]) {
      ctx.save();
      ctx.translate(0, topY);
      ctx.rotate(leafAngle);
      drawLeaf(ctx, r * 0.16, 0, r * 0.25, 0, look.leaf);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(35, 110, 55, 0.5)';
    ctx.beginPath();
    ctx.arc(0, topY, r * 0.09, 0, TAU);
    ctx.fill();
  } else if (tier === 3) {
    drawBlossom(ctx, -r * 0.38, -r * 0.9, r * 0.16, '#fff6dc', '#ffcf4a', 0.2);
  } else if (tier === 6) {
    drawBlossom(ctx, r * 0.46, -r * 0.88, r * 0.14, '#ffe1ea', '#ffd05a', -0.2);
  } else if (tier === 7) {
    drawBlossom(ctx, -r * 0.45, -r * 0.82, r * 0.13, '#fff3a6', '#ffb02e', 0.4);
  }
  ctx.restore();
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  tier: number,
  cx: number,
  cy: number,
  r: number,
  angle: number,
): void {
  if (r < 10.5) return;
  const faceY = cy + r * (tier === 2 ? 0.04 : 0);

  ctx.save();
  if (angle !== 0) {
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.translate(-cx, -cy);
  }

  // Rosy cheeks.
  for (const dir of [-1, 1]) {
    const bx = cx + dir * r * 0.45;
    const by = faceY + r * 0.15;
    const blush = ctx.createRadialGradient(bx, by, 0, bx, by, r * 0.17);
    blush.addColorStop(0, 'rgba(255, 105, 145, 0.42)');
    blush.addColorStop(1, 'rgba(255, 105, 145, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(bx, by, r * 0.17, r * 0.105, 0, 0, TAU);
    ctx.fill();
  }

  const ink = '#2b1526';
  const eyeDx = r * 0.27;
  const eyeY = faceY - r * 0.02;

  const sparkleEye = (ex: number, ey: number, scale = 1): void => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.105 * scale, r * 0.145 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(ex - r * 0.035 * scale, ey - r * 0.055 * scale, r * 0.046 * scale, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(ex + r * 0.035 * scale, ey + r * 0.05 * scale, r * 0.022 * scale, 0, TAU);
    ctx.fill();
  };

  const happyEye = (ex: number, ey: number, scale = 1): void => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.1, r * 0.062 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - r * 0.11 * scale, ey + r * 0.03 * scale);
    ctx.quadraticCurveTo(ex, ey - r * 0.14 * scale, ex + r * 0.11 * scale, ey + r * 0.03 * scale);
    ctx.stroke();
  };

  const dotEye = (ex: number, ey: number, scale = 1): void => {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.078 * scale, r * 0.105 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.arc(ex - r * 0.025 * scale, ey - r * 0.035 * scale, r * 0.032 * scale, 0, TAU);
    ctx.fill();
  };

  if (tier === 1 || tier === 6) {
    happyEye(cx - eyeDx, eyeY);
    happyEye(cx + eyeDx, eyeY);
  } else if (tier === 2) {
    sparkleEye(cx - eyeDx, eyeY);
    happyEye(cx + eyeDx, eyeY);
  } else if (tier === 5) {
    dotEye(cx - eyeDx, eyeY);
    dotEye(cx + eyeDx, eyeY);
  } else {
    sparkleEye(cx - eyeDx, eyeY);
    sparkleEye(cx + eyeDx, eyeY);
  }

  const openMouth = (w: number, h: number): void => {
    const my = faceY + r * 0.235;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(cx, my, r * w, r * h, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff7d9a';
    ctx.beginPath();
    ctx.ellipse(cx, my + r * h * 0.42, r * w * 0.62, r * h * 0.42, 0, 0, TAU);
    ctx.fill();
  };

  const smileArc = (): void => {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.2, r * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, faceY + r * 0.12, r * 0.17, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
  };

  if (tier === 0 || tier === 4) {
    openMouth(0.105, 0.095);
  } else if (tier === 1) {
    openMouth(0.09, 0.08);
  } else if (tier === 7) {
    openMouth(0.125, 0.11);
  } else if (tier === 5) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(cx, faceY + r * 0.23, r * 0.05, r * 0.062, 0, 0, TAU);
    ctx.fill();
  } else {
    smileArc();
  }
  ctx.restore();
}

/**
 * Draw a glossy, 2D-but-dimensional-looking fruit. Used for both the jar and the
 * small React icons (next fruit, fruit ladder), so the look is identical everywhere.
 */
export function drawFruit(
  ctx: CanvasRenderingContext2D,
  tier: number,
  cx: number,
  cy: number,
  r: number,
  options: { shadow?: boolean; alpha?: number; angle?: number } = {},
): void {
  const look = FRUITS[Math.min(TIER_COUNT - 1, Math.max(0, tier))];
  const shadow = options.shadow ?? true;
  const alpha = options.alpha ?? 1;
  const angle = options.angle ?? 0;

  ctx.save();
  ctx.globalAlpha *= alpha;

  if (shadow) {
    // Soft ambient depth shadow, offset toward the bottom-right.
    const sg = ctx.createRadialGradient(
      cx + r * 0.12,
      cy + r * 0.22,
      r * 0.1,
      cx + r * 0.14,
      cy + r * 0.26,
      r * 1.32,
    );
    sg.addColorStop(0, 'rgba(0, 0, 0, 0.38)');
    sg.addColorStop(0.58, 'rgba(0, 0, 0, 0.18)');
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(cx + r * 0.14, cy + r * 0.26, r * 1.32, 0, TAU);
    ctx.fill();
  }

  // Stems, leaves and tendrils peek out from behind the body and roll with it.
  drawTopper(ctx, tier, look, cx, cy, r, angle);

  // Body silhouette: radial light from the top-left, deeper colour toward the bottom-right.
  const body = ctx.createRadialGradient(
    cx - r * 0.36,
    cy - r * 0.4,
    r * 0.06,
    cx + r * 0.08,
    cy + r * 0.1,
    r * 1.06,
  );
  body.addColorStop(0, look.light);
  body.addColorStop(0.38, look.base);
  body.addColorStop(0.82, look.base);
  body.addColorStop(1, look.dark);
  traceBodyPath(ctx, cx, cy, r);
  ctx.fillStyle = body;
  ctx.fill();

  // Surface details clipped to the fruit body.
  ctx.save();
  traceBodyPath(ctx, cx, cy, r);
  ctx.clip();

  // Rotate surface patterns around the fruit centre so rolling is visible.
  ctx.save();
  if (angle !== 0) {
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.translate(-cx, -cy);
  }

  if (tier === 2) {
    // Individual grape berries inside the cluster: soft seams and tiny glints.
    for (const [bx, by, br] of GRAPE_BERRIES) {
      const gx = cx + bx * r;
      const gy = cy + by * r;
      const gr = br * r;
      ctx.strokeStyle = 'rgba(45, 16, 92, 0.24)';
      ctx.lineWidth = Math.max(0.8, r * 0.035);
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.beginPath();
      ctx.ellipse(gx - gr * 0.28, gy - gr * 0.34, gr * 0.32, gr * 0.17, -0.55, 0, TAU);
      ctx.fill();
    }
  } else if (look.pattern === 'stripes') {
    ctx.save();
    ctx.globalAlpha *= 0.36;
    ctx.strokeStyle = look.accent;
    ctx.lineWidth = r * 0.125;
    ctx.lineCap = 'round';
    for (const offset of [-0.64, -0.3, 0.3, 0.64]) {
      ctx.beginPath();
      ctx.moveTo(cx + offset * r * 0.7, cy - r * 1.1);
      ctx.quadraticCurveTo(cx + offset * r * 1.5, cy, cx + offset * r * 0.7, cy + r * 1.1);
      ctx.stroke();
    }
    ctx.restore();
  } else if (look.pattern === 'seeds') {
    ctx.save();
    ctx.globalAlpha *= 0.88;
    ctx.fillStyle = look.accent;
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        const sx = cx + (col - 2 + (row % 2) * 0.5) * r * 0.3;
        const sy = cy + (row - 1.65) * r * 0.25;
        if (Math.hypot(sx - cx, sy - cy) > r * 0.86) continue;
        const fx = sx - cx;
        const fy = sy - (cy + r * 0.08);
        if ((fx * fx) / (0.38 * r * 0.38 * r) + (fy * fy) / (0.34 * r * 0.34 * r) < 1) continue;
        ctx.beginPath();
        ctx.ellipse(sx, sy, r * 0.04, r * 0.072, 0.2, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (look.pattern === 'citrus') {
    ctx.save();
    ctx.globalAlpha *= 0.32;
    ctx.fillStyle = look.dark;
    for (let i = 0; i < 20; i += 1) {
      const dotAngle = i * 2.399 + 0.4;
      const dist = Math.sqrt((i + 1) / 21) * r * 0.8;
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(dotAngle) * dist,
        cy + Math.sin(dotAngle) * dist,
        r * (i % 3 === 0 ? 0.04 : 0.03),
        0,
        TAU,
      );
      ctx.fill();
    }
    ctx.restore();
  } else if (look.pattern === 'crease') {
    ctx.save();
    ctx.globalAlpha *= 0.38;
    ctx.strokeStyle = look.accent;
    ctx.lineWidth = r * 0.08;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.08, cy - r * 0.84);
    ctx.quadraticCurveTo(cx - r * 0.2, cy, cx + r * 0.14, cy + r * 0.88);
    ctx.stroke();
    ctx.restore();
  } else if (look.pattern === 'leaf') {
    // Subtle dimples for apple / pear texture.
    ctx.save();
    ctx.globalAlpha *= 0.24;
    ctx.fillStyle = look.light;
    for (let i = 0; i < 12; i += 1) {
      const dimpleAngle = i * 2.399;
      const dist = Math.sqrt((i + 1) / 13) * r * 0.72;
      ctx.beginPath();
      ctx.arc(
        cx + Math.cos(dimpleAngle) * dist,
        cy + Math.sin(dimpleAngle) * dist,
        r * 0.035,
        0,
        TAU,
      );
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  // Lower-right sphere shade for extra depth.
  const shade = ctx.createRadialGradient(
    cx - r * 0.3,
    cy - r * 0.34,
    r * 0.36,
    cx + r * 0.05,
    cy + r * 0.08,
    r * 1.05,
  );
  shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx - r * 1.3, cy - r * 1.3, r * 2.6, r * 2.6);

  // Glossy specular highlights (kept anchored in screen space, clipped to the body).
  ctx.save();
  ctx.translate(cx - r * 0.34, cy - r * 0.42);
  ctx.rotate(-0.62);
  const shine = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.34);
  shine.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
  shine.addColorStop(0.55, 'rgba(255, 255, 255, 0.28)');
  shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = shine;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.34, r * 0.2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(cx - r * 0.08, cy - r * 0.62, r * 0.065, 0, TAU);
  ctx.fill();

  // Thin rim light along the lower-right edge.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, r * 0.055);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.955, Math.PI * 0.08, Math.PI * 0.46);
  ctx.stroke();
  ctx.restore();

  // Leafy crowns and blossoms sit on top of the body edge.
  drawFrontFlair(ctx, tier, look, cx, cy, r, angle);

  // Cute face — it rotates with the fruit so you can read the roll and weight.
  drawFace(ctx, tier, cx, cy, r, angle);

  // A little star twinkle adds sparkle without rotating the lighting.
  drawTwinkle(ctx, cx + r * 0.55, cy - r * 0.55, r * 0.14, 'rgba(255, 255, 240, 0.82)', 0.2);

  ctx.restore();
}

/** Draw a fruit into a small square canvas (React icon). */
export function drawFruitIcon(canvas: HTMLCanvasElement, tier: number, size: number): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  drawFruit(ctx, tier, size / 2, size * 0.57, size * 0.33, { shadow: true });
}

// ---------------------------------------------------------------------------
// Main jar renderer
// ---------------------------------------------------------------------------

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  color: string;
  gravity: number;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  life: number;
  width: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  life: number;
  size: number;
}

export interface MergeDrawModel {
  fruits: FruitBody[];
  aimX: number;
  currentTier: number;
  canDrop: boolean;
  danger: number;
  gameOver: boolean;
  tierRadii: number[];
}

export class MergeRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly resizeObserver: ResizeObserver;
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private texts: FloatText[] = [];
  private time = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not create a 2D canvas for Fruit Merge.');
    this.ctx = ctx;
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  clearEffects(): void {
    this.particles = [];
    this.rings = [];
    this.texts = [];
  }

  /** Spawn sparkles, a merge ring and a floating score popup for one engine event. */
  addMergeEvent(event: MergeEvent, points: number): void {
    const look = FRUITS[Math.min(TIER_COUNT - 1, Math.max(0, event.tier))];
    const pop = event.kind === 1;
    const colors = pop
      ? [look.light, look.base, '#ffe36e', '#ff7a59']
      : [look.light, look.base, look.accent, '#ffffff'];

    this.rings.push({
      x: event.x,
      y: event.y,
      radius: 12,
      color: look.light,
      age: 0,
      life: pop ? 0.62 : 0.44,
      width: pop ? 8 : 5,
    });
    if (pop) {
      this.rings.push({
        x: event.x,
        y: event.y,
        radius: 20,
        color: '#ffe36e',
        age: -0.08,
        life: 0.72,
        width: 4,
      });
    }

    const count = pop ? 26 : 9 + event.tier * 2;
    for (let i = 0; i < count; i += 1) {
      const angle = rand(0, TAU);
      const speed = pop ? rand(80, 320) : rand(45, 170);
      this.particles.push({
        x: event.x + rand(-8, 8),
        y: event.y + rand(-8, 8),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - rand(20, 90),
        age: 0,
        life: rand(0.38, 0.85),
        size: pop ? rand(2.5, 6) : rand(1.8, 4.4),
        color: colors[Math.floor(Math.random() * colors.length)],
        gravity: rand(260, 420),
      });
    }

    this.texts.push({
      x: Math.min(JAR_WIDTH - 44, Math.max(44, event.x)),
      y: Math.max(40, event.y - 12),
      text: `+${points}`,
      color: pop ? '#ffe36e' : '#f6efe4',
      age: 0,
      life: 0.95,
      size: pop ? 30 : 21 + Math.min(6, event.tier),
    });
  }

  private drawBackground(ctx: CanvasRenderingContext2D, model: MergeDrawModel): void {
    const bg = ctx.createLinearGradient(0, 0, 0, JAR_HEIGHT);
    bg.addColorStop(0, '#241d35');
    bg.addColorStop(0.45, '#181424');
    bg.addColorStop(1, '#100d18');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, JAR_WIDTH, JAR_HEIGHT);

    // Soft top spotlight so the drop zone is readable.
    const glow = ctx.createRadialGradient(JAR_WIDTH / 2, -20, 10, JAR_WIDTH / 2, 30, 300);
    glow.addColorStop(0, 'rgba(255, 190, 120, 0.18)');
    glow.addColorStop(0.55, 'rgba(255, 140, 120, 0.06)');
    glow.addColorStop(1, 'rgba(255, 140, 120, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, JAR_WIDTH, 330);

    // Faint inner vignette on the sides.
    const side = ctx.createLinearGradient(0, 0, JAR_WIDTH, 0);
    side.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    side.addColorStop(0.12, 'rgba(0, 0, 0, 0)');
    side.addColorStop(0.88, 'rgba(0, 0, 0, 0)');
    side.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, JAR_WIDTH, JAR_HEIGHT);

    // Danger wash above the overflow line.
    if (model.danger > 0.01) {
      const wash = ctx.createLinearGradient(0, 0, 0, OVERFLOW_Y + 46);
      wash.addColorStop(0, `rgba(255, 96, 78, ${0.24 * model.danger})`);
      wash.addColorStop(0.65, `rgba(255, 96, 78, ${0.09 * model.danger})`);
      wash.addColorStop(1, 'rgba(255, 96, 78, 0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, JAR_WIDTH, OVERFLOW_Y + 46);
    }

    // Overflow line.
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);
    const dangerVisible = model.danger > 0.02;
    ctx.save();
    ctx.setLineDash([9, 9]);
    ctx.lineDashOffset = dangerVisible ? -this.time * 36 : 0;
    ctx.lineWidth = dangerVisible ? 2.4 : 1.6;
    ctx.strokeStyle = dangerVisible
      ? `rgba(255, 112, 92, ${0.55 + 0.4 * pulse * model.danger})`
      : 'rgba(246, 239, 228, 0.2)';
    ctx.beginPath();
    ctx.moveTo(16, OVERFLOW_Y);
    ctx.lineTo(JAR_WIDTH - 16, OVERFLOW_Y);
    ctx.stroke();
    ctx.restore();

    // Small "LIMIT" tag on the line.
    ctx.save();
    ctx.font = `700 9px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = dangerVisible ? '#ff9d8f' : 'rgba(246, 239, 228, 0.44)';
    ctx.fillText(dangerVisible ? 'DANGER' : 'LIMIT', JAR_WIDTH - 48, OVERFLOW_Y - 11);
    ctx.restore();
  }

  private drawAim(
    ctx: CanvasRenderingContext2D,
    model: MergeDrawModel,
  ): void {
    if (model.gameOver) return;
    const radius = model.tierRadii[model.currentTier] ?? 20;
    const aimX = Math.min(JAR_WIDTH - radius, Math.max(radius, model.aimX));

    ctx.save();
    ctx.strokeStyle = 'rgba(246, 239, 228, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 9]);
    ctx.beginPath();
    ctx.moveTo(aimX, OVERFLOW_Y + 6);
    ctx.lineTo(aimX, JAR_HEIGHT - 14);
    ctx.stroke();
    ctx.setLineDash([]);

    // Downward chevron just below the line.
    ctx.fillStyle = 'rgba(246, 239, 228, 0.45)';
    ctx.beginPath();
    ctx.moveTo(aimX - 8, OVERFLOW_Y + 16);
    ctx.lineTo(aimX + 8, OVERFLOW_Y + 16);
    ctx.lineTo(aimX, OVERFLOW_Y + 27);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Preview fruit in the holding area above the limit line.
    const bob = model.canDrop ? Math.sin(this.time * 3.2) * 2 : 0;
    const previewY = OVERFLOW_Y - radius - 8 + bob;
    drawFruit(ctx, model.currentTier, aimX, previewY, radius, {
      shadow: true,
      alpha: model.canDrop ? 1 : 0.62,
    });
  }

  private drawEffects(ctx: CanvasRenderingContext2D, dt: number): void {
    // Rings
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i];
      ring.age += dt;
      if (ring.age < 0) continue;
      const t = ring.age / ring.life;
      if (t >= 1) {
        this.rings.splice(i, 1);
        continue;
      }
      const eased = easeOutCubic(t);
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.width * (1 - t * 0.65);
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius + eased * (90 + ring.radius * 1.8), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const t = p.age / p.life;
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - t * 0.45), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Floating points
    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const float = this.texts[i];
      float.age += dt;
      if (float.age >= float.life) {
        this.texts.splice(i, 1);
        continue;
      }
      const t = float.age / float.life;
      const rise = easeOutCubic(t) * 44;
      const scale = t < 0.18 ? 0.72 + (t / 0.18) * 0.38 : 1.1 - Math.min(0.1, (t - 0.18) * 0.25);
      ctx.save();
      ctx.globalAlpha = t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1;
      ctx.translate(float.x, float.y - rise);
      ctx.scale(scale, scale);
      ctx.font = `800 ${float.size}px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(14, 13, 19, 0.78)';
      ctx.strokeText(float.text, 0, 0);
      ctx.fillStyle = float.color;
      ctx.fillText(float.text, 0, 0);
      ctx.restore();
    }
  }

  draw(model: MergeDrawModel, dt: number): void {
    this.time += dt;
    const ctx = this.ctx;
    const { width, height } = this.canvas;
    if (width < 2 || height < 2) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(width / JAR_WIDTH, 0, 0, height / JAR_HEIGHT, 0, 0);

    // Glass jar body
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, JAR_WIDTH, JAR_HEIGHT);
    ctx.clip();

    this.drawBackground(ctx, model);

    // Settled fruits (oldest to newest)
    for (const fruit of model.fruits) {
      drawFruit(ctx, fruit.tier, fruit.x, fruit.y, fruit.radius, { angle: fruit.angle });
    }

    this.drawEffects(ctx, dt);

    // Held fruit + aim guide are drawn last so they stay crisp above effects.
    if (!model.gameOver) this.drawAim(ctx, model);

    // If the pile is in the danger zone, repeat the warning line above the fruit.
    if (model.danger > 0.02) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 7);
      ctx.save();
      ctx.setLineDash([9, 9]);
      ctx.lineDashOffset = -this.time * 36;
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = `rgba(255, 120, 98, ${0.35 + 0.45 * pulse * model.danger})`;
      ctx.beginPath();
      ctx.moveTo(16, OVERFLOW_Y);
      ctx.lineTo(JAR_WIDTH - 16, OVERFLOW_Y);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle glass gloss strip on the left edge.
    const gloss = ctx.createLinearGradient(0, 0, 44, 0);
    gloss.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 42, 34, JAR_HEIGHT - 96);

    ctx.restore();

    // Glass rim / edge
    ctx.save();
    ctx.beginPath();
    ctx.rect(2.5, 2.5, JAR_WIDTH - 5, JAR_HEIGHT - 5);
    const rim = ctx.createLinearGradient(0, 0, JAR_WIDTH, JAR_HEIGHT);
    rim.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    rim.addColorStop(0.35, 'rgba(255, 255, 255, 0.12)');
    rim.addColorStop(0.75, 'rgba(255, 255, 255, 0.08)');
    rim.addColorStop(1, 'rgba(255, 255, 255, 0.26)');
    ctx.strokeStyle = rim;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();

    if (model.gameOver) {
      ctx.save();
      ctx.fillStyle = 'rgba(14, 13, 19, 0.45)';
      ctx.fillRect(0, 0, JAR_WIDTH, JAR_HEIGHT);
      ctx.restore();
    }
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.clearEffects();
  }
}
