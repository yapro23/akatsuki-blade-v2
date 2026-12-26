import {
  CloneActor,
  DomainRuntime,
  FighterConfig,
  FighterId,
  FighterRuntime,
  FighterState,
  GROUND_Y,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  RaidMinion,
  RibbonNode,
  SummonRuntime,
} from './types';
import { getFighterConfig } from './fighters';

const BUF_W = 156;
const BUF_H = 120;
const ORIGIN_X = 72;
const ORIGIN_Y = 104;

let spriteBuf: HTMLCanvasElement | null = null;
let spriteCtx: CanvasRenderingContext2D | null = null;
let outlineBuf: HTMLCanvasElement | null = null;
let outlineCtx: CanvasRenderingContext2D | null = null;

function ensureBuffers() {
  if (!spriteBuf && typeof document !== 'undefined') {
    spriteBuf = document.createElement('canvas');
    spriteBuf.width = BUF_W;
    spriteBuf.height = BUF_H;
    spriteCtx = spriteBuf.getContext('2d');
    if (spriteCtx) spriteCtx.imageSmoothingEnabled = false;

    outlineBuf = document.createElement('canvas');
    outlineBuf.width = BUF_W;
    outlineBuf.height = BUF_H;
    outlineCtx = outlineBuf.getContext('2d');
    if (outlineCtx) outlineCtx.imageSmoothingEnabled = false;
  }
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function drawLinePixels(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: string
) {
  const ix0 = Math.round(x0);
  const iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const steps = Math.max(dx, dy, 1);
  const tPx = Math.max(1, Math.round(thickness));
  const half = Math.floor(tPx / 2);
  ctx.fillStyle = color;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(ix0 + (ix1 - ix0) * t);
    const y = Math.round(iy0 + (iy1 - iy0) * t);
    ctx.fillRect(x - half, y - half, tPx, tPx);
  }
}

function drawFilledCirclePx(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string) {
  ctx.fillStyle = color;
  const ir = Math.round(r);
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  for (let dy = -ir; dy <= ir; dy++) {
    const span = Math.floor(Math.sqrt(ir * ir - dy * dy));
    ctx.fillRect(icx - span, icy + dy, span * 2 + 1, 1);
  }
}

function drawTriPx(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string
) {
  const pts: [number, number][] = [
    [Math.round(x0), Math.round(y0)],
    [Math.round(x1), Math.round(y1)],
    [Math.round(x2), Math.round(y2)],
  ];
  pts.sort((a, b) => a[1] - b[1]);
  const [ax, ay] = pts[0];
  const [bx, by] = pts[1];
  const [cx, cy] = pts[2];
  ctx.fillStyle = color;
  if (ay === cy) {
    const minX = Math.min(ax, bx, cx);
    const maxX = Math.max(ax, bx, cx);
    ctx.fillRect(minX, ay, maxX - minX + 1, 1);
    return;
  }
  const totalH = cy - ay;
  for (let y = ay; y <= cy; y++) {
    const xAC = ax + (cx - ax) * ((y - ay) / totalH);
    const xOther =
      y < by
        ? by === ay
          ? ax
          : ax + (bx - ax) * ((y - ay) / (by - ay))
        : cy === by
          ? bx
          : bx + (cx - bx) * ((y - by) / (cy - by));
    const minX = Math.round(Math.min(xAC, xOther));
    const maxX = Math.round(Math.max(xAC, xOther));
    ctx.fillRect(minX, y, Math.max(1, maxX - minX + 1), 1);
  }
}

function drawQuadPx(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  color: string
) {
  drawTriPx(ctx, x0, y0, x1, y1, x2, y2, color);
  drawTriPx(ctx, x0, y0, x2, y2, x3, y3, color);
}

function solveJoint(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  bendX: number,
  bendY: number
): [number, number] {
  return [(x0 + x1) * 0.5 + bendX, (y0 + y1) * 0.5 + bendY];
}

function drawTaperedLimbPx(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r0: number,
  r1: number,
  color: string,
  shadowColor?: string,
  hiColor?: string
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  drawQuadPx(
    ctx,
    x0 + nx * r0,
    y0 + ny * r0,
    x0 - nx * r0,
    y0 - ny * r0,
    x1 - nx * r1,
    y1 - ny * r1,
    x1 + nx * r1,
    y1 + ny * r1,
    color
  );
  drawFilledCirclePx(ctx, x0, y0, Math.max(1, r0 - 0.15), color);
  drawFilledCirclePx(ctx, x1, y1, Math.max(1, r1 - 0.15), color);

  // Consistent top-right anime key lighting
  const sign = ny - nx * 0.45 >= 0 ? 1 : -1;
  if (shadowColor && Math.max(r0, r1) >= 2) {
    const s0 = r0 * 0.45;
    const s1 = r1 * 0.45;
    drawQuadPx(
      ctx,
      x0 + nx * sign * (r0 - s0),
      y0 + ny * sign * (r0 - s0),
      x0 + nx * sign * r0,
      y0 + ny * sign * r0,
      x1 + nx * sign * r1,
      y1 + ny * sign * r1,
      x1 + nx * sign * (r1 - s1),
      y1 + ny * sign * (r1 - s1),
      shadowColor
    );
  }
  if (hiColor && Math.max(r0, r1) >= 2.2) {
    const h0 = Math.max(0.85, r0 * 0.3);
    const h1 = Math.max(0.85, r1 * 0.3);
    drawQuadPx(
      ctx,
      x0 - nx * sign * (r0 - h0),
      y0 - ny * sign * (r0 - h0),
      x0 - nx * sign * r0,
      y0 - ny * sign * r0,
      x1 - nx * sign * r1,
      y1 - ny * sign * r1,
      x1 - nx * sign * (r1 - h1),
      y1 - ny * sign * (r1 - h1),
      hiColor
    );
  }
}

function drawSpikeLock(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  tx: number,
  ty: number,
  halfW: number,
  baseCol: string,
  hiCol?: string,
  shadowCol?: string
) {
  const dx = tx - bx;
  const dy = ty - by;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const lx = bx + nx * halfW;
  const ly = by + ny * halfW;
  const rx = bx - nx * halfW;
  const ry = by - ny * halfW;
  drawTriPx(ctx, lx, ly, rx, ry, tx, ty, baseCol);
  if (shadowCol) {
    const sx = bx + nx * halfW * 0.15;
    const sy = by + ny * halfW * 0.15;
    drawTriPx(ctx, lx, ly, sx, sy, tx, ty, shadowCol);
  }
  if (hiCol) {
    const hx = bx - nx * halfW * 0.25;
    const hy = by - ny * halfW * 0.25;
    const htx = bx + dx * 0.85;
    const hty = by + dy * 0.85;
    drawTriPx(ctx, hx, hy, rx, ry, htx, hty, hiCol);
  }
}

function drawShoePx(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  upperCol: string,
  soleCol: string,
  accentCol: string,
  bootTall = false,
  strapCol?: string
) {
  const x = Math.round(fx);
  const y = Math.round(fy);
  if (bootTall) {
    // Tall athletic combat/Saiyan boot with angled toe & ankle guard
    drawQuadPx(ctx, x - 3, y - 9, x + 3, y - 9, x + 3, y - 3, x - 4, y - 3, upperCol);
    px(ctx, x - 3, y - 9, 6, 2, accentCol);
    px(ctx, x - 3, y - 7, 2, 4, '#00000028');
  }
  // Angled sneaker/sandal upper + crisp sculpted toe box
  drawQuadPx(ctx, x - 4, y - 5, x + 3, y - 5, x + 7, y - 2, x - 4, y - 2, upperCol);
  px(ctx, x + 2, y - 4, 4, 2, accentCol);
  if (strapCol) {
    px(ctx, x - 3, y - 5, 5, 1, strapCol);
    px(ctx, x + 1, y - 4, 1, 2, strapCol);
  }
  // Sole edge
  px(ctx, x - 4, y - 2, 11, 2, soleCol);
  px(ctx, x - 4, y - 2, 3, 2, '#09090b');
}

function drawAnimeEyePx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  irisCol: string,
  lashCol: string,
  browCol: string,
  browSlant: number,
  facingRight: boolean,
  glowCol?: string
) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  // Subtle eyelid shadow above eye
  px(ctx, ix - 1, iy - 1, w + 2, 1, '#00000033');
  // Sclera
  px(ctx, ix, iy, w, h, '#f8fafc');
  // Upper lash line (heavier & slightly winged)
  px(ctx, ix - (facingRight ? 0 : 1), iy - 1, w + 1, 1, lashCol);
  if (facingRight) {
    px(ctx, ix + w - 1, iy, 1, 1, lashCol);
  } else {
    px(ctx, ix, iy, 1, 1, lashCol);
  }
  // Iris & pupil
  const irisW = Math.max(2, Math.round(w * 0.45));
  const irisX = facingRight ? ix + w - irisW - 1 : ix + 1;
  px(ctx, irisX, iy, irisW, h, irisCol);
  if (h >= 3 && irisW >= 2) {
    px(ctx, irisX + (facingRight ? 1 : 0), iy + 1, Math.max(1, irisW - 1), h - 2, lashCol);
  }
  // Crisp white catchlight pixel
  px(ctx, irisX, iy, 1, 1, '#ffffff');
  if (glowCol) {
    px(ctx, irisX, iy + h - 1, irisW, 1, glowCol);
  }
  // Fierce angled eyebrow
  drawLinePixels(
    ctx,
    ix - 1,
    iy - 3 + (facingRight ? 0 : browSlant),
    ix + w,
    iy - 3 + (facingRight ? browSlant : 0),
    Math.max(1, Math.floor(h * 0.42)),
    browCol
  );
}

function shadeHex(hex: string, factor: number): string {
  if (!hex || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;
  const full =
    hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(1, 3), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(3, 5), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(full.slice(5, 7), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

interface Pose {
  torsoX: number;
  torsoY: number;
  lean: number;
  headX: number;
  headY: number;
  backFootX: number;
  backFootY: number;
  frontFootX: number;
  frontFootY: number;
  backHandX: number;
  backHandY: number;
  frontHandX: number;
  frontHandY: number;
  weaponAngle: number;
  weaponLen: number;
  weaponStyle: 'normal' | 'raised' | 'slash' | 'thrust';
  smear?: {
    startAngle: number;
    endAngle: number;
    radius: number;
    thickness: number;
    color: string;
    bright: string;
    cx: number;
    cy: number;
  };
  eyeGlint?: boolean;
}

function hasSword(id: FighterId): boolean {
  return (
    id === 'ichigo' ||
    id === 'sasuke' ||
    id === 'yuta' ||
    id === 'zoro' ||
    id === 'madara' ||
    id === 'toji' ||
    id === 'tanjiro' ||
    id === 'levi' ||
    id === 'aizen' ||
    id === 'jinwoo' ||
    id === 'rengoku' ||
    id === 'escanor'
  );
}

type StanceStyle =
  | 'martial'
  | 'aloof'
  | 'swordsman'
  | 'heavy'
  | 'assassin'
  | 'brawler'
  | 'monarch'
  | 'proud'
  | 'agile';

interface BodyProfile {
  shoulderW: number;
  waistW: number;
  torsoH: number;
  armR: number;
  legR: number;
  hipY: number;
  jawW: number;
  neckW: number;
  stance: StanceStyle;
  baggyLegs?: boolean;
  bareArms?: boolean;
  bareTorso?: boolean;
}

const DEFAULT_PROFILE: BodyProfile = {
  shoulderW: 9,
  waistW: 6,
  torsoH: 13,
  armR: 3.5,
  legR: 4.5,
  hipY: -22,
  jawW: 6.2,
  neckW: 3,
  stance: 'martial',
};

const BODY_PROFILES: Record<FighterId, BodyProfile> = {
  goku:     { shoulderW: 10.2, waistW: 6.3, torsoH: 13.5, armR: 4.0, legR: 4.8, hipY: -22, jawW: 6.3, neckW: 3.3, stance: 'martial', baggyLegs: true, bareArms: true },
  naruto:   { shoulderW: 8.6,  waistW: 5.8, torsoH: 12.2, armR: 3.3, legR: 4.2, hipY: -21, jawW: 6.0, neckW: 2.9, stance: 'agile' },
  luffy:    { shoulderW: 8.4,  waistW: 5.5, torsoH: 12.4, armR: 3.3, legR: 4.1, hipY: -21, jawW: 6.1, neckW: 2.8, stance: 'brawler', bareArms: true, bareTorso: true },
  ichigo:   { shoulderW: 9.2,  waistW: 5.8, torsoH: 13.8, armR: 3.5, legR: 4.7, hipY: -24, jawW: 6.0, neckW: 3.0, stance: 'swordsman', baggyLegs: true },
  sasuke:   { shoulderW: 8.6,  waistW: 5.4, torsoH: 12.8, armR: 3.2, legR: 4.2, hipY: -22, jawW: 5.8, neckW: 2.8, stance: 'swordsman' },
  megumi:   { shoulderW: 8.5,  waistW: 5.5, torsoH: 13.0, armR: 3.2, legR: 4.3, hipY: -22, jawW: 5.8, neckW: 2.8, stance: 'aloof' },
  yuta:     { shoulderW: 8.4,  waistW: 5.3, torsoH: 12.8, armR: 3.1, legR: 4.1, hipY: -22, jawW: 5.7, neckW: 2.7, stance: 'swordsman' },
  itachi:   { shoulderW: 8.8,  waistW: 5.5, torsoH: 13.4, armR: 3.2, legR: 4.3, hipY: -23, jawW: 5.8, neckW: 2.8, stance: 'monarch' },
  sukuna:   { shoulderW: 10.6, waistW: 6.5, torsoH: 14.0, armR: 4.2, legR: 4.8, hipY: -23, jawW: 6.5, neckW: 3.4, stance: 'monarch', baggyLegs: true, bareArms: true, bareTorso: true },
  gojo:     { shoulderW: 9.2,  waistW: 5.4, torsoH: 14.2, armR: 3.3, legR: 4.4, hipY: -25, jawW: 5.8, neckW: 2.9, stance: 'aloof', baggyLegs: true },
  yuji:     { shoulderW: 9.4,  waistW: 6.0, torsoH: 12.6, armR: 3.7, legR: 4.4, hipY: -21, jawW: 6.2, neckW: 3.1, stance: 'martial' },
  zoro:     { shoulderW: 10.5, waistW: 6.5, torsoH: 13.6, armR: 4.1, legR: 4.6, hipY: -22, jawW: 6.5, neckW: 3.4, stance: 'swordsman', bareTorso: true },
  vegeta:   { shoulderW: 9.6,  waistW: 5.8, torsoH: 12.2, armR: 3.9, legR: 4.3, hipY: -20, jawW: 6.3, neckW: 3.2, stance: 'proud' },
  madara:   { shoulderW: 9.8,  waistW: 6.0, torsoH: 13.8, armR: 3.6, legR: 4.6, hipY: -23, jawW: 6.2, neckW: 3.1, stance: 'monarch' },
  toji:     { shoulderW: 11.2, waistW: 6.4, torsoH: 14.2, armR: 4.4, legR: 5.0, hipY: -24, jawW: 6.6, neckW: 3.5, stance: 'assassin', baggyLegs: true, bareArms: true },
  tanjiro:  { shoulderW: 8.5,  waistW: 5.6, torsoH: 12.2, armR: 3.3, legR: 4.3, hipY: -21, jawW: 5.9, neckW: 2.9, stance: 'swordsman', baggyLegs: true },
  levi:     { shoulderW: 8.0,  waistW: 5.1, torsoH: 11.6, armR: 3.1, legR: 3.9, hipY: -20, jawW: 5.6, neckW: 2.7, stance: 'assassin' },
  saitama:  { shoulderW: 9.4,  waistW: 5.9, torsoH: 13.2, armR: 3.5, legR: 4.4, hipY: -22, jawW: 6.0, neckW: 3.0, stance: 'brawler' },
  broly:    { shoulderW: 12.8, waistW: 7.8, torsoH: 16.0, armR: 5.0, legR: 5.8, hipY: -25, jawW: 7.2, neckW: 4.1, stance: 'heavy', baggyLegs: true, bareArms: true, bareTorso: true },
  aizen:    { shoulderW: 9.6,  waistW: 5.7, torsoH: 14.0, armR: 3.4, legR: 4.6, hipY: -24, jawW: 6.0, neckW: 3.0, stance: 'aloof', baggyLegs: true },
  killua:   { shoulderW: 7.6,  waistW: 4.9, torsoH: 11.4, armR: 2.9, legR: 3.8, hipY: -20, jawW: 5.4, neckW: 2.5, stance: 'assassin' },
  jinwoo:   { shoulderW: 9.5,  waistW: 5.5, torsoH: 14.2, armR: 3.4, legR: 4.5, hipY: -25, jawW: 5.8, neckW: 2.9, stance: 'aloof' },
  rengoku:  { shoulderW: 10.0, waistW: 6.2, torsoH: 13.6, armR: 3.8, legR: 4.7, hipY: -23, jawW: 6.4, neckW: 3.2, stance: 'swordsman', baggyLegs: true },
  escanor:  { shoulderW: 12.4, waistW: 7.4, torsoH: 15.8, armR: 4.8, legR: 5.4, hipY: -25, jawW: 7.0, neckW: 3.9, stance: 'heavy' },
  mahoraga: { shoulderW: 12.0, waistW: 7.0, torsoH: 15.0, armR: 4.6, legR: 5.2, hipY: -25, jawW: 6.8, neckW: 3.8, stance: 'heavy' },
  kenjaku:  { shoulderW: 9.8,  waistW: 5.8, torsoH: 14.0, armR: 3.6, legR: 4.6, hipY: -24, jawW: 6.0, neckW: 3.0, stance: 'aloof', baggyLegs: true },
  kaguya:   { shoulderW: 8.6,  waistW: 5.0, torsoH: 14.2, armR: 2.9, legR: 4.0, hipY: -24, jawW: 5.2, neckW: 2.5, stance: 'aloof', baggyLegs: true },
  pain:     { shoulderW: 9.8,  waistW: 5.6, torsoH: 14.4, armR: 3.5, legR: 4.5, hipY: -24, jawW: 5.9, neckW: 3.0, stance: 'aloof', baggyLegs: true },
};

function getBodyProfile(id: FighterId): BodyProfile {
  return BODY_PROFILES[id] ?? DEFAULT_PROFILE;
}

function computePose(config: FighterConfig, state: FighterState, frame: number): Pose {
  const id = config.id;
  const bp = getBodyProfile(id);
  const breatheRate = bp.stance === 'heavy' ? 0.09 : bp.stance === 'assassin' || bp.stance === 'agile' ? 0.19 : 0.13;
  const breathe = Math.round(Math.sin(frame * breatheRate) * (bp.stance === 'aloof' ? 1.0 : 1.5));
  const headBaseY = bp.hipY - bp.torsoH - 6;

  const basePose: Pose = {
    torsoX: 0,
    torsoY: bp.hipY + breathe,
    lean: 2,
    headX: 2,
    headY: headBaseY + breathe,
    backFootX: bp.stance === 'heavy' ? -12 : bp.stance === 'assassin' ? -11 : -9,
    backFootY: 0,
    frontFootX: bp.stance === 'heavy' ? 12 : bp.stance === 'assassin' ? 11 : 9,
    frontFootY: 0,
    backHandX: -7,
    backHandY: bp.hipY + 1 + breathe,
    frontHandX: 10,
    frontHandY: bp.hipY - 1 + breathe,
    weaponAngle:
      id === 'ichigo'
        ? -2.2
        : id === 'madara'
          ? -1.6
          : id === 'levi'
            ? -2.75
            : id === 'escanor'
              ? -1.25
              : id === 'rengoku'
                ? -0.55
                : id === 'zoro'
                  ? -0.25
                  : id === 'toji'
                    ? 0.25
                    : id === 'sasuke' || id === 'yuta' || id === 'tanjiro' || id === 'aizen' || id === 'jinwoo'
                      ? -0.35
                      : 0,
    weaponLen:
      id === 'ichigo'
        ? 41
        : id === 'escanor'
          ? 40
          : id === 'zoro'
            ? 34
            : id === 'tanjiro' || id === 'aizen' || id === 'rengoku'
              ? 32
              : id === 'levi'
                ? 25
                : id === 'toji' || id === 'jinwoo'
                  ? 23
                  : id === 'madara'
                    ? 27
                    : 29,
    weaponStyle: 'normal',
  };

  switch (state) {
    case 'idle': {
      const sway = Math.sin(frame * 0.08);
      const bob = Math.sin(frame * 0.16);
      if (id === 'gojo' || id === 'aizen' || id === 'jinwoo') {
        // Effortless tall sovereign posture — slightly angled chin, relaxed hand
        basePose.lean = -1;
        basePose.headX = 1;
        basePose.frontHandX = id === 'gojo' ? 6 : 9;
        basePose.frontHandY = bp.hipY - 2 + breathe;
        basePose.backHandX = -6;
        basePose.backHandY = bp.hipY + 2 + breathe;
        if (id === 'jinwoo') {
          basePose.frontHandX = 11;
          basePose.frontHandY = bp.hipY + 1 + breathe;
          basePose.weaponAngle = 0.2 + sway * 0.05;
        }
      } else if (id === 'madara' || id === 'itachi' || id === 'sukuna') {
        // Imperious warlord / monarch poise — arms folded near chest or one hand resting on obi
        basePose.lean = -1;
        basePose.headX = 0;
        basePose.frontHandX = 7;
        basePose.frontHandY = bp.hipY - 6 + breathe;
        basePose.backHandX = id === 'sukuna' ? -7 : 1;
        basePose.backHandY = id === 'sukuna' ? bp.hipY + 1 + breathe : bp.hipY - 5 + breathe;
        if (id === 'madara') {
          basePose.frontHandX = 10;
          basePose.frontHandY = bp.hipY - 4 + breathe;
          basePose.weaponAngle = -1.45 + sway * 0.05;
        }
      } else if (id === 'broly') {
        // Hunched roaring berserker titan stance
        basePose.lean = 5;
        basePose.torsoY = bp.hipY + 2 + breathe;
        basePose.headX = 5;
        basePose.headY = headBaseY + 3 + breathe;
        basePose.frontHandX = 14 + Math.round(sway);
        basePose.frontHandY = bp.hipY - 2 + breathe;
        basePose.backHandX = -12;
        basePose.backHandY = bp.hipY + 1 + breathe;
      } else if (id === 'escanor') {
        // Towering proud upright Lion's Sin stance holding Rhitta high
        basePose.lean = -2;
        basePose.headX = 0;
        basePose.frontHandX = 11;
        basePose.frontHandY = bp.hipY - 8 + breathe;
        basePose.backHandX = -9;
        basePose.backHandY = bp.hipY - 2 + breathe;
        basePose.weaponAngle = -1.35 + sway * 0.03;
      } else if (id === 'ichigo') {
        basePose.frontHandX = 8;
        basePose.frontHandY = bp.hipY - 5 + breathe;
        basePose.backHandX = -6;
        basePose.backHandY = bp.hipY + 1 + breathe;
        basePose.weaponAngle = -2.2 + sway * 0.04;
      } else if (id === 'levi' || id === 'killua' || id === 'toji') {
        // Low predatory assassin bounce with sharp ready hands
        basePose.lean = 6;
        basePose.torsoY = bp.hipY + 2 + Math.round(bob * 1.6);
        basePose.headX = 6;
        basePose.headY = headBaseY + 3 + Math.round(bob * 1.6);
        basePose.frontHandX = id === 'killua' ? 12 : 10;
        basePose.frontHandY = bp.hipY - 3 + Math.round(bob * 1.4);
        basePose.backHandX = -9;
        basePose.backHandY = bp.hipY - 1 + Math.round(bob * 1.4);
        if (id === 'levi') basePose.weaponAngle = -2.65 + sway * 0.06;
        if (id === 'toji') basePose.weaponAngle = 0.35 + sway * 0.06;
      } else if (id === 'zoro' || id === 'rengoku' || id === 'tanjiro') {
        // Grounded bladed swordsman stance
        basePose.lean = id === 'zoro' ? 4 : 3;
        basePose.frontFootX = 13;
        basePose.backFootX = -11;
        basePose.frontHandX = 11;
        basePose.frontHandY = bp.hipY - 4 + breathe;
        basePose.backHandX = -5;
        basePose.backHandY = bp.hipY - 2 + breathe;
        basePose.weaponAngle = id === 'rengoku' ? -0.6 + sway * 0.04 : id === 'zoro' ? -0.18 + sway * 0.05 : -0.4 + sway * 0.04;
      } else if (id === 'vegeta') {
        // Proud Saiyan Prince guard — fists clenched tight near chest
        basePose.lean = 1;
        basePose.frontHandX = 9;
        basePose.frontHandY = bp.hipY - 6 + breathe;
        basePose.backHandX = -5;
        basePose.backHandY = bp.hipY - 7 + breathe;
      } else if (id === 'saitama') {
        // Comically relaxed deadpan shrug
        basePose.lean = 0;
        basePose.frontHandX = 9;
        basePose.frontHandY = bp.hipY + 2 + breathe * 0.6;
        basePose.backHandX = -8;
        basePose.backHandY = bp.hipY + 2 + breathe * 0.6;
      } else {
        // Energetic martial arts bob (Goku, Naruto, Yuji, Luffy, Sasuke, Yuta, Megumi)
        const bounce = Math.round(bob * 1.4);
        basePose.torsoY = bp.hipY + bounce;
        basePose.headY = headBaseY + bounce;
        basePose.frontHandX = 12 + Math.round(sway);
        basePose.frontHandY = bp.hipY - 6 + bounce;
        basePose.backHandX = id === 'goku' || id === 'yuji' ? 4 - Math.round(sway) : -5;
        basePose.backHandY = bp.hipY - 3 + bounce;
      }
      return basePose;
    }

    case 'walk': {
      const speed = bp.stance === 'heavy' ? 0.2 : bp.stance === 'assassin' || bp.stance === 'agile' ? 0.34 : 0.28;
      const strideLen = bp.stance === 'heavy' ? 8.5 : bp.stance === 'aloof' ? 7.5 : 11;
      const phase = frame * speed;
      const stride = Math.sin(phase) * strideLen;
      const bob = Math.abs(Math.cos(phase)) * (bp.stance === 'heavy' ? -1.8 : -2.8);
      basePose.torsoY = bp.hipY + Math.round(bob);
      basePose.headY = headBaseY + Math.round(bob);
      basePose.lean = bp.stance === 'aloof' || bp.stance === 'monarch' ? 2 : bp.stance === 'assassin' ? 9 : 5;
      basePose.headX = basePose.lean;
      basePose.backFootX = -stride;
      basePose.backFootY = Math.min(0, -Math.cos(phase) * 4.2);
      basePose.frontFootX = stride;
      basePose.frontFootY = Math.min(0, Math.cos(phase) * 4.2);
      if (bp.stance === 'monarch' || bp.stance === 'aloof') {
        basePose.frontHandX = 8;
        basePose.backHandX = -6;
      } else {
        basePose.frontHandX = 11 + Math.round(stride * 0.35);
        basePose.backHandX = -9 - Math.round(stride * 0.35);
      }
      if (id === 'naruto' || id === 'sasuke' || id === 'levi') {
        basePose.backHandX = -13;
        basePose.backHandY = bp.hipY - 1;
      }
      return basePose;
    }

    case 'dash': {
      const isNinja = id === 'naruto' || id === 'sasuke' || id === 'itachi' || id === 'killua';
      basePose.lean = bp.stance === 'heavy' ? 9 : 13;
      basePose.torsoY = bp.hipY + 3;
      basePose.headX = basePose.lean - 1;
      basePose.headY = headBaseY + 6;
      basePose.backFootX = -17;
      basePose.backFootY = -2;
      basePose.frontFootX = 10;
      basePose.backHandX = -15;
      basePose.backHandY = bp.hipY;
      basePose.frontHandX = isNinja ? -16 : 15;
      basePose.frontHandY = isNinja ? bp.hipY + 2 : bp.hipY + 1;
      basePose.weaponAngle = id === 'levi' ? 2.95 : 2.7;
      basePose.eyeGlint = true;
      return basePose;
    }

    case 'backdash': {
      basePose.lean = -8;
      basePose.torsoY = bp.hipY + 1;
      basePose.headX = -6;
      basePose.headY = headBaseY + 3;
      basePose.backFootX = -12;
      basePose.backFootY = -4;
      basePose.frontFootX = 11;
      basePose.frontHandX = 11;
      basePose.frontHandY = bp.hipY - 4;
      return basePose;
    }

    case 'jump': {
      basePose.torsoY = bp.hipY - 1;
      basePose.headY = headBaseY - 1;
      basePose.lean = bp.stance === 'aloof' ? 1 : 4;
      basePose.backFootX = -8;
      basePose.backFootY = -6;
      basePose.frontFootX = 7;
      basePose.frontFootY = -11;
      basePose.frontHandX = 12;
      basePose.frontHandY = bp.hipY - 8;
      basePose.backHandX = -10;
      basePose.backHandY = bp.hipY - 2;
      return basePose;
    }

    case 'block': {
      basePose.lean = -2;
      basePose.torsoY = bp.hipY + 2;
      basePose.headX = -1;
      basePose.headY = headBaseY + 4;
      basePose.backFootX = -11;
      basePose.frontFootX = 10;
      basePose.frontHandX = 13;
      basePose.frontHandY = bp.hipY - 9;
      basePose.backHandX = 9;
      basePose.backHandY = bp.hipY - 3;
      basePose.weaponAngle = -1.45;
      basePose.weaponStyle = 'raised';
      return basePose;
    }

    case 'm1_1':
    case 'm1_2':
    case 'm1_3':
    case 'm1_4': {
      const m = config.moves[state];
      const isFinisher = state === 'm1_4';
      const powerReach = bp.stance === 'heavy' ? 4 : 0;
      if (frame < m.startup) {
        basePose.lean = isFinisher ? -8 : -3;
        basePose.frontHandX = -6;
        basePose.frontHandY = state === 'm1_2' ? bp.hipY + 4 : bp.hipY - 12;
        basePose.weaponAngle = state === 'm1_2' ? 2.4 : -2.25;
      } else if (frame < m.startup + m.active) {
        basePose.lean = isFinisher ? 14 : 9;
        basePose.headX = isFinisher ? 11 : 7;
        basePose.frontFootX = isFinisher ? 19 : 14;
        if (isFinisher) basePose.frontFootY = bp.stance === 'heavy' ? -4 : -10;
        basePose.frontHandX = (isFinisher ? 24 : 21) + powerReach;
        basePose.frontHandY = state === 'm1_3' ? bp.hipY - 13 : state === 'm1_2' ? bp.hipY - 2 : bp.hipY - 7;
        basePose.weaponAngle = state === 'm1_3' ? -0.6 : 0.1;
        basePose.weaponStyle = 'slash';
        basePose.eyeGlint = isFinisher;
        basePose.smear = {
          cx: 12,
          cy: bp.hipY - 6,
          radius: m.reachX - (isFinisher ? 4 : 9),
          thickness: isFinisher ? (bp.stance === 'heavy' ? 18 : 15) : 10,
          startAngle: state === 'm1_2' ? 0.9 : -1.8,
          endAngle: state === 'm1_2' ? -1.4 : 0.65,
          color: config.palette.accent,
          bright: '#ffffff',
        };
      } else {
        basePose.lean = 5;
        basePose.frontHandX = 16;
        basePose.frontHandY = bp.hipY;
      }
      return basePose;
    }

    case 'heavy': {
      const m = config.moves.heavy;
      if (frame < m.startup) {
        basePose.lean = -9;
        basePose.frontHandX = -8;
        basePose.frontHandY = bp.hipY - 20;
        basePose.weaponAngle = -2.35;
        basePose.eyeGlint = true;
      } else if (frame < m.startup + m.active) {
        basePose.lean = 14;
        basePose.headX = 11;
        basePose.frontFootX = 19;
        basePose.frontHandX = 25;
        basePose.frontHandY = bp.hipY;
        basePose.weaponAngle = 0.25;
        basePose.weaponStyle = 'slash';
        basePose.eyeGlint = true;
        basePose.smear = {
          cx: 13,
          cy: bp.hipY - 6,
          radius: m.reachX - 6,
          thickness: 18,
          startAngle: -2.1,
          endAngle: 0.78,
          color: config.palette.accent,
          bright: '#ffffff',
        };
      } else {
        basePose.lean = 8;
        basePose.frontHandX = 17;
        basePose.frontHandY = bp.hipY + 5;
      }
      return basePose;
    }

    case 'airAttack': {
      basePose.lean = 9;
      basePose.backFootX = -12;
      basePose.backFootY = -10;
      basePose.frontFootX = 14;
      basePose.frontFootY = -8;
      basePose.frontHandX = 21;
      basePose.frontHandY = bp.hipY - 1;
      basePose.weaponAngle = 0.25;
      basePose.smear = {
        cx: 11,
        cy: bp.hipY - 3,
        radius: 36,
        thickness: 11,
        startAngle: -1.5,
        endAngle: 1.0,
        color: config.palette.accent,
        bright: '#ffffff',
      };
      return basePose;
    }

    case 'skill1':
    case 'skill2': {
      const m = config.moves[state];
      basePose.eyeGlint = true;
      if (frame < m.startup) {
        basePose.lean = -7;
        basePose.frontHandX = -8;
        basePose.frontHandY = bp.hipY;
        basePose.backHandX = -12;
        basePose.backHandY = bp.hipY - 3;
      } else {
        basePose.lean = bp.stance === 'aloof' ? 7 : 12;
        basePose.headX = basePose.lean - 2;
        basePose.frontFootX = 17;
        basePose.frontHandX = 25;
        basePose.frontHandY = bp.hipY - 6;
        basePose.backHandX = 18;
        basePose.backHandY = bp.hipY - 4;
        basePose.weaponAngle = 0;
        basePose.weaponStyle = 'thrust';
      }
      return basePose;
    }

    case 'summonCast':
    case 'domainCast':
    case 'transform': {
      basePose.lean = 0;
      basePose.headX = 0;
      basePose.torsoY = bp.hipY - 2;
      basePose.headY = headBaseY - 3;
      basePose.frontHandX = 12;
      basePose.frontHandY = state === 'domainCast' ? bp.hipY - 11 : bp.hipY - 17;
      basePose.backHandX = -11;
      basePose.backHandY = state === 'domainCast' ? bp.hipY - 11 : bp.hipY - 2;
      basePose.weaponAngle = -1.5;
      basePose.eyeGlint = true;
      return basePose;
    }

    case 'hitstun': {
      basePose.lean = -10;
      basePose.headX = -10;
      basePose.headY = headBaseY + 4;
      basePose.torsoY = bp.hipY + 2;
      basePose.backFootX = -12;
      basePose.frontFootX = 7;
      basePose.frontHandX = -2;
      basePose.frontHandY = bp.hipY - 7;
      basePose.backHandX = -14;
      basePose.backHandY = bp.hipY;
      return basePose;
    }

    case 'knockdown':
    case 'ko': {
      basePose.torsoX = -4;
      basePose.torsoY = -8;
      basePose.lean = -16;
      basePose.headX = -22;
      basePose.headY = -9;
      basePose.backFootX = 16;
      basePose.backFootY = -2;
      basePose.frontFootX = 20;
      basePose.frontFootY = 0;
      basePose.frontHandX = -6;
      basePose.frontHandY = -4;
      basePose.backHandX = -18;
      basePose.backHandY = -3;
      return basePose;
    }

    case 'getup': {
      basePose.lean = 3;
      basePose.torsoY = bp.hipY + 6;
      basePose.headY = headBaseY + 9;
      return basePose;
    }

    case 'victory': {
      basePose.lean = bp.stance === 'heavy' ? -2 : 0;
      basePose.headX = 0;
      basePose.torsoY = bp.hipY - 2 + breathe;
      basePose.headY = headBaseY - 2 + breathe;
      if (id === 'escanor') {
        // One finger raised toward the noon sun
        basePose.frontHandX = 8;
        basePose.frontHandY = headBaseY - 12 + breathe;
        basePose.backHandX = -10;
        basePose.backHandY = bp.hipY - 2 + breathe;
      } else if (id === 'madara' || id === 'itachi' || id === 'aizen' || id === 'gojo') {
        // Calm folded-arms / smug victory
        basePose.frontHandX = 7;
        basePose.frontHandY = bp.hipY - 6 + breathe;
        basePose.backHandX = -2;
        basePose.backHandY = bp.hipY - 5 + breathe;
      } else if (id === 'broly') {
        // Arms wide roaring triumph
        basePose.frontHandX = 16;
        basePose.frontHandY = bp.hipY - 14 + breathe;
        basePose.backHandX = -15;
        basePose.backHandY = bp.hipY - 14 + breathe;
      } else {
        basePose.frontHandX = 11;
        basePose.frontHandY = bp.hipY - 18 + breathe;
        basePose.backHandX = -9;
        basePose.backHandY = bp.hipY + breathe;
      }
      basePose.eyeGlint = frame % 26 < 9;
      return basePose;
    }
  }
}

function getActiveForm(config: FighterConfig, formLevel: 0 | 1 | 2 | 3) {
  return formLevel >= 2 ? config.form2 : formLevel === 1 ? config.form1 : null;
}

function drawHeadAndHair(
  ctx: CanvasRenderingContext2D,
  config: FighterConfig,
  hx: number,
  hy: number,
  formLevel: 0 | 1 | 2 | 3,
  eyeGlint?: boolean,
  isKlm?: boolean
) {
  const id = config.id;
  const p = config.palette;
  const bp = getBodyProfile(id);
  const activeForm = getActiveForm(config, formLevel);
  const cx = Math.round(hx);
  const cy = Math.round(hy);
  const hairMain = isKlm ? '#fef08a' : activeForm ? activeForm.hairColor : p.hair;
  const hairHi = isKlm ? '#ffffff' : activeForm ? activeForm.hairHighlight : p.hairHighlight;
  const hairDark = isKlm ? '#d97706' : shadeHex(hairMain, 0.58);
  const eyeCol = isKlm ? '#ef4444' : activeForm ? activeForm.eyeColor : p.eye;
  const skinBase = isKlm ? '#facc15' : p.skin;
  const skinShade = isKlm ? '#d97706' : p.skinShadow;
  const jw = bp.jawW;
  const nw = bp.neckW;
  const jawDrop = bp.stance === 'heavy' ? 6.5 : 5.8;

  // Sculpted neck with throat shadow & collar edge scaled to BodyProfile
  drawQuadPx(ctx, cx - nw, cy + 3, cx + nw, cy + 3, cx + nw + 1, cy + 10.5, cx - nw - 1, cy + 10.5, skinShade);
  drawTriPx(ctx, cx - 0.5, cy + 5, cx + nw, cy + 4, cx + nw, cy + 9.5, skinBase);
  if (bp.stance === 'heavy' || id === 'toji' || id === 'sukuna' || id === 'goku') {
    // Defined sternocleidomastoid muscle line
    drawLinePixels(ctx, cx + nw - 1, cy + 4, cx + 1, cy + 9, 1, p.skinShadow);
  }

  // Back hair layer behind head/ears for rich depth & silhouette
  if (id === 'madara') {
    drawSpikeLock(ctx, cx - 5, cy - 3, cx - 24, cy + 21, 7.5, hairDark, hairMain, hairDark);
    drawSpikeLock(ctx, cx - 7, cy - 8, cx - 22, cy + 9, 6.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 1, cx - 19, cy + 28, 6.2, hairDark, hairMain);
    drawSpikeLock(ctx, cx - 1, cy + 2, cx - 13, cy + 29, 4.5, hairDark, hairMain);
  } else if (id === 'ichigo' && formLevel === 2) {
    drawSpikeLock(ctx, cx - 5, cy - 4, cx - 24, cy + 25, 8.2, '#09090b', '#312e81');
    drawSpikeLock(ctx, cx - 3, cy - 2, cx - 17, cy + 28, 6.5, '#09090b', '#1e1b4b');
    drawSpikeLock(ctx, cx - 7, cy - 7, cx - 20, cy + 14, 5.2, '#020617', '#4338ca');
  } else if (id === 'itachi') {
    drawSpikeLock(ctx, cx - 6, cy + 2, cx - 16, cy + 12, 3.6, hairMain, hairHi, hairDark);
    px(ctx, cx - 8, cy + 1, 2.5, 2.5, '#dc2626');
  } else if (id === 'rengoku') {
    // Sweeping back flame mane
    drawSpikeLock(ctx, cx - 5, cy - 4, cx - 18, cy + 7, 5.2, '#b45309', '#dc2626', '#7f1d1d');
    drawSpikeLock(ctx, cx - 4, cy, cx - 15, cy + 14, 4.2, '#facc15', '#ef4444');
  } else if (id === 'broly') {
    drawSpikeLock(ctx, cx - 6, cy - 5, cx - 21, cy + 5, 5.6, hairDark, hairMain);
    drawSpikeLock(ctx, cx - 5, cy - 1, cx - 18, cy + 12, 4.8, hairDark, hairMain);
  } else if (id === 'aizen' && formLevel >= 2) {
    drawSpikeLock(ctx, cx - 4, cy - 6, cx - 17, cy + 14, 5.2, '#4c1d95', '#e9d5ff', '#1e1b4b');
  }

  // Sculpted anime face profile (varied jaw width & chin sharpness per character!)
  drawQuadPx(ctx, cx - jw, cy - 7, cx + jw, cy - 7, cx + jw + 0.8, cy + 1, cx - jw, cy + 2, skinBase);
  if (bp.stance === 'heavy' || id === 'escanor' || id === 'toji') {
    // Chiseled squared heroic/titan jaw
    drawQuadPx(ctx, cx - jw, cy + 1, cx + jw + 0.6, cy + 1, cx + jw * 0.62, cy + jawDrop, cx - jw * 0.45, cy + jawDrop, skinBase);
    drawQuadPx(ctx, cx - jw, cy + 1, cx - 1, cy + 1, cx - 1.5, cy + jawDrop, cx - jw * 0.45, cy + jawDrop, skinShade);
  } else {
    drawTriPx(ctx, cx - jw, cy + 2, cx + jw + 0.8, cy + 1, cx + 3.2, cy + jawDrop, skinBase);
    drawTriPx(ctx, cx - jw, cy + 2, cx + 3.2, cy + jawDrop, cx - 3.2, cy + jawDrop, skinShade);
  }

  // Crisp nose protrusion facing right
  drawTriPx(ctx, cx + jw - 0.2, cy - 1.5, cx + jw + 2.2, cy + 1, cx + jw - 0.2, cy + 2.2, skinBase);
  px(ctx, cx + jw - 0.4, cy + 2, 1.4, 1, skinShade);
  // Cheek & forehead cast shadow under hair/brow
  drawQuadPx(ctx, cx - jw, cy - 7, cx - 1.8, cy - 7, cx - 2.6, cy + 4.8, cx - jw, cy + 2, skinShade);
  px(ctx, cx - jw + 0.5, cy - 7, jw * 2 - 1, 2, skinShade);
  // Sculpted ear detail + Zoro's golden 3-drop earrings
  px(ctx, cx - jw, cy - 2, 3, 4, skinBase);
  px(ctx, cx - jw + 1, cy - 1, 1, 2, skinShade);
  if (id === 'zoro') {
    px(ctx, cx - jw + 1, cy + 2, 1, 3, '#facc15');
    px(ctx, cx - jw + 1, cy + 5, 1, 1, '#fef08a');
  }

  // Expressive character-specific mouth / grin / roar
  if (id === 'luffy' && (formLevel >= 2 || !eyeGlint)) {
    // Classic wide confident Luffy grin
    px(ctx, cx + 1.5, cy + 3.5, 4.5, 1.8, '#09090b');
    px(ctx, cx + 2, cy + 4, 3.5, 1, '#f8fafc');
  } else if (id === 'broly' && formLevel >= 1) {
    // Roaring bared teeth
    px(ctx, cx + 1, cy + 3.2, 5.2, 2.2, '#09090b');
    px(ctx, cx + 1.8, cy + 3.8, 3.8, 1.1, '#f8fafc');
  } else if (id === 'saitama') {
    // Deadpan iconic minimal line mouth
    px(ctx, cx + 2, cy + 3.8, 3.2, 1, eyeGlint ? '#09090b' : p.skinShadow);
  } else if (
    id === 'sukuna' ||
    id === 'gojo' ||
    id === 'itachi' ||
    id === 'toji' ||
    id === 'vegeta' ||
    id === 'madara' ||
    id === 'aizen' ||
    id === 'killua' ||
    id === 'rengoku'
  ) {
    px(ctx, cx + 2, cy + 3.8, 3.4, 1, p.outline);
    px(ctx, cx + 5, cy + 2.8, 1.2, 1, p.outline);
  } else {
    px(ctx, cx + 2, cy + 3.8, 3, 1, p.skinShadow);
    px(ctx, cx + 3, cy + 3.8, 2, 1, p.outline);
  }

  // Character-specific facial marks, scars, & earrings
  if (id === 'zoro') {
    drawLinePixels(ctx, cx + 3.2, cy - 4.5, cx + 3.2, cy + 3.2, 1.1, '#9a3412');
  }
  if (id === 'toji') {
    drawLinePixels(ctx, cx + 4.8, cy + 2.5, cx + 5.8, cy + 4.5, 1.1, '#9a3412');
  }
  if (id === 'naruto') {
    if (isKlm) {
      // Bold thick black Kurama whisker seal marks!
      drawLinePixels(ctx, cx + 0.2, cy + 0.4, cx + 4.8, cy + 0.2, 1.4, '#09090b');
      drawLinePixels(ctx, cx + 0.2, cy + 2.1, cx + 4.8, cy + 2.0, 1.4, '#09090b');
      drawLinePixels(ctx, cx + 0.4, cy + 3.7, cx + 4.2, cy + 3.8, 1.2, '#09090b');
    } else {
      px(ctx, cx + 0.8, cy + 0.8, 3.2, 1, '#b45309');
      px(ctx, cx + 0.8, cy + 2.5, 3.2, 1, '#b45309');
    }
  }
  if (id === 'itachi') {
    drawLinePixels(ctx, cx + 2, cy + 0.5, cx + 1, cy + 4, 1.1, '#3f3f46');
    px(ctx, cx + 4.2, cy + 1, 1, 2.2, '#3f3f46');
  }
  if (id === 'tanjiro') {
    px(ctx, cx - 2, cy - 6.2, 4.4, 3.2, formLevel >= 2 ? '#dc2626' : '#9a3412');
    px(ctx, cx - 1, cy - 5, 2, 2, formLevel >= 2 ? '#ef4444' : '#7c2d12');
    // Hanafuda rising-sun earring
    px(ctx, cx - jw - 0.5, cy + 2, 2.4, 4.5, '#f8fafc');
    px(ctx, cx - jw - 0.5, cy + 3, 2.4, 1.3, '#dc2626');
  }
  if (id === 'sukuna') {
    px(ctx, cx - 1.5, cy - 6.2, 7.5, 1.2, '#09090b');
    drawTriPx(ctx, cx + 1.8, cy - 6.2, cx + 4.2, cy - 6.2, cx + 3, cy - 2.8, '#09090b');
    px(ctx, cx - 3.2, cy + 2, 4.2, 1.1, '#09090b');
    px(ctx, cx + 2, cy + 3.2, 4.2, 1.1, '#09090b');
    // Lower glowing Sukuna eye slit
    px(ctx, cx + 1.2, cy + 1, 3.4, 1.2, '#ef4444');
    px(ctx, cx + 3.2, cy + 1, 1.1, 1, '#ffffff');
  }
  if (id === 'yuji') {
    // Subtle cheek scars beneath eye when Sukuna flickers
    if (formLevel >= 1) {
      px(ctx, cx + 1.4, cy + 1, 3, 1, '#ef4444');
      px(ctx, cx - 2, cy + 2, 3, 1, '#09090b');
    }
  }

  // Expressive Eyes, Brows, or Gojo's iconic blindfold
  if (id === 'gojo' && formLevel === 0 && !eyeGlint) {
    drawQuadPx(ctx, cx - jw - 1, cy - 5, cx + jw + 1, cy - 4, cx + jw + 1, cy + 1, cx - jw - 1, cy, '#0b1020');
    drawLinePixels(ctx, cx - jw, cy - 4, cx + jw, cy - 3, 1, '#334155');
    px(ctx, cx + 1, cy - 2, 4.2, 1, '#1e293b');
  } else if (id === 'saitama' && !eyeGlint && formLevel === 0) {
    // Classic Saitama deadpan oval eye!
    drawFilledCirclePx(ctx, cx + 3.2, cy - 1.5, 2.1, '#f8fafc');
    px(ctx, cx + 3.5, cy - 2, 1.2, 1.2, '#09090b');
    drawLinePixels(ctx, cx + 1, cy - 4.2, cx + 5.5, cy - 3.8, 1, p.outline);
  } else {
    const isSharingan = (id === 'sasuke' || id === 'itachi' || id === 'madara') && (formLevel >= 1 || id === 'itachi' || id === 'madara');
    const isRinnegan = id === 'madara' && formLevel >= 2;
    const iris = eyeGlint
      ? '#ffffff'
      : isRinnegan
        ? '#c084fc'
        : isSharingan
          ? '#ef4444'
          : id === 'broly' && formLevel >= 1
            ? '#ecfccb'
            : id === 'jinwoo'
              ? '#c084fc'
              : id === 'rengoku'
                ? '#facc15'
                : eyeCol;
    const glow =
      id === 'gojo'
        ? '#7dd3fc'
        : id === 'jinwoo'
          ? '#a855f7'
          : id === 'killua' && formLevel >= 1
            ? '#38bdf8'
            : id === 'rengoku'
              ? '#ef4444'
              : eyeGlint || formLevel >= 1
                ? activeForm?.auraBright || p.accentBright
                : undefined;
    const eyeH = id === 'rengoku' || id === 'luffy' || id === 'tanjiro' ? 3.4 : id === 'levi' || id === 'sasuke' || id === 'aizen' ? 2.4 : 3;
    const browSlope = id === 'rengoku' || id === 'broly' || id === 'vegeta' || id === 'sukuna' ? 1.8 : 1;
    drawAnimeEyePx(ctx, cx + 1, cy - 2, 5.2, eyeH, iris, p.outline, id === 'rengoku' ? '#b91c1c' : hairDark, browSlope, true, glow);

    if (isKlm) {
      // Fierce glowing golden-crimson Kurama slit eye with dark eyeliner ring!
      px(ctx, cx + 0.6, cy - 3.6, 5.8, 3.2, '#09090b');
      px(ctx, cx + 1.2, cy - 3.0, 4.6, 2.0, '#fef08a');
      px(ctx, cx + 2.9, cy - 3.3, 1.3, 2.6, '#dc2626');
      px(ctx, cx + 3.3, cy - 2.6, 0.7, 1.2, '#09090b');
      drawLinePixels(ctx, cx + 0.5, cy - 4.0, cx + 6.4, cy - 3.0, 1.2, '#09090b');
    } else if (id === 'rengoku') {
      // Iconic thick forked flame eyebrow
      drawLinePixels(ctx, cx + 0.5, cy - 4.5, cx + 6.5, cy - 3.2, 1.5, '#09090b');
    } else if (id === 'gojo' && formLevel >= 1) {
      px(ctx, cx + 4, cy - 4.5, 1.2, 7.5, '#e0f2fe');
      px(ctx, cx + 0.5, cy - 1, 7.5, 1.2, '#38bdf8');
      px(ctx, cx + 4, cy - 1, 1.2, 1.2, '#ffffff');
    } else if (isSharingan && !isRinnegan) {
      px(ctx, cx + 4, cy - 1, 1, 1, '#09090b');
    } else if (isRinnegan) {
      px(ctx, cx + 3, cy - 1, 2, 1, '#581c87');
    }
  }

  // Razor-sharp angled anime hairstyles with layered shadow, base, & tip highlights
  if (id === 'goku') {
    drawFilledCirclePx(ctx, cx - 1, cy - 7, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 7, cx - 21, cy - 7, 5.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 4, cx - 18, cy + 2, 4.2, hairDark, hairMain);
    drawSpikeLock(ctx, cx - 2, cy - 9, cx - 16, cy - 16, 4.8, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 6, cy - 22, 4.8, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 9, cy - 17, 4.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 13, cy - 8, 3.6, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 2, cy - 7, cx + 5, cy - 1, 2.3, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 1, cy - 7, cx + 1, cy - 1, 2, hairDark, hairMain);
  } else if (id === 'gojo') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 14, cy - 16, 4.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 10, cx - 4, cy - 22, 5.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 8, cy - 19, 4.6, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 7, cx + 13, cy - 10, 3.6, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 7, cy - 1, 2.6, hairHi, '#ffffff');
    if (formLevel >= 1) {
      drawSpikeLock(ctx, cx + 1, cy - 7, cx + 2, cy - 2, 2.1, hairMain, hairHi);
      drawSpikeLock(ctx, cx - 2, cy - 7, cx - 2, cy - 2, 1.8, hairMain, '#e0f2fe');
    }
  } else if (id === 'sukuna') {
    drawFilledCirclePx(ctx, cx - 1, cy - 7, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 7, cx - 15, cy - 13, 4.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx - 8, cy - 19, 4.8, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 1, cy - 9, cx + 6, cy - 17, 4.4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 7, cx + 11, cy - 10, 3.6, hairMain, '#fda4af');
    drawSpikeLock(ctx, cx - 4, cy - 5, cx - 12, cy - 3, 3.2, hairDark, hairMain);
  } else if (id === 'naruto') {
    if (isKlm) {
      // Sculpted radiant KLM golden flame hair + sharp chakra fox-ear horns!
      drawFilledCirclePx(ctx, cx, cy - 8, 7.2, '#f59e0b');
      drawFilledCirclePx(ctx, cx + 1, cy - 9, 5.6, '#fde047');
      // Tall blazing fox-ear chakra horns swept back & up (iconic KLM silhouette!)
      drawSpikeLock(ctx, cx - 5, cy - 8, cx - 15, cy - 26, 4.8, '#facc15', '#ffffff', '#b45309');
      drawSpikeLock(ctx, cx - 4, cy - 9, cx - 12, cy - 23, 2.4, '#09090b', '#fef08a');
      drawSpikeLock(ctx, cx + 2, cy - 9, cx + 7, cy - 27, 4.8, '#facc15', '#ffffff', '#b45309');
      drawSpikeLock(ctx, cx + 3, cy - 10, cx + 6, cy - 23, 2.2, '#09090b', '#fef08a');
      // Sweeping golden flame spikes around crown
      drawSpikeLock(ctx, cx - 4, cy - 8, cx - 19, cy - 14, 4.5, '#f59e0b', '#fef9c3', '#b45309');
      drawSpikeLock(ctx, cx - 2, cy - 10, cx - 7, cy - 21, 4.4, '#fde047', '#ffffff', '#d97706');
      drawSpikeLock(ctx, cx + 3, cy - 7, cx + 14, cy - 12, 3.6, '#fde047', '#ffffff');
      drawSpikeLock(ctx, cx + 4, cy - 5, cx + 10, cy - 2, 2.4, '#facc15', '#ffffff');
      // Glowing dark-gold chakra headband with crisp white-gold plate & black seal
      drawQuadPx(ctx, cx - 7, cy - 7.5, cx + 7.2, cy - 6.5, cx + 7.2, cy - 3.2, cx - 7, cy - 4.2, '#09090b');
      px(ctx, cx + 0.5, cy - 6.2, 6.2, 2.8, '#fde047');
      px(ctx, cx + 1.8, cy - 5.4, 3.6, 1.2, '#09090b');
      px(ctx, cx + 5.2, cy - 6.0, 1.2, 1.2, '#ffffff');
    } else {
      drawFilledCirclePx(ctx, cx, cy - 8, 6.6, hairDark);
      drawSpikeLock(ctx, cx - 3, cy - 9, cx - 15, cy - 15, 4.2, hairMain, hairHi, hairDark);
      drawSpikeLock(ctx, cx, cy - 10, cx - 4, cy - 20, 4.6, hairMain, hairHi, hairDark);
      drawSpikeLock(ctx, cx + 2, cy - 9, cx + 9, cy - 16, 4.2, hairMain, hairHi);
      drawSpikeLock(ctx, cx + 4, cy - 6, cx + 11, cy - 9, 3.2, hairMain, hairHi);
      drawQuadPx(ctx, cx - 7, cy - 7, cx + 7, cy - 6, cx + 7, cy - 3, cx - 7, cy - 4, '#1e293b');
      px(ctx, cx + 1, cy - 6, 6, 3, '#e2e8f0');
      px(ctx, cx + 2, cy - 5, 3, 1, '#64748b');
      px(ctx, cx + 5, cy - 6, 1, 1, '#ffffff');
    }
  } else if (id === 'luffy') {
    if (formLevel === 2) {
      drawFilledCirclePx(ctx, cx - 1, cy - 9, 8.2, hairMain);
      drawFilledCirclePx(ctx, cx - 8, cy - 11, 5.2, hairHi);
      drawFilledCirclePx(ctx, cx - 2, cy - 15, 6.2, '#ffffff');
      drawFilledCirclePx(ctx, cx + 6, cy - 11, 5.2, hairHi);
      drawSpikeLock(ctx, cx - 6, cy - 9, cx - 17, cy - 12, 4.2, hairHi, '#ffffff');
      drawSpikeLock(ctx, cx + 5, cy - 9, cx + 15, cy - 12, 4.2, hairHi, '#ffffff');
    } else {
      drawSpikeLock(ctx, cx - 4, cy - 4, cx - 9, cy + 2, 3, hairMain, hairHi);
      drawSpikeLock(ctx, cx + 3, cy - 5, cx + 7, cy - 1, 2.2, hairMain);
      drawQuadPx(ctx, cx - 17, cy - 5, cx + 17, cy - 6, cx + 15, cy - 3, cx - 15, cy - 3, '#ca8a04');
      drawLinePixels(ctx, cx - 16, cy - 6, cx + 16, cy - 6, 1.5, '#facc15');
      drawFilledCirclePx(ctx, cx, cy - 8, 7.6, '#eab308');
      drawFilledCirclePx(ctx, cx + 1, cy - 10, 5.2, '#fef08a');
      drawQuadPx(ctx, cx - 8, cy - 8, cx + 8, cy - 8, cx + 8, cy - 5, cx - 8, cy - 5, '#dc2626');
      px(ctx, cx - 7, cy - 8, 4, 2, '#f87171');
    }
  } else if (id === 'ichigo') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 15, cy - 13, 4.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 10, cx - 5, cy - 19, 4.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 10, cy - 15, 4.0, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 6, cx + 11, cy - 2, 3.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 1, cy - 6, cx + 3, cy, 2, hairDark, hairMain);
  } else if (id === 'sasuke' || id === 'megumi') {
    drawFilledCirclePx(ctx, cx - 1, cy - 7, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 18, cy - 11, 5.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 4, cx - 15, cy + 1, 3.8, hairDark, hairMain);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx - 9, cy - 19, 4.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 9, cy - 15, 4.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 8, cy + 2, 2.6, hairMain, hairHi);
    if (id === 'megumi') {
      // Extra jagged sea-urchin front & side crown spikes
      drawSpikeLock(ctx, cx, cy - 10, cx + 3, cy - 20, 3.6, hairMain, hairHi);
    }
  } else if (id === 'yuta') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.6, hairDark);
    drawSpikeLock(ctx, cx - 5, cy - 6, cx - 10, cy + 3, 4.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 7, cx + 8, cy + 1, 3.1, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx + 4, cy - 2, 3.3, hairDark, hairMain);
    px(ctx, cx - 3, cy - 11, 7, 2, hairHi);
  } else if (id === 'itachi') {
    drawFilledCirclePx(ctx, cx, cy - 7, 6.6, hairDark);
    drawSpikeLock(ctx, cx - 6, cy - 4, cx - 10, cy + 8, 3.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 4, cy - 5, cx + 7, cy + 6, 2.6, hairMain, hairHi);
    px(ctx, cx - 3, cy - 11, 7, 2, hairHi);
    drawQuadPx(ctx, cx - 7, cy - 7, cx + 7, cy - 6, cx + 7, cy - 4, cx - 7, cy - 4, '#18181b');
    px(ctx, cx + 1, cy - 6, 5, 2, '#cbd5e1');
    px(ctx, cx + 1, cy - 5, 5, 1, '#09090b');
  } else if (id === 'yuji') {
    drawQuadPx(ctx, cx - 6, cy - 7, cx + 6, cy - 7, cx + 6, cy - 3, cx - 6, cy - 3, '#18181b');
    drawFilledCirclePx(ctx, cx, cy - 9, 6.2, '#fb7185');
    drawSpikeLock(ctx, cx - 4, cy - 9, cx - 14, cy - 15, 4.2, '#fda4af', '#ffe4e6', '#fb7185');
    drawSpikeLock(ctx, cx, cy - 11, cx - 4, cy - 20, 4.6, '#fda4af', '#ffe4e6', '#fb7185');
    drawSpikeLock(ctx, cx + 2, cy - 10, cx + 10, cy - 16, 4.2, '#fda4af', '#ffe4e6');
    drawSpikeLock(ctx, cx + 4, cy - 8, cx + 11, cy - 6, 3.0, '#fb7185', '#fda4af');
  } else if (id === 'zoro') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 9, cx - 12, cy - 15, 3.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 1, cy - 18, 4.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 9, cx + 10, cy - 14, 3.4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 7, cx + 10, cy - 6, 2.6, hairMain);
  } else if (id === 'vegeta') {
    drawFilledCirclePx(ctx, cx - 1, cy - 9, 6.6, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx - 5, cy - 27, 6.8, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 9, cx - 13, cy - 21, 4.6, hairDark, hairMain);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 8, cy - 20, 4.4, hairMain, hairHi);
    drawTriPx(ctx, cx + 1, cy - 8, cx + 6, cy - 8, cx + 4, cy - 3, hairMain);
  } else if (id === 'madara') {
    drawFilledCirclePx(ctx, cx, cy - 8, 7.2, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 9, cx - 15, cy - 17, 4.8, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 3, cy - 21, 4.8, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 11, cy - 15, 4.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 7, cy + 5, 2.9, hairDark, hairMain);
  } else if (id === 'toji') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 5, cy - 7, cx - 11, cy + 2, 4.0, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 9, cy - 2, 3.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx + 4, cy - 3, 2.9, hairDark, hairMain);
    px(ctx, cx - 3, cy - 11, 7, 2, hairHi);
  } else if (id === 'tanjiro') {
    drawFilledCirclePx(ctx, cx, cy - 8, 7.0, hairDark);
    drawSpikeLock(ctx, cx - 2, cy - 9, cx - 12, cy - 17, 4.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 1, cy - 10, cx - 2, cy - 20, 4.4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 11, cy - 14, 3.8, hairHi, '#ef4444');
    drawSpikeLock(ctx, cx + 2, cy - 7, cx + 7, cy - 2, 2.9, hairMain, hairHi);
  } else if (id === 'levi') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairMain);
    drawQuadPx(ctx, cx - 6, cy - 10, cx + 6, cy - 10, cx + 5, cy - 4, cx - 5, cy - 4, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 9, cy - 2.5, 3.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 3, cy - 8, cx - 8.5, cy - 2.5, 2.9, hairDark, hairMain);
    px(ctx, cx - 3, cy - 12, 6, 2, hairHi);
  } else if (id === 'saitama') {
    // Gleaming iconic bald head shine!
    drawFilledCirclePx(ctx, cx, cy - 7.5, 6.4, p.skin);
    drawFilledCirclePx(ctx, cx - 2, cy - 9.5, 2.6, '#fef9c3');
    px(ctx, cx - 1.5, cy - 10.5, 2, 2, '#ffffff');
  } else if (id === 'broly') {
    drawFilledCirclePx(ctx, cx - 1, cy - 9, 8.0, hairDark);
    drawSpikeLock(ctx, cx - 2, cy - 10, cx - 16, cy - 24, 6.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 1, cy - 10, cx - 2, cy - 29, 6.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 9, cx + 14, cy - 22, 5.5, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 15, cy - 10, 4.5, hairDark, hairMain);
    drawSpikeLock(ctx, cx + 3, cy - 7, cx + 10, cy - 3, 3.2, hairMain, hairHi);
  } else if (id === 'aizen') {
    drawFilledCirclePx(ctx, cx - 1, cy - 8, 7.0, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 10, cx - 11, cy - 18, 4.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 2, cy - 9, cx - 14, cy - 11, 4.0, hairDark, hairMain);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 6.5, cy - 1, 2.3, hairMain, hairHi);
  } else if (id === 'killua') {
    drawFilledCirclePx(ctx, cx, cy - 8, 7.3, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 10, cx - 14, cy - 16, 4.6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 11, cx - 4, cy - 23, 4.8, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 2, cy - 11, cx + 11, cy - 21, 4.6, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 8, cx + 13, cy - 11, 4.0, hairMain, formLevel >= 1 ? '#38bdf8' : hairHi);
    drawSpikeLock(ctx, cx + 2, cy - 8, cx + 7, cy - 1, 2.8, hairMain, '#e0f2fe');
  } else if (id === 'jinwoo') {
    drawFilledCirclePx(ctx, cx, cy - 8, 7.0, '#020617');
    drawSpikeLock(ctx, cx - 2, cy - 10, cx - 12, cy - 18, 4.4, hairMain, hairHi, '#020617');
    drawSpikeLock(ctx, cx + 1, cy - 11, cx + 10, cy - 19, 4.2, hairMain, '#a855f7');
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 8.5, cy - 1, 2.8, hairMain, '#c084fc');
    drawSpikeLock(ctx, cx - 3, cy - 8, cx - 9.5, cy - 2, 2.8, '#020617', hairMain);
  } else if (id === 'rengoku') {
    drawFilledCirclePx(ctx, cx - 1, cy - 9, 8.0, '#b45309');
    drawSpikeLock(ctx, cx - 2, cy - 11, cx - 14, cy - 22, 5.4, '#facc15', '#ef4444', '#7f1d1d');
    drawSpikeLock(ctx, cx + 1, cy - 11, cx, cy - 27, 5.8, '#facc15', '#ef4444', '#991b1b');
    drawSpikeLock(ctx, cx + 3, cy - 10, cx + 13, cy - 20, 5.0, '#facc15', '#dc2626');
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 13, cy - 5, 4.4, '#f59e0b', '#dc2626');
    drawSpikeLock(ctx, cx + 4, cy - 7, cx + 11, cy - 1, 3.2, '#facc15', '#ef4444');
  } else if (id === 'escanor') {
    drawFilledCirclePx(ctx, cx, cy - 9, 7.6, '#a16207');
    drawSpikeLock(ctx, cx + 1, cy - 11, cx - 11, cy - 20, 4.8, hairMain, hairHi, '#78350f');
    drawSpikeLock(ctx, cx + 2, cy - 10, cx + 12, cy - 19, 4.4, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 3, cy - 9, cx - 12, cy - 12, 3.6, '#a16207', hairMain);
    // Iconic regal golden handlebar moustache!
    drawLinePixels(ctx, cx - 1, cy + 2.2, cx + 6.5, cy + 2.2, 2.4, '#b45309');
    drawLinePixels(ctx, cx + 0.5, cy + 1.8, cx + 6, cy + 1.4, 1.3, '#facc15');
    drawLinePixels(ctx, cx + 6, cy + 2, cx + 8, cy + 1, 1.2, '#fde047');
  } else if (id === 'kenjaku') {
    // Long black Buddhist monk hair in signature half-bun + flowing back tails
    drawFilledCirclePx(ctx, cx - 1, cy - 8.5, 7.6, '#09090b');
    drawSpikeLock(ctx, cx - 5, cy - 11, cx - 13, cy - 3, 4.4, '#09090b', '#312e81');
    drawSpikeLock(ctx, cx - 6, cy - 7, cx - 14, cy + 6, 3.8, '#09090b', '#1e1b4b');
    drawFilledCirclePx(ctx, cx - 7, cy - 12.5, 3.2, '#09090b'); // Half-bun knot
    drawSpikeLock(ctx, cx + 2, cy - 10, cx + 8, cy - 3.5, 2.8, '#09090b', '#312e81');
    // Signature horizontal forehead stitches!
    if (formLevel >= 2) {
      // Final Form (Womb Profusion): Skull cap popped open slightly showing pink brain!
      drawQuadPx(ctx, cx - 6.5, cy - 14.5, cx + 6.5, cy - 14.5, cx + 6.5, cy - 10.5, cx - 6.5, cy - 10.5, '#09090b');
      // Exposed pink brain glowing faintly between popped skull cap & forehead
      drawQuadPx(ctx, cx - 5.2, cy - 10.4, cx + 5.2, cy - 10.4, cx + 5.0, cy - 7.4, cx - 5.0, cy - 7.4, '#f472b6');
      drawLinePixels(ctx, cx - 3.5, cy - 9.2, cx - 1.0, cy - 8.2, 1.0, '#be185d');
      drawLinePixels(ctx, cx + 0.5, cy - 9.5, cx + 3.5, cy - 8.4, 1.0, '#be185d');
      // Popped top skull cap edge + crimson-purple stitches
      drawLinePixels(ctx, cx - 6.5, cy - 10.8, cx + 6.5, cy - 10.8, 1.4, '#e11d48');
      drawLinePixels(ctx, cx - 6, cy - 6.9, cx + 6, cy - 6.9, 1.3, '#f43f5e');
      for (let sx = -4.5; sx <= 4.5; sx += 2.25) {
        drawLinePixels(ctx, cx + sx, cy - 8.2, cx + sx, cy - 5.8, 1.0, '#09090b');
      }
    } else if (formLevel === 1) {
      // Form 1 (Anti-Gravity System): Bright glowing purple forehead stitches!
      drawLinePixels(ctx, cx - 6.2, cy - 6.4, cx + 6.2, cy - 6.4, 2.0, 'rgba(192,132,252,0.55)');
      drawLinePixels(ctx, cx - 6, cy - 6.4, cx + 6, cy - 6.4, 1.3, '#c084fc');
      for (let sx = -4.5; sx <= 4.5; sx += 2.25) {
        drawLinePixels(ctx, cx + sx, cy - 7.8, cx + sx, cy - 5.0, 1.0, '#f5d0fe');
      }
    } else {
      // Base Form (Pseudo-Geto): Crisp black stitches across forehead
      drawLinePixels(ctx, cx - 6, cy - 6.4, cx + 6, cy - 6.4, 1.2, '#09090b');
      for (let sx = -4.5; sx <= 4.5; sx += 2.25) {
        drawLinePixels(ctx, cx + sx, cy - 7.6, cx + sx, cy - 5.1, 0.9, '#09090b');
      }
    }
  } else if (id === 'kaguya') {
    // Flowing long snow-white hair sweeping behind her + two curved brown-black Otsutsuki horns!
    drawFilledCirclePx(ctx, cx - 1, cy - 8.5, 8.2, '#f8fafc');
    drawSpikeLock(ctx, cx - 4, cy - 10, cx - 17, cy + 4, 5.2, '#e2e8f0', '#ffffff', '#64748b');
    drawSpikeLock(ctx, cx - 6, cy - 5, cx - 16, cy + 16, 4.6, '#cbd5e1', '#f8fafc', '#475569');
    drawSpikeLock(ctx, cx + 3, cy - 9, cx + 9, cy - 1, 3.0, '#f1f5f9', '#ffffff');
    // Signature twin curved rabbit-like horns on crown
    drawSpikeLock(ctx, cx - 3, cy - 13, cx - 9, cy - 23, 2.6, '#3f2720', '#78350f', '#09090b');
    drawSpikeLock(ctx, cx + 2, cy - 13, cx + 8, cy - 23, 2.6, '#3f2720', '#78350f', '#09090b');
    // Forehead Rinne Sharingan third eye!
    if (formLevel >= 1) {
      drawFilledCirclePx(ctx, cx + 1.5, cy - 7.8, 2.5, '#09090b');
      drawFilledCirclePx(ctx, cx + 1.5, cy - 7.8, 1.9, '#ef4444');
      px(ctx, cx + 1, cy - 8.2, 1.1, 1.1, '#09090b');
    } else {
      drawLinePixels(ctx, cx + 0.5, cy - 7.6, cx + 3, cy - 7.6, 1.2, '#4c1d95');
    }
    // Pale Byakugan eyes (red in Form 2!)
    px(ctx, cx + 0.2, cy - 3.6, 2.6, 1.6, formLevel >= 2 ? '#ef4444' : '#e9d5ff');
    px(ctx, cx + 4.0, cy - 3.6, 2.2, 1.6, formLevel >= 2 ? '#ef4444' : '#e9d5ff');
  } else if (id === 'pain') {
    // Spiky orange Deva Path hair (crimson Nagato tint in Final Form!)
    const hBase = formLevel >= 2 ? '#991b1b' : '#ea580c';
    const hHi = formLevel >= 2 ? '#f87171' : '#fb923c';
    drawFilledCirclePx(ctx, cx - 0.5, cy - 8.5, 7.6, hBase);
    drawSpikeLock(ctx, cx - 5, cy - 11, cx - 12, cy - 16, 3.8, hBase, hHi, '#09090b');
    drawSpikeLock(ctx, cx - 1, cy - 13, cx - 2, cy - 21, 4.0, hBase, hHi, '#09090b');
    drawSpikeLock(ctx, cx + 3, cy - 12, cx + 9, cy - 19, 3.8, hBase, hHi, '#09090b');
    drawSpikeLock(ctx, cx + 5, cy - 8, cx + 11, cy - 11, 3.0, hBase, hHi, '#09090b');
    drawSpikeLock(ctx, cx - 4, cy - 6, cx - 11, cy - 4, 3.2, hBase, hHi, '#09090b');
    // Headband plate with Amegakure rain lines (scratched out)
    px(ctx, cx - 5.5, cy - 9.2, 12.2, 2.8, '#1e293b');
    px(ctx, cx - 3.2, cy - 8.9, 7.8, 2.1, '#94a3b8');
    drawLinePixels(ctx, cx - 3.0, cy - 7.8, cx + 4.4, cy - 7.8, 0.9, '#09090b');
    // Iconic purple Rinnegan eyes
    drawFilledCirclePx(ctx, cx + 1.5, cy - 3.2, 1.7, '#c084fc');
    drawFilledCirclePx(ctx, cx + 1.5, cy - 3.2, 0.7, '#09090b');
    drawFilledCirclePx(ctx, cx + 4.8, cy - 3.2, 1.5, '#c084fc');
    drawFilledCirclePx(ctx, cx + 4.8, cy - 3.2, 0.6, '#09090b');
    // Black chakra rod facial piercings on nose & chin
    px(ctx, cx + 2.8, cy - 1.4, 2.2, 0.9, '#09090b');
    px(ctx, cx + 1.2, cy + 0.6, 0.9, 1.4, '#09090b');
    px(ctx, cx + 3.6, cy + 0.8, 0.9, 1.3, '#09090b');
  }
}

function drawWeapon(
  ctx: CanvasRenderingContext2D,
  config: FighterConfig,
  hx: number,
  hy: number,
  pose: Pose,
  formLevel: 0 | 1 | 2 | 3,
  backHandX?: number,
  backHandY?: number,
  headX?: number,
  headY?: number
) {
  const id = config.id;
  if (!hasSword(id)) return;
  const p = config.palette;
  const ang = pose.weaponAngle;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const nx = -sin;
  const ny = cos;
  const ex = hx + cos * (pose.weaponLen + 6);
  const ey = hy + sin * (pose.weaponLen + 6);

  if (id === 'ichigo') {
    const hiltX = hx - cos * 12;
    const hiltY = hy - sin * 12;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 2.0, 2.0, '#09090b', '#09090b', '#f8fafc');
    if (formLevel >= 1) {
      // Bankai Tensa Zangetsu chain & cross guard!
      drawLinePixels(ctx, hx + nx * 5, hy + ny * 5, hx - nx * 5, hy - ny * 5, 2.2, '#09090b');
      drawLinePixels(ctx, hiltX, hiltY, hiltX - 5, hiltY + 9, 1.8, '#09090b');
      drawLinePixels(ctx, hiltX - 5, hiltY + 9, hiltX - 11, hiltY + 14, 1.3, '#ef4444');
      drawLinePixels(ctx, hiltX - 2, hiltY + 3, hiltX - 8, hiltY + 11, 1.0, '#94a3b8');
    } else {
      // Shikai cloth wrappings trailing off Zangetsu pommel
      drawLinePixels(ctx, hiltX, hiltY, hiltX - 7, hiltY + 8, 2.2, '#e2e8f0');
      drawLinePixels(ctx, hiltX - 7, hiltY + 8, hiltX - 13, hiltY + 12, 1.6, '#f8fafc');
    }
    const baseW = formLevel >= 1 ? 2.6 : 5.0;
    const tipW = formLevel >= 1 ? 0.7 : 2.4;
    const bladeCol = formLevel >= 1 ? '#09090b' : p.weaponBlade;
    const edgeCol = formLevel >= 1 ? '#ef4444' : p.weaponEdge;
    drawQuadPx(
      ctx,
      hx + nx * (baseW + 1), hy + ny * (baseW + 1),
      hx - nx * (baseW + 1), hy - ny * (baseW + 1),
      ex - nx * (tipW + 1), ey - ny * (tipW + 1),
      ex + nx * (tipW + 1), ey + ny * (tipW + 1),
      '#09090b'
    );
    drawQuadPx(
      ctx,
      hx + nx * baseW, hy + ny * baseW,
      hx - nx * baseW, hy - ny * baseW,
      ex - nx * tipW, ey - ny * tipW,
      ex + nx * tipW, ey + ny * tipW,
      bladeCol
    );
    drawLinePixels(ctx, hx - nx * (baseW - 1), hy - ny * (baseW - 1), ex - nx * (tipW - 0.5), ey - ny * (tipW - 0.5), 1.7, edgeCol);
    if (formLevel >= 1 || pose.weaponStyle === 'slash') {
      drawLinePixels(ctx, hx + cos * 3 - nx, hy + sin * 3 - ny, ex, ey, 1.1, '#ffffff');
    }
  } else if (id === 'madara') {
    // Iconic Uchiha War Gunbai fan with chain tail & crisp twin tomoe!
    const fx = hx + cos * 21;
    const fy = hy + sin * 21;
    drawTaperedLimbPx(ctx, hx - cos * 11, hy - sin * 11, fx, fy, 2.0, 2.4, '#78350f', '#451a03', '#b45309');
    drawLinePixels(ctx, hx - cos * 11, hy - sin * 11, hx - cos * 15 - 4, hy - sin * 11 + 10, 1.4, '#94a3b8');
    drawFilledCirclePx(ctx, fx, fy, 12, '#09090b');
    drawFilledCirclePx(ctx, fx, fy, 9.8, '#e2e8f0');
    drawFilledCirclePx(ctx, fx + 1, fy - 1, 7.6, '#ffffff');
    drawFilledCirclePx(ctx, fx, fy, 3.6, '#dc2626');
    drawLinePixels(ctx, fx - 8, fy + 2, fx + 8, fy + 2, 1.4, '#dc2626');
    drawFilledCirclePx(ctx, fx + 3.8, fy - 3.5, 1.5, '#09090b');
    drawFilledCirclePx(ctx, fx - 3.8, fy - 3.5, 1.5, '#09090b');
    drawFilledCirclePx(ctx, fx, fy + 5, 1.5, '#09090b');
  } else if (id === 'toji') {
    // Iconic pronged Inverted Spear of Heaven + dangling chain links!
    const tx = hx + cos * 23;
    const ty = hy + sin * 23;
    drawTaperedLimbPx(ctx, hx - cos * 7, hy - sin * 7, hx, hy, 1.6, 1.6, '#7c2d12', '#431407', '#fb923c');
    drawLinePixels(ctx, hx - cos * 7, hy - sin * 7, hx - cos * 11 - 5, hy - sin * 7 + 12, 1.2, '#64748b');
    px(ctx, hx - 2.5, hy - 3.5, 5, 7, '#facc15');
    px(ctx, hx - 1.5, hy - 2.5, 3, 5, '#fef08a');
    drawSpikeLock(ctx, hx, hy, tx, ty, 3.4, '#38bdf8', '#e0f2fe', '#09090b');
    drawSpikeLock(ctx, hx + cos * 6, hy + sin * 6, hx + cos * 15 + nx * 8, hy + sin * 15 + ny * 8, 2.0, '#7dd3fc', '#ffffff', '#09090b');
    drawLinePixels(ctx, hx + cos * 4, hy + sin * 4, tx, ty, 1.1, '#ffffff');
  } else if (id === 'escanor') {
    // Divine Axe Rhitta: towering ornate golden crescent battle-axe with sun crest!
    drawTaperedLimbPx(ctx, hx - cos * 12, hy - sin * 12, ex, ey, 2.8, 2.4, '#78350f', '#451a03', '#facc15');
    drawFilledCirclePx(ctx, hx - cos * 12, hy - sin * 12, 3.2, '#eab308');
    const ax = hx + cos * 29;
    const ay = hy + sin * 29;
    drawFilledCirclePx(ctx, ax + nx * 9, ay + ny * 9, 11.8, '#09090b');
    drawFilledCirclePx(ctx, ax + nx * 9, ay + ny * 9, 10.4, '#d97706');
    drawFilledCirclePx(ctx, ax + nx * 10, ay + ny * 10, 8.2, '#fde047');
    drawFilledCirclePx(ctx, ax + nx * 6, ay + ny * 6, 4.8, '#fefce8');
    // Rear counter-spike
    drawSpikeLock(ctx, ax, ay, ax - nx * 9, ay - ny * 9, 3.2, '#f59e0b', '#fef08a', '#09090b');
    drawLinePixels(ctx, ax + nx * 16, ay + ny * 16, ax + nx * 21, ay + ny * 21, 2.2, '#ffffff');
    // Sun core emblem
    drawFilledCirclePx(ctx, ax + nx * 5, ay + ny * 5, 2.6, '#ea580c');
    px(ctx, ax + nx * 5 - 1, ay + ny * 5 - 1, 2, 2, '#fef08a');
  } else if (id === 'jinwoo') {
    // Kamish's Wrath: glowing violet-edged curved cursed shadow dagger!
    drawTaperedLimbPx(ctx, hx - cos * 6, hy - sin * 6, hx, hy, 1.5, 1.5, '#1e1b4b', '#020617', '#7c3aed');
    drawLinePixels(ctx, hx + nx * 4, hy + ny * 4, hx - nx * 4, hy - ny * 4, 2, '#a855f7');
    drawSpikeLock(ctx, hx, hy, ex, ey, 3.2, '#5b21b6', '#f5d0fe', '#020617');
    drawLinePixels(ctx, hx + cos * 3 - nx, hy + sin * 3 - ny, ex, ey, 1.5, '#c084fc');
    drawLinePixels(ctx, hx + cos * 5, hy + sin * 5, hx + cos * 16, hy + sin * 16, 1.2, '#ffffff');
    if (backHandX !== undefined && backHandY !== undefined) {
      // Offhand matching Knight Killer dagger!
      const bAng = ang - 2.3;
      drawSpikeLock(ctx, backHandX, backHandY, backHandX + Math.cos(bAng) * 18, backHandY + Math.sin(bAng) * 18, 2.2, '#3b82f6', '#e0f2fe', '#020617');
    }
  } else if (id === 'rengoku') {
    // Flame Hashira Nichirin katana wreathed in blazing amber-crimson!
    const hiltX = hx - cos * 10;
    const hiltY = hy - sin * 10;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 1.6, 1.6, '#f8fafc', '#991b1b', '#ffffff');
    drawFilledCirclePx(ctx, hx, hy, 5.2, '#09090b');
    drawFilledCirclePx(ctx, hx, hy, 4.4, '#ef4444');
    drawFilledCirclePx(ctx, hx, hy, 2.8, '#facc15');
    drawSpikeLock(ctx, hx, hy, ex, ey, 2.9, '#ea580c', '#fef08a', '#450a0a');
    drawLinePixels(ctx, hx + cos * 3 - nx, hy + sin * 3 - ny, ex, ey, 1.8, '#facc15');
    drawLinePixels(ctx, hx + cos * 5, hy + sin * 5, ex, ey, 1.1, '#ffffff');
  } else if (id === 'zoro') {
    // Iconic Santoryu Three-Sword Style!
    // 1. Wado Ichimonji clenched in mouth
    if (headX !== undefined && headY !== undefined) {
      const mx = headX + 6;
      const my = headY + 4;
      drawLinePixels(ctx, mx - 8, my + 2, mx + 26, my - 3, 2.4, '#09090b');
      drawLinePixels(ctx, mx - 6, my + 2, mx + 25, my - 3, 1.4, '#f8fafc');
      drawLinePixels(ctx, mx - 8, my + 2, mx - 2, my + 1, 2, '#facc15');
    }
    // 2. Sandai Kitetsu in offhand
    if (backHandX !== undefined && backHandY !== undefined) {
      const oAng = ang + 0.45;
      drawLinePixels(ctx, backHandX, backHandY, backHandX + Math.cos(oAng) * 26, backHandY + Math.sin(oAng) * 26, 2.6, '#09090b');
      drawLinePixels(ctx, backHandX, backHandY, backHandX + Math.cos(oAng) * 25, backHandY + Math.sin(oAng) * 25, 1.4, '#4ade80');
    }
    // 3. Enma main hand blade with purple/emerald Conqueror Haki edge!
    const hiltX = hx - cos * 9;
    const hiltY = hy - sin * 9;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 1.6, 1.6, '#a855f7', '#09090b');
    drawLinePixels(ctx, hx + nx * 4.5, hy + ny * 4.5, hx - nx * 4.5, hy - ny * 4.5, 2.2, '#eab308');
    drawSpikeLock(ctx, hx, hy, ex, ey, 2.6, '#1e1b4b', '#e9d5ff', '#09090b');
    drawLinePixels(ctx, hx + cos * 2 - nx, hy + sin * 2 - ny, ex, ey, 1.6, formLevel >= 1 ? '#4ade80' : '#a855f7');
    drawLinePixels(ctx, hx + cos * 4 - nx, hy + sin * 4 - ny, ex, ey, 0.9, '#ffffff');
  } else if (id === 'levi') {
    // Twin Ultrahard Survey Corps ODM blades in reverse grip!
    const drawOdm = (ox: number, oy: number, a: number, len: number) => {
      const oc = Math.cos(a);
      const os = Math.sin(a);
      const tx = ox + oc * len;
      const ty = oy + os * len;
      drawTaperedLimbPx(ctx, ox - oc * 6, oy - os * 6, ox, oy, 1.6, 1.6, '#475569', '#09090b', '#cbd5e1');
      drawSpikeLock(ctx, ox, oy, tx, ty, 2.0, '#cbd5e1', '#ffffff', '#09090b');
      drawLinePixels(ctx, ox + oc * 4, oy + os * 4, tx, ty, 0.9, '#ffffff');
    };
    drawOdm(hx, hy, ang, pose.weaponLen + 5);
    if (backHandX !== undefined && backHandY !== undefined) {
      drawOdm(backHandX, backHandY, ang + 0.35, pose.weaponLen);
    }
  } else {
    // Sleek sculpted katanas (Sasuke Kusanagi / Yuta Cursed Katana / Tanjiro Nichirin / Aizen Kyoka Suigetsu)
    const hiltX = hx - cos * 9;
    const hiltY = hy - sin * 9;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 1.5, 1.6, p.scarf, '#09090b');
    drawLinePixels(
      ctx,
      hx + nx * 4.5,
      hy + ny * 4.5,
      hx - nx * 4.5,
      hy - ny * 4.5,
      2.1,
      id === 'tanjiro' ? '#09090b' : id === 'aizen' ? '#c084fc' : id === 'yuta' ? '#facc15' : '#e2e8f0'
    );
    const bladeCol = id === 'tanjiro' ? (formLevel >= 1 ? '#ef4444' : '#334155') : p.weaponBlade;
    drawSpikeLock(
      ctx,
      hx,
      hy,
      ex,
      ey,
      2.4,
      bladeCol,
      id === 'tanjiro' && formLevel >= 1 ? '#fef08a' : '#ffffff',
      '#09090b'
    );
    const energy =
      id === 'yuta'
        ? '#f472b6'
        : formLevel >= 1 || pose.weaponStyle === 'slash' || pose.weaponStyle === 'thrust'
          ? p.accentBright
          : p.weaponEdge;
    drawLinePixels(ctx, hx + cos * 2 - nx, hy + sin * 2 - ny, ex, ey, 1.6, energy);
    drawLinePixels(ctx, hx + cos * 4 - nx, hy + sin * 4 - ny, ex, ey, 0.9, '#ffffff');
  }
}

function drawFighterPoseToBuffer(
  ctx: CanvasRenderingContext2D,
  config: FighterConfig,
  state: FighterState,
  frame: number,
  formLevel: 0 | 1 | 2 | 3,
  isKlm = false
) {
  ctx.clearRect(0, 0, BUF_W, BUF_H);
  const id = config.id;
  const p = config.palette;
  const klmOn = isKlm && id === 'naruto';
  const bp = getBodyProfile(id);
  const pose = computePose(config, state, frame);
  const activeForm = getActiveForm(config, formLevel);
  const sway = Math.sin(frame * 0.14) * (state === 'walk' || state === 'dash' || state === 'backdash' ? 5.5 : 2.2);

  const ox = ORIGIN_X;
  const oy = ORIGIN_Y;
  const hipX = ox + pose.torsoX;
  const hipY = oy + pose.torsoY;
  const shoulderX = hipX + pose.lean;
  const shoulderY = hipY - bp.torsoH;
  const headX = ox + pose.headX;
  const headY = oy + pose.headY - 1;
  const sw = bp.shoulderW;
  const ww = bp.waistW;

  const backFootX = ox + pose.backFootX;
  const backFootY = oy + pose.backFootY;
  const frontFootX = ox + pose.frontFootX;
  const frontFootY = oy + pose.frontFootY;

  const backHandX = ox + pose.backHandX;
  const backHandY = oy + pose.backHandY;
  const frontHandX = ox + pose.frontHandX;
  const frontHandY = oy + pose.frontHandY;

  // Compute crisp 2-bone elbow & knee bends for natural athletic silhouettes
  const [bElbowX, bElbowY] = solveJoint(shoulderX - 3, shoulderY + 2, backHandX, backHandY, -2.5, 2.5);
  const [fElbowX, fElbowY] = solveJoint(shoulderX + 3, shoulderY + 2, frontHandX, frontHandY, -3, 2.5);
  const [bKneeX, bKneeY] = solveJoint(hipX - 2, hipY + 1, backFootX, backFootY - 4, 3.5, -1);
  const [fKneeX, fKneeY] = solveJoint(hipX + 3, hipY + 1, frontFootX, frontFootY - 4, 4.5, -1.5);

  const bareArms = Boolean(bp.bareArms);
  const armBase = klmOn ? '#facc15' : bareArms ? p.skin : id === 'vegeta' ? '#1d4ed8' : id === 'saitama' ? '#facc15' : p.primary;
  const armShadow = klmOn ? '#d97706' : bareArms ? p.skinShadow : id === 'vegeta' ? '#1e3a8a' : id === 'saitama' ? '#ca8a04' : p.primaryShadow;
  const armHi = klmOn ? '#fef9c3' : bareArms ? shadeHex(p.skin, 1.13) : shadeHex(armBase, 1.26);

  const legBack = klmOn ? '#d97706' : id === 'goku' || id === 'naruto' ? p.primaryShadow : id === 'saitama' ? '#ca8a04' : p.secondaryShadow;
  const legFront = klmOn ? '#facc15' : id === 'goku' || id === 'naruto' ? p.primary : id === 'saitama' ? '#facc15' : p.secondary;
  const legHi = klmOn ? '#fef9c3' : shadeHex(legFront, 1.28);

  // Back billowing cloak / coat tail / haori layer (includes KLM flaming chakra coat!)
  if (
    klmOn ||
    id === 'itachi' ||
    id === 'ichigo' ||
    id === 'zoro' ||
    id === 'madara' ||
    id === 'tanjiro' ||
    id === 'levi' ||
    id === 'saitama' ||
    id === 'aizen' ||
    id === 'jinwoo' ||
    id === 'rengoku'
  ) {
    const tailCol = klmOn
      ? '#f59e0b'
      : id === 'zoro' || id === 'levi'
        ? '#14532d'
        : id === 'madara'
          ? '#7f1d1d'
          : id === 'tanjiro'
            ? '#059669'
            : id === 'saitama' || id === 'aizen' || id === 'rengoku'
              ? '#f8fafc'
              : '#09090b';
    const tailLen = klmOn ? 20 : id === 'saitama' || id === 'jinwoo' ? 19 : id === 'rengoku' ? 16 : 14;
    const tailFlare = klmOn ? 23 : id === 'saitama' || id === 'jinwoo' ? 21 : 16;
    drawQuadPx(
      ctx,
      hipX - ww - 2, hipY - 2,
      hipX + ww, hipY - 2,
      hipX + 4 + sway * 0.45, hipY + tailLen - 1,
      hipX - tailFlare + sway, hipY + tailLen,
      tailCol
    );
    if (klmOn) {
      // KLM flared golden chakra coat with obsidian flame markings & blinding white-gold hem!
      drawQuadPx(
        ctx,
        hipX - ww - 1, hipY,
        hipX + ww - 1, hipY,
        hipX + 2 + sway * 0.4, hipY + tailLen - 3,
        hipX - tailFlare + 3 + sway, hipY + tailLen - 2,
        '#fde047'
      );
      drawLinePixels(ctx, hipX - tailFlare + sway, hipY + tailLen, hipX + 3 + sway * 0.4, hipY + tailLen - 1, 2.2, '#09090b');
      drawLinePixels(ctx, hipX - 11 + sway * 0.55, hipY + 3, hipX - 18 + sway * 0.9, hipY + tailLen - 2, 1.8, '#09090b');
      drawLinePixels(ctx, hipX - 3 + sway * 0.4, hipY + 3, hipX - 6 + sway * 0.65, hipY + tailLen - 2, 1.6, '#09090b');
      drawFilledCirclePx(ctx, hipX - 12 + sway * 0.7, hipY + tailLen - 6, 1.6, '#09090b');
      drawFilledCirclePx(ctx, hipX - 4 + sway * 0.5, hipY + tailLen - 5, 1.5, '#09090b');
    } else if (id === 'saitama') {
      drawLinePixels(ctx, hipX - 17 + sway, hipY + tailLen - 3, hipX + 2 + sway * 0.4, hipY + tailLen - 5, 1.6, '#cbd5e1');
    } else if (id === 'tanjiro') {
      px(ctx, hipX - 11 + sway * 0.6, hipY + 5, 4, 4, '#09090b');
      px(ctx, hipX - 5 + sway * 0.5, hipY + 9, 4, 4, '#09090b');
    } else if (id === 'jinwoo') {
      // Glowing violet Shadow Monarch coat wisps!
      drawLinePixels(ctx, hipX - tailFlare + sway, hipY + tailLen, hipX - 2 + sway * 0.4, hipY + tailLen - 2, 2.2, '#8b5cf6');
      drawLinePixels(ctx, hipX - tailFlare + sway, hipY + tailLen - 1, hipX - 10 + sway * 0.6, hipY + tailLen - 3, 1.2, '#e9d5ff');
    } else if (id === 'rengoku') {
      // Jagged flame-tipped haori hem!
      drawLinePixels(ctx, hipX - 15 + sway, hipY + tailLen - 1, hipX + 2 + sway * 0.4, hipY + tailLen - 2, 3.2, '#ea580c');
      drawLinePixels(ctx, hipX - 14 + sway, hipY + tailLen - 3, hipX + 1 + sway * 0.4, hipY + tailLen - 4, 1.6, '#facc15');
    } else if (id === 'aizen') {
      drawLinePixels(ctx, hipX - 14 + sway, hipY + tailLen - 2, hipX + 2 + sway * 0.4, hipY + tailLen - 2, 1.6, '#312e81');
    }
  }

  // Back arm (2-segment tapered bicep -> forearm + sculpted fist)
  const bArmBase = bp.armR * 0.9;
  drawTaperedLimbPx(ctx, shoulderX - sw * 0.36, shoulderY + 2, bElbowX, bElbowY, bArmBase, bArmBase * 0.78, armShadow, shadeHex(armShadow, 0.78));
  drawTaperedLimbPx(ctx, bElbowX, bElbowY, backHandX, backHandY, bArmBase * 0.78, bArmBase * 0.62, armShadow, shadeHex(armShadow, 0.76));
  drawFilledCirclePx(
    ctx,
    backHandX,
    backHandY,
    id === 'saitama' || bp.stance === 'heavy' ? 3.5 : 2.6,
    id === 'vegeta' ? '#cbd5e1' : id === 'saitama' ? '#b91c1c' : p.skinShadow
  );

  // Back leg (2-segment thigh -> calf + sculpted boot/sandal)
  const isBaggy = Boolean(bp.baggyLegs);
  const lR = bp.legR;
  drawTaperedLimbPx(ctx, hipX - ww * 0.35, hipY + 2, bKneeX, bKneeY, isBaggy ? lR * 1.12 : lR * 0.92, isBaggy ? lR * 0.95 : lR * 0.72, legBack, shadeHex(legBack, 0.76));
  drawTaperedLimbPx(ctx, bKneeX, bKneeY, backFootX, backFootY - 4, isBaggy ? lR * 0.92 : lR * 0.68, lR * 0.52, legBack, shadeHex(legBack, 0.76));
  drawShoePx(
    ctx,
    backFootX,
    backFootY,
    id === 'vegeta' || id === 'broly' ? '#e2e8f0' : id === 'goku' ? '#1e3a8a' : id === 'saitama' ? '#dc2626' : id === 'escanor' ? '#78350f' : p.outline,
    id === 'goku' ? '#ca8a04' : id === 'saitama' ? '#991b1b' : id === 'escanor' ? '#eab308' : '#334155',
    id === 'vegeta' || id === 'goku' || id === 'escanor' ? '#eab308' : id === 'saitama' ? '#fca5a5' : '#475569',
    id === 'goku' || id === 'vegeta' || id === 'saitama' || id === 'escanor',
    id === 'naruto' || id === 'sasuke' || id === 'itachi' ? p.skinShadow : undefined
  );

  // Front leg (sculpted thigh -> calf with directional cel highlight + distinct footwear)
  drawTaperedLimbPx(ctx, hipX + ww * 0.45, hipY + 2, fKneeX, fKneeY, isBaggy ? lR * 1.16 : lR, isBaggy ? lR : lR * 0.76, legFront, legBack, legHi);
  drawTaperedLimbPx(ctx, fKneeX, fKneeY, frontFootX, frontFootY - 4, isBaggy ? lR * 0.94 : lR * 0.74, lR * 0.55, legFront, legBack, legHi);
  drawShoePx(
    ctx,
    frontFootX,
    frontFootY,
    id === 'vegeta' ? '#f8fafc' : id === 'goku' ? '#1d4ed8' : id === 'luffy' ? '#78350f' : id === 'saitama' ? '#ef4444' : id === 'escanor' ? '#92400e' : '#18181b',
    id === 'goku' || id === 'vegeta' || id === 'escanor' ? '#facc15' : id === 'luffy' ? '#d97706' : id === 'saitama' ? '#991b1b' : '#64748b',
    id === 'goku' ? '#ef4444' : id === 'vegeta' || id === 'escanor' ? '#eab308' : id === 'luffy' ? '#fef08a' : id === 'rengoku' ? '#ef4444' : '#e2e8f0',
    id === 'goku' || id === 'vegeta' || id === 'saitama' || id === 'escanor',
    id === 'naruto' || id === 'sasuke' || id === 'itachi' ? p.skin : undefined
  );
  if (klmOn) {
    // Crisp black KLM leg seals anchored to both knees/shins!
    drawLinePixels(ctx, hipX + ww * 0.3, hipY + 3, fKneeX, fKneeY, 1.5, '#09090b');
    drawLinePixels(ctx, fKneeX, fKneeY, frontFootX, frontFootY - 5, 1.4, '#09090b');
    drawLinePixels(ctx, bKneeX, bKneeY, backFootX, backFootY - 5, 1.3, '#09090b');
    px(ctx, fKneeX - 3, fKneeY - 1, 6, 2, '#09090b');
    px(ctx, bKneeX - 3, bKneeY - 1, 5, 2, '#09090b');
  } else if (id === 'luffy') {
    px(ctx, fKneeX - 4, fKneeY - 1, 8, 3, '#f8fafc');
    px(ctx, bKneeX - 3, bKneeY - 1, 7, 3, '#e2e8f0');
  } else if (id === 'rengoku') {
    // Flame-patterned Demon Slayer leg wraps (kyahan)
    drawLinePixels(ctx, fKneeX, fKneeY + 1, frontFootX, frontFootY - 5, 2.8, '#f8fafc');
    drawLinePixels(ctx, fKneeX + 1, fKneeY + 3, frontFootX + 1, frontFootY - 6, 1.4, '#ef4444');
  } else if (id === 'tanjiro') {
    drawLinePixels(ctx, fKneeX, fKneeY + 2, frontFootX, frontFootY - 5, 2.4, '#e2e8f0');
  }

  // Flared front skirts / Akatsuki cloak / shihakusho hakama / Sasuke purple rope apron
  if (id === 'itachi' || id === 'ichigo' || id === 'sukuna' || id === 'sasuke') {
    const skMain = id === 'sasuke' ? '#312e81' : p.primary;
    const skDark = id === 'sasuke' ? '#1e1b4b' : p.primaryShadow;
    drawQuadPx(
      ctx,
      hipX - ww - 2, hipY - 2,
      hipX + ww + 2, hipY - 2,
      hipX + ww + 5 - sway * 0.25, hipY + 13,
      hipX - ww - 7 + sway, hipY + 14,
      skMain
    );
    drawQuadPx(
      ctx,
      hipX - ww - 2, hipY - 2,
      hipX - 1, hipY - 2,
      hipX - 4 + sway * 0.6, hipY + 13,
      hipX - ww - 7 + sway, hipY + 14,
      skDark
    );
    if (id === 'itachi') {
      drawFilledCirclePx(ctx, hipX + 1, hipY + 6, 3.8, '#f8fafc');
      drawFilledCirclePx(ctx, hipX + 4, hipY + 7, 2.5, '#f8fafc');
      drawFilledCirclePx(ctx, hipX + 1, hipY + 6, 2.3, '#dc2626');
      drawFilledCirclePx(ctx, hipX + 4, hipY + 7, 1.5, '#ef4444');
    } else if (id === 'sukuna') {
      drawLinePixels(ctx, hipX - 11 + sway, hipY + 12, hipX + 10 - sway * 0.25, hipY + 11, 2, '#991b1b');
    } else if (id === 'ichigo') {
      drawTriPx(ctx, hipX + 2, hipY + 5, hipX + 6, hipY + 13, hipX - 1, hipY + 13, '#09090b');
    }
  }

  // Yuta: diagonal back katana scabbard
  if (id === 'yuta') {
    drawTaperedLimbPx(ctx, shoulderX - sw - 2, shoulderY - 9, hipX + ww + 3, hipY + 4, 2.1, 1.7, '#09090b', '#09090b', '#f8fafc');
  }

  // Athletic V-taper cel-shaded torso scaled precisely to BodyProfile!
  const torsoMain = klmOn ? '#facc15' : bp.bareTorso ? p.skin : p.primary;
  const torsoShade = klmOn ? '#d97706' : bp.bareTorso ? p.skinShadow : p.primaryShadow;
  const torsoHi = klmOn ? '#ffffff' : shadeHex(torsoMain, 1.24);
  drawQuadPx(
    ctx,
    shoulderX - sw, shoulderY - 2,
    shoulderX + sw, shoulderY - 2,
    hipX + ww, hipY + 1,
    hipX - ww, hipY + 1,
    torsoMain
  );
  // Left shadow plane
  drawQuadPx(
    ctx,
    shoulderX - sw, shoulderY - 2,
    shoulderX - 1, shoulderY - 2,
    hipX - 1, hipY + 1,
    hipX - ww, hipY + 1,
    torsoShade
  );
  // Crisp right-edge rim light
  drawLinePixels(ctx, shoulderX + sw - 1, shoulderY - 1, hipX + ww - 1, hipY, 1.5, activeForm ? activeForm.auraBright : torsoHi);

  // Signature anime costumes & chest details
  if (id === 'goku') {
    drawTriPx(ctx, shoulderX - 4, shoulderY - 2, shoulderX + 5, shoulderY - 2, shoulderX + 2, shoulderY + 6.5, p.secondary);
    drawLinePixels(ctx, shoulderX - 4, shoulderY - 1, shoulderX + 2, shoulderY + 6.5, 1.4, p.primaryShadow);
    px(ctx, shoulderX + 3.5, shoulderY + 2, 3.2, 2.4, '#1e3a8a');
    px(ctx, shoulderX + 4.5, shoulderY + 2.5, 1, 1, '#f8fafc');
  } else if (id === 'gojo' || id === 'megumi') {
    drawQuadPx(ctx, shoulderX - 6, shoulderY - 6, shoulderX + 7, shoulderY - 6, shoulderX + sw - 1, shoulderY, shoulderX - sw + 2, shoulderY, p.primary);
    px(ctx, shoulderX - 5, shoulderY - 5, 11, 1, '#64748b');
    drawLinePixels(ctx, shoulderX + 1, shoulderY - 2, hipX + 1, hipY, 1.4, '#09090b');
    px(ctx, shoulderX + 3, shoulderY + 1, 2, 2, '#facc15');
    px(ctx, shoulderX + 2, shoulderY + 6, 2, 2, '#facc15');
  } else if (id === 'luffy') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX - 2, shoulderY - 2, hipX - 2, hipY + 1, hipX - ww - 1, hipY + 1, p.primary);
    drawQuadPx(ctx, shoulderX + 3.5, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww + 1, hipY + 1, hipX + 3, hipY + 1, p.primary);
    drawLinePixels(ctx, shoulderX - 1, shoulderY + 2, shoulderX + 3, shoulderY + 7, 1.3, '#9a3412');
    drawLinePixels(ctx, shoulderX + 3, shoulderY + 2, shoulderX - 1, shoulderY + 7, 1.3, '#9a3412');
    px(ctx, shoulderX - 5, shoulderY + 1, 2, 2, '#facc15');
    px(ctx, shoulderX - 5, shoulderY + 5, 2, 2, '#facc15');
  } else if (id === 'itachi') {
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 7, shoulderX + sw - 1, shoulderY - 7, shoulderX + sw, shoulderY, shoulderX - sw, shoulderY, '#09090b');
    drawLinePixels(ctx, shoulderX - sw + 2, shoulderY - 5, shoulderX + sw - 2, shoulderY - 5, 2, '#dc2626');
    drawFilledCirclePx(ctx, shoulderX + 1, shoulderY + 5, 3.2, '#f8fafc');
    drawFilledCirclePx(ctx, shoulderX + 1, shoulderY + 5, 2, '#dc2626');
  } else if (id === 'yuta') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 4, shoulderX + sw, shoulderY - 4, hipX + ww, hipY, hipX - ww, hipY, '#f8fafc');
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 4, shoulderX - 2, shoulderY - 4, hipX - 2, hipY, hipX - ww, hipY, '#cbd5e1');
    drawLinePixels(ctx, shoulderX + 2, shoulderY - 2, hipX + 2, hipY, 1.6, '#0f172a');
    px(ctx, shoulderX + 4, shoulderY + 2, 2, 2, '#facc15');
  } else if (id === 'sukuna') {
    px(ctx, shoulderX - 7, shoulderY, 6, 2, '#09090b');
    px(ctx, shoulderX + 2, shoulderY + 1, 6, 2, '#09090b');
    px(ctx, shoulderX - 4, shoulderY + 5, 3, 2, '#09090b');
    px(ctx, shoulderX + 1, shoulderY + 5, 5, 2, '#09090b');
    drawLinePixels(ctx, shoulderX - sw + 1, shoulderY - 1, hipX - ww, hipY, 2.4, '#18181b');
    drawLinePixels(ctx, shoulderX - 2, shoulderY + 4, shoulderX + 6, shoulderY + 4, 1, p.skinShadow);
  } else if (id === 'ichigo') {
    drawTriPx(ctx, shoulderX - 4, shoulderY - 2, shoulderX + 4, shoulderY - 2, shoulderX, shoulderY + 5, '#f8fafc');
    drawLinePixels(ctx, shoulderX - sw + 2, shoulderY - 2, hipX + ww - 1, hipY, 2.6, '#dc2626');
    px(ctx, shoulderX - 1, shoulderY + 3, 3, 2, '#e2e8f0');
  } else if (id === 'sasuke') {
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 5, shoulderX + sw - 1, shoulderY - 5, shoulderX + sw - 1, shoulderY + 1, shoulderX - sw + 1, shoulderY + 1, '#f8fafc');
    drawTriPx(ctx, shoulderX - 3, shoulderY - 1, shoulderX + 4, shoulderY - 1, shoulderX + 1, shoulderY + 6, p.skin);
  } else if (id === 'yuji') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#1e293b');
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 6, shoulderX + sw, shoulderY - 6, shoulderX + sw, shoulderY, shoulderX - sw, shoulderY, '#dc2626');
    drawLinePixels(ctx, shoulderX - sw + 2, shoulderY - 4, shoulderX + sw - 2, shoulderY - 4, 2, '#ef4444');
    px(ctx, shoulderX + 2, shoulderY + 3, 2, 2, '#facc15');
  } else if (id === 'zoro') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX - 2, shoulderY - 2, hipX - 2, hipY + 1, hipX - ww - 1, hipY + 1, '#14532d');
    drawQuadPx(ctx, shoulderX + 4, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww + 1, hipY + 1, hipX + 3, hipY + 1, '#166534');
    drawLinePixels(ctx, shoulderX - 2, shoulderY, shoulderX + 4, shoulderY + 9, 1.6, '#9a3412');
    px(ctx, hipX - ww, hipY - 3, ww * 2 + 1, 5, '#22c55e');
  } else if (id === 'vegeta') {
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 3, shoulderX + sw - 1, shoulderY - 3, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#f8fafc');
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 3, shoulderX + sw - 1, shoulderY - 3, shoulderX + ww, shoulderY + 2, shoulderX - ww, shoulderY + 2, '#eab308');
    drawTriPx(ctx, shoulderX - sw - 4, shoulderY - 4, shoulderX - sw + 2, shoulderY - 4, shoulderX - sw + 1, shoulderY + 3, '#facc15');
    drawTriPx(ctx, shoulderX + sw + 4, shoulderY - 4, shoulderX + sw - 2, shoulderY - 4, shoulderX + sw - 1, shoulderY + 3, '#eab308');
    px(ctx, hipX - ww + 1, hipY - 4, ww * 2 - 1, 5, '#1d4ed8');
  } else if (id === 'madara') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#b91c1c');
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX - 2, shoulderY - 3, hipX - 2, hipY + 1, hipX - ww, hipY + 1, '#7f1d1d');
    px(ctx, shoulderX - sw + 2, shoulderY + 1, sw * 2 - 4, 1.5, '#09090b');
    px(ctx, shoulderX - ww, shoulderY + 5, ww * 2 + 1, 1.5, '#09090b');
    drawQuadPx(ctx, shoulderX - sw - 4, shoulderY - 4, shoulderX - sw + 3, shoulderY - 4, shoulderX - sw + 3, shoulderY + 4, shoulderX - sw - 3, shoulderY + 3, '#dc2626');
    drawQuadPx(ctx, shoulderX + sw - 3, shoulderY - 4, shoulderX + sw + 4, shoulderY - 4, shoulderX + sw + 3, shoulderY + 3, shoulderX + sw - 3, shoulderY + 4, '#b91c1c');
  } else if (id === 'toji') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#18181b');
    drawLinePixels(ctx, shoulderX - 3, shoulderY + 3.5, shoulderX + 6, shoulderY + 3.5, 1.1, '#3f3f46');
    drawLinePixels(ctx, shoulderX - 2, shoulderY + 7.5, shoulderX + 4, shoulderY + 7.5, 1, '#27272a');
    // Coiled white Inventory Curse worm scarf with glowing eye!
    drawTaperedLimbPx(ctx, shoulderX - sw + 1, shoulderY - 3, shoulderX + sw - 1, shoulderY - 2, 3.6, 3.0, '#e2e8f0', '#94a3b8', '#f8fafc');
    drawFilledCirclePx(ctx, shoulderX + sw - 3, shoulderY - 2, 3.1, '#cbd5e1');
    px(ctx, shoulderX + sw - 2, shoulderY - 3, 1.2, 1.2, '#a855f7');
  } else if (id === 'tanjiro') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#18181b');
    drawQuadPx(ctx, shoulderX - sw - 1, shoulderY - 2, shoulderX - 2, shoulderY - 2, hipX - 2, hipY + 1, hipX - ww - 1, hipY + 1, '#10b981');
    drawQuadPx(ctx, shoulderX + 4, shoulderY - 2, shoulderX + sw + 1, shoulderY - 2, hipX + ww + 1, hipY + 1, hipX + 3, hipY + 1, '#10b981');
    px(ctx, shoulderX - sw, shoulderY, 3, 3, '#09090b');
    px(ctx, shoulderX - sw + 3, shoulderY + 4, 3, 3, '#09090b');
    px(ctx, shoulderX + sw - 4, shoulderY + 1, 3, 3, '#09090b');
    px(ctx, shoulderX + sw - 6, shoulderY + 5, 3, 3, '#09090b');
  } else if (id === 'levi') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#78350f');
    drawQuadPx(ctx, shoulderX - sw - 1, shoulderY - 4, shoulderX + sw + 1, shoulderY - 4, shoulderX + sw, shoulderY + 2, shoulderX - sw, shoulderY + 2, '#166534');
    drawTriPx(ctx, shoulderX - 2, shoulderY - 3, shoulderX + 4, shoulderY - 3, shoulderX + 1, shoulderY + 5, '#f8fafc');
    drawLinePixels(ctx, shoulderX - 5, shoulderY + 1, hipX + 4, hipY, 1.3, '#18181b');
  } else if (id === 'saitama') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 2, shoulderX + sw, shoulderY - 2, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#facc15');
    drawLinePixels(ctx, shoulderX + 1, shoulderY, hipX + 1, hipY, 1.4, '#ca8a04');
    drawFilledCirclePx(ctx, shoulderX - 4.5, shoulderY - 2, 2.2, '#18181b');
    drawFilledCirclePx(ctx, shoulderX + 4.5, shoulderY - 2, 2.2, '#18181b');
    px(ctx, hipX - ww, hipY - 2, ww * 2, 3, '#18181b');
    px(ctx, hipX - 1.5, hipY - 2, 4, 3, '#eab308');
  } else if (id === 'broly') {
    // Colossal bare muscular Saiyan chest + sculpted pecs/abs + diagonal scar + green pelt!
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, hipX + ww, hipY + 1, hipX - ww, hipY + 1, p.skin);
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX - 3, shoulderY - 3, hipX - 3, hipY + 1, hipX - ww, hipY + 1, p.skinShadow);
    drawLinePixels(ctx, shoulderX - 5, shoulderY, shoulderX + 6, shoulderY + 10, 1.8, '#9a3412');
    px(ctx, shoulderX - 8, shoulderY + 4, 16, 1.5, p.skinShadow);
    px(ctx, shoulderX - 6, shoulderY + 9, 12, 1.2, p.skinShadow);
    // Legendary gold-rimmed collar/neckband in base
    if (formLevel === 0) {
      px(ctx, shoulderX - 5, shoulderY - 3, 10, 2, '#facc15');
    }
    drawQuadPx(ctx, hipX - ww - 2, hipY - 4, hipX + ww + 2, hipY - 4, hipX + ww + 3, hipY + 6, hipX - ww - 3, hipY + 6, '#15803d');
    px(ctx, hipX - ww, hipY - 3, ww * 2, 2.5, '#4ade80');
  } else if (id === 'aizen') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#f8fafc');
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX - 2, shoulderY - 3, hipX - 2, hipY + 1, hipX - ww, hipY + 1, '#cbd5e1');
    drawLinePixels(ctx, shoulderX - 3, shoulderY - 2, shoulderX + 3, shoulderY + 8, 1.9, '#1e1b4b');
    px(ctx, hipX - ww, hipY - 2, ww * 2, 3, '#312e81');
  } else if (id === 'killua') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#f8fafc');
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 1, shoulderX + sw, shoulderY - 1, hipX + ww, hipY + 1, hipX - ww, hipY + 1, '#1e3a8a');
    drawTriPx(ctx, shoulderX - 3, shoulderY - 2, shoulderX + 4, shoulderY - 2, shoulderX + 1, shoulderY + 5, '#f8fafc');
  } else if (id === 'jinwoo') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, hipX + ww + 2, hipY + 3, hipX - ww - 2, hipY + 3, '#09090b');
    drawLinePixels(ctx, shoulderX - 2, shoulderY - 2, shoulderX + 3, shoulderY + 10, 2.2, '#8b5cf6');
    drawLinePixels(ctx, shoulderX + 3, shoulderY - 2, shoulderX + 1, shoulderY + 10, 1.5, '#e9d5ff');
    px(ctx, hipX - ww - 1, hipY - 2, ww * 2 + 2, 3, '#1e1b4b');
  } else if (id === 'rengoku') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, hipX + ww + 2, hipY + 2, hipX - ww - 2, hipY + 2, '#f8fafc');
    drawQuadPx(ctx, shoulderX - 3, shoulderY - 2, shoulderX + 3, shoulderY - 2, hipX + 2, hipY + 1, hipX - 2, hipY + 1, '#18181b');
    drawQuadPx(ctx, hipX - ww - 2, hipY - 3, hipX + ww + 2, hipY - 3, hipX + ww + 3, hipY + 3, hipX - ww - 3, hipY + 3, '#ea580c');
    px(ctx, hipX - ww - 1, hipY - 1, ww * 2 + 2, 2, '#facc15');
    px(ctx, shoulderX - 2, shoulderY - 1, 4, 2, '#facc15');
  } else if (id === 'escanor') {
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 4, shoulderX + sw, shoulderY - 4, hipX + ww + 1, hipY + 2, hipX - ww - 1, hipY + 2, '#eab308');
    drawQuadPx(ctx, shoulderX - sw * 0.6, shoulderY - 2, shoulderX + sw * 0.6, shoulderY - 2, hipX + ww * 0.7, hipY + 1, hipX - ww * 0.7, hipY + 1, '#78350f');
    drawFilledCirclePx(ctx, shoulderX - sw + 1, shoulderY - 2, 5.2, '#09090b');
    drawFilledCirclePx(ctx, shoulderX - sw + 1, shoulderY - 2, 4.1, '#facc15');
    drawFilledCirclePx(ctx, shoulderX + sw - 1, shoulderY - 2, 5.2, '#09090b');
    drawFilledCirclePx(ctx, shoulderX + sw - 1, shoulderY - 2, 4.1, '#fde047');
    px(ctx, hipX - ww, hipY - 2, ww * 2 + 1, 3.2, '#dc2626');
  } else if (id === 'kenjaku') {
    // Authentic black Buddhist monk robes with draped gold kasaya stole!
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 4, shoulderX + sw, shoulderY - 4, hipX + ww + 2, hipY + 3, hipX - ww - 2, hipY + 3, '#09090b');
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 2, shoulderX + sw - 1, shoulderY - 2, hipX + ww + 1, hipY + 2, hipX - ww - 1, hipY + 2, '#18181b');
    // Flowing diagonal gold stole (kesa) across chest & shoulder
    const stoleCol = formLevel >= 2 ? '#b91c1c' : '#d97706';
    const stoleHi = formLevel >= 2 ? '#fca5a5' : '#facc15';
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 3.5, shoulderX - 1, shoulderY - 3.5, hipX + ww + 0.5, hipY + 1.5, hipX + 1, hipY + 1.5, stoleCol);
    drawLinePixels(ctx, shoulderX - sw + 2, shoulderY - 3, hipX + ww - 1, hipY + 1, 1.4, stoleHi);
    // Dark purple anti-gravity collar glow in Form 1 / crimson in Form 2
    if (formLevel === 1) {
      drawLinePixels(ctx, shoulderX - 4, shoulderY - 3, shoulderX + 4, shoulderY - 3, 1.6, '#c084fc');
    } else if (formLevel >= 2) {
      drawLinePixels(ctx, shoulderX - 4, shoulderY - 3, shoulderX + 4, shoulderY - 3, 1.6, '#f43f5e');
    }
    px(ctx, hipX - ww - 1, hipY - 1.5, ww * 2 + 2, 2.5, formLevel >= 2 ? '#991b1b' : '#b45309');
  } else if (id === 'kaguya') {
    // Regal flowing white Otsutsuki kimono robe with black high collar & 6 black tomoe markings!
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 4, shoulderX + sw, shoulderY - 4, hipX + ww + 4, hipY + 9, hipX - ww - 4, hipY + 9, '#cbd5e1');
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 2, shoulderX + sw - 1, shoulderY - 2, hipX + ww + 3, hipY + 8, hipX - ww - 3, hipY + 8, '#f8fafc');
    // Black-and-crimson royal sash & collar
    drawLinePixels(ctx, shoulderX - 4, shoulderY - 3, shoulderX + 4, shoulderY - 3, 2.2, '#09090b');
    drawLinePixels(ctx, shoulderX - 3, shoulderY - 1, shoulderX + 3, shoulderY - 1, 1.1, formLevel >= 1 ? '#ef4444' : '#7e22ce');
    // Signature black tomoe beads across chest!
    for (let ti = -2; ti <= 2; ti++) {
      drawFilledCirclePx(ctx, shoulderX + ti * 3.0, shoulderY + 3.2 + (2 - Math.abs(ti)) * 0.5, 1.25, '#09090b');
    }
    px(ctx, hipX - ww - 2, hipY - 1, ww * 2 + 4, 2.8, formLevel >= 2 ? '#7e22ce' : '#1e1b4b');
  } else if (id === 'pain') {
    // Iconic black Akatsuki cloak with high upturned collar & crimson clouds!
    drawQuadPx(ctx, shoulderX - sw, shoulderY - 5, shoulderX + sw, shoulderY - 5, hipX + ww + 4, hipY + 9, hipX - ww - 4, hipY + 9, '#030712');
    drawQuadPx(ctx, shoulderX - sw + 1, shoulderY - 3, shoulderX + sw - 1, shoulderY - 3, hipX + ww + 3, hipY + 8, hipX - ww - 3, hipY + 8, '#111827');
    // High red-lined Akatsuki collar
    drawLinePixels(ctx, shoulderX - sw + 0.5, shoulderY - 4.5, shoulderX + sw - 0.5, shoulderY - 4.5, 2.2, '#dc2626');
    drawLinePixels(ctx, shoulderX + 0.5, shoulderY - 3, hipX + 0.5, hipY + 8, 1.2, '#dc2626');
    // Red Akatsuki clouds with white trim
    drawFilledCirclePx(ctx, shoulderX - 3.5, shoulderY + 4.5, 2.1, '#ef4444');
    drawFilledCirclePx(ctx, shoulderX + 3.8, shoulderY + 10.5, 2.0, '#ef4444');
    drawFilledCirclePx(ctx, shoulderX - 2.0, shoulderY + 14.0, 1.7, '#dc2626');
  } else if (id === 'naruto') {
    if (klmOn) {
      // Iconic Kurama Link Mode golden-yellow chest + crisp black open-cloak seals & 6 magatama collar!
      drawQuadPx(ctx, shoulderX - sw, shoulderY - 4, shoulderX + sw, shoulderY - 4, shoulderX + sw - 1, shoulderY + 1, shoulderX - sw + 1, shoulderY + 1, '#09090b');
      drawLinePixels(ctx, shoulderX - sw + 1, shoulderY - 3, shoulderX + sw - 1, shoulderY - 3, 1.5, '#fde047');
      // Black seal center zip + diagonal ribcage Kurama markings
      drawLinePixels(ctx, shoulderX + 1, shoulderY, hipX + 1, hipY, 2.0, '#09090b');
      drawLinePixels(ctx, shoulderX - sw + 1, shoulderY + 1, shoulderX - 1, shoulderY + 7, 1.8, '#09090b');
      drawLinePixels(ctx, shoulderX + sw - 1, shoulderY + 1, shoulderX + 2, shoulderY + 7, 1.8, '#09090b');
      // Center blazing white-gold chest core (Six Paths / Kurama heart glow)
      drawFilledCirclePx(ctx, shoulderX + 1, shoulderY + 5, 3.0, '#fef9c3');
      drawFilledCirclePx(ctx, shoulderX + 1, shoulderY + 5, 1.3, '#ffffff');
      // Iconic 6 black magatama necklace beads across collar!
      for (let mi = -2; mi <= 2; mi++) {
        const mx = shoulderX + mi * 3.1;
        const my = shoulderY + 1.4 + (2 - Math.abs(mi)) * 0.7;
        drawFilledCirclePx(ctx, mx, my, 1.35, '#09090b');
      }
      // Flaming black Uzumaki shoulder seal
      drawFilledCirclePx(ctx, shoulderX - sw + 1.8, shoulderY + 1.8, 2.1, '#09090b');
      px(ctx, shoulderX - sw + 1.2, shoulderY + 1.2, 1.2, 1.2, '#fde047');
    } else {
      // Classic Naruto zippered orange-black Hokage/Shippuden jacket
      drawQuadPx(ctx, shoulderX - sw, shoulderY - 3, shoulderX + sw, shoulderY - 3, shoulderX + sw - 1, shoulderY + 2.5, shoulderX - sw + 1, shoulderY + 2.5, '#0f172a');
      drawLinePixels(ctx, shoulderX + 1, shoulderY, hipX + 1, hipY, 1.6, '#facc15');
      px(ctx, shoulderX - sw + 1, shoulderY + 1, 2.5, 2.5, '#ef4444'); // Uzumaki shoulder swirl
    }
  }

  // Sculpted waist obi / sash / braided purple rope
  const obiCol = klmOn ? '#09090b' : id === 'sasuke' ? '#7e22ce' : p.scarf;
  const obiShade = klmOn ? '#b45309' : id === 'sasuke' ? '#581c87' : p.scarfShadow;
  drawQuadPx(ctx, hipX - ww - 1, hipY - 3, hipX + ww + 1, hipY - 3, hipX + ww + 2, hipY + 1, hipX - ww - 2, hipY + 1, obiCol);
  px(ctx, hipX - ww - 1, hipY - 1, ww * 2 + 3, 2, obiShade);
  if (id === 'sasuke') {
    drawFilledCirclePx(ctx, hipX - ww - 3, hipY - 2, 3.4, '#a855f7');
    drawFilledCirclePx(ctx, hipX - ww - 3, hipY - 2, 1.3, '#d8b4fe');
  } else if (id === 'goku' || id === 'luffy') {
    drawSpikeLock(ctx, hipX - 4, hipY, hipX - 15 + sway, hipY + 8, 2.6, obiCol, shadeHex(obiCol, 1.25));
  }

  // Sculpted head & layered spiky anime hair
  drawHeadAndHair(ctx, config, headX, headY, formLevel, pose.eyeGlint, klmOn);

  // Front arm (2-segment shoulder -> elbow -> wrist scaled to BodyProfile!)
  const fArmBase = bp.armR;
  drawTaperedLimbPx(ctx, shoulderX + sw * 0.36, shoulderY + 2, fElbowX, fElbowY, fArmBase, fArmBase * 0.8, armBase, armShadow, armHi);
  drawTaperedLimbPx(ctx, fElbowX, fElbowY, frontHandX, frontHandY, fArmBase * 0.78, fArmBase * 0.62, armBase, armShadow, armHi);
  drawFilledCirclePx(ctx, frontHandX, frontHandY, id === 'saitama' || bp.stance === 'heavy' ? 3.5 : 2.8, klmOn ? '#fef08a' : id === 'vegeta' ? '#f8fafc' : id === 'saitama' ? '#dc2626' : p.skin);
  px(ctx, frontHandX - 1, frontHandY - 2, 2, 1, klmOn ? '#ffffff' : id === 'vegeta' ? '#ffffff' : id === 'saitama' ? '#fca5a5' : shadeHex(p.skin, 1.14));

  // Signature wrist gear
  if (klmOn) {
    // Crisp black chakra seal lines along shoulder -> elbow -> wrist!
    drawLinePixels(ctx, shoulderX + sw * 0.36, shoulderY + 2, fElbowX, fElbowY, 1.3, '#09090b');
    drawLinePixels(ctx, frontHandX - 3, frontHandY, frontHandX - 1, frontHandY, 3.8, '#09090b');
    drawLinePixels(ctx, backHandX - 2, backHandY, backHandX, backHandY, 3.2, '#09090b');
  }
  if (id === 'goku') drawLinePixels(ctx, frontHandX - 3, frontHandY, frontHandX, frontHandY, 4.6, p.secondary);
  if (id === 'yuji') drawLinePixels(ctx, frontHandX - 3, frontHandY, frontHandX, frontHandY, 4.2, '#dc2626');
  if (id === 'sukuna') drawLinePixels(ctx, frontHandX - 2, frontHandY, frontHandX - 1, frontHandY, 4.6, '#09090b');
  if (id === 'broly') drawLinePixels(ctx, frontHandX - 3, frontHandY, frontHandX, frontHandY, 5.2, '#facc15');

  // Live crackling fist VFX (Chidori, Black Flash, Godspeed, Flame Kata!)
  if (id === 'sasuke' && (state === 'skill1' || state === 'm1_4' || formLevel === 2)) {
    const spX = frontHandX + 2;
    const spY = frontHandY;
    drawFilledCirclePx(ctx, spX, spY, 5.5, '#38bdf8');
    drawFilledCirclePx(ctx, spX, spY, 2.5, '#ffffff');
    drawLinePixels(ctx, spX, spY, spX + Math.sin(frame * 1.4) * 10, spY + Math.cos(frame * 1.7) * 9, 1.5, '#e0f2fe');
  }
  if (id === 'yuji' && (state === 'skill1' || state === 'skill2' || state === 'm1_4' || formLevel >= 1)) {
    const spX = frontHandX + 2;
    const spY = frontHandY;
    drawFilledCirclePx(ctx, spX, spY, 5.8, '#09090b');
    drawFilledCirclePx(ctx, spX, spY, 3.2, '#ef4444');
    drawLinePixels(ctx, spX, spY, spX + Math.sin(frame * 1.8) * 12, spY + Math.cos(frame * 1.5) * 10, 2, '#ef4444');
    drawLinePixels(ctx, spX, spY, spX - Math.cos(frame * 1.3) * 10, spY + Math.sin(frame * 2.1) * 9, 1.5, '#09090b');
  }
  if (id === 'killua' && (state === 'skill1' || state === 'dash' || formLevel >= 1)) {
    const spX = frontHandX + 1;
    const spY = frontHandY;
    drawLinePixels(ctx, spX, spY, spX + Math.sin(frame * 2.3) * 11, spY + Math.cos(frame * 1.9) * 8, 1.4, '#38bdf8');
    drawLinePixels(ctx, spX, spY, spX - Math.cos(frame * 2.1) * 9, spY + Math.sin(frame * 2.6) * 7, 1.1, '#ffffff');
  }
  if (id === 'rengoku' && (state === 'skill1' || state === 'm1_4' || formLevel >= 1)) {
    drawFilledCirclePx(ctx, frontHandX + 2, frontHandY - 2, 4.4, '#ea580c');
    drawFilledCirclePx(ctx, frontHandX + 2, frontHandY - 2, 2.2, '#fef08a');
  }

  drawWeapon(ctx, config, frontHandX, frontHandY, pose, formLevel, backHandX, backHandY, headX, headY);
}

function drawScarfRibbon(
  ctx: CanvasRenderingContext2D,
  nodes: RibbonNode[],
  color: string,
  shadow: string,
  outline: string
) {
  if (nodes.length < 2) return;
  for (let i = 0; i < nodes.length - 1; i++) {
    drawLinePixels(ctx, nodes[i].x, nodes[i].y, nodes[i + 1].x, nodes[i + 1].y, Math.max(3, 6 - i) + 2, outline);
  }
  for (let i = 0; i < nodes.length - 1; i++) {
    drawLinePixels(
      ctx,
      nodes[i].x,
      nodes[i].y,
      nodes[i + 1].x,
      nodes[i + 1].y,
      Math.max(2, 5 - i),
      i > 2 ? shadow : color
    );
  }
}

function drawSlashSmear(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  smear: NonNullable<Pose['smear']>
) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(facing, 1);

  const steps = 18;
  const { cx, cy, radius, thickness, startAngle, endAngle, color, bright } = smear;

  // Soft outer glow crescent
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness + 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAngle, endAngle);
  ctx.stroke();
  ctx.restore();

  // Dark crisp anime ink backing arc
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const a0 = startAngle + (endAngle - startAngle) * t0;
    const a1 = startAngle + (endAngle - startAngle) * t1;
    const taper = Math.sin(t1 * Math.PI);
    drawLinePixels(
      ctx,
      cx + Math.cos(a0) * radius,
      cy + Math.sin(a0) * radius,
      cx + Math.cos(a1) * radius,
      cy + Math.sin(a1) * radius,
      Math.max(2, Math.round(thickness * 1.15 * taper)),
      color
    );
  }
  // White-hot gleaming razor inner core
  for (let i = 2; i < steps - 1; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const a0 = startAngle + (endAngle - startAngle) * t0;
    const a1 = startAngle + (endAngle - startAngle) * t1;
    const taper = Math.sin(t1 * Math.PI);
    drawLinePixels(
      ctx,
      cx + Math.cos(a0) * (radius + 2),
      cy + Math.sin(a0) * (radius + 2),
      cx + Math.cos(a1) * (radius + 2),
      cy + Math.sin(a1) * (radius + 2),
      Math.max(1, Math.round(thickness * 0.55 * taper)),
      bright
    );
    drawLinePixels(
      ctx,
      cx + Math.cos(a0) * (radius + 3),
      cy + Math.sin(a0) * (radius + 3),
      cx + Math.cos(a1) * (radius + 3),
      cy + Math.sin(a1) * (radius + 3),
      Math.max(1, Math.round(thickness * 0.25 * taper)),
      '#ffffff'
    );
  }
  ctx.restore();
}

function drawMahoragaWheel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  glowColor = '#fde047',
  coreColor = '#ca8a04'
) {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.rotate(angle);

  // Soft outer golden halo
  ctx.fillStyle = glowColor;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.arc(0, 0, radius + 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Dark outline rim
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Golden outer wheel
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // 8 spokes + rounded Dharma handles
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x1 = Math.cos(a) * (radius + 6);
    const y1 = Math.sin(a) * (radius + 6);
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.fillStyle = '#09090b';
    ctx.fillRect(Math.round(x1 - 3), Math.round(y1 - 3), 6, 6);
    ctx.fillStyle = glowColor;
    ctx.fillRect(Math.round(x1 - 2), Math.round(y1 - 2), 4, 4);
  }

  // Center hub
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMahoragaFigure(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  frame: number,
  state: FighterState | 'summon',
  attackProgress: number, // 0 idle, >0 swinging
  scale = 1,
  wheelGlow = '#fde047'
) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const bob = Math.round(Math.sin(frame * 0.14) * 2);
  const stride = state === 'walk' ? Math.round(Math.sin(frame * 0.28) * 10) : state === 'dash' ? 12 : 0;
  const lean = state === 'dash' ? 9 : attackProgress > 0 ? 7 : state === 'hitstun' ? -8 : 1;

  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(facing * scale, scale);

  // Subtle divine halo glow behind torso
  ctx.fillStyle = wheelGlow;
  ctx.globalAlpha = 0.11;
  drawFilledCirclePx(ctx, 0, -50 + bob, 28, wheelGlow);
  ctx.globalAlpha = 1;

  // Spinning ornate 8-handled Dharma Wheel behind head
  drawMahoragaWheel(ctx, -4 + lean * 0.4, -84 + bob, 16, frame * 0.045, wheelGlow, '#b45309');

  // Sweeping sculpted ivory tail-crest tapering smoothly backward
  for (let i = 0; i < 6; i++) {
    const wave = Math.sin(frame * 0.16 + i * 0.6) * 2.2;
    const tx0 = -6 - i * 4.2 + lean * 0.45;
    const ty0 = -71 + bob + i * 2.4 + wave;
    const tx1 = tx0 - 6;
    const ty1 = ty0 + 3.5;
    const rad = Math.max(1.5, 4.5 - i * 0.55);
    drawTaperedLimbPx(ctx, tx0, ty0, tx1, ty1, rad + 1, Math.max(1, rad + 0.4), '#09090b');
    drawTaperedLimbPx(ctx, tx0, ty0, tx1, ty1, rad, Math.max(1, rad - 0.6), i % 2 === 0 ? '#f1f5f9' : '#cbd5e1', '#94a3b8');
  }

  // Tapered muscular back leg & flared hakama trousers
  const backLegX = -10 - stride;
  const backKnee = solveJoint(-7, -30 + bob, backLegX, -5, 4, -2);
  drawTaperedLimbPx(ctx, -7, -30 + bob, backKnee[0], backKnee[1], 7.5, 6.2, '#09090b');
  drawTaperedLimbPx(ctx, backKnee[0], backKnee[1], backLegX, -5, 6.2, 4.8, '#09090b');
  drawTaperedLimbPx(ctx, -7, -30 + bob, backKnee[0], backKnee[1], 6, 4.8, '#0f172a', '#020617', '#1e293b');
  drawTaperedLimbPx(ctx, backKnee[0], backKnee[1], backLegX, -5, 4.8, 3.6, '#1e293b', '#0f172a', '#334155');
  drawTriPx(ctx, backLegX - 6, -1, backLegX + 7, -1, backLegX + 2, -7, '#09090b');
  drawQuadPx(ctx, backLegX - 4, -2, backLegX + 5, -2, backLegX + 3, -5, backLegX - 3, -5, '#cbd5e1');

  // Tapered muscular front leg
  const frontLegX = 9 + stride;
  const frontKnee = solveJoint(6, -30 + bob, frontLegX, -5, 5, -2);
  drawTaperedLimbPx(ctx, 6, -30 + bob, frontKnee[0], frontKnee[1], 8, 6.6, '#09090b');
  drawTaperedLimbPx(ctx, frontKnee[0], frontKnee[1], frontLegX, -5, 6.6, 5, '#09090b');
  drawTaperedLimbPx(ctx, 6, -30 + bob, frontKnee[0], frontKnee[1], 6.4, 5.1, '#1e293b', '#0f172a', '#334155');
  drawTaperedLimbPx(ctx, frontKnee[0], frontKnee[1], frontLegX, -5, 5.1, 3.8, '#334155', '#1e293b', '#475569');
  drawTriPx(ctx, frontLegX - 6, -1, frontLegX + 8, -1, frontLegX + 2, -7, '#09090b');
  drawQuadPx(ctx, frontLegX - 4, -2, frontLegX + 6, -2, frontLegX + 3, -5, frontLegX - 3, -5, '#f1f5f9');

  // Flared tattered black hakama skirt panels + white shide talismans
  drawQuadPx(ctx, -13, -36 + bob, 13, -36 + bob, 20, -17 + bob, -19, -17 + bob, '#09090b');
  drawQuadPx(ctx, -11, -34 + bob, 11, -34 + bob, 17, -19 + bob, -16, -19 + bob, '#1e293b');
  drawTriPx(ctx, -16, -19 + bob, -6, -19 + bob, -12, -13 + bob, '#0f172a');
  drawTriPx(ctx, 6, -19 + bob, 17, -19 + bob, 13, -12 + bob, '#334155');
  drawTriPx(ctx, -3, -33 + bob, 5, -33 + bob, 1, -18 + bob, '#0f172a');
  drawQuadPx(ctx, -11, -28 + bob, -8, -28 + bob, -9, -20 + bob, -12, -21 + bob, '#f8fafc');
  drawQuadPx(ctx, 6, -27 + bob, 9, -27 + bob, 10, -19 + bob, 7, -20 + bob, '#f8fafc');

  // Heavy muscular bent back arm
  const bShX = -14 + lean;
  const bShY = -56 + bob;
  const bHandX = -22 + lean;
  const bHandY = -34 + bob;
  const bElb = solveJoint(bShX, bShY, bHandX, bHandY, -4, -1);
  drawTaperedLimbPx(ctx, bShX, bShY, bElb[0], bElb[1], 6.8, 5.5, '#09090b');
  drawTaperedLimbPx(ctx, bElb[0], bElb[1], bHandX, bHandY, 5.5, 4.4, '#09090b');
  drawTaperedLimbPx(ctx, bShX, bShY, bElb[0], bElb[1], 5.3, 4.2, '#cbd5e1', '#64748b', '#e2e8f0');
  drawTaperedLimbPx(ctx, bElb[0], bElb[1], bHandX, bHandY, 4.2, 3.2, '#cbd5e1', '#64748b', '#e2e8f0');
  drawFilledCirclePx(ctx, bHandX, bHandY, 5, '#09090b');
  drawFilledCirclePx(ctx, bHandX, bHandY, 3.6, '#cbd5e1');

  // Sculpted V-taper towering ivory torso
  drawQuadPx(ctx, -19 + lean, -63 + bob, 19 + lean, -63 + bob, 12 + lean, -33 + bob, -12 + lean, -33 + bob, '#09090b');
  drawQuadPx(ctx, -17 + lean, -61 + bob, 17 + lean, -61 + bob, 10 + lean, -35 + bob, -10 + lean, -35 + bob, '#e2e8f0');
  // Left shadow contour & right chest sheen
  drawQuadPx(ctx, -17 + lean, -61 + bob, -6 + lean, -61 + bob, -4 + lean, -35 + bob, -10 + lean, -35 + bob, '#94a3b8');
  drawQuadPx(ctx, -2 + lean, -59 + bob, 15 + lean, -59 + bob, 11 + lean, -49 + bob, -1 + lean, -49 + bob, '#f8fafc');
  // Crisp anatomical pectoral & ab linework
  px(ctx, -9 + lean, -49 + bob, 18, 2, '#64748b');
  px(ctx, 1 + lean, -59 + bob, 2, 22, '#64748b');
  px(ctx, -6 + lean, -42 + bob, 13, 1, '#64748b');
  px(ctx, -5 + lean, -37 + bob, 11, 1, '#64748b');

  // Braided black shimenawa prayer rope belt
  drawQuadPx(ctx, -13 + lean, -36 + bob, 13 + lean, -36 + bob, 14 + lean, -31 + bob, -14 + lean, -31 + bob, '#09090b');
  drawQuadPx(ctx, -11 + lean, -35 + bob, 11 + lean, -35 + bob, 12 + lean, -32 + bob, -12 + lean, -32 + bob, '#334155');
  px(ctx, -9 + lean, -34 + bob, 5, 1, '#e2e8f0');
  px(ctx, 4 + lean, -34 + bob, 5, 1, '#e2e8f0');

  // Broad sculpted deltoid shoulders
  drawFilledCirclePx(ctx, -15 + lean, -58 + bob, 7.5, '#09090b');
  drawFilledCirclePx(ctx, -15 + lean, -58 + bob, 5.8, '#cbd5e1');
  drawFilledCirclePx(ctx, 15 + lean, -58 + bob, 7.8, '#09090b');
  drawFilledCirclePx(ctx, 15 + lean, -58 + bob, 6, '#f8fafc');

  // Chiseled horned winged Mahoraga skull head
  const hx = lean;
  const hy = -72 + bob;
  // Back & front winged cheek guards (swept sharp spikes!)
  drawSpikeLock(ctx, hx - 6, hy - 2, hx - 21, hy - 9, 4.5, '#09090b');
  drawSpikeLock(ctx, hx - 6, hy - 2, hx - 19, hy - 8, 3, '#cbd5e1', '#f8fafc', '#64748b');
  drawSpikeLock(ctx, hx + 6, hy - 2, hx + 20, hy - 9, 4.5, '#09090b');
  drawSpikeLock(ctx, hx + 6, hy - 2, hx + 18, hy - 8, 3, '#f8fafc', '#ffffff', '#cbd5e1');
  // Angular skull cranium & tapered jawline
  drawQuadPx(ctx, hx - 9, hy - 7, hx + 9, hy - 7, hx + 6, hy + 10, hx - 6, hy + 10, '#09090b');
  drawQuadPx(ctx, hx - 7, hy - 5, hx + 7, hy - 5, hx + 4, hy + 8, hx - 4, hy + 8, '#f8fafc');
  drawQuadPx(ctx, hx - 7, hy - 5, hx - 2, hy - 5, hx - 2, hy + 8, hx - 4, hy + 8, '#cbd5e1');
  // Fierce glowing slit eyes & grim teeth ridge
  px(ctx, hx - 1, hy, 8, 3, '#09090b');
  px(ctx, hx + 1, hy + 1, 5, 1, wheelGlow);
  px(ctx, hx - 1, hy + 5, 6, 2, '#09090b');
  px(ctx, hx, hy + 6, 4, 1, '#e2e8f0');

  // Tapered front arm + gleaming Sword of Extermination bound to forearm
  const swingAng = attackProgress > 0 ? Math.sin(attackProgress * Math.PI) * 0.65 : -0.18;
  const fx = 14 + lean + Math.cos(swingAng) * 16;
  const fy = -50 + bob + Math.sin(swingAng) * 13;
  const fElb = solveJoint(14 + lean, -56 + bob, fx, fy, 2, 3);
  drawTaperedLimbPx(ctx, 14 + lean, -56 + bob, fElb[0], fElb[1], 6.8, 5.5, '#09090b');
  drawTaperedLimbPx(ctx, fElb[0], fElb[1], fx, fy, 5.5, 4.5, '#09090b');
  drawTaperedLimbPx(ctx, 14 + lean, -56 + bob, fElb[0], fElb[1], 5.3, 4.2, '#f8fafc', '#94a3b8', '#ffffff');
  drawTaperedLimbPx(ctx, fElb[0], fElb[1], fx, fy, 4.2, 3.3, '#f8fafc', '#94a3b8', '#ffffff');

  // Sword of Extermination (tapered positive-energy gauntlet blade)
  const bladeAng = swingAng - 0.12;
  const bx = fx + Math.cos(bladeAng) * 38;
  const by = fy + Math.sin(bladeAng) * 38;
  const nx = -Math.sin(bladeAng);
  const ny = Math.cos(bladeAng);
  // Gold hilt collar
  drawTaperedLimbPx(ctx, fx - 4, fy - 2, fx + 4, fy + 2, 4.5, 4.5, '#09090b');
  drawTaperedLimbPx(ctx, fx - 3, fy - 1, fx + 3, fy + 1, 3, 3, '#ca8a04', '#92400e', '#fde047');
  // Razor tapered blade
  drawTriPx(ctx, fx + nx * 4.5, fy + ny * 4.5, fx - nx * 4.5, fy - ny * 4.5, bx, by, '#09090b');
  drawTriPx(ctx, fx + nx * 3, fy + ny * 3, fx - nx * 3, fy - ny * 3, bx - Math.cos(bladeAng) * 2, by - Math.sin(bladeAng) * 2, '#e2e8f0');
  drawTriPx(ctx, fx + nx * 1.4, fy + ny * 1.4, fx - nx * 1.4, fy - ny * 1.4, bx - Math.cos(bladeAng) * 3, by - Math.sin(bladeAng) * 3, wheelGlow);
  drawLinePixels(ctx, fx + 2, fy - 1, bx - Math.cos(bladeAng) * 3, by - Math.sin(bladeAng) * 3, 1, '#ffffff');

  // Clean bright slash smear during attack swing
  if (attackProgress > 0) {
    ctx.save();
    ctx.strokeStyle = wheelGlow;
    ctx.lineWidth = 5;
    ctx.globalAlpha = Math.sin(attackProgress * Math.PI) * 0.78;
    ctx.beginPath();
    ctx.arc(10, -44 + bob, 46, -1.25, 0.72);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(10, -44 + bob, 48, -1.1, 0.65);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export function drawFighter(
  ctx: CanvasRenderingContext2D,
  fighter: FighterRuntime,
  shadowColor: string
) {
  ensureBuffers();
  if (!spriteCtx || !outlineCtx || !spriteBuf || !outlineBuf) return;

  const { config, state, stateFrame, facing, flashFrames, formLevel } = fighter;
  const activeForm = getActiveForm(config, formLevel);
  const rx = Math.round(fighter.x);
  const ry = Math.round(fighter.y);

  // Ground shadow
  const hAir = Math.max(0, GROUND_Y - fighter.y);
  const shadowScale = Math.max(0.35, 1 - hAir / 170);
  const bpShadow = getBodyProfile(config.id);
  const baseShadowW = config.id === 'mahoraga' ? 54 : Math.round(30 + bpShadow.shoulderW * 1.15);
  const shadowW = Math.round((state === 'knockdown' || state === 'ko' ? baseShadowW + 20 : baseShadowW) * shadowScale);
  ctx.fillStyle = shadowColor;
  ctx.fillRect(rx - Math.floor(shadowW / 2), GROUND_Y - 3, shadowW, Math.round(7 * shadowScale));

  // Signature Passive Ground Pools / Floating Accessories for extra anime soul!
  const nowT = performance.now() * 0.008;
  if (config.id === 'megumi' && state !== 'ko') {
    // Rippling Ten Shadows liquid ink pool with glowing wolf eyes peeking out!
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 28 + Math.sin(nowT * 1.4) * 3, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#14b8a6';
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    px(ctx, rx - facing * 14, GROUND_Y - 2, 2, 1, '#fde047');
    px(ctx, rx - facing * 10, GROUND_Y - 2, 2, 1, '#fde047');
    ctx.restore();
  } else if (config.id === 'itachi' && state !== 'ko') {
    // Drifting black crow feathers around Itachi!
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const fx = rx + Math.sin(nowT * 0.9 + i * 2.2) * 24;
      const fy = ry - 20 - ((nowT * 8 + i * 18) % 44);
      ctx.fillStyle = i === 0 ? '#dc2626' : '#09090b';
      ctx.fillRect(Math.round(fx), Math.round(fy), 3, 2);
    }
    ctx.restore();
  } else if (config.id === 'jinwoo' && state !== 'ko') {
    // Rising Shadow Monarch violet-obsidian smoke pool at feet
    ctx.save();
    ctx.fillStyle = 'rgba(15, 10, 35, 0.72)';
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 24 + Math.sin(nowT * 1.5) * 3, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const wx = rx + Math.sin(nowT * 1.1 + i * 2.1) * 18;
      const wy = ry - 10 - ((nowT * 11 + i * 16) % 46);
      px(ctx, wx, wy, 2, 3, i === 0 ? '#c084fc' : '#6d28d9');
    }
    ctx.restore();
  } else if (config.id === 'rengoku' && state !== 'ko') {
    // Drifting blazing flame embers around Rengoku!
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const ex = rx + Math.sin(nowT * 1.3 + i * 1.7) * 22;
      const ey = ry - 8 - ((nowT * 14 + i * 15) % 52);
      px(ctx, ex, ey, 2, 2, i % 2 === 0 ? '#facc15' : '#ea580c');
    }
    ctx.restore();
  } else if (config.id === 'escanor' && state !== 'ko') {
    // Golden solar noon motes rising around Lion's Sin
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const sx = rx + Math.cos(nowT * 0.8 + i * 2.1) * 26;
      const sy = ry - 18 - ((nowT * 9 + i * 18) % 54);
      px(ctx, sx, sy, 2, 2, i === 0 ? '#fef9c3' : '#facc15');
    }
    ctx.restore();
  } else if (config.id === 'kenjaku' && state !== 'ko') {
    if (formLevel >= 2) {
      // Final Form (Womb Profusion): Dark-red / black aura + swirling cursed spirit vortex!
      ctx.save();
      ctx.translate(rx, ry - 26);
      for (let i = 0; i < 6; i++) {
        const ang = nowT * 0.14 + (i * Math.PI * 2) / 6;
        const rOrbit = 22 + Math.sin(nowT * 0.2 + i) * 6;
        const sx = Math.cos(ang) * rOrbit;
        const sy = Math.sin(ang) * (rOrbit * 0.48) - 2;
        drawFilledCirclePx(ctx, sx, sy, 4.2, '#09090b');
        drawFilledCirclePx(ctx, sx, sy, 2.2, i % 2 === 0 ? '#dc2626' : '#a855f7');
        drawLinePixels(ctx, sx, sy, Math.cos(ang - 0.5) * (rOrbit + 5), Math.sin(ang - 0.5) * (rOrbit * 0.48), 2, 'rgba(220,38,38,0.55)');
      }
      ctx.restore();
    } else if (formLevel === 1) {
      // Form 1 (Anti-Gravity System): Dark purple aura + floating debris rocks around feet!
      ctx.save();
      ctx.fillStyle = 'rgba(147, 51, 234, 0.20)';
      ctx.beginPath();
      ctx.ellipse(rx, GROUND_Y - 2, 28, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        const gx = rx + (i - 2) * 11 + Math.sin(nowT * 0.18 + i * 1.4) * 2.5;
        const gy = GROUND_Y - 5 - ((nowT * 0.65 + i * 9) % 24);
        px(ctx, gx, gy, 3.5, 3, i % 2 === 0 ? '#27272a' : '#7e22ce');
        px(ctx, gx, gy, 1.5, 1.2, '#e9d5ff');
      }
      ctx.restore();
    }
  } else if (config.id === 'kaguya' && state !== 'ko') {
    // Floating goddess aura + orbiting Truth-Seeking Orbs (Form 2 Ten-Tails Rabbit Goddess!)
    ctx.save();
    ctx.translate(rx, ry - 30);
    if (formLevel >= 2) {
      // Swirling black-purple cosmic aura & giant chakra tails/arms behind her!
      drawFilledCirclePx(ctx, 0, 0, 28 + Math.sin(nowT * 0.14) * 4, 'rgba(88, 28, 135, 0.34)');
      for (let i = 0; i < 6; i++) {
        const ang = nowT * 0.11 + (i * Math.PI * 2) / 6;
        const ox = Math.cos(ang) * 26;
        const oy = Math.sin(ang) * 14 - 2;
        drawFilledCirclePx(ctx, ox, oy, 3.8, '#09090b');
        drawFilledCirclePx(ctx, ox, oy, 1.5, '#ef4444');
      }
      for (const s of [-1, 1]) {
        drawLinePixels(ctx, s * 10, 4, s * 32, -16 + Math.sin(nowT * 0.16 + s) * 6, 4.5, '#7e22ce');
        drawLinePixels(ctx, s * 12, 8, s * 36, 2 + Math.cos(nowT * 0.16 + s) * 6, 4.0, '#f43f5e');
      }
    } else if (formLevel === 1) {
      // Swirling crimson-and-white Amenominaka chakra ring
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.58)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, 24, 10, nowT * 0.05, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (config.id === 'pain' && state !== 'ko') {
    ctx.save();
    ctx.translate(rx, ry - 30);
    if (formLevel >= 2) {
      // Intense purple Rinnegan lightning + orbiting Planetary Devastation boulders!
      drawFilledCirclePx(ctx, 0, 0, 29 + Math.sin(nowT * 0.16) * 4, 'rgba(147, 51, 234, 0.32)');
      for (let i = 0; i < 5; i++) {
        const ang = nowT * 0.12 + (i * Math.PI * 2) / 5;
        const bx = Math.cos(ang) * 28;
        const by = Math.sin(ang) * 14 - 4;
        drawFilledCirclePx(ctx, bx, by, 3.6, '#475569');
        drawFilledCirclePx(ctx, bx - 0.8, by - 0.8, 1.5, '#cbd5e1');
      }
      for (let i = 0; i < 3; i++) {
        const lx = Math.sin(nowT * 0.6 + i * 2.1) * 22;
        const ly = Math.cos(nowT * 0.5 + i * 1.9) * 20;
        drawLinePixels(ctx, lx, ly, lx + Math.sin(nowT * 2 + i) * 9, ly - 8, 1.4, '#e9d5ff');
      }
    } else if (formLevel === 1) {
      // Spectral silhouettes of the other Paths flanking Pain with Rinnegan aura!
      ctx.globalAlpha = 0.34;
      for (const s of [-20, 20]) {
        drawQuadPx(ctx, s - 6, -12, s + 6, -12, s + 7, 18, s - 7, 18, '#7e22ce');
        drawFilledCirclePx(ctx, s, -17, 5.2, '#a855f7');
        px(ctx, s - 2, -18, 4, 1.5, '#f3e8ff');
      }
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 14, 24, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (config.id === 'killua' && state !== 'ko') {
    // Faint electric Godspeed sparks around feet
    ctx.save();
    if (Math.sin(nowT * 4.5) > 0.35 || formLevel >= 1) {
      const kx = rx + Math.sin(nowT * 7) * 16;
      const ky = ry - 12 - Math.abs(Math.cos(nowT * 5)) * 28;
      drawLinePixels(ctx, kx, ky, kx + Math.sin(nowT * 9) * 8, ky - 5, 1, '#38bdf8');
      px(ctx, kx, ky, 2, 2, '#ffffff');
    }
    ctx.restore();
  } else if (config.id === 'broly' && formLevel >= 1 && state !== 'ko') {
    // Levitating pebbles under Broly's immense ki pressure!
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const gx = rx + (i - 1.5) * 14 + Math.sin(nowT * 2 + i) * 3;
      const gy = GROUND_Y - 4 - ((nowT * 10 + i * 11) % 34);
      px(ctx, gx, gy, 3, 3, i % 2 === 0 ? '#3f3f46' : '#a3e635');
    }
    ctx.restore();
  } else if ((config.id === 'naruto' || config.id === 'madara') && formLevel >= 2 && state !== 'ko') {
    // Orbiting Truth-Seeking Orbs behind Naruto Baryon / KLM / Madara Six Paths!
    ctx.save();
    for (let i = 0; i < (fighter.isKlmActive ? 6 : 5); i++) {
      const ang = nowT * 0.85 + (i * Math.PI) / (fighter.isKlmActive ? 4.5 : 4) - Math.PI * 0.98;
      const ox = rx - facing * 5 + Math.cos(ang) * (fighter.isKlmActive ? 28 : 24);
      const oy = ry - 36 + Math.sin(ang) * (fighter.isKlmActive ? 24 : 20);
      drawFilledCirclePx(ctx, ox, oy, fighter.isKlmActive ? 4.0 : 3.5, '#09090b');
      px(ctx, ox - 1.2, oy - 1.2, 2.4, 2.4, config.id === 'madara' ? '#e879f9' : '#fef08a');
    }
    ctx.restore();
  }

  // Kurama Link Mode (3rd Final Form) — 5 blazing articulated golden chakra tails & golden seal ring!
  const klmRender = Boolean(fighter.isKlmActive && config.id === 'naruto' && state !== 'ko');
  if (klmRender) {
    const tK = performance.now() * 0.008;
    ctx.save();
    // Glowing golden Eight Trigrams ground seal ring
    ctx.strokeStyle = '#fde047';
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 30 + Math.sin(tK * 2.5) * 4, 5.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 21, 3.8, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Soft radiant golden chakra aura bloom behind Naruto
    const kGrad = ctx.createRadialGradient(rx, ry - 30, 5, rx, ry - 30, 46);
    kGrad.addColorStop(0, 'rgba(254, 249, 195, 0.58)');
    kGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.34)');
    kGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = kGrad;
    ctx.beginPath();
    ctx.arc(rx, ry - 30, 46, 0, Math.PI * 2);
    ctx.fill();

    // 5 dynamic curving Kurama chakra tails fanning behind Naruto!
    ctx.translate(rx, ry - 22);
    ctx.scale(facing, 1);
    for (let ti = 0; ti < 5; ti++) {
      const fan = (ti - 2) * 0.42;
      const swayA = Math.sin(tK * 2.2 + ti * 1.15) * 8;
      const len = 42 + (ti === 2 ? 12 : ti === 1 || ti === 3 ? 6 : 0);
      const cx1 = -18 + Math.sin(tK * 2 + ti) * 4;
      const cy1 = -6 + fan * 24 + swayA * 0.4;
      const ex = -len + Math.cos(tK * 1.8 + ti) * 5;
      const ey = -14 + fan * 34 + swayA;

      // Outer amber flame tail silhouette
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 10;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(cx1, cy1, ex, ey);
      ctx.stroke();

      // Golden middle chakra layer
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 6.2;
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(cx1, cy1, ex, ey);
      ctx.stroke();

      // White-hot inner chakra core
      ctx.strokeStyle = '#fef9c3';
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.quadraticCurveTo(cx1, cy1, ex * 0.94, ey);
      ctx.stroke();
    }
    ctx.restore();

    // Rising golden chakra ember motes around Naruto
    ctx.save();
    for (let ei = 0; ei < 7; ei++) {
      const ey = GROUND_Y - 4 - ((tK * 28 + ei * 13) % 62);
      const ex = rx + Math.sin(tK * 1.8 + ei * 1.7) * 20;
      const er = ei % 2 === 0 ? 2.2 : 1.5;
      ctx.fillStyle = ei % 3 === 0 ? '#ffffff' : '#fef08a';
      ctx.globalAlpha = 0.75;
      ctx.fillRect(ex - er * 0.5, ey - er * 0.5, er, er * 1.6);
    }
    ctx.restore();
  }

  // Upgraded Layered Form Aura Flames + Ground Contact Ring + Crackling Ki Lightning!
  if (activeForm && state !== 'ko') {
    const t = performance.now() * 0.012;
    ctx.save();

    // Glowing ground energy shock-ring beneath feet
    ctx.strokeStyle = activeForm.auraBright;
    ctx.globalAlpha = formLevel === 2 ? 0.52 : 0.34;
    ctx.lineWidth = formLevel === 2 ? 2 : 1.5;
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 22 + Math.sin(t * 2.2) * 5, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Layered radial core aura bloom (kept tight so fighter silhouettes read cleanly)
    const glowR = formLevel === 2 ? 32 : 24;
    const grad = ctx.createRadialGradient(rx, ry - 30, 4, rx, ry - 30, glowR);
    grad.addColorStop(0, activeForm.auraBright);
    grad.addColorStop(0.55, activeForm.auraColor);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.globalAlpha = formLevel === 2 ? 0.28 : 0.18;
    ctx.beginPath();
    ctx.arc(rx, ry - 30, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Tapered flickering rounded flame tongues (no blocky boxes!)
    ctx.globalAlpha = formLevel === 2 ? 0.48 : 0.32;
    for (let i = -3; i <= 3; i++) {
      const h = (formLevel === 2 ? 52 : 36) + Math.sin(t * 3.5 + i * 1.9) * 12 + Math.abs(i === 0 ? 10 : 0);
      const bx = rx + i * 5.5;
      ctx.fillStyle = i % 2 === 0 ? activeForm.auraBright : activeForm.auraColor;
      ctx.beginPath();
      ctx.moveTo(bx - 4.5, ry - 2);
      ctx.quadraticCurveTo(bx - 2 + Math.sin(t * 4 + i) * 3, ry - h * 0.65, bx + Math.sin(t * 5 + i) * 3.5, ry - h);
      ctx.quadraticCurveTo(bx + 2 + Math.sin(t * 4 + i) * 3, ry - h * 0.65, bx + 4.5, ry - 2);
      ctx.closePath();
      ctx.fill();
    }

    // Crackling anime aura lightning arcs (SSJ2/UI/Gear 5/Bankai/Infinity/Heian!)
    if (formLevel === 2 || config.id === 'goku' || config.id === 'sasuke' || config.id === 'gojo') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 0.85;
      for (let b = 0; b < (formLevel === 2 ? 3 : 1); b++) {
        const seed = Math.floor(t * 1.5) + b * 7;
        const lx1 = rx + Math.sin(seed * 3.1) * 18;
        const ly1 = ry - 8 - ((seed * 19) % 36);
        ctx.beginPath();
        ctx.moveTo(lx1, ly1);
        ctx.lineTo(lx1 + Math.cos(seed * 5.2) * 9, ly1 - 7);
        ctx.lineTo(lx1 + Math.sin(seed * 2.7) * 13, ly1 - 16);
        ctx.stroke();
      }
    }

    ctx.restore();

    // Ribcage Susanoo aura for Sasuke / Itachi / Yuta / Sukuna!
    if (activeForm.showRibcage) {
      ctx.save();
      ctx.strokeStyle = activeForm.auraColor;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.82;
      for (const ribY of [-16, -26, -36]) {
        ctx.beginPath();
        ctx.arc(rx, ry + ribY, 20, Math.PI * 0.88, Math.PI * 2.12);
        ctx.stroke();
      }
      ctx.strokeStyle = activeForm.auraBright;
      ctx.lineWidth = 1;
      for (const ribY of [-16, -26, -36]) {
        ctx.beginPath();
        ctx.arc(rx, ry + ribY, 20, Math.PI * 0.92, Math.PI * 2.08);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Gear 5th / Baryon Mode / Mugetsu floating fluffy cloud scarf ring!
    if (activeForm.showCloudScarf) {
      ctx.save();
      ctx.strokeStyle = activeForm.auraColor;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(rx - facing * 4, ry - 41, 17, Math.PI * 0.8, Math.PI * 2.2);
      ctx.stroke();
      ctx.strokeStyle = activeForm.auraBright;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(rx - facing * 4, ry - 41, 17, Math.PI * 0.84, Math.PI * 2.16);
      ctx.stroke();
      ctx.restore();
    }

    // Ultra Instinct / Infinity / Mahoraga Ritual floating golden halo wheel!
    if (activeForm.showHalo && config.id !== 'mahoraga') {
      const wheelY = ry - 62;
      ctx.save();
      ctx.strokeStyle = activeForm.auraBright;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, wheelY, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Mahoraga's Wheel Adaptation armor ring!
  if (fighter.adaptBuffFrames > 0) {
    ctx.save();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.65 + Math.sin(stateFrame * 0.25) * 0.25;
    ctx.beginPath();
    ctx.arc(rx, ry - 42, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Playable Divine General Mahoraga special high-detail model!
  if (config.id === 'mahoraga') {
    const isSwinging =
      state === 'm1_1' ||
      state === 'm1_2' ||
      state === 'm1_3' ||
      state === 'm1_4' ||
      state === 'heavy' ||
      state === 'airAttack' ||
      state === 'skill1' ||
      state === 'skill2';
    const atkProg = isSwinging ? Math.min(1, stateFrame / 14) : 0;

    // Afterimages
    for (const ghost of fighter.afterimages) {
      ctx.save();
      ctx.globalAlpha = ghost.alpha * 0.5;
      drawMahoragaFigure(ctx, ghost.x, ghost.y, ghost.facing, ghost.stateFrame, ghost.state, 0, 0.92, '#fde047');
      ctx.restore();
    }

    ctx.save();
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.65;
    if (state === 'ko' || state === 'knockdown') {
      ctx.translate(rx, ry - 14);
      ctx.rotate(-facing * 1.4);
      drawMahoragaFigure(ctx, 0, 0, facing, stateFrame, state, 0, 0.92, '#fde047');
    } else {
      drawMahoragaFigure(ctx, rx, ry, facing, stateFrame, state, atkProg, 0.92, formLevel >= 1 ? '#facc15' : '#fde047');
    }
    ctx.restore();
  } else if (fighter.visualVariant === 'crimson_igris') {
    const isSwinging =
      state === 'm1_1' ||
      state === 'm1_2' ||
      state === 'm1_3' ||
      state === 'm1_4' ||
      state === 'heavy' ||
      state === 'airAttack' ||
      state === 'skill1' ||
      state === 'skill2';
    const atkProg = isSwinging ? Math.min(1, stateFrame / 14) : 0;
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing * 1.12, 1.12);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.65;
    drawIgrisBossFigure(ctx, tNow, state, atkProg, false);
    ctx.restore();
  } else if (fighter.visualVariant === 'kurama_boss') {
    const isSwinging =
      state === 'm1_1' ||
      state === 'm1_2' ||
      state === 'm1_3' ||
      state === 'm1_4' ||
      state === 'heavy' ||
      state === 'skill1' ||
      state === 'skill2';
    const atkProg = isSwinging ? Math.min(1, stateFrame / 14) : 0;
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing * 1.15, 1.15);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.68;
    drawKuramaBossFigure(ctx, tNow, atkProg);
    ctx.restore();
  } else if (fighter.visualVariant === 'mahito_boss') {
    const isSwinging =
      state === 'm1_1' ||
      state === 'm1_2' ||
      state === 'm1_3' ||
      state === 'm1_4' ||
      state === 'heavy' ||
      state === 'skill1' ||
      state === 'skill2';
    const atkProg = isSwinging ? Math.min(1, stateFrame / 14) : 0;
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing * 1.08, 1.08);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.65;
    drawMahitoBossFigure(ctx, tNow, state, atkProg);
    ctx.restore();
  } else if (fighter.visualVariant === 'juubi_madara') {
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry - 10 + Math.sin(tNow * 0.12) * 3.5);
    ctx.scale(facing * 1.12, 1.12);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.68;
    drawJuubiMadaraFigure(ctx, tNow, atkProgOrZero(state, stateFrame));
    ctx.restore();
  } else if (fighter.visualVariant === 'susanoo_kurama') {
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing * 1.28, 1.28);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.68;
    drawSusanooKuramaFigure(ctx, tNow, atkProgOrZero(state, stateFrame));
    ctx.restore();
  } else if (fighter.visualVariant === 'black_zetsu') {
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing * 1.05, 1.05);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.65;
    drawBlackZetsuFigure(ctx, tNow, atkProgOrZero(state, stateFrame));
    ctx.restore();
  } else if (fighter.visualVariant === 'rabbit_beast') {
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing * 1.38, 1.38);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.68;
    drawRabbitBeastFigure(ctx, tNow, atkProgOrZero(state, stateFrame));
    ctx.restore();
  } else if (fighter.visualVariant === 'nagato_six_paths') {
    const tNow = performance.now() * 0.06;
    ctx.save();
    ctx.translate(rx, ry - 4);
    ctx.scale(facing * 1.24, 1.24);
    if (flashFrames > 0 && flashFrames % 2 === 0) ctx.globalAlpha = 0.68;
    drawNagatoWalkerFigure(ctx, tNow, atkProgOrZero(state, stateFrame));
    ctx.restore();
  } else {
    // Standard 25 anime legends sculpted sprite pipeline
    for (const ghost of fighter.afterimages) {
      drawFighterPoseToBuffer(spriteCtx, config, ghost.state, ghost.stateFrame, ghost.formLevel);
      outlineCtx.globalCompositeOperation = 'source-over';
      outlineCtx.clearRect(0, 0, BUF_W, BUF_H);
      outlineCtx.drawImage(spriteBuf, 0, 0);
      outlineCtx.globalCompositeOperation = 'source-in';
      outlineCtx.fillStyle = ghost.color;
      outlineCtx.fillRect(0, 0, BUF_W, BUF_H);
      outlineCtx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = ghost.alpha;
      ctx.translate(Math.round(ghost.x), Math.round(ghost.y));
      ctx.scale(ghost.facing, 1);
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y);
      ctx.restore();
    }

    if (state !== 'ko' && (config.id === 'naruto' || config.id === 'sasuke' || config.id === 'ichigo' || config.id === 'toji')) {
      drawScarfRibbon(
        ctx,
        fighter.ribbon,
        fighter.isKlmActive ? '#fde047' : config.palette.scarf,
        fighter.isKlmActive ? '#f59e0b' : config.palette.scarfShadow,
        fighter.isKlmActive ? '#09090b' : config.palette.outline
      );
    }

    drawFighterPoseToBuffer(spriteCtx, config, state, stateFrame, formLevel, Boolean(fighter.isKlmActive));

    const activeForm = getActiveForm(config, formLevel);
    if (flashFrames === 0 && (activeForm || fighter.isKlmActive)) {
      // Crisp glowing aura rim around transformed silhouettes!
      outlineCtx.globalCompositeOperation = 'source-over';
      outlineCtx.clearRect(0, 0, BUF_W, BUF_H);
      outlineCtx.drawImage(spriteBuf, 0, 0);
      outlineCtx.globalCompositeOperation = 'source-in';
      outlineCtx.fillStyle = fighter.isKlmActive ? '#fef08a' : activeForm!.auraBright;
      outlineCtx.fillRect(0, 0, BUF_W, BUF_H);
      outlineCtx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = fighter.isKlmActive ? 0.52 + Math.sin(stateFrame * 0.3) * 0.14 : 0.26 + Math.sin(stateFrame * 0.25) * 0.1;
      ctx.translate(rx, ry);
      ctx.scale(facing, 1);
      ctx.drawImage(outlineBuf, -ORIGIN_X - 2, -ORIGIN_Y);
      ctx.drawImage(outlineBuf, -ORIGIN_X + 2, -ORIGIN_Y);
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y - 2);
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y + 2);
      ctx.restore();
    }

    outlineCtx.globalCompositeOperation = 'source-over';
    outlineCtx.clearRect(0, 0, BUF_W, BUF_H);
    outlineCtx.drawImage(spriteBuf, 0, 0);
    outlineCtx.globalCompositeOperation = 'source-in';
    outlineCtx.fillStyle = flashFrames > 0 ? '#ffffff' : fighter.isKlmActive ? '#78350f' : config.palette.outline;
    outlineCtx.fillRect(0, 0, BUF_W, BUF_H);
    outlineCtx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.translate(rx, ry);
    ctx.scale(facing, 1);

    if (fighter.invulnFrames > 0 && state !== 'transform' && state !== 'domainCast' && fighter.invulnFrames % 4 < 2) {
      ctx.globalAlpha = 0.72;
    }

    if (flashFrames === 0) {
      ctx.drawImage(outlineBuf, -ORIGIN_X - 1, -ORIGIN_Y);
      ctx.drawImage(outlineBuf, -ORIGIN_X + 1, -ORIGIN_Y);
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y - 1);
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y + 1);
      ctx.drawImage(spriteBuf, -ORIGIN_X, -ORIGIN_Y);
    } else {
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y);
    }

    // Dark Naruto shadow silhouette overlay with glowing crimson eyes!
    if (fighter.visualVariant === 'dark_shadow' && flashFrames === 0) {
      outlineCtx.globalCompositeOperation = 'source-over';
      outlineCtx.clearRect(0, 0, BUF_W, BUF_H);
      outlineCtx.drawImage(spriteBuf, 0, 0);
      outlineCtx.globalCompositeOperation = 'source-in';
      outlineCtx.fillStyle = 'rgba(18, 8, 32, 0.82)';
      outlineCtx.fillRect(0, 0, BUF_W, BUF_H);
      outlineCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y);
      // Glowing crimson shadow eyes & aura rim
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(3, -47, 3, 2);
      ctx.fillRect(8, -47, 3, 2);
      ctx.fillStyle = '#fef2f2';
      ctx.fillRect(4, -47, 1, 1);
      ctx.fillRect(9, -47, 1, 1);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -28, 22 + Math.sin(performance.now() * 0.01) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    const pose = computePose(config, state, stateFrame);
    if (pose.smear) {
      drawSlashSmear(ctx, rx, ry, facing, pose.smear);
    }
  }

  // Gojo's Infinity passive hexagonal shimmer ring when ready!
  if (
    config.form2.perk === 'infinity_shield' &&
    formLevel === 2 &&
    fighter.infinityShieldCooldown <= 0 &&
    state !== 'ko'
  ) {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.globalAlpha = 0.45 + Math.sin(performance.now() * 0.008) * 0.18;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rx, ry - 29, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Goku Ultra Instinct silver aura ring when auto-dodge ready!
  if (
    config.form2.perk === 'auto_dodge' &&
    formLevel === 2 &&
    fighter.dodgeCooldown <= 0 &&
    state !== 'ko'
  ) {
    ctx.save();
    ctx.strokeStyle = '#f8fafc';
    ctx.globalAlpha = 0.52 + Math.sin(performance.now() * 0.014) * 0.22;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rx, ry - 28, 22 + Math.sin(performance.now() * 0.018) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Active glowing Block Barrier Shield
  if (state === 'block') {
    ctx.save();
    ctx.strokeStyle = fighter.perfectParryFrames > 0 ? '#fde047' : '#38bdf8';
    ctx.fillStyle = fighter.perfectParryFrames > 0 ? 'rgba(253,224,71,0.22)' : 'rgba(56,189,248,0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rx + facing * 6, ry - 28, config.id === 'mahoraga' ? 36 : 25, -1.25, 1.25, facing === -1);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  // Unlimited Void / Tsukuyomi Stun Halo!
  if (fighter.domainStunnedFrames > 0 && state !== 'ko') {
    const t = performance.now() * 0.01;
    const headTopY = ry - (config.id === 'mahoraga' ? 92 : 64);
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(rx, headTopY, 18, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(rx, headTopY, 12, 4, t, 0, Math.PI * 2);
    ctx.stroke();
    // Overhead static stars
    for (let i = 0; i < 3; i++) {
      const a = t * 1.4 + (i * Math.PI * 2) / 3;
      px(ctx, rx + Math.cos(a) * 16 - 2, headTopY + Math.sin(a) * 5 - 2, 4, 4, '#e9d5ff');
    }
    ctx.restore();
  }

  // Crisp floating status callout text (DODGED!, INFINITY!, STUNNED!, ADAPTED!, HEAL!)
  if (fighter.statusText && fighter.statusTimer > 0) {
    const rise = (44 - Math.min(44, fighter.statusTimer)) * 0.45;
    const alpha = Math.min(1, fighter.statusTimer / 14);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    const ty = ry - (config.id === 'mahoraga' ? 102 : 70) - rise;
    ctx.fillStyle = '#09090b';
    ctx.fillText(fighter.statusText, rx + 1, ty + 1);
    ctx.fillText(fighter.statusText, rx - 1, ty - 1);
    ctx.fillStyle = fighter.statusColor;
    ctx.fillText(fighter.statusText, rx, ty);
    ctx.restore();
  }
}

export function drawCloneActor(
  ctx: CanvasRenderingContext2D,
  clone: CloneActor,
  shadowColor: string
) {
  if (clone.delayFrames > 0) return;
  ensureBuffers();
  if (!spriteCtx || !outlineCtx || !spriteBuf || !outlineBuf) return;

  const config = getFighterConfig(clone.fighterId);
  const rx = Math.round(clone.x);
  const ry = Math.round(clone.y);

  // Poof dissolve effect (classic ninja smoke / mirror shards / crow burst / shadow splash)
  if (clone.phase === 'poof') {
    const p = 1 - Math.max(0, clone.poofTimer / 14);
    ctx.save();
    ctx.globalAlpha = Math.max(0, (1 - p) * 0.92);
    if (clone.variant === 'crow') {
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 + p * 1.4;
        const dist = 6 + p * 28;
        ctx.fillStyle = i % 2 === 0 ? '#09090b' : '#ef4444';
        ctx.fillRect(Math.round(rx + Math.cos(ang) * dist) - 3, Math.round(ry - 28 + Math.sin(ang) * dist) - 1, 6, 3);
      }
    } else if (clone.variant === 'mirage') {
      for (let i = 0; i < 7; i++) {
        const ang = (i * Math.PI * 2) / 7 + 0.3;
        const dist = 4 + p * 32;
        ctx.fillStyle = i % 2 === 0 ? clone.bright : clone.color;
        ctx.save();
        ctx.translate(rx + Math.cos(ang) * dist, ry - 28 + Math.sin(ang) * dist);
        ctx.rotate(ang + p * 3);
        ctx.fillRect(-3, -2, 6, 4);
        ctx.restore();
      }
    } else {
      // Crisp layered anime poof clouds!
      const cloudColor = clone.variant === 'monarch' ? '#0f172a' : clone.variant === 'limbo' ? '#bae6fd' : '#f8fafc';
      for (let i = 0; i < 5; i++) {
        const ang = (i * Math.PI * 2) / 5 + 0.2;
        const dist = 4 + p * 20;
        const rad = Math.max(2, (11 - p * 7) * (i === 0 ? 1.25 : 0.9));
        ctx.fillStyle = i % 2 === 0 ? cloudColor : clone.bright;
        ctx.beginPath();
        ctx.arc(rx + Math.cos(ang) * dist, ry - 26 + Math.sin(ang) * dist * 0.7, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // Ground shadow beneath clone
  const hAir = Math.max(0, GROUND_Y - clone.y);
  const shadowScale = Math.max(0.3, 1 - hAir / 170);
  const shadowW = Math.round((config.id === 'mahoraga' ? 46 : 30) * shadowScale);
  ctx.save();
  ctx.globalAlpha = Math.max(0.15, clone.alpha * 0.7);
  ctx.fillStyle = shadowColor;
  ctx.fillRect(rx - Math.floor(shadowW / 2), GROUND_Y - 3, shadowW, Math.round(6 * shadowScale));
  ctx.restore();

  // Variant floor puddle for Ten Shadows / Limbo clones
  if (clone.variant === 'monarch') {
    ctx.save();
    ctx.globalAlpha = clone.alpha * 0.85;
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 20, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  } else if (clone.variant === 'crow') {
    const t = performance.now() * 0.014 + clone.id;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === 0 ? '#ef4444' : '#09090b';
      ctx.fillRect(
        Math.round(rx + Math.sin(t + i * 2.1) * 18),
        Math.round(ry - 16 - ((t * 10 + i * 14) % 36)),
        4,
        2
      );
    }
    ctx.restore();
  }

  // Horizontal speed lines when charging or throwing
  if (clone.phase === 'charge' || clone.phase === 'grab_throw') {
    ctx.save();
    ctx.strokeStyle = clone.bright;
    ctx.globalAlpha = clone.alpha * 0.55;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const ly = ry - 14 - i * 14;
      ctx.beginPath();
      ctx.moveTo(rx - clone.facing * 8, ly);
      ctx.lineTo(rx - clone.facing * (24 + i * 8), ly);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Mahoraga clone fallback silhouette
  if (config.id === 'mahoraga') {
    ctx.save();
    ctx.globalAlpha = clone.alpha * 0.85;
    drawMahoragaFigure(
      ctx,
      rx,
      ry,
      clone.facing,
      clone.stateFrame,
      clone.state,
      clone.phase !== 'charge' ? 0.65 : 0,
      1,
      clone.bright
    );
    ctx.restore();
    return;
  }

  // Render REAL pixel-art fighter sprite to offscreen buffer!
  drawFighterPoseToBuffer(spriteCtx, config, clone.state, clone.stateFrame, clone.formLevel);

  // Colored glowing outline rim matching clone variant
  outlineCtx.globalCompositeOperation = 'source-over';
  outlineCtx.clearRect(0, 0, BUF_W, BUF_H);
  outlineCtx.drawImage(spriteBuf, 0, 0);
  outlineCtx.globalCompositeOperation = 'source-in';
  outlineCtx.fillStyle =
    clone.variant === 'monarch'
      ? '#0f172a'
      : clone.variant === 'limbo'
      ? '#38bdf8'
      : clone.variant === 'mirage'
      ? '#c084fc'
      : clone.variant === 'crow'
      ? '#dc2626'
      : clone.variant === 'cursed'
      ? '#7f1d1d'
      : clone.color;
  outlineCtx.fillRect(0, 0, BUF_W, BUF_H);
  outlineCtx.globalCompositeOperation = 'source-over';

  const variantAlpha =
    clone.variant === 'limbo'
      ? clone.phase === 'charge'
        ? 0.42
        : 0.72
      : clone.variant === 'mirage'
      ? 0.74
      : clone.variant === 'speed'
      ? 0.68
      : 0.88;

  ctx.save();
  ctx.globalAlpha = Math.max(0.18, clone.alpha * variantAlpha);
  ctx.translate(rx, ry);
  ctx.scale(clone.facing, 1);

  // Crisp glowing 1px aura border
  ctx.drawImage(outlineBuf, -ORIGIN_X - 1, -ORIGIN_Y);
  ctx.drawImage(outlineBuf, -ORIGIN_X + 1, -ORIGIN_Y);
  ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y - 1);
  ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y + 1);

  if (clone.variant === 'monarch' || clone.variant === 'limbo') {
    // Stylized tinted spirit silhouette blended over real pose
    ctx.drawImage(spriteBuf, -ORIGIN_X, -ORIGIN_Y);
    ctx.globalAlpha *= clone.variant === 'monarch' ? 0.52 : 0.42;
    ctx.drawImage(outlineBuf, -ORIGIN_X, -ORIGIN_Y);
  } else {
    ctx.drawImage(spriteBuf, -ORIGIN_X, -ORIGIN_Y);
  }
  ctx.restore();

  // Sharp punch/slash smear while striking or throwing!
  if (clone.phase === 'punch' || clone.phase === 'launch' || clone.phase === 'grab_throw') {
    const pose = computePose(config, clone.state, clone.stateFrame);
    if (pose.smear) {
      ctx.save();
      ctx.globalAlpha = clone.alpha * 0.9;
      drawSlashSmear(ctx, rx, ry, clone.facing, pose.smear);
      ctx.restore();
    }
  }

  // Subtle grab/throw flash ring on thrower clone
  if (clone.phase === 'grab_throw') {
    ctx.save();
    ctx.strokeStyle = clone.bright;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(rx + clone.facing * 12, ry - 28, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawSummonTransitionVfx(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  frame: number,
  life: number,
  color: string,
  bright: string
) {
  // Expanding summoning ground seal & rising light pillar on spawn-in
  if (frame < 16) {
    const t = frame / 16;
    const inv = 1 - t;
    ctx.save();
    ctx.globalAlpha = inv * 0.72;
    ctx.strokeStyle = bright;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 18 + t * 44, 5 + t * 9, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 10 + t * 28, 3 + t * 5, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Vertical materialization energy pillar
    const pW = Math.max(2, Math.round(inv * 36));
    ctx.fillStyle = color;
    ctx.globalAlpha = inv * 0.28;
    ctx.fillRect(rx - Math.floor(pW / 2), ry - 110, pW, 114);
    ctx.fillStyle = bright;
    ctx.globalAlpha = inv * 0.48;
    const innerW = Math.max(1, Math.round(pW * 0.4));
    ctx.fillRect(rx - Math.floor(innerW / 2), ry - 110, innerW, 114);

    // Rising spawn smoke/spark flecks
    ctx.globalAlpha = inv * 0.85;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + t * 2.5;
      const sx = rx + Math.cos(ang) * (14 + t * 24);
      const sy = GROUND_Y - 8 - t * 62 - (i % 3) * 14;
      px(ctx, sx, sy, 3, 3, i % 2 === 0 ? bright : color);
    }
    ctx.restore();
  }

  // Dissolving shard/ember burst during disappearance
  if (life < 28) {
    const t = 1 - life / 28;
    ctx.save();
    ctx.globalAlpha = (1 - t) * 0.85;
    for (let i = 0; i < 8; i++) {
      const spread = (i - 3.5) * 9;
      const sx = rx + spread + Math.sin(frame * 0.4 + i) * 5;
      const sy = ry - 18 - (i % 4) * 14 - t * 48;
      px(ctx, sx, sy, 3, 3, i % 2 === 0 ? bright : color);
    }
    ctx.strokeStyle = bright;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(rx, GROUND_Y - 1, 24 + t * 18, 6 * (1 - t * 0.5), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawSummon(ctx: CanvasRenderingContext2D, s: SummonRuntime) {
  const rx = Math.round(s.x);
  const ry = Math.round(s.y);
  const spawnEase = s.frame < 10 ? 0.55 + (s.frame / 10) * 0.45 : 1;
  const fade = Math.min(1, s.life / 28) * Math.min(1, (s.frame + 2) / 10);
  const bob = Math.round(Math.sin(s.frame * 0.14) * 3);
  const atkProg = s.attackAnim > 0 ? 1 - s.attackAnim / 14 : 0;

  // Ground shadow scaled smoothly with spawn & vanish
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.globalAlpha = fade * 0.8;
  ctx.beginPath();
  ctx.ellipse(rx, GROUND_Y - 1, (s.kind === 'kurama' ? 46 : s.kind === 'mahoraga' ? 34 : s.kind === 'ganesha' ? 38 : 26) * spawnEase, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Summoning spawn-in & disappearance seal/burst VFX behind companion
  drawSummonTransitionVfx(ctx, rx, ry, s.frame, s.life, s.color, s.brightColor);

  if (s.kind === 'mahoraga') {
    ctx.save();
    ctx.globalAlpha = fade;
    drawMahoragaFigure(
      ctx,
      rx,
      ry,
      s.facing,
      s.frame,
      s.attackAnim > 0 ? 'm1_4' : 'walk',
      atkProg,
      0.95 * spawnEase,
      s.brightColor
    );
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(rx, ry);
  ctx.scale(s.facing * spawnEase, spawnEase);

  if (s.kind === 'rika') {
    // Queen of Curses Rika Orimoto — sculpted curved spectral horror with flowing dark mane & giant claw!
    const fy = -22 + bob;
    // Layered magenta cursed aura halo
    ctx.fillStyle = 'rgba(236,72,153,0.20)';
    drawFilledCirclePx(ctx, -2, -48 + fy, 38, 'rgba(236,72,153,0.20)');
    drawFilledCirclePx(ctx, 2, -44 + fy, 26, 'rgba(131,24,67,0.28)');

    // Undulating tapered cursed ectoplasm tail wisps
    for (let i = -2; i <= 2; i++) {
      const sway = Math.sin(s.frame * 0.17 + i * 1.15) * 6;
      const tx = i * 9 - 10 + sway;
      const ty = 4 + fy * 0.25 + Math.abs(i) * 3;
      drawTaperedLimbPx(ctx, i * 5.5, -24 + fy, tx, ty, 5.2, 1.8, '#09090b', '#09090b');
      drawTaperedLimbPx(ctx, i * 5.5, -24 + fy, tx + 1, ty - 2, 3.2, 0.8, '#1e1b4b', '#831843', '#ec4899');
    }

    // Wild billowing dark hair/mane spikes framing the skull mask
    drawFilledCirclePx(ctx, -6, -58 + fy, 21, '#09090b');
    for (let i = 0; i < 7; i++) {
      const sp = Math.sin(s.frame * 0.15 + i * 0.9) * 4;
      const baseY = -70 + fy + i * 5;
      drawSpikeLock(ctx, -10, baseY, -38 + sp - (i % 2) * 5, baseY + 6 + sp * 0.4, 5.2, '#09090b', '#312e81', '#020617');
    }
    drawSpikeLock(ctx, -4, -74 + fy, -24, -84 + fy, 5.5, '#09090b', '#ec4899');

    // Back clawed spectral arm
    const bClawX = -25;
    const bClawY = -20 + fy + Math.sin(s.frame * 0.18) * 3;
    const bElb = solveJoint(-14, -40 + fy, bClawX, bClawY, -5, -1);
    drawTaperedLimbPx(ctx, -14, -40 + fy, bElb[0], bElb[1], 6.4, 5.0, '#09090b');
    drawTaperedLimbPx(ctx, bElb[0], bElb[1], bClawX, bClawY, 5.0, 3.8, '#09090b');
    drawTaperedLimbPx(ctx, -14, -40 + fy, bElb[0], bElb[1], 4.8, 3.6, '#cbd5e1', '#64748b');
    drawTaperedLimbPx(ctx, bElb[0], bElb[1], bClawX, bClawY, 3.6, 2.6, '#cbd5e1', '#64748b');

    // Broad sculpted hunched spectral torso (tapered V-contour, not a box!)
    drawQuadPx(ctx, -22, -48 + fy, 20, -48 + fy, 13, -18 + fy, -14, -18 + fy, '#09090b');
    drawQuadPx(ctx, -19, -46 + fy, 17, -46 + fy, 11, -20 + fy, -12, -20 + fy, '#e2e8f0');
    drawQuadPx(ctx, -19, -46 + fy, -4, -46 + fy, -4, -20 + fy, -12, -20 + fy, '#94a3b8');
    drawLinePixels(ctx, -10, -42 + fy, 10, -42 + fy, 1.8, '#64748b');
    drawLinePixels(ctx, 2, -46 + fy, 2, -24 + fy, 1.5, '#94a3b8');

    // Sculpted angular bone-skull mask with menacing elongated jaw!
    drawQuadPx(ctx, -15, -72 + fy, 16, -72 + fy, 19, -52 + fy, -14, -50 + fy, '#09090b');
    drawTriPx(ctx, -12, -52 + fy, 19, -52 + fy, 14, -40 + fy, '#09090b');
    drawQuadPx(ctx, -12, -70 + fy, 14, -70 + fy, 16, -53 + fy, -11, -52 + fy, '#f8fafc');
    drawTriPx(ctx, -10, -53 + fy, 16, -53 + fy, 12, -42 + fy, '#e2e8f0');
    drawQuadPx(ctx, -12, -70 + fy, -3, -70 + fy, -4, -52 + fy, -11, -52 + fy, '#cbd5e1');

    // Drooping jagged black hair tendrils draped across mask crown
    drawSpikeLock(ctx, -11, -72 + fy, -15, -52 + fy, 4, '#09090b', '#1e1b4b');
    drawSpikeLock(ctx, -2, -72 + fy, 0, -55 + fy, 3.2, '#09090b', '#1e1b4b');
    drawSpikeLock(ctx, 8, -72 + fy, 13, -58 + fy, 3.0, '#09090b', '#1e1b4b');

    // Haunting glowing magenta cyclops eye + vertical flare cross!
    drawFilledCirclePx(ctx, 6.5, -57 + fy, 5.2, '#09090b');
    drawFilledCirclePx(ctx, 6.5, -57 + fy, 3.8, '#ec4899');
    drawFilledCirclePx(ctx, 7.2, -57 + fy, 1.8, '#ffffff');
    drawLinePixels(ctx, 7, -65 + fy, 7, -48 + fy, 1.4, '#fbcfe8');
    drawLinePixels(ctx, 1, -57 + fy, 14, -57 + fy, 1.2, '#fbcfe8');

    // Gaping jagged grinning maw with sharp fangs
    drawQuadPx(ctx, -1, -50 + fy, 16, -50 + fy, 14, -44 + fy, 0, -45 + fy, '#09090b');
    for (let tx = 1; tx < 14; tx += 3.5) {
      drawTriPx(ctx, tx, -50 + fy, tx + 2, -50 + fy, tx + 1, -47 + fy, '#f8fafc');
      drawTriPx(ctx, tx, -44.5 + fy, tx + 2, -44.5 + fy, tx + 1, -47 + fy, '#e2e8f0');
    }

    // Colossal articulated clawed swipe arm!
    const ext = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 30 : 6;
    const fHandX = 28 + ext;
    const fHandY = -30 + fy + (s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * -6 : 0);
    const fElb = solveJoint(13, -40 + fy, fHandX, fHandY, 3, 5);
    drawTaperedLimbPx(ctx, 13, -40 + fy, fElb[0], fElb[1], 7.8, 6.4, '#09090b');
    drawTaperedLimbPx(ctx, fElb[0], fElb[1], fHandX, fHandY, 6.4, 5.2, '#09090b');
    drawTaperedLimbPx(ctx, 13, -40 + fy, fElb[0], fElb[1], 6.0, 4.8, '#f8fafc', '#94a3b8', '#ffffff');
    drawTaperedLimbPx(ctx, fElb[0], fElb[1], fHandX, fHandY, 4.8, 3.8, '#f8fafc', '#94a3b8', '#ffffff');
    // Razor magenta-edged spectral claws
    for (let ci = -1; ci <= 1; ci++) {
      drawSpikeLock(
        ctx,
        fHandX + 1,
        fHandY + ci * 3,
        fHandX + 14,
        fHandY + ci * 7 - 2,
        2.6,
        '#ec4899',
        '#ffffff',
        '#09090b'
      );
    }
    if (s.attackAnim > 0) {
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(14 + ext * 0.45, -34 + fy, 29, -1.05, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(14 + ext * 0.45, -34 + fy, 31, -0.9, 0.85);
      ctx.stroke();
    }
  } else if (s.kind === 'susanoo_purple' || s.kind === 'susanoo_red') {
    // Towering Armored Samurai Tengu Susanoo — layered feathered wings, curved ribcage, kabuto crest, iconic relic weapons!
    const isRed = s.kind === 'susanoo_red';
    const c = s.color;
    const b = s.brightColor;
    const dark = isRed ? '#450a0a' : '#1e1b4b';
    ctx.globalAlpha = fade * 0.93;

    // Sweeping articulated chakra tengu wings behind back (flapping smoothly!)
    const wingFlap = Math.sin(s.frame * 0.11) * 6;
    for (let w = 0; w < 4; w++) {
      const tipX = -52 - w * 6;
      const tipY = -88 + w * 14 + wingFlap * (1 - w * 0.16);
      drawSpikeLock(ctx, -10, -54 + bob + w * 3, tipX, tipY, 7.5 - w * 0.7, c, b, '#09090b');
      drawLinePixels(ctx, -12, -54 + bob + w * 3, tipX + 4, tipY + 1, 1.5, '#ffffff');
    }

    // Sculpted V-taper armored chakra torso + glowing curved ribcage plates
    drawQuadPx(ctx, -24, -64 + bob, 24, -64 + bob, 16, -20 + bob, -16, -20 + bob, '#09090b');
    drawQuadPx(ctx, -21, -62 + bob, 21, -62 + bob, 14, -22 + bob, -14, -22 + bob, dark);
    for (let i = 0; i < 4; i++) {
      const ry2 = -55 + i * 8 + bob;
      const rw = 19 - i * 1.6;
      drawQuadPx(ctx, -rw, ry2, rw, ry2, rw - 2, ry2 + 4, -rw + 2, ry2 + 4, c);
      drawLinePixels(ctx, -rw + 3, ry2 + 1, rw - 3, ry2 + 1, 1.2, b);
    }
    // Glowing vertical sternum core
    drawQuadPx(ctx, -4.5, -60 + bob, 4.5, -60 + bob, 3.5, -24 + bob, -3.5, -24 + bob, c);
    drawQuadPx(ctx, -2, -58 + bob, 2, -58 + bob, 1.5, -26 + bob, -1.5, -26 + bob, '#ffffff');

    // Layered samurai sode shoulder armor pauldrons with angled plates
    const drawSode = (sx: number, flip: number) => {
      drawQuadPx(ctx, sx, -67 + bob, sx + flip * 16, -63 + bob, sx + flip * 18, -42 + bob, sx + flip * 2, -45 + bob, '#09090b');
      drawQuadPx(ctx, sx + flip * 2, -65 + bob, sx + flip * 14, -62 + bob, sx + flip * 16, -44 + bob, sx + flip * 3, -47 + bob, c);
      drawLinePixels(ctx, sx + flip * 2, -59 + bob, sx + flip * 15, -56 + bob, 1.6, b);
      drawLinePixels(ctx, sx + flip * 3, -52 + bob, sx + flip * 15, -50 + bob, 1.4, dark);
    };
    drawSode(-18, -1);
    drawSode(18, 1);

    // Ornate horned Tengu samurai kabuto helmet & mask!
    drawQuadPx(ctx, -15, -86 + bob, 15, -86 + bob, 12, -63 + bob, -12, -63 + bob, '#09090b');
    drawQuadPx(ctx, -13, -84 + bob, 13, -84 + bob, 10, -65 + bob, -10, -65 + bob, c);
    drawQuadPx(ctx, -10, -80 + bob, 10, -80 + bob, 8, -67 + bob, -8, -67 + bob, dark);
    // Sweeping crescent samurai horns
    drawSpikeLock(ctx, -8, -83 + bob, -23, -101 + bob, 4.4, b, '#ffffff', '#09090b');
    drawSpikeLock(ctx, 8, -83 + bob, 23, -101 + bob, 4.4, b, '#ffffff', '#09090b');
    // Glowing diamond forehead crest
    drawTriPx(ctx, 0, -85 + bob, 5, -79 + bob, 0, -73 + bob, b);
    drawTriPx(ctx, 0, -85 + bob, -5, -79 + bob, 0, -73 + bob, '#ffffff');
    // Blazing tengu slit eyes & fierce long nose
    px(ctx, -8, -74 + bob, 6, 3, b);
    px(ctx, 3, -74 + bob, 7, 3, b);
    px(ctx, -6, -73 + bob, 3, 1.5, '#ffffff');
    px(ctx, 5, -73 + bob, 3, 1.5, '#ffffff');
    drawSpikeLock(ctx, 2, -69 + bob, 13, -67 + bob, 2.8, c, b, '#09090b');

    // Offhand iconic sacred relic!
    if (isRed) {
      // Itachi's Yata Mirror flaming sacred shield with concentric rings!
      drawFilledCirclePx(ctx, -31, -40 + bob, 15, '#09090b');
      drawFilledCirclePx(ctx, -31, -40 + bob, 13, '#ea580c');
      drawFilledCirclePx(ctx, -31, -40 + bob, 9.5, '#facc15');
      drawFilledCirclePx(ctx, -31, -40 + bob, 5.5, '#fefce8');
      drawLinePixels(ctx, -31, -55 + bob, -31, -25 + bob, 1.5, '#fef08a');
    } else {
      // Sasuke's crackling Indra Lightning Bow!
      ctx.save();
      ctx.strokeStyle = '#09090b';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(-20, -44 + bob, 19, Math.PI * 0.52, Math.PI * 1.48);
      ctx.stroke();
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-20, -44 + bob, 19, Math.PI * 0.52, Math.PI * 1.48);
      ctx.stroke();
      drawLinePixels(ctx, -20, -63 + bob, -20, -25 + bob, 1.5, '#e0f2fe');
      ctx.restore();
    }

    // Colossal Spirit Greatsword / Flaming Totsuka Blade!
    const swing = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 1.05 : -0.42;
    const bx0 = 18;
    const by0 = -45 + bob;
    const sx = bx0 + Math.cos(swing) * 48;
    const sy = by0 + Math.sin(swing) * 48;
    drawSpikeLock(ctx, bx0, by0, sx, sy, 6.2, c, b, '#09090b');
    drawLinePixels(ctx, bx0 + 4, by0 - 1, sx, sy, 2.2, '#ffffff');
    // Totsuka gourd at hilt for Itachi
    if (isRed) {
      drawFilledCirclePx(ctx, bx0 - 4, by0 + 2, 5.5, '#09090b');
      drawFilledCirclePx(ctx, bx0 - 4, by0 + 2, 3.8, '#fb923c');
    }
    if (s.attackAnim > 0) {
      ctx.strokeStyle = b;
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(16, -46 + bob, 52, -1.15, 0.82);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(16, -46 + bob, 54, -1.0, 0.72);
      ctx.stroke();
    }
  } else if (s.kind === 'kurama') {
    // Colossal Blazing Nine-Tails Fox Avatar — 9 organic tapered swaying tails + sculpted fox head & fangs!
    const c = s.color;
    const b = s.brightColor;
    ctx.globalAlpha = fade * 0.94;

    // 9 individually swaying tapered multi-segment flame tails!
    for (let i = -4; i <= 4; i++) {
      const sway1 = Math.sin(s.frame * 0.14 + i * 0.75) * 6;
      const sway2 = Math.sin(s.frame * 0.18 + i * 0.9 + 1.1) * 8;
      const mx = -28 - Math.abs(i) * 1.5;
      const my = -34 + i * 5.2 + sway1 * 0.6;
      const tx = -48 - Math.abs(i) * 2.5;
      const ty = -46 + i * 7.8 + sway2;
      drawTaperedLimbPx(ctx, -10, -24 + bob, mx, my, 4.8, 3.6, '#7c2d12', '#450a0a');
      drawTaperedLimbPx(ctx, mx, my, tx, ty, 3.6, 1.4, '#7c2d12', '#450a0a');
      drawTaperedLimbPx(ctx, -10, -24 + bob, mx, my, 3.2, 2.2, c, '#c2410c', b);
      drawSpikeLock(ctx, mx, my, tx, ty, 2.8, c, b);
    }

    // Muscular sculpted crouching fox body + dark magma seal bands
    drawQuadPx(ctx, -23, -50 + bob, 23, -50 + bob, 19, -12 + bob, -19, -12 + bob, '#7c2d12');
    drawQuadPx(ctx, -20, -48 + bob, 20, -48 + bob, 16, -14 + bob, -16, -14 + bob, c);
    drawQuadPx(ctx, -10, -43 + bob, 16, -43 + bob, 12, -22 + bob, -8, -22 + bob, b);
    // Iconic Sage/Six Paths seal markings
    drawLinePixels(ctx, -12, -41 + bob, 12, -41 + bob, 2.2, '#09090b');
    drawLinePixels(ctx, -8, -32 + bob, 11, -32 + bob, 2.0, '#09090b');
    drawFilledCirclePx(ctx, 2, -26 + bob, 2.8, '#09090b');

    // Tall pointed fox ears with dark inner rims
    drawSpikeLock(ctx, -6, -60 + bob, -13, -84 + bob, 5.4, c, b, '#7c2d12');
    drawSpikeLock(ctx, 9, -60 + bob, 17, -84 + bob, 5.4, c, b, '#7c2d12');
    drawSpikeLock(ctx, -5, -62 + bob, -10, -76 + bob, 2.6, '#450a0a', '#ea580c');
    drawSpikeLock(ctx, 10, -62 + bob, 15, -76 + bob, 2.6, '#450a0a', '#ea580c');

    // Sculpted fierce fox skull & jutting muzzle/snout
    drawQuadPx(ctx, -11, -64 + bob, 19, -64 + bob, 21, -42 + bob, -10, -42 + bob, '#7c2d12');
    drawQuadPx(ctx, -9, -62 + bob, 17, -62 + bob, 18, -44 + bob, -8, -44 + bob, c);
    // Angular muzzle snout
    drawQuadPx(ctx, 14, -55 + bob, 29, -51 + bob, 27, -42 + bob, 12, -42 + bob, c);
    drawTriPx(ctx, 26, -52 + bob, 31, -49 + bob, 27, -47 + bob, '#09090b'); // dark nose
    // Open snarling jaw + razor white fangs
    drawQuadPx(ctx, 13, -46 + bob, 28, -46 + bob, 24, -40 + bob, 12, -41 + bob, '#09090b');
    drawTriPx(ctx, 19, -46 + bob, 22, -46 + bob, 20.5, -42 + bob, '#ffffff');
    drawTriPx(ctx, 24, -46 + bob, 26.5, -46 + bob, 25, -42.5 + bob, '#ffffff');
    // Blazing crimson slit eye & cheek whisker seals
    drawQuadPx(ctx, 4, -56 + bob, 14, -55 + bob, 13, -51 + bob, 5, -52 + bob, '#09090b');
    drawLinePixels(ctx, 6, -53.5 + bob, 12, -53.5 + bob, 2, '#ef4444');
    px(ctx, 9, -54.5 + bob, 2, 2.2, '#ffffff');
    drawLinePixels(ctx, 6, -49 + bob, 16, -49 + bob, 1.3, '#09090b');
    drawLinePixels(ctx, 5, -45 + bob, 14, -45 + bob, 1.3, '#09090b');

    // Giant lunging fox claw swipe!
    const ext = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 26 : 0;
    drawTaperedLimbPx(ctx, 12, -30 + bob, 28 + ext, -26 + bob, 6.2, 4.4, '#7c2d12');
    drawTaperedLimbPx(ctx, 12, -30 + bob, 28 + ext, -26 + bob, 4.4, 3.0, c, '#ea580c', b);
    for (let ci = -1; ci <= 1; ci++) {
      drawSpikeLock(ctx, 26 + ext, -26 + bob + ci * 3, 37 + ext, -28 + bob + ci * 6, 2.2, b, '#ffffff', '#7c2d12');
    }
  } else if (s.kind === 'igris') {
    // Support both Shadow Igris (dark purple/black shadow monarch tint) and classic Igris!
    drawIgrisBossFigure(ctx, s.frame, s.attackAnim > 0 ? 'heavy' : 'idle', s.attackAnim > 0 ? atkProg : 0, Boolean(s.shadowTint || s.isExtraSummon));
    if (s.attackAnim > 0) {
      ctx.strokeStyle = s.shadowTint || s.isExtraSummon ? '#a855f7' : '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(10, -36 + bob, 46, -1.1, 0.78);
      ctx.stroke();
    }
  } else if (s.kind === 'shrine_spirit') {
    // Gojo's Swirling Lapse: Blue Gravitational Singularity with debris & suction arcs!
    const fy = -38 + bob * 1.4;
    drawFilledCirclePx(ctx, 0, fy, 30, 'rgba(56,189,248,0.22)');
    drawFilledCirclePx(ctx, 0, fy, 20, '#0284c7');
    drawFilledCirclePx(ctx, 0, fy, 13, '#38bdf8');
    drawFilledCirclePx(ctx, 0, fy, 7, '#e0f2fe');
    drawFilledCirclePx(ctx, 0, fy, 4, '#ffffff');

    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? '#e9d5ff' : i === 1 ? '#7dd3fc' : '#ffffff';
      ctx.lineWidth = i === 2 ? 1.4 : 2.2;
      ctx.beginPath();
      ctx.arc(0, fy, 17 + i * 6, s.frame * (0.18 + i * 0.04) + i * 2.1, s.frame * (0.18 + i * 0.04) + i * 2.1 + 2.4);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const a = s.frame * 0.14 + (i * Math.PI) / 3;
      const dx = Math.cos(a) * (24 + (i % 2) * 5);
      const dy = fy + Math.sin(a) * (15 + (i % 2) * 4);
      drawQuadPx(ctx, dx - 2.5, dy - 2, dx + 2.5, dy - 2.5, dx + 2, dy + 2.5, dx - 2, dy + 2, i % 2 === 0 ? '#0f172a' : '#94a3b8');
      px(ctx, dx - 1, dy - 1, 1.5, 1.5, '#e0f2fe');
    }
  } else if (s.kind === 'vegeta_assist') {
    // Sculpted Super Saiyan Vegeta — tapered royal-blue undersuit, white/gold Saiyan armor, Final Flash!
    const fy = bob;
    drawFilledCirclePx(ctx, 0, -28 + fy, 26, 'rgba(250,204,21,0.22)');

    // Tapered athletic legs & white Saiyan boots
    drawTaperedLimbPx(ctx, -5, -18 + fy, -8, -4, 4.4, 3.2, '#09090b');
    drawTaperedLimbPx(ctx, -5, -18 + fy, -8, -4, 3.4, 2.4, '#1e3a8a', '#172554');
    drawTaperedLimbPx(ctx, 5, -18 + fy, 8, -4, 4.6, 3.4, '#09090b');
    drawTaperedLimbPx(ctx, 5, -18 + fy, 8, -4, 3.6, 2.6, '#1d4ed8', '#1e3a8a', '#60a5fa');
    drawShoePx(ctx, -8, 0 + fy, '#e2e8f0', '#eab308', '#facc15', true);
    drawShoePx(ctx, 8, 0 + fy, '#f8fafc', '#eab308', '#fef08a', true);

    // Sculpted white & gold Saiyan battle armor torso + flared pauldrons
    drawQuadPx(ctx, -11, -35 + fy, 11, -35 + fy, 8, -17 + fy, -8, -17 + fy, '#09090b');
    drawQuadPx(ctx, -9, -33 + fy, 9, -33 + fy, 6, -19 + fy, -6, -19 + fy, '#f8fafc');
    drawQuadPx(ctx, -9, -33 + fy, 9, -33 + fy, 8, -28 + fy, -8, -28 + fy, '#eab308');
    drawTriPx(ctx, -15, -35 + fy, -7, -35 + fy, -8, -27 + fy, '#facc15');
    drawTriPx(ctx, 15, -35 + fy, 7, -35 + fy, 8, -27 + fy, '#eab308');
    px(ctx, -6, -24 + fy, 12, 5, '#1d4ed8');

    // Chiseled head + stern teal SSJ eyes + flame-spiked golden hair!
    drawQuadPx(ctx, -7, -47 + fy, 7, -47 + fy, 6, -34 + fy, -6, -34 + fy, '#09090b');
    drawQuadPx(ctx, -5.5, -45 + fy, 5.5, -45 + fy, 4.5, -36 + fy, -4.5, -36 + fy, '#f2c49b');
    drawAnimeEyePx(ctx, 0, -41 + fy, 5, 2.5, '#22d3ee', '#09090b', '#a16207', 1.6, true, '#fef08a');
    drawSpikeLock(ctx, -1, -46 + fy, -3, -67 + fy, 6.8, '#facc15', '#fef08a', '#09090b');
    drawSpikeLock(ctx, -4, -46 + fy, -12, -60 + fy, 4.8, '#eab308', '#fef08a', '#09090b');
    drawSpikeLock(ctx, 3, -46 + fy, 9, -59 + fy, 4.4, '#facc15', '#ffffff', '#09090b');

    // Charging blazing Final Flash beam sphere!
    const ext = s.attackAnim > 0 ? 18 : 6;
    drawTaperedLimbPx(ctx, 6, -28 + fy, 12 + ext, -26 + fy, 3.6, 2.6, '#1d4ed8', '#1e3a8a');
    drawFilledCirclePx(ctx, 13 + ext, -26 + fy, 3.2, '#f8fafc');
    drawFilledCirclePx(ctx, 18 + ext, -26 + fy, s.attackAnim > 0 ? 12.5 : 7, '#f59e0b');
    drawFilledCirclePx(ctx, 18 + ext, -26 + fy, s.attackAnim > 0 ? 9 : 4.8, '#fde047');
    drawFilledCirclePx(ctx, 18 + ext, -26 + fy, s.attackAnim > 0 ? 5 : 2.5, '#ffffff');
  } else if (s.kind === 'zoro_assist') {
    // Sculpted 3-Sword Style Roronoa Zoro — dark emerald coat, green haramaki, bandana, 3 distinct katanas!
    const fy = bob;
    drawFilledCirclePx(ctx, 0, -28 + fy, 26, 'rgba(34,197,94,0.22)');

    // Flared dark emerald coat bottom + boots
    drawQuadPx(ctx, -11, -19 + fy, 11, -19 + fy, 14, -2 + fy, -14, -2 + fy, '#09090b');
    drawQuadPx(ctx, -9, -18 + fy, 9, -18 + fy, 12, -4 + fy, -12, -4 + fy, '#14532d');
    drawShoePx(ctx, -7, 0 + fy, '#09090b', '#334155', '#64748b', false);
    drawShoePx(ctx, 7, 0 + fy, '#09090b', '#334155', '#64748b', false);

    // Muscular bare chest peak + open emerald coat + green haramaki
    drawQuadPx(ctx, -11, -36 + fy, 11, -36 + fy, 8, -18 + fy, -8, -18 + fy, '#09090b');
    drawQuadPx(ctx, -9, -34 + fy, 9, -34 + fy, 7, -20 + fy, -7, -20 + fy, '#f2c49e');
    drawQuadPx(ctx, -9, -34 + fy, -2, -34 + fy, -2, -20 + fy, -7, -20 + fy, '#14532d');
    drawQuadPx(ctx, 3, -34 + fy, 9, -34 + fy, 7, -20 + fy, 3, -20 + fy, '#166534');
    drawLinePixels(ctx, -2, -32 + fy, 3, -23 + fy, 1.4, '#9a3412');
    px(ctx, -8, -23 + fy, 16, 5, '#22c55e');

    // Head, black combat bandana, marimo hair tuft & eye scar
    drawQuadPx(ctx, -7, -47 + fy, 7, -47 + fy, 6, -34 + fy, -6, -34 + fy, '#09090b');
    drawQuadPx(ctx, -5.5, -45 + fy, 5.5, -45 + fy, 4.5, -36 + fy, -4.5, -36 + fy, '#f2c49e');
    drawQuadPx(ctx, -8, -50 + fy, 8, -50 + fy, 7, -44 + fy, -7, -44 + fy, '#09090b');
    drawSpikeLock(ctx, -2, -50 + fy, 0, -56 + fy, 4, '#22c55e', '#86efac', '#09090b');
    drawLinePixels(ctx, 2, -43 + fy, 2, -38 + fy, 1.1, '#9a3412');
    px(ctx, 1, -41 + fy, 4, 2, '#18181b');

    // THREE ICONIC KATANAS (Wado white mouth blade + Enma purple Haki + Sandai emerald!)
    const ext = s.attackAnim > 0 ? 18 : 0;
    drawSpikeLock(ctx, 3, -37 + fy, 28 + ext, -34 + fy, 2.0, '#f8fafc', '#ffffff', '#09090b');
    drawSpikeLock(ctx, 6, -27 + fy, 33 + ext, -41 + fy, 2.8, '#a855f7', '#f5d0fe', '#09090b');
    drawSpikeLock(ctx, -6, -29 + fy, 26 + ext, -18 + fy, 2.4, '#22c55e', '#bbf7d0', '#09090b');
    if (s.attackAnim > 0) {
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(10, -28 + fy, 34, -0.9, 0.7);
      ctx.stroke();
    }
  } else if (s.kind === 'ganesha') {
    // Special Grade: Ganesha — colossal elephant-headed cursed spirit behind Kenjaku!
    const fy = -8 + bob;
    drawFilledCirclePx(ctx, 0, -40 + fy, 36, 'rgba(168,85,247,0.24)');
    // Broad pale-purple muscular cursed torso with gold collar ring
    drawQuadPx(ctx, -20, -48 + fy, 20, -48 + fy, 15, -6 + fy, -15, -6 + fy, '#09090b');
    drawQuadPx(ctx, -17, -46 + fy, 17, -46 + fy, 13, -8 + fy, -13, -8 + fy, '#d8b4fe');
    drawQuadPx(ctx, -17, -46 + fy, -4, -46 + fy, -4, -8 + fy, -13, -8 + fy, '#9333ea');
    drawLinePixels(ctx, -15, -44 + fy, 15, -44 + fy, 3.2, '#facc15');
    // Massive elephant ears flanking skull
    drawFilledCirclePx(ctx, -20, -56 + fy, 13, '#09090b');
    drawFilledCirclePx(ctx, -20, -56 + fy, 10.5, '#c084fc');
    drawFilledCirclePx(ctx, 20, -56 + fy, 13, '#09090b');
    drawFilledCirclePx(ctx, 20, -56 + fy, 10.5, '#a855f7');
    // Elephant head, glowing eyes & sweeping tusks
    drawFilledCirclePx(ctx, 0, -58 + fy, 16, '#09090b');
    drawFilledCirclePx(ctx, 0, -58 + fy, 13.5, '#e9d5ff');
    // Ornate golden crown jewel
    drawTriPx(ctx, -8, -70 + fy, 8, -70 + fy, 0, -82 + fy, '#facc15');
    drawFilledCirclePx(ctx, 0, -73 + fy, 2.8, '#dc2626');
    // Glowing cursed eyes
    px(ctx, -7, -61 + fy, 4.5, 2.5, '#09090b');
    px(ctx, 3, -61 + fy, 4.5, 2.5, '#09090b');
    px(ctx, -6, -60.5 + fy, 2.5, 1.5, '#fde047');
    px(ctx, 4, -60.5 + fy, 2.5, 1.5, '#fde047');
    // Curved tusks & extended trunk
    const swing = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 16 : 0;
    drawTaperedLimbPx(ctx, 3, -53 + fy, 18 + swing, -34 + fy, 7.5, 3.6, '#09090b');
    drawTaperedLimbPx(ctx, 3, -53 + fy, 17 + swing, -35 + fy, 5.5, 2.4, '#c084fc', '#e9d5ff');
    drawSpikeLock(ctx, -4, -49 + fy, 13, -43 + fy, 3.0, '#fefce8', '#ffffff', '#09090b');
    drawSpikeLock(ctx, 6, -49 + fy, 20, -45 + fy, 3.0, '#fefce8', '#ffffff', '#09090b');
    // Heavy stomping arm!
    const stompY = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 18 : 0;
    drawTaperedLimbPx(ctx, 16, -42 + fy, 26 + swing * 0.6, -24 + fy + stompY, 7.6, 5.4, '#09090b');
    drawTaperedLimbPx(ctx, 16, -42 + fy, 25 + swing * 0.6, -24 + fy + stompY, 5.6, 3.8, '#e9d5ff', '#9333ea');
    if (s.attackAnim > 0) {
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(12, -2, 34 * (0.4 + atkProg * 0.8), 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Vasto Lorde / Hollow Ichigo — tattered shihakusho, chest hollow hole, horned skull mask & crimson Cero!
    const fy = bob;
    drawFilledCirclePx(ctx, 0, -32 + fy, 29, 'rgba(225,29,72,0.24)');

    // Wild spiky orange/black rear mane
    drawFilledCirclePx(ctx, -2, -46 + fy, 13, '#9a3412');
    drawSpikeLock(ctx, -4, -46 + fy, -21, -54 + fy, 5.2, '#f97316', '#fde047', '#09090b');
    drawSpikeLock(ctx, -2, -48 + fy, -14, -64 + fy, 4.8, '#ea580c', '#facc15', '#09090b');
    drawSpikeLock(ctx, 4, -48 + fy, 15, -62 + fy, 4.6, '#f97316', '#fde047', '#09090b');

    // Tattered black shihakusho lower skirt with jagged hem
    drawQuadPx(ctx, -12, -34 + fy, 12, -34 + fy, 14, -2 + fy, -14, -2 + fy, '#09090b');
    drawQuadPx(ctx, -9, -32 + fy, 9, -32 + fy, 10, -6 + fy, -10, -6 + fy, '#18181b');
    // Exposed pale torso + glowing crimson Hollow Hole!
    drawTriPx(ctx, -6, -34 + fy, 6, -34 + fy, 0, -18 + fy, '#e2e8f0');
    drawFilledCirclePx(ctx, 0, -27 + fy, 4.2, '#09090b');
    drawFilledCirclePx(ctx, 0, -27 + fy, 2.5, '#e11d48');

    // Sculpted Vasto Lorde skull mask with curved bull horns & red tribal stripes!
    drawQuadPx(ctx, -9, -49 + fy, 9, -49 + fy, 7, -33 + fy, -7, -33 + fy, '#09090b');
    drawQuadPx(ctx, -7, -47 + fy, 7, -47 + fy, 5, -35 + fy, -5, -35 + fy, '#f8fafc');
    drawSpikeLock(ctx, -5, -47 + fy, -18, -64 + fy, 4.4, '#f8fafc', '#ffffff', '#09090b');
    drawSpikeLock(ctx, 5, -47 + fy, 18, -64 + fy, 4.4, '#f8fafc', '#ffffff', '#09090b');
    drawLinePixels(ctx, 3, -46 + fy, 3, -36 + fy, 2.2, '#e11d48');
    drawLinePixels(ctx, -4, -46 + fy, -4, -36 + fy, 1.8, '#e11d48');
    px(ctx, -1, -41 + fy, 6, 2.5, '#09090b');
    px(ctx, 1, -40.5 + fy, 3.5, 1.5, '#fde047');

    // Crimson-black Cero blast between horns/palm!
    const ext = s.attackAnim > 0 ? 22 : 4;
    drawLinePixels(ctx, 8, -26 + fy, 22 + ext, -26 + fy, 6.5, '#e11d48');
    drawFilledCirclePx(ctx, 22 + ext, -26 + fy, s.attackAnim > 0 ? 11.5 : 6, '#09090b');
    drawFilledCirclePx(ctx, 22 + ext, -26 + fy, s.attackAnim > 0 ? 8.2 : 3.8, '#e11d48');
    drawFilledCirclePx(ctx, 22 + ext, -26 + fy, s.attackAnim > 0 ? 4.2 : 1.8, '#ffffff');
  }

  ctx.restore();
}

export function drawDomainBackground(
  ctx: CanvasRenderingContext2D,
  d: DomainRuntime,
  frame: number,
  backdropImg?: HTMLImageElement
) {
  ctx.save();
  const hasBackdrop = backdropImg && backdropImg.complete && backdropImg.naturalWidth > 0;
  if (hasBackdrop) {
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    const zoom = 1.04 + Math.sin(frame * 0.018) * 0.03;
    const w = LOGICAL_WIDTH * zoom;
    const h = LOGICAL_HEIGHT * zoom;
    const ox = (LOGICAL_WIDTH - w) * 0.5 + Math.sin(frame * 0.011) * 5;
    const oy = (LOGICAL_HEIGHT - h) * 0.5;
    ctx.drawImage(backdropImg, ox, oy, w, h);
    ctx.imageSmoothingEnabled = prevSmooth;

    // Dramatic color pulse veil so fighters still pop crisply over the domain world
    ctx.fillStyle = d.skyTop;
    ctx.globalAlpha = 0.24 + Math.sin(frame * 0.06) * 0.05;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.globalAlpha = 1;

    // Subtle speed streaks for Infinite Void / energy embers for Shrine
    if (d.kind === 'void') {
      ctx.strokeStyle = '#e0f2fe';
      ctx.globalAlpha = 0.16;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + frame * 0.016;
        ctx.lineWidth = i % 3 === 0 ? 1.8 : 0.9;
        ctx.beginPath();
        ctx.moveTo(240 + Math.cos(ang) * 56, 114 + Math.sin(ang) * 56);
        ctx.lineTo(240 + Math.cos(ang) * 320, 114 + Math.sin(ang) * 320);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (d.kind === 'shrine') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      for (let i = 0; i < 14; i++) {
        const ex = (i * 47 + frame * 0.8) % LOGICAL_WIDTH;
        const ey = (GROUND_Y - ((frame * 1.4 + i * 29) % GROUND_Y));
        ctx.fillRect(ex, ey, 2, 2);
      }
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    grad.addColorStop(0, d.skyTop);
    grad.addColorStop(1, d.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  if (!hasBackdrop && d.kind === 'void') {
    // Gojo's UNLIMITED VOID: Deep starfield + swirling galaxy arms + colossal black hole singularity!
    // Twinkling star field
    for (let i = 0; i < 42; i++) {
      const sx = (i * 73 + Math.floor(frame * 0.25)) % LOGICAL_WIDTH;
      const sy = (i * 41) % (GROUND_Y - 12);
      const twinkle = (i + Math.floor(frame * 0.15)) % 5 === 0 ? 2 : 1;
      px(ctx, sx, sy, twinkle, twinkle, i % 3 === 0 ? '#bae6fd' : '#ffffff');
    }

    // Swirling cosmic galaxy spirals
    ctx.save();
    ctx.translate(240, 114);
    ctx.rotate(frame * 0.012);
    for (let arm = 0; arm < 4; arm++) {
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(56,189,248,0.28)' : 'rgba(192,132,252,0.28)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 92 + arm * 16, arm * 1.5, arm * 1.5 + 1.9);
      ctx.stroke();
    }
    ctx.restore();

    // Radial information-overload speed streaks
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = 0.22;
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + frame * 0.02;
      ctx.lineWidth = i % 3 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(240 + Math.cos(ang) * 48, 114 + Math.sin(ang) * 48);
      ctx.lineTo(240 + Math.cos(ang) * 330, 114 + Math.sin(ang) * 330);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Tilted white-cyan gravitational lensing ring
    ctx.save();
    ctx.translate(240, 114);
    ctx.rotate(-0.18 + Math.sin(frame * 0.02) * 0.04);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 96, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 96, 22, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Event horizon black hole core
    drawFilledCirclePx(ctx, 240, 114, 48, '#020617');
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(240, 114, 49 + Math.sin(frame * 0.14) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#e9d5ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(240, 114, 57, 0, Math.PI * 2);
    ctx.stroke();

    // Luminous cosmic water-mirror floor
    ctx.fillStyle = '#090b1d';
    ctx.fillRect(0, GROUND_Y - 12, LOGICAL_WIDTH, 42);
    ctx.fillStyle = 'rgba(56,189,248,0.22)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(0, GROUND_Y - 8 + i * 5, LOGICAL_WIDTH, 1);
    }
  } else if (d.kind === 'shrine') {
    // Sukuna's MALEVOLENT SHRINE: Colossal blood-moon + detailed multi-tiered cursed temple + skull maw + blood water!
    // Massive glowing blood moon backdrop
    drawFilledCirclePx(ctx, 240, 88, 72, '#7f1d1d');
    drawFilledCirclePx(ctx, 240, 88, 58, '#b91c1c');
    drawFilledCirclePx(ctx, 240, 88, 46, '#dc2626');

    // Swirling dark crimson mist clouds
    ctx.fillStyle = 'rgba(9,9,11,0.48)';
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 98 + frame * 0.35) % (LOGICAL_WIDTH + 120)) - 60;
      ctx.fillRect(cx, 54 + (i % 3) * 22, 86, 14);
    }

    // Distant horned shrine pillars left & right
    for (const pxPos of [72, 408]) {
      px(ctx, pxPos - 10, 134, 20, 108, '#140608');
      px(ctx, pxPos - 18, 126, 36, 10, '#2b090e');
      px(ctx, pxPos - 4, 152, 8, 8, '#ef4444');
    }

    // Colossal main multi-tiered Buddhist temple body
    px(ctx, 166, 126, 148, 118, '#090608');
    px(ctx, 174, 132, 132, 110, '#1f080d');
    // Curved upper pagoda roof tiers with horned upturned eaves!
    px(ctx, 142, 112, 196, 18, '#090608');
    px(ctx, 128, 104, 224, 12, '#090608');
    px(ctx, 132, 106, 216, 4, '#7f1d1d');
    // Upturned roof horns
    drawLinePixels(ctx, 130, 106, 112, 92, 6, '#090608');
    drawLinePixels(ctx, 350, 106, 368, 92, 6, '#090608');
    // Second upper roof crown
    px(ctx, 166, 78, 148, 22, '#090608');
    px(ctx, 152, 72, 176, 12, '#090608');
    px(ctx, 156, 74, 168, 4, '#991b1b');
    drawLinePixels(ctx, 154, 74, 138, 60, 5, '#090608');
    drawLinePixels(ctx, 326, 74, 342, 60, 5, '#090608');
    // Spire peak
    px(ctx, 232, 42, 16, 32, '#090608');
    px(ctx, 237, 28, 6, 18, '#090608');

    // Giant carved bull-skull demon mouth archway!
    drawFilledCirclePx(ctx, 240, 184, 38, '#090608');
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(206, 180, 68, 64);
    // Glowing demonic eyes above maw
    px(ctx, 214, 144, 16, 6, '#090608');
    px(ctx, 216, 145, 12, 4, '#ef4444');
    px(ctx, 220, 146, 5, 2, '#fef08a');
    px(ctx, 250, 144, 16, 6, '#090608');
    px(ctx, 252, 145, 12, 4, '#ef4444');
    px(ctx, 255, 146, 5, 2, '#fef08a');
    // Sharp white bone fangs framing entrance!
    for (let tx = 208; tx <= 264; tx += 12) {
      px(ctx, tx, 178, 6, 14, '#e5e7eb');
      px(ctx, tx + 1, 192, 4, 5, '#9ca3af');
    }

    // Hanging flickering shrine lanterns
    for (const lx of [158, 322]) {
      const sway = Math.sin(frame * 0.08 + lx) * 2;
      drawLinePixels(ctx, lx, 120, lx + sway, 146, 2, '#090608');
      px(ctx, lx + sway - 5, 146, 10, 12, '#ef4444');
      px(ctx, lx + sway - 3, 148, 6, 8, '#fef08a');
    }

    // Piled ivory skulls flanking base
    for (const skx of [118, 134, 148, 328, 344, 360]) {
      px(ctx, skx, GROUND_Y - 12, 12, 10, '#d6d3d1');
      px(ctx, skx + 2, GROUND_Y - 9, 3, 3, '#090608');
      px(ctx, skx + 7, GROUND_Y - 9, 3, 3, '#090608');
    }

    // Reflective crimson blood-water floor with animated wave highlights!
    ctx.fillStyle = '#3b070c';
    ctx.fillRect(0, GROUND_Y - 14, LOGICAL_WIDTH, 42);
    ctx.fillStyle = 'rgba(239,68,68,0.34)';
    for (let i = 0; i < 10; i++) {
      const wx = ((i * 58 + frame * 0.9) % (LOGICAL_WIDTH + 60)) - 30;
      ctx.fillRect(wx, GROUND_Y - 10 + (i % 3) * 6, 38, 2);
    }
  } else if (d.kind === 'tsukuyomi') {
    // Giant crimson Mangekyo Sharingan moon!
    drawFilledCirclePx(ctx, 240, 104, 66, '#991b1b');
    drawFilledCirclePx(ctx, 240, 104, 54, '#dc2626');
    drawFilledCirclePx(ctx, 240, 104, 16, '#09090b');
    // Rotating tomoe blades
    ctx.save();
    ctx.translate(240, 104);
    ctx.rotate(frame * 0.025);
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 28, Math.sin(a) * 28, 12, 0, Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.restore();
    // Perspective grid floor
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= LOGICAL_WIDTH; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y - 16);
      ctx.lineTo(x + (x - 240) * 0.55, LOGICAL_HEIGHT);
      ctx.stroke();
    }
  } else if (d.kind === 'shadow_garden') {
    // Chimera Shadow Garden swirling ink sea + towering curving bone arches!
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, GROUND_Y - 16, LOGICAL_WIDTH, 44);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(240, GROUND_Y + 42, 84 + i * 34, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Rising shadow hands / spikes in background
    for (let i = 0; i < 7; i++) {
      const hx = 40 + i * 68;
      const hh = 26 + Math.abs(Math.sin(frame * 0.06 + i)) * 22;
      px(ctx, hx - 4, GROUND_Y - hh, 8, hh, '#0f172a');
      px(ctx, hx - 2, GROUND_Y - hh, 4, 4, d.accent);
    }
  } else if (d.kind === 'monarch_domain') {
    // Monarch's Domain: obsidian violet mist sea + army of glowing shadow soldier eyes!
    ctx.fillStyle = '#090318';
    ctx.fillRect(0, GROUND_Y - 18, LOGICAL_WIDTH, 46);
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.4;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(240, GROUND_Y + 46, 96 + i * 36, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Standing shadow knight silhouettes with glowing violet/cyan eyes!
    for (let i = 0; i < 9; i++) {
      const kx = 26 + i * 54;
      const bob = Math.sin(frame * 0.08 + i) * 3;
      const kh = 34 + (i % 3) * 10;
      px(ctx, kx - 6, GROUND_Y - kh + bob, 12, kh, '#020617');
      px(ctx, kx - 4, GROUND_Y - kh - 8 + bob, 8, 9, '#020617');
      px(ctx, kx - 2, GROUND_Y - kh - 5 + bob, 2, 2, i % 2 === 0 ? '#c084fc' : '#38bdf8');
      px(ctx, kx + 2, GROUND_Y - kh - 5 + bob, 2, 2, i % 2 === 0 ? '#c084fc' : '#38bdf8');
      drawLinePixels(ctx, kx + 6, GROUND_Y - kh + 6 + bob, kx + 12, GROUND_Y - kh - 14 + bob, 2, '#6d28d9');
    }
  } else if (d.kind === 'mutual_love') {
    // Authentic Mutual Love glowing sword graveyard!
    ctx.fillStyle = '#3b0764';
    ctx.fillRect(0, GROUND_Y - 12, LOGICAL_WIDTH, 40);
    for (let i = 0; i < 14; i++) {
      const sx = 18 + i * 34;
      const sh = 28 + ((i * 19) % 34);
      drawLinePixels(ctx, sx, GROUND_Y - 4, sx + (i % 2 === 0 ? 6 : -6), GROUND_Y - sh, 4, '#09090b');
      drawLinePixels(ctx, sx, GROUND_Y - 4, sx + (i % 2 === 0 ? 6 : -6), GROUND_Y - sh, 2, '#f9a8d4');
    }
  } else if (d.kind === 'womb_profusion') {
    // Kenjaku's Domain Expansion: Womb Profusion — giant towering pillar of cursed faces!
    const pulse = 0.5 + 0.5 * Math.sin(frame * 0.08);
    // Deep crimson-black swirling horizon
    ctx.fillStyle = `rgba(127, 29, 29, ${0.22 + pulse * 0.14})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, GROUND_Y);
    // Colossal central pillar of writhing cursed spirits & faces
    const pxCenter = 240;
    drawQuadPx(ctx, pxCenter - 58, GROUND_Y, pxCenter + 58, GROUND_Y, pxCenter + 38, 12, pxCenter - 38, 12, '#09090b');
    drawQuadPx(ctx, pxCenter - 50, GROUND_Y, pxCenter + 50, GROUND_Y, pxCenter + 31, 18, pxCenter - 31, 18, '#1f1024');
    drawQuadPx(ctx, pxCenter - 36, GROUND_Y, pxCenter + 36, GROUND_Y, pxCenter + 22, 22, pxCenter - 22, 22, '#3b0764');
    // Sculpted cursed spirit faces emerging along the pillar
    for (let i = 0; i < 12; i++) {
      const fy = 36 + i * 16 + Math.sin(frame * 0.05 + i) * 2;
      const fx = pxCenter + Math.sin(i * 2.1 + frame * 0.02) * 26;
      const faceW = 10 + (i % 3) * 3;
      drawFilledCirclePx(ctx, fx, fy, faceW * 0.65, '#4c1d95');
      drawFilledCirclePx(ctx, fx, fy, faceW * 0.48, '#d8b4fe');
      px(ctx, fx - 3.5, fy - 2, 2.5, 2.2, '#09090b');
      px(ctx, fx + 1.5, fy - 2, 2.5, 2.2, '#09090b');
      px(ctx, fx - 2.5, fy + 2.5, 5, 2.8, '#09090b');
    }
    // Gravity pressure rings radiating outward
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.42)';
    ctx.lineWidth = 2.5;
    const ringR = 55 + ((frame * 2.2) % 190);
    ctx.beginPath();
    ctx.ellipse(pxCenter, GROUND_Y - 6, ringR, ringR * 0.14, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Side cursed spirit pillars
    for (const sx of [66, 414]) {
      drawQuadPx(ctx, sx - 18, GROUND_Y, sx + 18, GROUND_Y, sx + 11, 58, sx - 11, 58, '#09090b');
      drawQuadPx(ctx, sx - 12, GROUND_Y, sx + 12, GROUND_Y, sx + 7, 64, sx - 7, 64, '#2e1065');
    }
  } else if (d.kind === 'self_embodiment') {
    // Mahito's Domain Expansion: Self-Embodiment of Perfection — colossal intertwined praying hands & souls!
    const pulse = 0.5 + 0.5 * Math.sin(frame * 0.09);
    // Deep indigo-violet atmospheric veil
    ctx.fillStyle = `rgba(59, 7, 100, ${0.26 + pulse * 0.14})`;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, GROUND_Y);

    // Central soul transfiguration seal pulsing on the floor
    ctx.strokeStyle = `rgba(216, 180, 254, ${0.45 + pulse * 0.35})`;
    ctx.lineWidth = 2.5;
    const sealR = 54 + ((frame * 1.4) % 130);
    ctx.beginPath();
    ctx.ellipse(240, GROUND_Y - 6, sealR, sealR * 0.15, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Giant glowing aura core behind the clasped hands
    ctx.globalAlpha = 0.38;
    drawFilledCirclePx(ctx, 240, 128, 72 + pulse * 8, '#a855f7');
    drawFilledCirclePx(ctx, 240, 128, 48 + pulse * 4, '#f5d0fe');
    ctx.globalAlpha = 1;

    // Colossal symmetrical arches of intertwined hands framing the arena
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(240, 0);
      ctx.scale(side, 1);

      // Massive forearm rising from floor corner and curving inward overhead
      drawQuadPx(ctx, 180, GROUND_Y, 224, GROUND_Y, 178, 96, 128, 112, '#0b0618');
      drawQuadPx(ctx, 172, GROUND_Y, 212, GROUND_Y, 168, 100, 134, 112, '#1e1036');

      // Upper palm silhouette
      drawQuadPx(ctx, 128, 112, 178, 96, 114, 42, 66, 68, '#1e1b2e');
      drawQuadPx(ctx, 122, 106, 166, 94, 108, 48, 72, 70, '#4c1d95');

      // Fan of long pale-lavender intertwined fingers interlocking at the apex
      for (let f = 0; f < 5; f++) {
        const yOff = f * 15;
        const sway = Math.sin(frame * 0.06 + f * 0.9) * 3;
        drawQuadPx(
          ctx,
          76 + f * 5,
          64 + yOff,
          64 + f * 5,
          76 + yOff,
          8 + (f % 2) * 14,
          40 + yOff + sway,
          18 + (f % 2) * 14,
          30 + yOff + sway,
          f % 2 === 0 ? '#e9d5ff' : '#c084fc'
        );
        // Knuckle stitch marks
        px(ctx, 44 + f * 3, 49 + yOff + sway * 0.5, 4, 2, '#2e1065');
      }

      // Secondary lower hands clasping from the sides
      drawQuadPx(ctx, 188, GROUND_Y - 12, 228, GROUND_Y - 12, 198, GROUND_Y - 76, 162, GROUND_Y - 70, '#2e1065');
      for (let kf = 0; kf < 4; kf++) {
        const kx = 160 - kf * 10;
        const ky = GROUND_Y - 74 - kf * 6 + Math.sin(frame * 0.07 + kf) * 2.5;
        drawQuadPx(ctx, 174, GROUND_Y - 62, 164, GROUND_Y - 54, kx, ky, kx + 10, ky - 5, '#d8b4fe');
      }
      ctx.restore();
    }

    // Floating luminescent transfigured soul orbs drifting upward
    for (let i = 0; i < 12; i++) {
      const sx = 34 + ((i * 73 + frame * 0.35) % (LOGICAL_WIDTH - 68));
      const sy = GROUND_Y - ((i * 37 + frame * (0.65 + (i % 3) * 0.2)) % (GROUND_Y - 22));
      const sr = 2.5 + (i % 3) * 1.3 + Math.sin(frame * 0.1 + i) * 0.6;
      ctx.globalAlpha = 0.55;
      drawFilledCirclePx(ctx, sx, sy, sr * 2.1, '#a855f7');
      ctx.globalAlpha = 0.92;
      drawFilledCirclePx(ctx, sx, sy, sr, '#fdf4ff');
    }
    ctx.globalAlpha = 1;
  } else {
    // Rich radiant sky arena for UI / Gear 5 / Baryon / Soul Storm / Amaterasu
    drawFilledCirclePx(ctx, 240, 108, 60, d.accent);
    drawFilledCirclePx(ctx, 240, 108, 48, d.bright);
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = d.bright;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(240, 108, 76 + Math.sin(frame * 0.08) * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    for (let i = 0; i < 6; i++) {
      const bx = 40 + i * 80;
      ctx.fillStyle = d.accent;
      ctx.fillRect(bx, GROUND_Y - 65 - (i % 2) * 35, 6, 65 + (i % 2) * 35);
    }
  }

  // Flat readable fighting floor line so fighters always pop clearly!
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.fillRect(0, GROUND_Y - 2, LOGICAL_WIDTH, LOGICAL_HEIGHT - GROUND_Y + 2);
  ctx.fillStyle = d.accent;
  ctx.fillRect(0, GROUND_Y - 2, LOGICAL_WIDTH, 2);

  // Render active Domain Slashes (Malevolent Shrine Cleave & Dismantle crisscrossing the screen!)
  for (const sl of d.slashes) {
    const a = Math.max(0, sl.life / sl.maxLife);
    const dx = Math.cos(sl.angle) * sl.len * 0.5;
    const dy = Math.sin(sl.angle) * sl.len * 0.5;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = sl.color;
    ctx.lineWidth = sl.width + 3;
    ctx.beginPath();
    ctx.moveTo(sl.x - dx, sl.y - dy);
    ctx.lineTo(sl.x + dx, sl.y + dy);
    ctx.stroke();
    ctx.strokeStyle = sl.bright;
    ctx.lineWidth = Math.max(1, sl.width * 0.7);
    ctx.beginPath();
    ctx.moveTo(sl.x - dx, sl.y - dy);
    ctx.lineTo(sl.x + dx, sl.y + dy);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export function drawPixelPortrait(
  ctx: CanvasRenderingContext2D,
  fighterId: FighterId,
  width: number,
  height: number,
  facing: 1 | -1 = 1
) {
  const config = getFighterConfig(fighterId);
  const p = config.palette;
  const hairDark = shadeHex(p.hair, 0.62);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);

  const sx = width / 64;
  const sy = height / 64;
  ctx.save();
  ctx.scale(sx, sy);

  // Rich diagonal manga speed-line backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  if (fighterId === 'mahoraga') {
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(1, '#713f12');
  } else {
    grad.addColorStop(0, '#110d1b');
    grad.addColorStop(1, p.primaryShadow);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  ctx.globalAlpha = 0.28;
  drawQuadPx(ctx, 0, 50, 64, 16, 64, 34, 0, 64, fighterId === 'mahoraga' ? '#fde047' : p.accent);
  ctx.globalAlpha = 0.16;
  drawQuadPx(ctx, 0, 30, 64, 2, 64, 9, 0, 38, '#ffffff');
  ctx.globalAlpha = 1;

  if (fighterId === 'mahoraga') {
    drawMahoragaWheel(ctx, 32, 22, 20, 0.2, '#fde047', '#ca8a04');
    if (facing === -1) {
      ctx.translate(64, 0);
      ctx.scale(-1, 1);
    }
    // Broad sculpted ivory shoulders
    drawQuadPx(ctx, 0, 64, 10, 44, 54, 44, 64, 64, '#09090b');
    drawQuadPx(ctx, 3, 64, 12, 46, 52, 46, 61, 64, '#e2e8f0');
    drawQuadPx(ctx, 3, 64, 12, 46, 24, 46, 20, 64, '#94a3b8');
    // Winged cheek guards
    drawSpikeLock(ctx, 20, 30, 2, 22, 6, '#e2e8f0', '#ffffff', '#64748b');
    drawSpikeLock(ctx, 44, 30, 62, 22, 6, '#f8fafc', '#ffffff', '#94a3b8');
    // Chiseled ivory skull & glowing golden visor eyes
    drawQuadPx(ctx, 16, 15, 48, 15, 46, 36, 18, 36, '#09090b');
    drawTriPx(ctx, 18, 36, 46, 36, 32, 47, '#09090b');
    drawQuadPx(ctx, 19, 17, 45, 17, 44, 35, 20, 35, '#f8fafc');
    drawTriPx(ctx, 20, 35, 44, 35, 32, 44, '#e2e8f0');
    drawQuadPx(ctx, 19, 17, 29, 17, 27, 40, 20, 35, '#cbd5e1');
    drawQuadPx(ctx, 23, 27, 43, 27, 41, 31, 25, 31, '#09090b');
    px(ctx, 26, 28, 14, 2, '#fde047');
    px(ctx, 33, 28, 4, 2, '#ffffff');
    drawQuadPx(ctx, 26, 36, 40, 36, 39, 40, 27, 40, '#09090b');
    px(ctx, 28, 37, 10, 2, '#e2e8f0');
    ctx.restore();
    return;
  }

  if (facing === -1) {
    ctx.translate(64, 0);
    ctx.scale(-1, 1);
  }

  const bp = getBodyProfile(fighterId);
  const isHeavy = bp.stance === 'heavy';
  const jawExpand = isHeavy ? 2.5 : bp.shoulderW < 8.3 ? -1.5 : 0;
  const neckPad = isHeavy ? 2 : bp.shoulderW < 8.3 ? -1 : 0;

  // Flowing back hair behind shoulders
  if (fighterId === 'madara') {
    drawSpikeLock(ctx, 18, 18, 1, 63, 11, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 46, 18, 63, 58, 10, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 26, 22, 10, 64, 7, hairDark, p.hair);
  } else if (fighterId === 'itachi') {
    drawSpikeLock(ctx, 20, 24, 10, 56, 6, hairDark, p.hair);
  } else if (fighterId === 'rengoku') {
    drawSpikeLock(ctx, 16, 20, 2, 58, 9, '#b45309', '#ef4444', '#7f1d1d');
    drawSpikeLock(ctx, 48, 20, 62, 58, 9, '#ea580c', '#facc15', '#991b1b');
  } else if (fighterId === 'broly') {
    drawSpikeLock(ctx, 14, 18, 0, 50, 9, hairDark, p.hair);
    drawSpikeLock(ctx, 50, 18, 64, 48, 9, hairDark, p.hairHighlight);
  } else if (fighterId === 'aizen') {
    drawSpikeLock(ctx, 19, 20, 10, 44, 6, hairDark, p.hair);
  }

  // Sloped athletic shoulders & torso silhouette scaled to body profile
  const shL = Math.max(2, Math.round(12 - jawExpand * 1.4));
  const shR = Math.min(62, Math.round(52 + jawExpand * 1.4));
  drawQuadPx(ctx, Math.max(0, shL - 11), 64, shL, 44, shR, 44, Math.min(64, shR + 11), 64, p.outline);
  drawQuadPx(ctx, Math.max(0, shL - 8), 64, shL + 2, 46, shR - 2, 46, Math.min(64, shR + 8), 64, p.primary);
  drawQuadPx(ctx, Math.max(0, shL - 8), 64, shL + 2, 46, 26, 46, 22, 64, p.primaryShadow);
  drawLinePixels(ctx, shR - 2, 47, Math.min(62, shR + 6), 63, 2, p.accentBright);

  // Iconic outfits on bust
  if (fighterId === 'goku') {
    drawTriPx(ctx, 20, 46, 44, 46, 32, 64, p.secondary);
    drawTriPx(ctx, 25, 46, 39, 46, 32, 56, p.skin);
  } else if (fighterId === 'gojo' || fighterId === 'megumi') {
    drawQuadPx(ctx, 15, 42, 49, 42, 51, 56, 13, 56, p.primary);
    px(ctx, 17, 43, 30, 2, '#475569');
    drawFilledCirclePx(ctx, 36, 52, 2.2, '#facc15');
  } else if (fighterId === 'luffy') {
    drawTriPx(ctx, 21, 46, 43, 46, 32, 64, p.skin);
    drawLinePixels(ctx, 28, 51, 36, 60, 2, '#9a3412');
    drawLinePixels(ctx, 36, 51, 28, 60, 2, '#9a3412');
  } else if (fighterId === 'itachi') {
    drawQuadPx(ctx, 10, 40, 54, 40, 58, 64, 6, 64, '#09090b');
    drawLinePixels(ctx, 12, 44, 52, 44, 4, '#dc2626');
    drawFilledCirclePx(ctx, 43, 56, 4, '#dc2626');
    drawFilledCirclePx(ctx, 43, 56, 1.5, '#09090b');
  } else if (fighterId === 'yuta') {
    drawQuadPx(ctx, 14, 42, 50, 42, 54, 64, 10, 64, '#f8fafc');
    drawLinePixels(ctx, 24, 45, 40, 45, 5, '#0f172a');
    drawLinePixels(ctx, 15, 46, 50, 63, 2.2, '#1e293b');
  } else if (fighterId === 'naruto') {
    drawQuadPx(ctx, 14, 46, 50, 46, 54, 54, 10, 54, p.secondary);
    px(ctx, 31, 47, 2, 17, '#e2e8f0');
    drawFilledCirclePx(ctx, 18, 55, 3, '#dc2626');
    drawFilledCirclePx(ctx, 18, 55, 1.2, '#fef08a');
  } else if (fighterId === 'yuji') {
    drawQuadPx(ctx, 12, 42, 52, 42, 56, 64, 8, 64, '#1e293b');
    drawQuadPx(ctx, 13, 42, 51, 42, 52, 52, 12, 52, '#dc2626');
    px(ctx, 16, 43, 32, 3, '#ef4444');
  } else if (fighterId === 'zoro') {
    drawQuadPx(ctx, 20, 46, 44, 46, 42, 64, 22, 64, p.skin);
    drawLinePixels(ctx, 20, 48, 41, 63, 2.5, '#9a3412');
    drawQuadPx(ctx, 6, 46, 20, 46, 22, 64, 4, 64, '#14532d');
    drawQuadPx(ctx, 44, 46, 58, 46, 60, 64, 42, 64, '#166534');
    drawLinePixels(ctx, 20, 46, 22, 64, 2, '#15803d');
    drawLinePixels(ctx, 44, 46, 42, 64, 2, '#15803d');
  } else if (fighterId === 'vegeta') {
    drawQuadPx(ctx, 12, 44, 52, 44, 54, 64, 10, 64, '#f8fafc');
    drawQuadPx(ctx, 10, 43, 54, 43, 52, 51, 12, 51, '#eab308');
    px(ctx, 24, 51, 16, 13, '#1d4ed8');
  } else if (fighterId === 'madara') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#b91c1c');
    drawLinePixels(ctx, 10, 50, 54, 50, 2.5, '#09090b');
    drawLinePixels(ctx, 10, 58, 54, 58, 2.5, '#09090b');
    px(ctx, 20, 44, 24, 3, '#18181b');
  } else if (fighterId === 'toji') {
    drawQuadPx(ctx, 12, 46, 52, 46, 54, 64, 10, 64, '#18181b');
    drawTaperedLimbPx(ctx, 11, 44, 53, 45, 5.5, 5, '#e2e8f0', '#94a3b8', '#f8fafc');
    px(ctx, 44, 43, 3, 2, '#09090b');
  } else if (fighterId === 'tanjiro') {
    drawQuadPx(ctx, 16, 44, 48, 44, 50, 64, 14, 64, '#18181b');
    drawQuadPx(ctx, 6, 44, 22, 44, 22, 64, 4, 64, '#10b981');
    drawQuadPx(ctx, 42, 44, 58, 44, 60, 64, 42, 64, '#10b981');
    px(ctx, 10, 48, 6, 6, '#09090b');
    px(ctx, 16, 54, 6, 6, '#09090b');
    px(ctx, 46, 48, 6, 6, '#09090b');
    px(ctx, 42, 56, 6, 6, '#09090b');
  } else if (fighterId === 'levi') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#166534');
    drawTriPx(ctx, 25, 44, 39, 44, 32, 62, '#f8fafc');
    drawLinePixels(ctx, 14, 48, 28, 64, 2.5, '#18181b');
    drawLinePixels(ctx, 50, 48, 36, 64, 2.5, '#18181b');
    drawFilledCirclePx(ctx, 32, 48, 1.5, '#eab308');
  } else if (fighterId === 'saitama') {
    drawQuadPx(ctx, 10, 44, 54, 44, 56, 64, 8, 64, '#facc15');
    drawFilledCirclePx(ctx, 18, 49, 4, '#18181b');
    drawFilledCirclePx(ctx, 46, 49, 4, '#18181b');
    drawLinePixels(ctx, 32, 45, 32, 64, 2.5, '#ca8a04');
    drawLinePixels(ctx, 18, 49, 46, 49, 2, '#f8fafc');
  } else if (fighterId === 'broly') {
    drawQuadPx(ctx, 6, 44, 58, 44, 60, 64, 4, 64, p.skin);
    drawQuadPx(ctx, 6, 44, 20, 44, 18, 64, 4, 64, p.skinShadow);
    // Pectoral & chest scar
    drawLinePixels(ctx, 19, 55, 45, 55, 1.5, p.skinShadow);
    drawLinePixels(ctx, 18, 47, 45, 62, 3, '#9a3412');
    // Restraint collar + green pelt accent
    drawQuadPx(ctx, 16, 42, 48, 42, 46, 47, 18, 47, '#18181b');
    drawFilledCirclePx(ctx, 32, 44.5, 2, '#facc15');
    drawQuadPx(ctx, 6, 58, 58, 58, 60, 64, 4, 64, '#15803d');
  } else if (fighterId === 'aizen') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#f8fafc');
    drawLinePixels(ctx, 22, 43, 42, 63, 4.5, '#1e1b4b');
    drawLinePixels(ctx, 42, 43, 28, 58, 2.5, '#c084fc');
    drawFilledCirclePx(ctx, 32, 52, 2.2, '#e879f9');
  } else if (fighterId === 'killua') {
    drawQuadPx(ctx, 10, 44, 54, 44, 56, 64, 8, 64, '#1e3a8a');
    drawTriPx(ctx, 24, 44, 40, 44, 32, 60, '#f8fafc');
    drawLinePixels(ctx, 24, 44, 32, 59, 1.5, '#38bdf8');
  } else if (fighterId === 'jinwoo') {
    drawQuadPx(ctx, 8, 40, 56, 40, 58, 64, 6, 64, '#09090b');
    drawLinePixels(ctx, 20, 42, 32, 64, 4, '#6d28d9');
    drawLinePixels(ctx, 44, 42, 32, 64, 4, '#6d28d9');
    drawLinePixels(ctx, 21, 42, 32, 62, 1.6, '#c084fc');
    drawLinePixels(ctx, 43, 42, 32, 62, 1.6, '#c084fc');
  } else if (fighterId === 'rengoku') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#f8fafc');
    drawTriPx(ctx, 26, 44, 38, 44, 32, 64, '#18181b');
    drawQuadPx(ctx, 8, 55, 56, 55, 58, 64, 6, 64, '#ea580c');
    drawTriPx(ctx, 12, 55, 18, 48, 24, 55, '#dc2626');
    drawTriPx(ctx, 40, 55, 46, 48, 52, 55, '#facc15');
  } else if (fighterId === 'escanor') {
    drawQuadPx(ctx, 4, 42, 60, 42, 60, 64, 4, 64, '#eab308');
    drawQuadPx(ctx, 4, 42, 20, 42, 18, 64, 4, 64, '#a16207');
    drawQuadPx(ctx, 18, 46, 46, 46, 44, 64, 20, 64, '#78350f');
    drawLinePixels(ctx, 12, 56, 52, 56, 4, '#dc2626');
    drawFilledCirclePx(ctx, 32, 56, 3.5, '#fef08a');
  } else if (fighterId === 'kenjaku') {
    // Black monk robes + gold stole
    drawQuadPx(ctx, 6, 42, 58, 42, 60, 64, 4, 64, '#09090b');
    drawQuadPx(ctx, 12, 44, 52, 44, 54, 64, 10, 64, '#18181b');
    drawQuadPx(ctx, 8, 42, 26, 42, 52, 64, 34, 64, '#d97706');
    drawLinePixels(ctx, 14, 43, 46, 64, 3, '#facc15');
  } else if (fighterId === 'kaguya') {
    // White Otsutsuki kimono + black collar & tomoe markings
    drawQuadPx(ctx, 6, 42, 58, 42, 60, 64, 4, 64, '#cbd5e1');
    drawQuadPx(ctx, 12, 44, 52, 44, 54, 64, 10, 64, '#f8fafc');
    drawLinePixels(ctx, 20, 44, 44, 44, 4, '#09090b');
    drawFilledCirclePx(ctx, 22, 54, 3.2, '#09090b');
    drawFilledCirclePx(ctx, 32, 57, 3.2, '#09090b');
    drawFilledCirclePx(ctx, 42, 54, 3.2, '#09090b');
  } else if (fighterId === 'pain') {
    // Akatsuki high red-lined cloak with red clouds
    drawQuadPx(ctx, 4, 42, 60, 42, 62, 64, 2, 64, '#030712');
    drawQuadPx(ctx, 10, 44, 54, 44, 56, 64, 8, 64, '#111827');
    drawLinePixels(ctx, 10, 43, 54, 43, 4.5, '#dc2626');
    drawFilledCirclePx(ctx, 20, 56, 4.2, '#ef4444');
    drawFilledCirclePx(ctx, 44, 58, 3.8, '#ef4444');
  } else {
    drawTriPx(ctx, 23, 46, 41, 46, 32, 60, p.skin);
  }

  // Sculpted neck with shadow scaled to body profile
  drawQuadPx(ctx, 25 - neckPad, 39, 39 + neckPad, 39, 41 + neckPad, 48, 23 - neckPad, 48, p.skinShadow);
  drawTriPx(ctx, 32, 40, 39 + neckPad, 40, 39 + neckPad, 47, p.skin);

  // Chiseled anime jawline & cel-shaded face
  const fL = 17 - jawExpand;
  const fR = 47 + jawExpand;
  const chinY = isHeavy ? 44 : 46;
  drawQuadPx(ctx, fL, 17, fR, 17, fR, 34, fL, 34, p.outline);
  drawTriPx(ctx, fL, 34, fR, 34, 34, chinY, p.outline);
  drawQuadPx(ctx, fL + 2, 19, fR - 2, 19, fR - 2, 33, fL + 2, 33, p.skin);
  drawTriPx(ctx, fL + 2, 33, fR - 2, 33, 34, chinY - 2, p.skin);
  // Left cheek shadow & brow cast shadow
  drawQuadPx(ctx, fL + 2, 19, 27, 19, 25, 37, fL + 2, 33, p.skinShadow);
  px(ctx, fL + 2, 19, (fR - 2) - (fL + 2), 4, p.skinShadow);

  // Ear + iconic character earrings (Zoro's 3 golden drop earrings, Tanjiro's hanafuda earring)
  drawFilledCirclePx(ctx, fL + 1, 30, 3, p.skinShadow);
  if (fighterId === 'zoro') {
    for (let ei = 0; ei < 3; ei++) {
      px(ctx, fL - 1, 32 + ei * 2.6, 2, 2.2, '#facc15');
    }
  } else if (fighterId === 'tanjiro') {
    px(ctx, fL - 2, 33, 4.5, 9, '#f8fafc');
    px(ctx, fL - 2, 33, 4.5, 1, '#09090b');
    px(ctx, fL - 2, 36, 4.5, 2.5, '#dc2626');
    px(ctx, fL - 1, 39, 2.5, 1.5, '#991b1b');
  }

  // Nose ridge & distinct expressions / mouths
  drawTriPx(ctx, 36, 30, 39, 34, 35, 34, p.skinShadow);
  if (fighterId === 'luffy') {
    // Wide joyful battle grin
    drawQuadPx(ctx, 27, 37, 42, 36, 40, 41, 29, 41, p.outline);
    px(ctx, 29, 37.5, 11, 2.5, '#ffffff');
    px(ctx, 30, 39, 9, 1, '#fca5a5');
  } else if (fighterId === 'broly') {
    // Furious roaring mouth with sharp teeth
    drawQuadPx(ctx, 26, 37, 43, 36, 42, 42, 27, 42, p.outline);
    px(ctx, 28, 37.5, 13, 1.8, '#ffffff');
    px(ctx, 28, 40, 13, 1.5, '#ffffff');
    px(ctx, 29, 39, 11, 1.5, '#7f1d1d');
  } else if (fighterId === 'saitama') {
    // Iconic unbothered deadpan straight mouth
    px(ctx, 32, 39, 6, 1.4, p.outline);
  } else if (fighterId === 'escanor') {
    // Mouth tucked under golden handlebar moustache (drawn below)
    px(ctx, 31, 39, 7, 1.2, '#78350f');
  } else {
    px(ctx, 31, 38, 7, 1.2, p.outline);
    if (
      fighterId === 'gojo' ||
      fighterId === 'sukuna' ||
      fighterId === 'toji' ||
      fighterId === 'vegeta' ||
      fighterId === 'aizen' ||
      fighterId === 'jinwoo' ||
      fighterId === 'itachi'
    ) {
      px(ctx, 38, 37, 2.5, 1.2, p.outline);
    }
  }

  // Face marks & Sukuna's second pair of eyes
  if (fighterId === 'sukuna') {
    px(ctx, 21, 22, 24, 2, '#09090b');
    drawTriPx(ctx, 31, 22, 35, 22, 33, 27, '#09090b');
    px(ctx, 21, 34, 8, 2, '#09090b');
    px(ctx, 38, 34, 8, 2, '#09090b');
    px(ctx, 26, 34, 4.5, 2, '#ef4444');
    px(ctx, 36.5, 34, 4.5, 2, '#ef4444');
    px(ctx, 28, 34.4, 1.5, 1, '#fef08a');
    px(ctx, 38, 34.4, 1.5, 1, '#fef08a');
    drawLinePixels(ctx, 33, 29, 33, 35, 1.5, '#09090b');
  } else if (fighterId === 'naruto') {
    px(ctx, 20, 34, 7, 1.2, '#b45309');
    px(ctx, 20, 36.2, 7, 1.2, '#b45309');
    px(ctx, 39, 34, 6, 1.2, '#b45309');
    px(ctx, 39, 36.2, 6, 1.2, '#b45309');
  } else if (fighterId === 'itachi') {
    drawLinePixels(ctx, 27, 32, 24, 38, 1.4, '#3f3f46');
    drawLinePixels(ctx, 39, 32, 42, 38, 1.4, '#3f3f46');
  } else if (fighterId === 'zoro') {
    drawLinePixels(ctx, 28, 24, 28, 37, 2.2, '#9a3412');
  } else if (fighterId === 'toji') {
    px(ctx, 39, 37, 2.2, 3.2, '#9a3412');
  } else if (fighterId === 'tanjiro') {
    px(ctx, 20, 18, 9, 5, '#dc2626');
    px(ctx, 22, 20, 5, 5, '#991b1b');
    px(ctx, 24, 19, 3, 2, '#f97316');
  }

  // Expressive anime eyes or Gojo's blindfold
  if (fighterId === 'gojo') {
    drawQuadPx(ctx, 16, 22, 48, 21, 48, 32, 16, 31, '#090d16');
    drawLinePixels(ctx, 18, 24, 46, 23, 2, '#334155');
    // Piercing Six Eyes cyan star glint through the blindfold
    px(ctx, 36, 26, 7, 2, '#38bdf8');
    px(ctx, 39, 25, 2, 4, '#e0f2fe');
  } else if (fighterId === 'saitama') {
    // Classic blank rounded oval eyes
    drawFilledCirclePx(ctx, 27, 28, 3.2, '#09090b');
    drawFilledCirclePx(ctx, 27, 28, 2.1, '#ffffff');
    drawFilledCirclePx(ctx, 27.6, 28, 1.1, '#09090b');
    drawFilledCirclePx(ctx, 40, 28, 3.2, '#09090b');
    drawFilledCirclePx(ctx, 40, 28, 2.1, '#ffffff');
    drawFilledCirclePx(ctx, 40.6, 28, 1.1, '#09090b');
    drawLinePixels(ctx, 24, 24, 30, 23.5, 1.2, '#09090b');
    drawLinePixels(ctx, 37, 23.5, 43, 24, 1.2, '#09090b');
  } else {
    const isSharingan = fighterId === 'itachi' || fighterId === 'madara' || fighterId === 'sasuke';
    const eyeCol =
      isSharingan
        ? '#ef4444'
        : fighterId === 'broly'
          ? '#a3e635'
          : fighterId === 'jinwoo'
            ? '#a855f7'
            : fighterId === 'killua'
              ? '#38bdf8'
              : fighterId === 'rengoku'
                ? '#f97316'
                : fighterId === 'escanor'
                  ? '#facc15'
                  : p.eye;
    const eyeGlint =
      isSharingan
        ? '#fca5a5'
        : fighterId === 'jinwoo'
          ? '#e9d5ff'
          : fighterId === 'killua'
            ? '#e0f2fe'
            : fighterId === 'broly'
              ? '#fef9c3'
              : undefined;
    const browCol = fighterId === 'rengoku' ? '#09090b' : hairDark;
    const slant = isHeavy || fighterId === 'broly' || fighterId === 'vegeta' ? 2.6 : 2;
    drawAnimeEyePx(ctx, 24, 28, 8, 4.2, eyeCol, p.outline, browCol, slant, true, eyeGlint);
    drawAnimeEyePx(ctx, 37, 28, 7.2, 4.2, eyeCol, p.outline, browCol, -slant, false, eyeGlint);
    if (fighterId === 'rengoku') {
      // Iconic thick forked black flame eyebrows!
      drawLinePixels(ctx, 21, 24, 31, 26, 2.8, '#09090b');
      drawLinePixels(ctx, 35, 26, 46, 24, 2.8, '#09090b');
      drawSpikeLock(ctx, 22, 24, 18, 21, 2.5, '#09090b', '#09090b');
      drawSpikeLock(ctx, 45, 24, 49, 21, 2.5, '#09090b', '#09090b');
    } else if (fighterId === 'jinwoo') {
      // Subtle violet monarch eye trail
      drawLinePixels(ctx, 22, 28, 17, 26, 1.4, '#c084fc');
      drawLinePixels(ctx, 44, 28, 49, 26, 1.4, '#c084fc');
    }
  }

  // Sculpted angular anime hair locks (with multi-tone highlights & shadows)
  if (fighterId === 'goku') {
    drawFilledCirclePx(ctx, 32, 17, 15, hairDark);
    drawSpikeLock(ctx, 20, 17, 2, 14, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 20, 22, 4, 28, 6, hairDark, p.hair);
    drawSpikeLock(ctx, 26, 13, 14, 2, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 34, 13, 30, 0, 8, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 40, 14, 52, 4, 7, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 44, 19, 60, 14, 6, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 33, 18, 35, 27, 4, p.hair, p.hairHighlight);
  } else if (fighterId === 'gojo') {
    drawFilledCirclePx(ctx, 32, 16, 15, hairDark);
    drawSpikeLock(ctx, 21, 16, 6, 6, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 28, 12, 24, 0, 8, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 36, 12, 42, 0, 8, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 44, 16, 58, 8, 7, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 36, 18, 40, 26, 4.5, p.hairHighlight, '#ffffff');
  } else if (fighterId === 'sukuna') {
    drawFilledCirclePx(ctx, 32, 16, 15, hairDark);
    drawSpikeLock(ctx, 20, 16, 5, 8, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 29, 13, 22, 1, 7.5, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 37, 13, 44, 2, 7.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 45, 17, 59, 12, 6, p.hair, '#fda4af');
  } else if (fighterId === 'naruto') {
    drawFilledCirclePx(ctx, 32, 15, 15, hairDark);
    drawSpikeLock(ctx, 22, 14, 7, 5, 6.5, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 31, 12, 29, 0, 7.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 40, 13, 52, 4, 7, p.hair, p.hairHighlight);
    drawQuadPx(ctx, 16, 17, 48, 17, 48, 24, 16, 24, '#1e293b');
    px(ctx, 25, 18, 16, 5, '#e2e8f0');
    px(ctx, 27, 20, 12, 2, '#64748b');
  } else if (fighterId === 'luffy') {
    drawSpikeLock(ctx, 21, 20, 14, 31, 5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 43, 20, 49, 29, 5, p.hair);
    drawQuadPx(ctx, 2, 17, 62, 17, 58, 22, 6, 22, '#ca8a04');
    drawLinePixels(ctx, 4, 17, 60, 17, 2, '#facc15');
    drawFilledCirclePx(ctx, 32, 15, 14, '#eab308');
    drawFilledCirclePx(ctx, 34, 12, 9, '#fef08a');
    drawQuadPx(ctx, 18, 13, 46, 13, 46, 17, 18, 17, '#dc2626');
  } else if (fighterId === 'ichigo') {
    drawFilledCirclePx(ctx, 32, 16, 15, hairDark);
    drawSpikeLock(ctx, 20, 17, 5, 11, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 29, 13, 25, 0, 7.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 38, 13, 49, 3, 7, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 45, 19, 57, 28, 5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 32, 16, 35, 25, 4, p.hair, '#fef08a');
  } else if (fighterId === 'sasuke' || fighterId === 'megumi') {
    drawFilledCirclePx(ctx, 32, 16, 15, hairDark);
    drawSpikeLock(ctx, 19, 17, 2, 10, 7.5, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 27, 13, 18, 1, 7, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 38, 13, 50, 3, 7, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 45, 19, 51, 35, 5, p.hair, p.hairHighlight);
  } else if (fighterId === 'yuta') {
    drawFilledCirclePx(ctx, 32, 16, 15, hairDark);
    drawSpikeLock(ctx, 19, 20, 12, 39, 6.5, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 45, 20, 52, 36, 5.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 32, 14, 38, 26, 5.5, hairDark, p.hair);
    px(ctx, 24, 9, 18, 3, p.hairHighlight);
  } else if (fighterId === 'itachi') {
    drawFilledCirclePx(ctx, 32, 16, 15, hairDark);
    drawSpikeLock(ctx, 19, 20, 12, 43, 6, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 45, 20, 51, 41, 5, p.hair, p.hairHighlight);
    drawQuadPx(ctx, 16, 16, 48, 16, 48, 22, 16, 22, '#18181b');
    px(ctx, 25, 17, 16, 4, '#cbd5e1');
    px(ctx, 25, 19, 16, 1.5, '#09090b');
  } else if (fighterId === 'yuji') {
    drawQuadPx(ctx, 17, 16, 47, 16, 47, 23, 17, 23, '#18181b');
    drawFilledCirclePx(ctx, 32, 14, 14, '#fb7185');
    drawSpikeLock(ctx, 21, 14, 7, 5, 6.5, '#fda4af', '#ffe4e6', '#fb7185');
    drawSpikeLock(ctx, 31, 12, 27, 0, 7.5, '#fda4af', '#ffe4e6');
    drawSpikeLock(ctx, 41, 13, 54, 5, 7, '#fda4af', '#ffe4e6');
  } else if (fighterId === 'zoro') {
    drawFilledCirclePx(ctx, 32, 16, 14, hairDark);
    drawSpikeLock(ctx, 22, 15, 11, 5, 6, '#22c55e', '#86efac', '#14532d');
    drawSpikeLock(ctx, 32, 13, 32, 1, 7, '#22c55e', '#86efac');
    drawSpikeLock(ctx, 42, 15, 52, 6, 6, '#22c55e', '#86efac');
  } else if (fighterId === 'vegeta') {
    drawFilledCirclePx(ctx, 32, 16, 14, hairDark);
    drawSpikeLock(ctx, 32, 15, 32, 0, 12, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 22, 16, 14, 4, 7, hairDark, p.hair);
    drawSpikeLock(ctx, 42, 16, 50, 4, 7, p.hair, p.hairHighlight);
    drawTriPx(ctx, 26, 17, 38, 17, 32, 26, p.hair);
  } else if (fighterId === 'madara') {
    drawFilledCirclePx(ctx, 32, 15, 15, hairDark);
    drawSpikeLock(ctx, 20, 14, 5, 5, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 31, 12, 29, 0, 8, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 42, 14, 56, 5, 7, p.hair, p.hairHighlight);
  } else if (fighterId === 'toji') {
    drawFilledCirclePx(ctx, 32, 16, 14, hairDark);
    drawSpikeLock(ctx, 20, 19, 13, 37, 6, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 44, 19, 51, 32, 5.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 30, 14, 37, 25, 5, hairDark, p.hair);
    px(ctx, 23, 9, 18, 3, p.hairHighlight);
  } else if (fighterId === 'tanjiro') {
    drawFilledCirclePx(ctx, 32, 16, 14.5, hairDark);
    drawSpikeLock(ctx, 20, 15, 5, 6, 7, p.hair, '#dc2626', hairDark);
    drawSpikeLock(ctx, 31, 13, 27, 1, 7.5, p.hair, '#dc2626');
    drawSpikeLock(ctx, 42, 15, 56, 6, 7, '#7f1d1d', '#ef4444');
    drawSpikeLock(ctx, 43, 20, 52, 32, 4.5, p.hair, '#991b1b');
  } else if (fighterId === 'levi') {
    drawFilledCirclePx(ctx, 32, 16, 14, hairDark);
    drawQuadPx(ctx, 16, 12, 48, 12, 47, 22, 17, 22, p.hair);
    drawSpikeLock(ctx, 23, 18, 14, 30, 5, hairDark, p.hair);
    drawSpikeLock(ctx, 41, 18, 50, 30, 5, p.hair, p.hairHighlight);
    px(ctx, 24, 11, 16, 3, p.hairHighlight);
  } else if (fighterId === 'saitama') {
    // Classic gleaming bald head shine!
    drawFilledCirclePx(ctx, 28, 16, 12.5, p.skin);
    drawFilledCirclePx(ctx, 36, 16, 12.5, p.skin);
    drawFilledCirclePx(ctx, 26, 12, 5, '#fef9c3');
    drawFilledCirclePx(ctx, 25, 11, 2.5, '#ffffff');
  } else if (fighterId === 'broly') {
    drawFilledCirclePx(ctx, 32, 15, 16.5, hairDark);
    drawSpikeLock(ctx, 18, 16, 1, 7, 8, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 27, 12, 13, 0, 8.5, p.hair, '#84cc16', hairDark);
    drawSpikeLock(ctx, 36, 12, 47, 0, 8.5, p.hair, '#84cc16');
    drawSpikeLock(ctx, 46, 16, 62, 8, 8, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 32, 17, 35, 25, 4, p.hair, '#a3e635');
  } else if (fighterId === 'aizen') {
    drawFilledCirclePx(ctx, 32, 15, 14.5, hairDark);
    drawSpikeLock(ctx, 22, 15, 8, 5, 7, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 32, 12, 26, 1, 7.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 42, 14, 52, 5, 6.5, p.hair, p.hairHighlight);
    drawSpikeLock(ctx, 36, 16, 40, 29, 4, p.hair, p.hairHighlight);
  } else if (fighterId === 'killua') {
    drawFilledCirclePx(ctx, 32, 15, 15, hairDark);
    drawSpikeLock(ctx, 20, 16, 4, 8, 7.5, p.hair, '#e0f2fe', hairDark);
    drawSpikeLock(ctx, 28, 12, 20, 1, 7.5, p.hair, '#ffffff');
    drawSpikeLock(ctx, 38, 12, 48, 2, 7.5, p.hair, '#38bdf8');
    drawSpikeLock(ctx, 44, 17, 60, 10, 7, p.hair, '#e0f2fe');
  } else if (fighterId === 'jinwoo') {
    drawFilledCirclePx(ctx, 32, 15, 15, '#020617');
    drawSpikeLock(ctx, 20, 16, 8, 8, 6.5, p.hair, '#8b5cf6', '#020617');
    drawSpikeLock(ctx, 32, 12, 34, 2, 6.5, p.hair, '#a855f7');
    drawSpikeLock(ctx, 42, 16, 52, 10, 6.5, p.hair, '#c084fc');
    drawSpikeLock(ctx, 28, 18, 24, 30, 4.5, '#020617', '#8b5cf6');
  } else if (fighterId === 'rengoku') {
    drawFilledCirclePx(ctx, 32, 15, 16.5, '#b45309');
    drawSpikeLock(ctx, 19, 16, 2, 6, 8, '#facc15', '#ef4444', '#7f1d1d');
    drawSpikeLock(ctx, 27, 12, 16, 0, 8.5, '#facc15', '#ef4444', '#991b1b');
    drawSpikeLock(ctx, 37, 12, 48, 0, 8.5, '#facc15', '#dc2626');
    drawSpikeLock(ctx, 45, 16, 61, 8, 8, '#facc15', '#ef4444');
  } else if (fighterId === 'escanor') {
    drawFilledCirclePx(ctx, 32, 15, 15.5, '#a16207');
    drawSpikeLock(ctx, 22, 14, 11, 2, 7.5, p.hair, '#fde047', '#78350f');
    drawSpikeLock(ctx, 40, 14, 53, 4, 7, p.hair, '#fde047');
    drawSpikeLock(ctx, 31, 13, 29, 1, 7, '#facc15', '#fef08a');
    // Sculpted curled golden handlebar moustache
    drawLinePixels(ctx, 23, 35.5, 41, 35.5, 4.2, '#92400e');
    drawSpikeLock(ctx, 24, 36, 17, 31, 3.2, '#ca8a04', '#fde047', '#78350f');
    drawSpikeLock(ctx, 40, 36, 47, 31, 3.2, '#ca8a04', '#fde047', '#78350f');
    drawLinePixels(ctx, 25, 34.5, 39, 34.5, 2, '#facc15');
    drawLinePixels(ctx, 28, 34, 36, 34, 1, '#fef08a');
  } else if (fighterId === 'kenjaku') {
    // Long black half-bun hair + iconic horizontal forehead stitches
    drawFilledCirclePx(ctx, 32, 14, 15.5, '#09090b');
    drawSpikeLock(ctx, 18, 18, 10, 52, 6, '#09090b', '#312e81');
    drawSpikeLock(ctx, 46, 18, 54, 52, 6, '#09090b', '#312e81');
    drawSpikeLock(ctx, 28, 14, 21, 27, 4, '#09090b', '#1e1b4b');
    drawFilledCirclePx(ctx, 20, 10, 6.2, '#09090b'); // side bun
    // Crisp forehead stitches across brow
    drawLinePixels(ctx, 18, 21, 46, 21, 2.0, '#09090b');
    for (let sx = 21; sx <= 43; sx += 4.5) {
      drawLinePixels(ctx, sx, 17.5, sx, 24.5, 1.4, '#09090b');
    }
  } else if (fighterId === 'kaguya') {
    // Flowing long snow-white hair, twin curved Otsutsuki horns, and red Rinne Sharingan forehead eye
    drawFilledCirclePx(ctx, 32, 13, 17, '#f8fafc');
    drawSpikeLock(ctx, 16, 18, 8, 56, 7, '#cbd5e1', '#ffffff');
    drawSpikeLock(ctx, 48, 18, 56, 56, 7, '#cbd5e1', '#ffffff');
    drawSpikeLock(ctx, 22, 12, 11, -1, 5, '#3f2720', '#78350f', '#09090b');
    drawSpikeLock(ctx, 42, 12, 53, -1, 5, '#3f2720', '#78350f', '#09090b');
    // Glowing crimson third eye on forehead
    drawFilledCirclePx(ctx, 32, 21, 4.2, '#09090b');
    drawFilledCirclePx(ctx, 32, 21, 3.1, '#ef4444');
    px(ctx, 31, 20, 2, 2, '#09090b');
  } else if (fighterId === 'pain') {
    // Orange spiky Deva Path hair, slashed Amegakure headband, Rinnegan & facial rods
    drawFilledCirclePx(ctx, 32, 14, 15.5, '#ea580c');
    drawSpikeLock(ctx, 17, 17, 8, 2, 6, '#ea580c', '#fb923c', '#09090b');
    drawSpikeLock(ctx, 30, 12, 28, -2, 6.5, '#ea580c', '#fb923c', '#09090b');
    drawSpikeLock(ctx, 42, 15, 56, 3, 6, '#ea580c', '#fb923c', '#09090b');
    // Headband plate with rain symbol slashed through
    px(ctx, 16, 16, 32, 6, '#1e293b');
    px(ctx, 23, 17, 18, 4.5, '#94a3b8');
    drawLinePixels(ctx, 24, 19.2, 40, 19.2, 1.5, '#09090b');
    // Purple Rinnegan rings
    drawFilledCirclePx(ctx, 25, 27, 3.6, '#c084fc');
    drawFilledCirclePx(ctx, 25, 27, 1.4, '#09090b');
    drawFilledCirclePx(ctx, 39, 27, 3.6, '#c084fc');
    drawFilledCirclePx(ctx, 39, 27, 1.4, '#09090b');
    // Black chakra rod piercings
    px(ctx, 28, 32, 8, 2, '#09090b');
    px(ctx, 25, 38, 2.5, 4, '#09090b');
    px(ctx, 36.5, 38, 2.5, 4, '#09090b');
  }

  ctx.restore();
}

function drawIgrisBossFigure(
  ctx: CanvasRenderingContext2D,
  frame: number,
  state: FighterState,
  atkProg: number,
  isShadow: boolean
) {
  const bob = Math.sin(frame * 0.14) * 1.5;
  const fy = -4 + bob;
  const armorDark = isShadow ? '#020617' : '#3b0712';
  const armorMain = isShadow ? '#110a24' : '#7f1d1d';
  const armorHi = isShadow ? '#4c1d95' : '#dc2626';
  const glow = isShadow ? '#c084fc' : '#fca5a5';
  const accent = isShadow ? '#9333ea' : '#ef4444';
  const plumeMain = isShadow ? '#6b21a8' : '#dc2626';
  const plumeHi = isShadow ? '#d8b4fe' : '#fda4af';
  const swordMain = isShadow ? '#6d28d9' : '#991b1b';

  // Ambient aura pool
  drawFilledCirclePx(ctx, -2, -38 + fy, 28, isShadow ? 'rgba(107,33,168,0.28)' : 'rgba(220,38,38,0.22)');

  // Billowing helmet plume
  for (let i = 0; i < 5; i++) {
    const sway = Math.sin(frame * 0.2 + i * 0.9) * 5;
    drawSpikeLock(
      ctx,
      -4, -65 + fy,
      -28 + sway - i * 4, -57 + fy + i * 6.5,
      4.6 - i * 0.35,
      plumeMain, plumeHi, armorDark
    );
  }

  // Torn fluttering cape
  const capeSway = Math.sin(frame * 0.16) * 5;
  drawQuadPx(ctx, -13, -50 + fy, 8, -50 + fy, -20 + capeSway, 2, -36 + capeSway, -4, armorDark);
  drawQuadPx(ctx, -11, -48 + fy, 5, -48 + fy, -19 + capeSway, 0, -32 + capeSway, -4, armorMain);
  drawLinePixels(ctx, -34 + capeSway, -3, -20 + capeSway, 1, 1.5, accent);

  // Armored greaves & boots
  drawTaperedLimbPx(ctx, -6, -18 + fy, -9, -1, 4.4, 3.2, armorDark, armorDark);
  drawTaperedLimbPx(ctx, 4, -18 + fy, 7, -1, 4.4, 3.2, armorMain, armorDark, armorHi);
  drawShoePx(ctx, -9, 0, armorDark, armorMain, accent, false);
  drawShoePx(ctx, 7, 0, armorMain, armorHi, glow, false);

  // Sculpted knight cuirass
  drawQuadPx(ctx, -14, -50 + fy, 14, -50 + fy, 9, -18 + fy, -9, -18 + fy, armorDark);
  drawQuadPx(ctx, -11, -48 + fy, 11, -48 + fy, 7, -20 + fy, -7, -20 + fy, armorMain);
  drawLinePixels(ctx, -9, -45 + fy, 9, -45 + fy, 2, accent);
  drawLinePixels(ctx, 0, -45 + fy, 0, -24 + fy, 1.4, glow);
  px(ctx, -7, -33 + fy, 14, 2.2, accent);

  // Spiked pauldrons
  drawSpikeLock(ctx, -11, -48 + fy, -22, -55 + fy, 5.2, armorMain, accent, armorDark);
  drawSpikeLock(ctx, 11, -48 + fy, 22, -55 + fy, 5.2, armorMain, glow, armorDark);

  // Pointed horned helm + glowing T-visor
  drawQuadPx(ctx, -10, -66 + fy, 11, -66 + fy, 8, -48 + fy, -8, -48 + fy, armorDark);
  drawQuadPx(ctx, -8, -64 + fy, 9, -64 + fy, 6, -50 + fy, -6, -50 + fy, armorMain);
  drawSpikeLock(ctx, -1, -65 + fy, -5, -77 + fy, 3.8, armorDark, plumeMain);
  px(ctx, -2, -57 + fy, 10, 3, glow);
  px(ctx, 2, -56 + fy, 5, 1.5, '#ffffff');
  drawLinePixels(ctx, 3, -57 + fy, 3, -51 + fy, 1.3, accent);

  // Towering greatsword
  const swinging = state !== 'idle' && state !== 'walk' && state !== 'block' && atkProg > 0;
  const swing = swinging ? Math.sin(atkProg * Math.PI) * 1.5 : 0;
  const ang = -0.82 + swing;
  const sx = 9;
  const sy = -36 + fy;
  const ex = sx + Math.cos(ang) * 50;
  const ey = sy + Math.sin(ang) * 50;
  const nx = -Math.sin(ang);
  const ny = Math.cos(ang);
  drawLinePixels(ctx, sx + nx * 6, sy + ny * 6, sx - nx * 6, sy - ny * 6, 2.8, accent);
  drawSpikeLock(ctx, sx, sy, ex, ey, 3.9, swordMain, glow, armorDark);
  drawLinePixels(ctx, sx + 4, sy - 2, ex, ey, 1.5, '#ffffff');

  if (isShadow) {
    // Rising purple/black monarch shadow wisps
    for (let wi = 0; wi < 4; wi++) {
      const wx = -14 + wi * 9 + Math.sin(frame * 0.17 + wi * 1.7) * 4;
      const wy = -6 - ((frame * 1.6 + wi * 17) % 58);
      px(ctx, wx, wy, 3, 5, wi % 2 === 0 ? '#581c87' : '#09090b');
    }
  }
}

function drawKuramaBossFigure(ctx: CanvasRenderingContext2D, frame: number, atkProg: number) {
  const bob = Math.sin(frame * 0.12) * 2;
  const c = '#f97316';
  const b = '#fde047';

  // Fiery bijuu chakra aura
  drawFilledCirclePx(ctx, -4, -36 + bob, 42, 'rgba(239,68,68,0.22)');

  // 9 waving fiery tails
  for (let i = -4; i <= 4; i++) {
    const sway1 = Math.sin(frame * 0.15 + i * 0.72) * 6;
    const sway2 = Math.sin(frame * 0.2 + i * 0.85 + 1.1) * 8;
    const mx = -28 - Math.abs(i) * 1.8;
    const my = -34 + i * 5.2 + sway1 * 0.6;
    const tx = -50 - Math.abs(i) * 2.8;
    const ty = -46 + i * 7.8 + sway2;
    drawTaperedLimbPx(ctx, -10, -24 + bob, mx, my, 5.0, 3.8, '#7c2d12', '#450a0a');
    drawTaperedLimbPx(ctx, mx, my, tx, ty, 3.8, 1.5, '#7c2d12', '#450a0a');
    drawTaperedLimbPx(ctx, -10, -24 + bob, mx, my, 3.3, 2.3, c, '#c2410c', b);
    drawSpikeLock(ctx, mx, my, tx, ty, 2.9, c, b);
  }

  // Body & black seal bands
  drawQuadPx(ctx, -23, -50 + bob, 23, -50 + bob, 19, -12 + bob, -19, -12 + bob, '#7c2d12');
  drawQuadPx(ctx, -20, -48 + bob, 20, -48 + bob, 16, -14 + bob, -16, -14 + bob, c);
  drawQuadPx(ctx, -10, -43 + bob, 16, -43 + bob, 12, -22 + bob, -8, -22 + bob, b);
  drawLinePixels(ctx, -12, -41 + bob, 12, -41 + bob, 2.2, '#09090b');
  drawLinePixels(ctx, -8, -32 + bob, 11, -32 + bob, 2.0, '#09090b');

  // Pointed ears
  drawSpikeLock(ctx, -6, -60 + bob, -13, -84 + bob, 5.4, c, b, '#7c2d12');
  drawSpikeLock(ctx, 9, -60 + bob, 17, -84 + bob, 5.4, c, b, '#7c2d12');
  drawSpikeLock(ctx, -5, -62 + bob, -10, -76 + bob, 2.6, '#450a0a', '#ea580c');
  drawSpikeLock(ctx, 10, -62 + bob, 15, -76 + bob, 2.6, '#450a0a', '#ea580c');

  // Fierce head, muzzle & fangs
  drawQuadPx(ctx, -11, -64 + bob, 19, -64 + bob, 21, -42 + bob, -10, -42 + bob, '#7c2d12');
  drawQuadPx(ctx, -9, -62 + bob, 17, -62 + bob, 18, -44 + bob, -8, -44 + bob, c);
  drawQuadPx(ctx, 14, -55 + bob, 29, -51 + bob, 27, -42 + bob, 12, -42 + bob, c);
  drawTriPx(ctx, 26, -52 + bob, 31, -49 + bob, 27, -47 + bob, '#09090b');
  drawQuadPx(ctx, 13, -46 + bob, 28, -46 + bob, 24, -40 + bob, 12, -41 + bob, '#09090b');
  drawTriPx(ctx, 19, -46 + bob, 22, -46 + bob, 20.5, -42 + bob, '#ffffff');
  drawTriPx(ctx, 24, -46 + bob, 26.5, -46 + bob, 25, -42.5 + bob, '#ffffff');
  drawQuadPx(ctx, 4, -56 + bob, 14, -55 + bob, 13, -51 + bob, 5, -52 + bob, '#09090b');
  drawLinePixels(ctx, 6, -53.5 + bob, 12, -53.5 + bob, 2, '#ef4444');
  px(ctx, 9, -54.5 + bob, 2, 2.2, '#ffffff');

  // Lunging claw paw
  const ext = atkProg > 0 ? Math.sin(atkProg * Math.PI) * 26 : 0;
  drawTaperedLimbPx(ctx, 12, -30 + bob, 28 + ext, -26 + bob, 6.2, 4.4, '#7c2d12');
  drawTaperedLimbPx(ctx, 12, -30 + bob, 28 + ext, -26 + bob, 4.4, 3.0, c, '#ea580c', b);
  for (let ci = -1; ci <= 1; ci++) {
    drawSpikeLock(ctx, 26 + ext, -26 + bob + ci * 3, 37 + ext, -28 + bob + ci * 6, 2.2, b, '#ffffff', '#7c2d12');
  }
}

export function drawCastleKnight(
  ctx: CanvasRenderingContext2D,
  m: RaidMinion,
  shadowColor: string
) {
  if (m.state === 'ko') return;
  const rx = Math.round(m.x);
  const ry = Math.round(m.y);
  const bob = m.state === 'walk' ? Math.sin(m.stateFrame * 0.35) * 2 : Math.sin(m.stateFrame * 0.1) * 0.8;

  // Shadow
  ctx.fillStyle = shadowColor;
  ctx.fillRect(rx - 14, GROUND_Y - 3, 28, 6);

  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(m.facing, 1);
  if (m.flashFrames > 0 && m.flashFrames % 2 === 0) ctx.globalAlpha = 0.6;

  const steelDark = m.flashFrames > 0 ? '#ffffff' : '#1e293b';
  const steel = m.flashFrames > 0 ? '#ffffff' : '#475569';
  const steelHi = m.flashFrames > 0 ? '#ffffff' : '#94a3b8';

  // Cape
  drawQuadPx(ctx, -9, -36 + bob, 2, -36 + bob, -14, -4, -20, -6, '#334155');
  // Legs
  const stride = m.state === 'walk' ? Math.sin(m.stateFrame * 0.35) * 5 : 0;
  drawTaperedLimbPx(ctx, -4, -16 + bob, -6 - stride, -1, 3.2, 2.5, steelDark, '#0f172a');
  drawTaperedLimbPx(ctx, 4, -16 + bob, 6 + stride, -1, 3.2, 2.5, steel, steelDark);
  // Torso plate
  drawQuadPx(ctx, -10, -38 + bob, 10, -38 + bob, 8, -15 + bob, -8, -15 + bob, steelDark);
  drawQuadPx(ctx, -8, -36 + bob, 8, -36 + bob, 6, -17 + bob, -6, -17 + bob, steel);
  px(ctx, -3, -32 + bob, 6, 10, steelHi);
  // Helmet + glowing blue visor slit
  drawQuadPx(ctx, -7, -50 + bob, 7, -50 + bob, 6, -37 + bob, -6, -37 + bob, steelDark);
  drawQuadPx(ctx, -5, -48 + bob, 5, -48 + bob, 4, -39 + bob, -4, -39 + bob, steel);
  px(ctx, -1, -44 + bob, 7, 2.5, '#38bdf8');
  px(ctx, 2, -43.5 + bob, 3, 1.5, '#e0f2fe');
  // Simple steel sword
  const ang =
    m.state === 'windup'
      ? -1.4
      : m.state === 'swing'
        ? 0.35
        : -0.55;
  const sx = 6;
  const sy = -27 + bob;
  const ex = sx + Math.cos(ang) * 28;
  const ey = sy + Math.sin(ang) * 28;
  drawSpikeLock(ctx, sx, sy, ex, ey, 2.8, steelHi, '#ffffff', steelDark);
  if (m.state === 'swing') {
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sx, sy, 28, -1.2, 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // Mini HP bar above knight
  const pct = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
  ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
  ctx.fillRect(rx - 15, ry - 59, 30, 4);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(rx - 14, ry - 58, Math.round(28 * pct), 2);
}

function drawMahitoBossFigure(
  ctx: CanvasRenderingContext2D,
  tNow: number,
  state: FighterState,
  atkProg: number
) {
  const bob = Math.sin(tNow * 0.14) * 1.8;
  const isDashing = state === 'dash' || state === 'skill1' || atkProg > 0;
  // Legs
  drawTaperedLimbPx(ctx, -5, -20 + bob, -9, -1, 4.2, 3.0, '#1e293b', '#09090b');
  drawTaperedLimbPx(ctx, 5, -20 + bob, 9, -1, 4.2, 3.0, '#334155', '#09090b');
  // Dark turtleneck tunic
  drawQuadPx(ctx, -11, -43 + bob, 11, -43 + bob, 9, -18 + bob, -9, -18 + bob, '#09090b');
  drawQuadPx(ctx, -9, -41 + bob, 9, -41 + bob, 7, -20 + bob, -7, -20 + bob, '#1e293b');
  // Pale stitched face & wild blue-gray patched hair
  drawFilledCirclePx(ctx, 0, -51 + bob, 8.2, '#09090b');
  drawFilledCirclePx(ctx, 0, -51 + bob, 6.8, '#e2e8f0');
  // Iconic face stitches
  drawLinePixels(ctx, -4, -55 + bob, -2, -46 + bob, 1.0, '#09090b');
  drawLinePixels(ctx, 1, -49 + bob, 5, -47 + bob, 1.0, '#09090b');
  // Wild pale blue-gray hair
  drawSpikeLock(ctx, -4, -56 + bob, -15, -52 + bob, 4.0, '#94a3b8', '#cbd5e1', '#09090b');
  drawSpikeLock(ctx, -2, -58 + bob, -10, -67 + bob, 4.2, '#64748b', '#cbd5e1', '#09090b');
  drawSpikeLock(ctx, 3, -57 + bob, 12, -62 + bob, 3.8, '#94a3b8', '#e2e8f0', '#09090b');
  // Heterochromatic golden/gray cursed eyes
  px(ctx, -4, -52.5 + bob, 2.5, 1.8, '#facc15');
  px(ctx, 2, -52.5 + bob, 2.5, 1.8, '#38bdf8');
  // Signature transfigured giant steel BLADE ARM!
  const bLen = isDashing ? 42 + Math.sin(atkProg * Math.PI) * 16 : 26;
  drawTaperedLimbPx(ctx, 9, -37 + bob, 20, -32 + bob, 4.5, 3.2, '#cbd5e1', '#64748b', '#09090b');
  drawSpikeLock(ctx, 18, -32 + bob, 18 + bLen, -35 + bob, 5.2, '#64748b', '#e2e8f0', '#09090b');
  drawLinePixels(ctx, 20, -32 + bob, 16 + bLen, -35 + bob, 1.4, '#f8fafc');
  if (isDashing) {
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(14, -32 + bob, 36, -0.7, 0.7);
    ctx.stroke();
  }
}

export function drawShibuyaEntity(
  ctx: CanvasRenderingContext2D,
  m: RaidMinion,
  shadowColor: string
) {
  if (m.state === 'ko') return;
  const rx = Math.round(m.x);
  const ry = Math.round(m.y);
  const bob = m.state === 'walk' ? Math.sin(m.stateFrame * 0.3) * 2 : Math.sin(m.stateFrame * 0.1) * 1;
  const flash = m.flashFrames > 0;
  const kind = m.kind ?? 'knight';

  // Ground shadow
  const sw = kind === 'mahito_minion' ? 12 : 24;
  ctx.fillStyle = shadowColor;
  ctx.fillRect(rx - sw, GROUND_Y - 3, sw * 2, 6);

  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(m.facing, 1);
  if (flash && m.flashFrames % 2 === 0) ctx.globalAlpha = 0.6;

  if (kind === 'jogo') {
    // Special Grade Disaster Curse: JOGO — volcano head with glowing magma top & single eye!
    const robeDark = flash ? '#ffffff' : '#18181b';
    const robe = flash ? '#ffffff' : '#78350f';
    // Fiery aura
    drawFilledCirclePx(ctx, 0, -34 + bob, 26, 'rgba(249,115,22,0.22)');
    // Robed legs & fluttering dark-amber coat
    drawQuadPx(ctx, -12, -39 + bob, 12, -39 + bob, 14, -3 + bob, -14, -3 + bob, robeDark);
    drawQuadPx(ctx, -9, -37 + bob, 9, -37 + bob, 11, -5 + bob, -11, -5 + bob, robe);
    drawLinePixels(ctx, -2, -38 + bob, 2, -6 + bob, 2.2, '#f97316');
    // Volcano-shaped head with glowing lava crater!
    drawQuadPx(ctx, -10, -54 + bob, 10, -54 + bob, 12, -38 + bob, -12, -38 + bob, '#09090b');
    drawQuadPx(ctx, -8, -52 + bob, 8, -52 + bob, 10, -40 + bob, -10, -40 + bob, '#44403c');
    // Molten magma crater & flame plumes on top
    drawQuadPx(ctx, -6, -61 + bob, 6, -61 + bob, 9, -52 + bob, -9, -52 + bob, '#1c1917');
    drawFilledCirclePx(ctx, 0, -61 + bob, 5.2, '#f97316');
    drawFilledCirclePx(ctx, 0, -62 + bob, 2.8, '#fef08a');
    // Single fierce glowing cyclops eye
    drawFilledCirclePx(ctx, 3, -46 + bob, 4.2, '#09090b');
    drawFilledCirclePx(ctx, 3.2, -46 + bob, 2.8, '#fef08a');
    px(ctx, 3.5, -47 + bob, 1.5, 2.2, '#09090b');
    // Side ear plugs & dark grin
    drawFilledCirclePx(ctx, -10, -47 + bob, 2.8, '#dc2626');
    px(ctx, 0, -41 + bob, 6, 1.6, '#09090b');
    // Fireball casting hand
    const ext = m.state === 'swing' ? 14 : m.state === 'windup' ? -4 : 4;
    drawFilledCirclePx(ctx, 16 + ext, -28 + bob, m.state === 'swing' ? 8 : 4.5, '#ea580c');
    drawFilledCirclePx(ctx, 16 + ext, -28 + bob, m.state === 'swing' ? 4.5 : 2.2, '#fef08a');
  } else if (kind === 'hanami') {
    // Special Grade Disaster Curse: HANAMI — muscular woody curse with branch antlers & white sash!
    drawFilledCirclePx(ctx, 0, -36 + bob, 28, 'rgba(34,197,94,0.18)');
    const bark = flash ? '#ffffff' : '#e2e8f0';
    const barkDark = flash ? '#ffffff' : '#64748b';
    // Broad sculpted torso with white diagonal waist cloth
    drawQuadPx(ctx, -15, -46 + bob, 15, -46 + bob, 11, -18 + bob, -11, -18 + bob, '#09090b');
    drawQuadPx(ctx, -13, -44 + bob, 13, -44 + bob, 9, -20 + bob, -9, -20 + bob, bark);
    drawQuadPx(ctx, -13, -44 + bob, -2, -44 + bob, -2, -20 + bob, -9, -20 + bob, barkDark);
    // White-and-purple shoulder cloth wrap
    drawQuadPx(ctx, -12, -22 + bob, 12, -22 + bob, 13, -2 + bob, -13, -2 + bob, '#4c1d95');
    drawQuadPx(ctx, -9, -20 + bob, 9, -20 + bob, 10, -4 + bob, -10, -4 + bob, '#f8fafc');
    // Head + iconic twin branch antlers growing from eyes!
    drawFilledCirclePx(ctx, 0, -54 + bob, 8.8, '#09090b');
    drawFilledCirclePx(ctx, 0, -54 + bob, 7.2, bark);
    drawLinePixels(ctx, -3, -55 + bob, -14, -71 + bob, 3.0, '#78350f');
    drawLinePixels(ctx, -9, -63 + bob, -16, -63 + bob, 2.0, '#78350f');
    drawLinePixels(ctx, 4, -55 + bob, 15, -72 + bob, 3.0, '#78350f');
    drawLinePixels(ctx, 10, -64 + bob, 17, -64 + bob, 2.0, '#78350f');
    // Dark leaf crest accents
    px(ctx, -15, -72 + bob, 3, 3, '#22c55e');
    px(ctx, 14, -73 + bob, 3, 3, '#22c55e');
    // Heavy jaw teeth
    px(ctx, -4, -49 + bob, 9, 2.4, '#09090b');
    px(ctx, -2, -48.5 + bob, 5, 1.2, '#e2e8f0');
    // Wooden root gauntlet strike
    const ext = m.state === 'swing' ? 16 : 3;
    drawTaperedLimbPx(ctx, 12, -36 + bob, 22 + ext, -28 + bob, 5.5, 4.0, '#14532d', '#4ade80', '#09090b');
  } else if (kind === 'asura_path') {
    const tNow = performance.now() * 0.06;
    // Asura Path — bald mechanical puppet in Akatsuki cloak with missile arm!
    drawQuadPx(ctx, -12, -48 + bob, 12, -48 + bob, 15, -2 + bob, -15, -2 + bob, flash ? '#ffffff' : '#111827');
    drawLinePixels(ctx, -11, -46 + bob, 11, -46 + bob, 2.5, '#dc2626');
    drawFilledCirclePx(ctx, -4, -30 + bob, 2.6, '#ef4444');
    drawFilledCirclePx(ctx, 4, -20 + bob, 2.4, '#ef4444');
    // Bald puppet head with Rinnegan
    drawFilledCirclePx(ctx, 0, -56 + bob, 7.2, flash ? '#ffffff' : '#d6d3d1');
    px(ctx, 1, -57 + bob, 2.6, 1.8, '#c084fc');
    px(ctx, -4, -57 + bob, 2.2, 1.8, '#c084fc');
    // Mechanical rocket launcher arm & serrated tail
    const ext = m.state === 'swing' ? 10 : 2;
    drawQuadPx(ctx, 10, -40 + bob, 22 + ext, -43 + bob, 22 + ext, -33 + bob, 10, -34 + bob, '#475569');
    px(ctx, 21 + ext, -42 + bob, 3, 8, '#f97316');
    drawLinePixels(ctx, -10, -18 + bob, -26, -34 + Math.sin(tNow * 0.25) * 6, 3.0, '#64748b');
  } else if (kind === 'animal_path') {
    const tNow = performance.now() * 0.06;
    // Animal Path — orange-haired summoner in Akatsuki cloak with chakra rod!
    drawQuadPx(ctx, -10, -46 + bob, 10, -46 + bob, 13, -2 + bob, -13, -2 + bob, flash ? '#ffffff' : '#111827');
    drawLinePixels(ctx, -9, -44 + bob, 9, -44 + bob, 2.2, '#dc2626');
    drawFilledCirclePx(ctx, 4, -28 + bob, 2.3, '#ef4444');
    // Head + spiky orange bun hair
    drawFilledCirclePx(ctx, 0, -54 + bob, 6.8, flash ? '#ffffff' : '#f3d7c3');
    drawFilledCirclePx(ctx, -3, -61 + bob, 5.4, '#ea580c');
    drawSpikeLock(ctx, -5, -58 + bob, -13, -52 + bob, 3.4, '#ea580c', '#fb923c');
    px(ctx, 1.5, -55 + bob, 2.4, 1.6, '#c084fc');
    // Purple summoning aura palm
    drawFilledCirclePx(ctx, 14, -30 + bob, 4.5 + Math.sin(tNow * 0.2) * 1.5, 'rgba(168, 85, 247, 0.65)');
  } else if (kind === 'konoha_rhino') {
    // Giant charging armored Rinnegan rhinoceros!
    drawQuadPx(ctx, -22, -26 + bob, 18, -26 + bob, 20, -4 + bob, -20, -4 + bob, flash ? '#ffffff' : '#57534e');
    drawFilledCirclePx(ctx, 18, -19 + bob, 9.5, flash ? '#ffffff' : '#78716c');
    // Giant ivory horn & Rinnegan eye + black chakra rods in back
    drawSpikeLock(ctx, 22, -22 + bob, 35, -34 + bob, 4.2, '#e2e8f0', '#ffffff', '#09090b');
    px(ctx, 19, -22 + bob, 2.8, 2.2, '#c084fc');
    drawLinePixels(ctx, -8, -26 + bob, -10, -37 + bob, 2.0, '#09090b');
    drawLinePixels(ctx, 2, -26 + bob, 4, -37 + bob, 2.0, '#09090b');
  } else if (kind === 'konoha_hound') {
    // Giant charging multi-headed Rinnegan hound!
    drawQuadPx(ctx, -16, -20 + bob, 12, -20 + bob, 14, -4 + bob, -14, -4 + bob, flash ? '#ffffff' : '#4c1d95');
    drawFilledCirclePx(ctx, 13, -24 + bob, 6.4, flash ? '#ffffff' : '#581c87');
    drawFilledCirclePx(ctx, 16, -15 + bob, 5.4, flash ? '#ffffff' : '#6b21a8');
    px(ctx, 14, -26 + bob, 2.4, 1.8, '#e9d5ff');
    px(ctx, 17, -17 + bob, 2.2, 1.6, '#e9d5ff');
    drawLinePixels(ctx, 17, -21 + bob, 24, -19 + bob, 2.2, '#f8fafc');
  } else if (kind === 'white_zetsu') {
    // White Zetsu ground-ambush clone!
    drawQuadPx(ctx, -7, -30 + bob, 7, -30 + bob, 6, -3 + bob, -6, -3 + bob, flash ? '#ffffff' : '#e2e8f0');
    drawFilledCirclePx(ctx, 0, -35 + bob, 6.4, flash ? '#ffffff' : '#f8fafc');
    // Green spiky hair/collar crest
    drawSpikeLock(ctx, -4, -39 + bob, -8, -46 + bob, 2.8, '#22c55e', '#86efac');
    drawSpikeLock(ctx, 2, -40 + bob, 5, -47 + bob, 2.8, '#16a34a', '#86efac');
    px(ctx, 1, -37 + bob, 2.2, 2.2, '#facc15');
    const ext = m.state === 'swing' ? 12 : 2;
    drawTaperedLimbPx(ctx, 5, -24 + bob, 14 + ext, -20 + bob, 3.0, 2.0, '#cbd5e1', '#f8fafc');
  } else {
    // Mahito's Transfigured Human Minion — compact mutated purple-gray silhouette!
    drawQuadPx(ctx, -7, -28 + bob, 7, -28 + bob, 6, -4 + bob, -6, -4 + bob, flash ? '#ffffff' : '#312e81');
    drawFilledCirclePx(ctx, 1, -33 + bob, 6.2, flash ? '#ffffff' : '#c4b5fd');
    px(ctx, -1, -35 + bob, 2, 2, '#ef4444');
    px(ctx, 3, -34 + bob, 2.2, 1.6, '#facc15');
    // Elongated mutated claw arm
    const ext = m.state === 'swing' ? 10 : 0;
    drawTaperedLimbPx(ctx, 5, -24 + bob, 16 + ext, -18 + bob, 3.2, 1.8, '#581c87', '#e9d5ff');
  }
  ctx.restore();

  // Boss HP bar + label above dual raid bosses, mini HP bar for minions
  const pct = Math.max(0, Math.min(1, m.hp / Math.max(1, m.maxHp)));
  if (kind === 'jogo' || kind === 'hanami' || kind === 'asura_path' || kind === 'animal_path') {
    const label =
      m.name ??
      (kind === 'jogo'
        ? 'JOGO'
        : kind === 'hanami'
          ? 'HANAMI'
          : kind === 'asura_path'
            ? 'ASURA PATH'
            : 'ANIMAL PATH');
    const barW = 58;
    const barY = ry - 82;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.fillRect(rx - barW / 2 - 1, barY - 1, barW + 2, 7);
    ctx.fillStyle =
      kind === 'jogo'
        ? '#f97316'
        : kind === 'hanami'
          ? '#22c55e'
          : kind === 'asura_path'
            ? '#ef4444'
            : '#a855f7';
    ctx.fillRect(rx - barW / 2, barY, Math.round(barW * pct), 5);
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fefce8';
    ctx.fillText(label, rx, barY - 3);
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
    ctx.fillRect(rx - 13, ry - 46, 26, 4);
    ctx.fillStyle =
      kind === 'white_zetsu' ? '#4ade80' : kind === 'konoha_rhino' ? '#cbd5e1' : '#a855f7';
    ctx.fillRect(rx - 12, ry - 45, Math.round(24 * pct), 2);
  }
}

function atkProgOrZero(state: FighterState, stateFrame: number): number {
  const isSwinging =
    state === 'm1_1' ||
    state === 'm1_2' ||
    state === 'm1_3' ||
    state === 'm1_4' ||
    state === 'heavy' ||
    state === 'skill1' ||
    state === 'skill2';
  return isSwinging ? Math.min(1, stateFrame / 14) : 0;
}

function drawJuubiMadaraFigure(ctx: CanvasRenderingContext2D, tNow: number, atkProg: number) {
  // White Six Paths robe, spiked white hair, glowing forehead eye, and 6 orbiting black Truth-Seeking Orbs!
  drawFilledCirclePx(ctx, 0, -34, 30, 'rgba(168, 85, 247, 0.24)');
  drawQuadPx(ctx, -11, -42, 11, -42, 14, -2, -14, -2, '#cbd5e1');
  drawQuadPx(ctx, -9, -40, 9, -40, 12, -4, -12, -4, '#f8fafc');
  // Black magatama collar markings
  for (let i = -2; i <= 2; i++) {
    drawFilledCirclePx(ctx, i * 3, -38 + Math.abs(i) * 0.5, 1.4, '#09090b');
  }
  // Head & spiky white hair
  drawFilledCirclePx(ctx, 0, -50, 7.6, '#f8fafc');
  drawSpikeLock(ctx, -4, -55, -14, -52, 4.2, '#e2e8f0', '#ffffff', '#64748b');
  drawSpikeLock(ctx, 2, -57, 10, -64, 4.2, '#f8fafc', '#ffffff', '#64748b');
  // Crimson forehead Rinne Sharingan + purple Rinnegan eyes
  drawFilledCirclePx(ctx, 2, -53, 2.0, '#ef4444');
  px(ctx, 2, -49.5, 2.6, 1.6, '#a855f7');
  // Orbiting black Truth-Seeking Orbs
  for (let i = 0; i < 6; i++) {
    const a = tNow * 0.1 + (i * Math.PI * 2) / 6;
    const ox = Math.cos(a) * 26;
    const oy = -34 + Math.sin(a) * 18;
    drawFilledCirclePx(ctx, ox, oy, 4.2, '#09090b');
    drawFilledCirclePx(ctx, ox - 1, oy - 1, 1.4, '#c084fc');
  }
  // Six Paths black rod staff
  const swing = atkProg > 0 ? Math.sin(atkProg * Math.PI) * 12 : 0;
  drawLinePixels(ctx, 8, -28, 28 + swing, -46 + swing * 0.5, 2.6, '#09090b');
  drawFilledCirclePx(ctx, 28 + swing, -46 + swing * 0.5, 3.2, '#a855f7');
}

function drawSusanooKuramaFigure(ctx: CanvasRenderingContext2D, tNow: number, atkProg: number) {
  // Colossal golden Kurama fox encased in royal purple Susanoo samurai armor + greatsword!
  drawKuramaBossFigure(ctx, tNow, atkProg);
  ctx.save();
  // Translucent royal purple Susanoo armor shell & winged pauldrons
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 2.6;
  ctx.fillStyle = 'rgba(107, 33, 168, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-24, -58, 48, 44, 8);
  ctx.fill();
  ctx.stroke();
  // Susanoo samurai shoulder wings
  drawQuadPx(ctx, -20, -48, -42, -70, -34, -34, -18, -32, 'rgba(147, 51, 234, 0.65)');
  drawQuadPx(ctx, 20, -48, 42, -70, 34, -34, 18, -32, 'rgba(147, 51, 234, 0.65)');
  // Giant glowing purple Susanoo katana!
  const ang = -0.35 + (atkProg > 0 ? Math.sin(atkProg * Math.PI) * 1.4 : 0);
  ctx.translate(18, -36);
  ctx.rotate(ang);
  drawQuadPx(ctx, 0, -4, 48, -6, 52, 0, 0, 4, '#a855f7');
  drawLinePixels(ctx, 2, -1, 48, -2, 2.0, '#fdf4ff');
  ctx.restore();
}

function drawBlackZetsuFigure(ctx: CanvasRenderingContext2D, tNow: number, atkProg: number) {
  const bob = Math.sin(tNow * 0.14) * 2;
  drawFilledCirclePx(ctx, 0, -28 + bob, 22, 'rgba(9, 9, 11, 0.5)');
  // Pitch-black shadow-ooze body with swirling green tendrils
  drawQuadPx(ctx, -10, -42 + bob, 10, -42 + bob, 12, -2 + bob, -12, -2 + bob, '#09090b');
  drawFilledCirclePx(ctx, 0, -49 + bob, 7.2, '#09090b');
  drawFilledCirclePx(ctx, 3, -50 + bob, 2.4, '#facc15');
  drawLinePixels(ctx, -12, -12 + bob, -22, -32 + Math.sin(tNow * 0.2) * 5, 3.0, '#166534');
  drawLinePixels(ctx, 10, -14 + bob, 22 + atkProg * 14, -28 + bob, 3.0, '#18181b');
}

function drawRabbitBeastFigure(ctx: CanvasRenderingContext2D, tNow: number, atkProg: number) {
  // Colossal unstable white-and-violet Rabbit Tailed Beast with giant red eye & swirling TSO orbs!
  const breathe = Math.sin(tNow * 0.12) * 3;
  drawFilledCirclePx(ctx, 0, -34 + breathe, 36, 'rgba(192, 132, 252, 0.28)');
  // Massive hulking pale-white unstable body
  drawFilledCirclePx(ctx, 0, -32 + breathe, 24, '#e2e8f0');
  drawFilledCirclePx(ctx, 0, -34 + breathe, 19, '#f8fafc');
  // Giant twin rabbit-like ears / horns
  drawSpikeLock(ctx, -10, -50 + breathe, -18, -76 + breathe, 5.2, '#cbd5e1', '#ffffff', '#4c1d95');
  drawSpikeLock(ctx, 10, -50 + breathe, 18, -76 + breathe, 5.2, '#cbd5e1', '#ffffff', '#4c1d95');
  // Colossal glowing crimson Rinne Sharingan core eye on chest/head
  drawFilledCirclePx(ctx, 0, -38 + breathe, 8.2, '#09090b');
  drawFilledCirclePx(ctx, 0, -38 + breathe, 6.4, '#ef4444');
  drawFilledCirclePx(ctx, 0, -38 + breathe, 2.5, '#09090b');
  // Swirling dark chakra tails & unstable arms erupting outward
  for (let i = 0; i < 6; i++) {
    const a = tNow * 0.15 + (i * Math.PI * 2) / 6;
    const len = 34 + (atkProg > 0 ? 12 : 0);
    drawLinePixels(ctx, 0, -28 + breathe, Math.cos(a) * len, -28 + Math.sin(a) * (len * 0.72), 4.0, i % 2 === 0 ? '#581c87' : '#09090b');
    drawFilledCirclePx(ctx, Math.cos(a) * len, -28 + Math.sin(a) * (len * 0.72), 3.2, '#f43f5e');
  }
}

function drawNagatoWalkerFigure(ctx: CanvasRenderingContext2D, tNow: number, atkProg: number) {
  // Emaciated Nagato mounted inside his towering 6-legged mechanical walker with black chakra rods & purple aura!
  const bob = Math.sin(tNow * 0.1) * 1.5;
  drawFilledCirclePx(ctx, 0, -34 + bob, 32, 'rgba(147, 51, 234, 0.28)');
  // Six mechanical steel walker legs
  for (const s of [-1, 1]) {
    drawLinePixels(ctx, s * 10, -22 + bob, s * 26, -12, 3.6, '#334155');
    drawLinePixels(ctx, s * 26, -12, s * 29, 0, 3.0, '#64748b');
    drawLinePixels(ctx, s * 8, -18 + bob, s * 18, -6, 2.8, '#475569');
    drawLinePixels(ctx, s * 18, -6, s * 20, 0, 2.6, '#94a3b8');
  }
  // Mechanical throne chassis & back chakra-receiver rod array
  drawQuadPx(ctx, -14, -44 + bob, 14, -44 + bob, 16, -16 + bob, -16, -16 + bob, '#1e293b');
  drawLinePixels(ctx, -12, -44 + bob, -20, -68 + bob, 2.2, '#09090b');
  drawLinePixels(ctx, -6, -44 + bob, -10, -72 + bob, 2.2, '#09090b');
  drawLinePixels(ctx, 0, -44 + bob, 0, -74 + bob, 2.4, '#09090b');
  drawLinePixels(ctx, 6, -44 + bob, 10, -72 + bob, 2.2, '#09090b');
  drawLinePixels(ctx, 12, -44 + bob, 20, -68 + bob, 2.2, '#09090b');
  // Emaciated Nagato torso (pale ribcage silhouette + red Uzumaki hair)
  drawQuadPx(ctx, -6, -40 + bob, 6, -40 + bob, 5, -22 + bob, -5, -22 + bob, '#e2d5ca');
  drawFilledCirclePx(ctx, 0, -48 + bob, 6.4, '#e2d5ca');
  drawFilledCirclePx(ctx, -1, -52 + bob, 6.8, '#991b1b');
  drawSpikeLock(ctx, -5, -52 + bob, -14, -40 + bob, 3.6, '#991b1b', '#dc2626', '#09090b');
  px(ctx, 1, -49 + bob, 2.8, 1.8, '#c084fc');
  px(ctx, -3, -49 + bob, 2.4, 1.8, '#c084fc');
  // Orbiting purple Six Paths energy ring
  ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, -34 + bob, 26 + atkProg * 8, 9, tNow * 0.06, 0, Math.PI * 2);
  ctx.stroke();
}
