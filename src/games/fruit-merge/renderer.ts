import { FRUITS, TIER_COUNT } from './fruitCatalog';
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

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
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
  ctx.ellipse(0, 0, size, size * 0.46, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.lineWidth = Math.max(1, size * 0.1);
  ctx.beginPath();
  ctx.moveTo(-size * 0.72, 0);
  ctx.lineTo(size * 0.72, 0);
  ctx.stroke();
  ctx.restore();
}

function drawStem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  r: number,
  color: string,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.11);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, topY + r * 0.24);
  ctx.quadraticCurveTo(cx + r * 0.04, topY - r * 0.04, cx + r * 0.16, topY - r * 0.14);
  ctx.stroke();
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

  // Stem/leaf peeking out from behind the top of the fruit; they roll with the fruit.
  if (look.pattern === 'stem' || look.pattern === 'seeds' || look.pattern === 'leaf') {
    ctx.save();
    if (angle !== 0) {
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.translate(-cx, -cy);
    }
    drawStem(ctx, cx, cy - r, r, look.pattern === 'stem' ? look.leaf : '#7a4a2a');
    drawLeaf(ctx, cx + r * 0.26, cy - r * 0.98, r * 0.34, -0.45, look.leaf);
    ctx.restore();
  }

  // Sphere body: radial light from the top-left, deeper colour around the bottom-right.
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
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();

  // Surface details clipped to the fruit body.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.995, 0, TAU);
  ctx.clip();

  // Rotate surface patterns around the fruit centre so rolling is visible.
  ctx.save();
  if (angle !== 0) {
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.translate(-cx, -cy);
  }

  if (look.pattern === 'stripes') {
    ctx.strokeStyle = look.accent;
    ctx.globalAlpha *= 0.34;
    ctx.lineWidth = r * 0.13;
    ctx.lineCap = 'round';
    for (const offset of [-0.58, -0.2, 0.2, 0.58]) {
      ctx.beginPath();
      ctx.moveTo(cx + offset * r * 0.7, cy - r * 1.1);
      ctx.quadraticCurveTo(cx + offset * r * 1.6, cy, cx + offset * r * 0.7, cy + r * 1.1);
      ctx.stroke();
    }
    ctx.globalAlpha = alpha * (ctx.globalAlpha / Math.max(alpha, 0.0001));
    ctx.globalAlpha = alpha;
  } else if (look.pattern === 'seeds') {
    ctx.fillStyle = look.accent;
    ctx.globalAlpha *= 0.85;
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        const sx = cx + (col - 2 + (row % 2) * 0.5) * r * 0.3;
        const sy = cy + (row - 1.4) * r * 0.27;
        if (Math.hypot(sx - cx, sy - cy) < r * 0.82) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, r * 0.042, r * 0.075, 0.2, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = alpha;
  } else if (look.pattern === 'citrus') {
    ctx.globalAlpha *= 0.3;
    ctx.fillStyle = look.dark;
    for (let i = 0; i < 18; i += 1) {
      const angle = i * 2.399 + 0.4;
      const dist = Math.sqrt(i / 18) * r * 0.82;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, r * 0.035, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
  } else if (look.pattern === 'crease') {
    ctx.strokeStyle = look.accent;
    ctx.globalAlpha *= 0.42;
    ctx.lineWidth = r * 0.085;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.08, cy - r * 0.82);
    ctx.quadraticCurveTo(cx - r * 0.24, cy, cx + r * 0.12, cy + r * 0.86);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  } else if (look.pattern === 'leaf') {
    // Subtle dimples for apple / pear texture.
    ctx.globalAlpha *= 0.25;
    ctx.fillStyle = look.light;
    for (let i = 0; i < 10; i += 1) {
      const angle = i * 2.399;
      const dist = Math.sqrt((i + 1) / 11) * r * 0.72;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist, r * 0.04, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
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
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Cute face — it rotates with the fruit so you can read the roll and weight.
  if (r >= 12) {
    ctx.save();
    if (angle !== 0) {
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.translate(-cx, -cy);
    }
    const eyeY = cy - r * 0.02;
    const eyeDx = r * 0.27;
    const eyeR = r * 0.1;
    ctx.fillStyle = '#2b1526';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + dir * eyeDx, eyeY, eyeR, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(cx + dir * eyeDx - eyeR * 0.32, eyeY - eyeR * 0.36, eyeR * 0.34, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2b1526';
    }
    // Blush
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + dir * r * 0.45, cy + r * 0.18, r * 0.12, r * 0.075, 0, 0, TAU);
      ctx.fill();
    }
    // Smile
    ctx.strokeStyle = '#2b1526';
    ctx.lineWidth = Math.max(1.2, r * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.14, r * 0.2, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
    ctx.restore();
  }

  // Glossy specular highlights.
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
    roundRectPath(ctx, 0, 0, JAR_WIDTH, JAR_HEIGHT, 34);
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

    // Rounded rim / glass edge
    ctx.save();
    roundRectPath(ctx, 2.5, 2.5, JAR_WIDTH - 5, JAR_HEIGHT - 5, 32);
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
      roundRectPath(ctx, 0, 0, JAR_WIDTH, JAR_HEIGHT, 34);
      ctx.fillStyle = 'rgba(14, 13, 19, 0.45)';
      ctx.fill();
      ctx.restore();
    }
  }

  dispose(): void {
    this.resizeObserver.disconnect();
    this.clearEffects();
  }
}
