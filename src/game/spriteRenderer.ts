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

function computePose(config: FighterConfig, state: FighterState, frame: number): Pose {
  const id = config.id;
  const breathe = Math.round(Math.sin(frame * 0.14) * 1.4);
  const basePose: Pose = {
    torsoX: 0,
    torsoY: -22 + breathe,
    lean: 2,
    headX: 2,
    headY: -40 + breathe,
    backFootX: -9,
    backFootY: 0,
    frontFootX: 9,
    frontFootY: 0,
    backHandX: -7,
    backHandY: -21 + breathe,
    frontHandX: 10,
    frontHandY: -23 + breathe,
    weaponAngle:
      id === 'ichigo'
        ? -2.2
        : id === 'madara'
          ? -1.6
          : id === 'levi'
            ? -2.75
            : id === 'escanor'
              ? -1.25
              : id === 'sasuke' || id === 'yuta' || id === 'zoro' || id === 'toji' || id === 'tanjiro' || id === 'aizen' || id === 'jinwoo' || id === 'rengoku'
                ? -0.35
                : 0,
    weaponLen:
      id === 'ichigo'
        ? 40
        : id === 'escanor'
          ? 38
          : id === 'zoro'
            ? 34
            : id === 'tanjiro' || id === 'aizen' || id === 'rengoku'
              ? 31
              : id === 'levi'
                ? 24
                : id === 'toji' || id === 'jinwoo'
                  ? 22
                  : id === 'madara'
                    ? 26
                    : 28,
    weaponStyle: 'normal',
  };

  switch (state) {
    case 'idle': {
      const sway = Math.sin(frame * 0.08);
      if (id === 'gojo' || id === 'itachi' || id === 'sukuna') {
        basePose.lean = 0;
        basePose.torsoY = -24 + breathe;
        basePose.headX = 1;
        basePose.headY = -43 + breathe;
        basePose.frontHandX = 9;
        basePose.frontHandY = -26 + breathe;
        basePose.backHandX = -6;
        basePose.backHandY = -21 + breathe;
      } else if (id === 'ichigo') {
        basePose.torsoY = -24 + breathe;
        basePose.headY = -42 + breathe;
        basePose.frontHandX = 7;
        basePose.frontHandY = -26 + breathe;
        basePose.weaponAngle = -2.2 + sway * 0.04;
      } else {
        basePose.frontHandX = 12 + Math.round(sway);
        basePose.frontHandY = -27 + breathe;
        basePose.backHandX = 2 - Math.round(sway);
        basePose.backHandY = -24 + breathe;
      }
      return basePose;
    }

    case 'walk': {
      const phase = frame * 0.28;
      const stride = Math.sin(phase) * 10;
      const bob = Math.abs(Math.cos(phase)) * -2.5;
      basePose.torsoY = -22 + Math.round(bob);
      basePose.headY = -40 + Math.round(bob);
      basePose.lean = 5;
      basePose.headX = 5;
      basePose.backFootX = -stride;
      basePose.backFootY = Math.min(0, -Math.cos(phase) * 4);
      basePose.frontFootX = stride;
      basePose.frontFootY = Math.min(0, Math.cos(phase) * 4);
      basePose.frontHandX = 11 + Math.round(stride * 0.3);
      basePose.backHandX = -9 - Math.round(stride * 0.3);
      return basePose;
    }

    case 'dash': {
      basePose.lean = 12;
      basePose.torsoY = -19;
      basePose.headX = 11;
      basePose.headY = -34;
      basePose.backFootX = -16;
      basePose.backFootY = -2;
      basePose.frontFootX = 9;
      basePose.backHandX = -14;
      basePose.backHandY = -22;
      basePose.frontHandX = id === 'naruto' || id === 'sasuke' || id === 'itachi' ? -16 : 14;
      basePose.frontHandY = id === 'naruto' || id === 'sasuke' || id === 'itachi' ? -19 : -21;
      basePose.weaponAngle = 2.8;
      basePose.eyeGlint = true;
      return basePose;
    }

    case 'backdash': {
      basePose.lean = -8;
      basePose.torsoY = -21;
      basePose.headX = -6;
      basePose.headY = -37;
      basePose.backFootX = -12;
      basePose.backFootY = -4;
      basePose.frontFootX = 11;
      basePose.frontHandX = 11;
      basePose.frontHandY = -26;
      return basePose;
    }

    case 'jump': {
      basePose.torsoY = -23;
      basePose.headY = -41;
      basePose.lean = 3;
      basePose.backFootX = -8;
      basePose.backFootY = -6;
      basePose.frontFootX = 6;
      basePose.frontFootY = -11;
      basePose.frontHandX = 11;
      basePose.frontHandY = -30;
      basePose.backHandX = -10;
      basePose.backHandY = -24;
      return basePose;
    }

    case 'block': {
      basePose.lean = -2;
      basePose.torsoY = -20;
      basePose.headX = -1;
      basePose.headY = -36;
      basePose.backFootX = -11;
      basePose.frontFootX = 10;
      basePose.frontHandX = 13;
      basePose.frontHandY = -31;
      basePose.backHandX = 9;
      basePose.backHandY = -25;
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
      if (frame < m.startup) {
        basePose.lean = isFinisher ? -7 : -3;
        basePose.frontHandX = -5;
        basePose.frontHandY = state === 'm1_2' ? -18 : -34;
        basePose.weaponAngle = state === 'm1_2' ? 2.4 : -2.2;
      } else if (frame < m.startup + m.active) {
        basePose.lean = isFinisher ? 13 : 9;
        basePose.headX = isFinisher ? 11 : 7;
        basePose.frontFootX = isFinisher ? 18 : 13;
        if (isFinisher) basePose.frontFootY = -10;
        basePose.frontHandX = isFinisher ? 23 : 20;
        basePose.frontHandY = state === 'm1_3' ? -35 : state === 'm1_2' ? -24 : -29;
        basePose.weaponAngle = state === 'm1_3' ? -0.6 : 0.1;
        basePose.weaponStyle = 'slash';
        basePose.eyeGlint = isFinisher;
        basePose.smear = {
          cx: 12,
          cy: -28,
          radius: m.reachX - (isFinisher ? 4 : 9),
          thickness: isFinisher ? 15 : 10,
          startAngle: state === 'm1_2' ? 0.9 : -1.8,
          endAngle: state === 'm1_2' ? -1.4 : 0.65,
          color: config.palette.accent,
          bright: '#ffffff',
        };
      } else {
        basePose.lean = 5;
        basePose.frontHandX = 16;
        basePose.frontHandY = -22;
      }
      return basePose;
    }

    case 'heavy': {
      const m = config.moves.heavy;
      if (frame < m.startup) {
        basePose.lean = -8;
        basePose.frontHandX = -8;
        basePose.frontHandY = -42;
        basePose.weaponAngle = -2.35;
        basePose.eyeGlint = true;
      } else if (frame < m.startup + m.active) {
        basePose.lean = 13;
        basePose.headX = 11;
        basePose.frontFootX = 18;
        basePose.frontHandX = 24;
        basePose.frontHandY = -22;
        basePose.weaponAngle = 0.25;
        basePose.weaponStyle = 'slash';
        basePose.eyeGlint = true;
        basePose.smear = {
          cx: 13,
          cy: -28,
          radius: m.reachX - 6,
          thickness: 17,
          startAngle: -2.1,
          endAngle: 0.78,
          color: config.palette.accent,
          bright: '#ffffff',
        };
      } else {
        basePose.lean = 8;
        basePose.frontHandX = 17;
        basePose.frontHandY = -17;
      }
      return basePose;
    }

    case 'airAttack': {
      basePose.lean = 8;
      basePose.backFootX = -12;
      basePose.backFootY = -10;
      basePose.frontFootX = 14;
      basePose.frontFootY = -8;
      basePose.frontHandX = 20;
      basePose.frontHandY = -23;
      basePose.weaponAngle = 0.25;
      basePose.smear = {
        cx: 11,
        cy: -25,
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
        basePose.frontHandY = -22;
        basePose.backHandX = -12;
        basePose.backHandY = -25;
      } else {
        basePose.lean = 12;
        basePose.headX = 10;
        basePose.frontFootX = 17;
        basePose.frontHandX = 24;
        basePose.frontHandY = -28;
        basePose.backHandX = 18;
        basePose.backHandY = -26;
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
      basePose.torsoY = -24;
      basePose.headY = -43;
      basePose.frontHandX = 11;
      basePose.frontHandY = state === 'domainCast' ? -33 : -39;
      basePose.backHandX = -10;
      basePose.backHandY = state === 'domainCast' ? -33 : -24;
      basePose.weaponAngle = -1.5;
      basePose.eyeGlint = true;
      return basePose;
    }

    case 'hitstun': {
      basePose.lean = -9;
      basePose.headX = -10;
      basePose.headY = -36;
      basePose.torsoY = -20;
      basePose.backFootX = -12;
      basePose.frontFootX = 7;
      basePose.frontHandX = -2;
      basePose.frontHandY = -29;
      basePose.backHandX = -14;
      basePose.backHandY = -22;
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
      basePose.torsoY = -16;
      basePose.headY = -31;
      return basePose;
    }

    case 'victory': {
      basePose.lean = 0;
      basePose.headX = 0;
      basePose.torsoY = -24 + breathe;
      basePose.headY = -42 + breathe;
      basePose.frontHandX = 10;
      basePose.frontHandY = -40 + breathe;
      basePose.backHandX = -8;
      basePose.backHandY = -22 + breathe;
      basePose.eyeGlint = frame % 28 < 8;
      return basePose;
    }
  }
}

function getActiveForm(config: FighterConfig, formLevel: 0 | 1 | 2) {
  return formLevel === 2 ? config.form2 : formLevel === 1 ? config.form1 : null;
}

function drawHeadAndHair(
  ctx: CanvasRenderingContext2D,
  config: FighterConfig,
  hx: number,
  hy: number,
  formLevel: 0 | 1 | 2,
  eyeGlint?: boolean
) {
  const p = config.palette;
  const activeForm = getActiveForm(config, formLevel);
  const cx = Math.round(hx);
  const cy = Math.round(hy);
  const hairMain = activeForm ? activeForm.hairColor : p.hair;
  const hairHi = activeForm ? activeForm.hairHighlight : p.hairHighlight;
  const hairDark = shadeHex(hairMain, 0.62);
  const eyeCol = activeForm ? activeForm.eyeColor : p.eye;

  // Sculpted neck with throat shadow & collar edge
  drawQuadPx(ctx, cx - 3, cy + 3, cx + 3, cy + 3, cx + 4, cy + 10, cx - 4, cy + 10, p.skinShadow);
  drawTriPx(ctx, cx, cy + 5, cx + 3, cy + 4, cx + 3, cy + 9, p.skin);

  // Back hair layer behind head/ears for volume & depth
  if (config.id === 'madara') {
    drawSpikeLock(ctx, cx - 5, cy - 3, cx - 22, cy + 20, 7, hairDark, hairMain, hairDark);
    drawSpikeLock(ctx, cx - 7, cy - 7, cx - 20, cy + 10, 6, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 1, cx - 17, cy + 26, 6, hairDark, hairMain);
  } else if (config.id === 'ichigo' && formLevel === 2) {
    drawSpikeLock(ctx, cx - 5, cy - 4, cx - 22, cy + 24, 8, '#09090b', '#312e81');
    drawSpikeLock(ctx, cx - 3, cy - 2, cx - 15, cy + 26, 6, '#09090b', '#1e1b4b');
  } else if (config.id === 'itachi') {
    // Low tied ponytail behind neck
    drawSpikeLock(ctx, cx - 6, cy + 2, cx - 15, cy + 11, 3.5, hairMain, hairHi, hairDark);
    px(ctx, cx - 8, cy + 1, 2, 2, '#dc2626'); // hair tie
  }

  // Sculpted anime face profile (angled jaw + pointed chin + defined nose bridge)
  drawQuadPx(ctx, cx - 6, cy - 7, cx + 6, cy - 7, cx + 7, cy + 1, cx - 6, cy + 2, p.skin);
  drawTriPx(ctx, cx - 6, cy + 2, cx + 7, cy + 1, cx + 3, cy + 6, p.skin);
  drawTriPx(ctx, cx - 6, cy + 2, cx + 3, cy + 6, cx - 3, cy + 6, p.skinShadow);
  // Crisp nose protrusion facing right
  drawTriPx(ctx, cx + 6, cy - 1, cx + 8, cy + 1, cx + 6, cy + 2, p.skin);
  px(ctx, cx + 6, cy + 2, 1, 1, p.skinShadow);
  // Cheek & forehead cast shadow under hair/brow
  drawQuadPx(ctx, cx - 6, cy - 7, cx - 2, cy - 7, cx - 3, cy + 5, cx - 6, cy + 2, p.skinShadow);
  px(ctx, cx - 5, cy - 7, 11, 2, p.skinShadow);
  // Sculpted ear detail on back cheek
  px(ctx, cx - 6, cy - 2, 3, 4, p.skin);
  px(ctx, cx - 5, cy - 1, 1, 2, p.skinShadow);

  // Expressive anime mouth / confident smirk
  if (
    config.id === 'sukuna' ||
    config.id === 'gojo' ||
    config.id === 'luffy' ||
    config.id === 'itachi' ||
    config.id === 'toji' ||
    config.id === 'vegeta' ||
    config.id === 'madara' ||
    config.id === 'aizen'
  ) {
    px(ctx, cx + 2, cy + 4, 3, 1, p.outline);
    px(ctx, cx + 5, cy + 3, 1, 1, p.outline);
  } else {
    px(ctx, cx + 2, cy + 4, 3, 1, p.skinShadow);
    px(ctx, cx + 3, cy + 4, 2, 1, p.outline);
  }

  // Character-specific facial marks & scars
  if (config.id === 'zoro') {
    drawLinePixels(ctx, cx + 3, cy - 4, cx + 3, cy + 3, 1, '#9a3412');
  }
  if (config.id === 'toji') {
    px(ctx, cx + 5, cy + 3, 1, 2, '#9a3412');
  }
  if (config.id === 'naruto') {
    px(ctx, cx + 1, cy + 1, 3, 1, '#b45309');
    px(ctx, cx + 1, cy + 3, 3, 1, '#b45309');
  }
  if (config.id === 'itachi') {
    drawLinePixels(ctx, cx + 2, cy + 1, cx + 1, cy + 4, 1, '#3f3f46');
    px(ctx, cx + 4, cy + 1, 1, 2, '#3f3f46');
  }
  if (config.id === 'tanjiro') {
    // Iconic forehead flame scar/mark & tiny hanafuda earring
    px(ctx, cx - 2, cy - 6, 4, 3, formLevel >= 2 ? '#dc2626' : '#9a3412');
    px(ctx, cx - 6, cy + 2, 2, 4, '#f8fafc');
    px(ctx, cx - 6, cy + 3, 2, 1, '#dc2626');
  }
  if (config.id === 'sukuna') {
    // Iconic Ryomen Sukuna markings + lower pair of glowing crimson eyes
    px(ctx, cx - 1, cy - 6, 7, 1, '#09090b');
    drawTriPx(ctx, cx + 2, cy - 6, cx + 4, cy - 6, cx + 3, cy - 3, '#09090b');
    px(ctx, cx - 3, cy + 2, 4, 1, '#09090b');
    px(ctx, cx + 2, cy + 3, 4, 1, '#09090b');
    px(ctx, cx + 1, cy + 1, 3, 1, '#ef4444');
    px(ctx, cx + 3, cy + 1, 1, 1, '#ffffff');
  }

  // Expressive Eyes or Gojo's iconic black blindfold
  if (config.id === 'gojo' && formLevel === 0 && !eyeGlint) {
    drawQuadPx(ctx, cx - 7, cy - 5, cx + 7, cy - 4, cx + 7, cy + 1, cx - 7, cy, '#0b1020');
    drawLinePixels(ctx, cx - 6, cy - 4, cx + 6, cy - 3, 1, '#334155');
    px(ctx, cx + 1, cy - 2, 4, 1, '#1e293b');
  } else {
    const isSharingan = (config.id === 'sasuke' || config.id === 'itachi' || config.id === 'madara') && (formLevel >= 1 || config.id === 'itachi' || config.id === 'madara');
    const iris = eyeGlint ? '#ffffff' : isSharingan ? '#ef4444' : eyeCol;
    const glow =
      config.id === 'gojo'
        ? '#7dd3fc'
        : eyeGlint || formLevel >= 1
          ? activeForm?.auraBright || p.accentBright
          : undefined;
    drawAnimeEyePx(ctx, cx + 1, cy - 2, 5, 3, iris, p.outline, hairDark, 1, true, glow);

    if (config.id === 'gojo' && formLevel >= 1) {
      // Blazing Six Eyes vertical star glint
      px(ctx, cx + 4, cy - 4, 1, 7, '#e0f2fe');
      px(ctx, cx + 1, cy - 1, 7, 1, '#38bdf8');
      px(ctx, cx + 4, cy - 1, 1, 1, '#ffffff');
    } else if (isSharingan) {
      px(ctx, cx + 4, cy - 1, 1, 1, '#09090b');
    }
  }

  // Razor-sharp angled anime hairstyles with layered shadow, base, & tip highlights
  if (config.id === 'goku') {
    // Sweeping Super Saiyan / base Goku silhouette
    drawFilledCirclePx(ctx, cx - 1, cy - 7, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 7, cx - 19, cy - 7, 5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 4, cx - 17, cy + 1, 4, hairDark, hairMain);
    drawSpikeLock(ctx, cx - 2, cy - 9, cx - 15, cy - 15, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 6, cy - 20, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 8, cy - 16, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 12, cy - 8, 3.5, hairMain, hairHi);
    // Sharp bangs framing brow
    drawSpikeLock(ctx, cx + 2, cy - 7, cx + 5, cy - 1, 2.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 1, cy - 7, cx + 1, cy - 1, 2, hairDark, hairMain);
  } else if (config.id === 'gojo') {
    // Defiant gravity-defying silver-white crown
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 13, cy - 15, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 10, cx - 4, cy - 21, 5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 7, cy - 18, 4.5, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 7, cx + 12, cy - 10, 3.5, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 7, cy - 1, 2.5, hairHi, '#ffffff');
    if (formLevel >= 1) {
      drawSpikeLock(ctx, cx + 1, cy - 7, cx + 2, cy - 2, 2, hairMain, hairHi);
    }
  } else if (config.id === 'sukuna') {
    // Wild swept-back salmon-crimson spikes
    drawFilledCirclePx(ctx, cx - 1, cy - 7, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 7, cx - 14, cy - 12, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx - 8, cy - 18, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 1, cy - 9, cx + 5, cy - 16, 4.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 7, cx + 10, cy - 10, 3.5, hairMain, '#fda4af');
    drawSpikeLock(ctx, cx - 4, cy - 5, cx - 11, cy - 3, 3, hairDark, hairMain);
  } else if (config.id === 'naruto') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 9, cx - 14, cy - 14, 4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 4, cy - 19, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 8, cy - 15, 4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 6, cx + 10, cy - 9, 3, hairMain, hairHi);
    // Konoha headband with metallic leaf plate
    drawQuadPx(ctx, cx - 7, cy - 7, cx + 7, cy - 6, cx + 7, cy - 3, cx - 7, cy - 4, '#1e293b');
    px(ctx, cx + 1, cy - 6, 6, 3, '#e2e8f0');
    px(ctx, cx + 2, cy - 5, 3, 1, '#64748b');
    px(ctx, cx + 5, cy - 6, 1, 1, '#ffffff');
  } else if (config.id === 'luffy') {
    if (formLevel === 2) {
      // Gear 5th swirling celestial Sun God clouds/hair
      drawFilledCirclePx(ctx, cx - 1, cy - 9, 8, hairMain);
      drawFilledCirclePx(ctx, cx - 8, cy - 11, 5, hairHi);
      drawFilledCirclePx(ctx, cx - 2, cy - 15, 6, '#ffffff');
      drawFilledCirclePx(ctx, cx + 6, cy - 11, 5, hairHi);
      drawSpikeLock(ctx, cx - 6, cy - 9, cx - 16, cy - 12, 4, hairHi, '#ffffff');
      drawSpikeLock(ctx, cx + 5, cy - 9, cx + 14, cy - 12, 4, hairHi, '#ffffff');
    } else {
      // Black shaggy hair + curved iconic straw hat & red ribbon!
      drawSpikeLock(ctx, cx - 4, cy - 4, cx - 9, cy + 2, 3, hairMain, hairHi);
      drawSpikeLock(ctx, cx + 3, cy - 5, cx + 7, cy - 1, 2.2, hairMain);
      drawQuadPx(ctx, cx - 16, cy - 5, cx + 16, cy - 6, cx + 14, cy - 3, cx - 14, cy - 3, '#ca8a04');
      drawLinePixels(ctx, cx - 15, cy - 6, cx + 15, cy - 6, 1.5, '#facc15');
      drawFilledCirclePx(ctx, cx, cy - 8, 7.5, '#eab308');
      drawFilledCirclePx(ctx, cx + 1, cy - 10, 5, '#fef08a');
      drawQuadPx(ctx, cx - 8, cy - 8, cx + 8, cy - 8, cx + 8, cy - 5, cx - 8, cy - 5, '#dc2626');
      px(ctx, cx - 7, cy - 8, 4, 2, '#f87171');
    }
  } else if (config.id === 'ichigo') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 14, cy - 12, 4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 10, cx - 5, cy - 18, 4.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 9, cy - 14, 3.8, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 6, cx + 10, cy - 2, 3, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 1, cy - 6, cx + 3, cy, 2, hairDark, hairMain);
  } else if (config.id === 'sasuke' || config.id === 'megumi') {
    drawFilledCirclePx(ctx, cx - 1, cy - 7, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 17, cy - 11, 5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 4, cx - 14, cy + 1, 3.5, hairDark, hairMain);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx - 8, cy - 18, 4.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 9, cy - 14, 4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 8, cy + 2, 2.5, hairMain, hairHi);
  } else if (config.id === 'yuta') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 5, cy - 6, cx - 10, cy + 3, 4.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 7, cx + 8, cy + 1, 3, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx + 4, cy - 2, 3.2, hairDark, hairMain);
    px(ctx, cx - 3, cy - 11, 7, 2, hairHi);
  } else if (config.id === 'itachi') {
    drawFilledCirclePx(ctx, cx, cy - 7, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 6, cy - 4, cx - 10, cy + 8, 3.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 4, cy - 5, cx + 7, cy + 6, 2.5, hairMain, hairHi);
    px(ctx, cx - 3, cy - 11, 7, 2, hairHi);
    // Scratched Akatsuki Konoha headband
    drawQuadPx(ctx, cx - 7, cy - 7, cx + 7, cy - 6, cx + 7, cy - 4, cx - 7, cy - 4, '#18181b');
    px(ctx, cx + 1, cy - 6, 5, 2, '#cbd5e1');
    px(ctx, cx + 1, cy - 5, 5, 1, '#09090b');
  } else if (config.id === 'yuji') {
    // Sleek dark undercut + salmon-pink spiky crown
    drawQuadPx(ctx, cx - 6, cy - 7, cx + 6, cy - 7, cx + 6, cy - 3, cx - 6, cy - 3, '#18181b');
    drawFilledCirclePx(ctx, cx, cy - 9, 6, '#fb7185');
    drawSpikeLock(ctx, cx - 4, cy - 9, cx - 13, cy - 14, 4, '#fda4af', '#ffe4e6', '#fb7185');
    drawSpikeLock(ctx, cx, cy - 11, cx - 4, cy - 19, 4.5, '#fda4af', '#ffe4e6', '#fb7185');
    drawSpikeLock(ctx, cx + 2, cy - 10, cx + 9, cy - 15, 4, '#fda4af', '#ffe4e6');
    drawSpikeLock(ctx, cx + 4, cy - 8, cx + 10, cy - 6, 2.8, '#fb7185', '#fda4af');
  } else if (config.id === 'zoro') {
    // Crisp vibrant short emerald marimo spikes
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 9, cx - 11, cy - 14, 3.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 1, cy - 17, 4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 9, cx + 9, cy - 13, 3.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 7, cx + 9, cy - 6, 2.5, hairMain);
  } else if (config.id === 'vegeta') {
    // Towering flame-shaped Saiyan prince hair + sharp widow's peak
    drawFilledCirclePx(ctx, cx - 1, cy - 9, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx - 5, cy - 26, 6.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 4, cy - 9, cx - 12, cy - 20, 4.5, hairDark, hairMain);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 7, cy - 19, 4.2, hairMain, hairHi);
    drawTriPx(ctx, cx + 1, cy - 8, cx + 6, cy - 8, cx + 4, cy - 3, hairMain);
  } else if (config.id === 'madara') {
    drawFilledCirclePx(ctx, cx, cy - 8, 7, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 9, cx - 14, cy - 16, 4.5, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx, cy - 10, cx - 3, cy - 20, 4.5, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 10, cy - 14, 4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 6, cx + 7, cy + 5, 2.8, hairDark, hairMain);
  } else if (config.id === 'toji') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairDark);
    drawSpikeLock(ctx, cx - 5, cy - 7, cx - 11, cy + 2, 3.8, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 9, cy - 2, 3, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 1, cy - 9, cx + 4, cy - 3, 2.8, hairDark, hairMain);
    px(ctx, cx - 3, cy - 11, 7, 2, hairHi);
  } else if (config.id === 'tanjiro') {
    drawFilledCirclePx(ctx, cx, cy - 8, 6.8, hairDark);
    drawSpikeLock(ctx, cx - 2, cy - 9, cx - 11, cy - 16, 4.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 1, cy - 10, cx - 2, cy - 19, 4.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 10, cy - 13, 3.6, hairHi, '#ef4444');
    drawSpikeLock(ctx, cx + 2, cy - 7, cx + 7, cy - 2, 2.8, hairMain, hairHi);
  } else if (config.id === 'levi') {
    // Sleek center-parted undercut hair
    drawFilledCirclePx(ctx, cx, cy - 8, 6.5, hairMain);
    drawQuadPx(ctx, cx - 6, cy - 10, cx + 6, cy - 10, cx + 5, cy - 4, cx - 5, cy - 4, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 9, cx + 8, cy - 3, 3.0, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 3, cy - 8, cx - 8, cy - 3, 2.8, hairDark, hairMain);
    px(ctx, cx - 3, cy - 12, 6, 2, hairHi);
  } else if (config.id === 'saitama') {
    // Gleaming iconic bald head highlight!
    drawFilledCirclePx(ctx, cx - 2, cy - 8, 2.4, '#fef9c3');
    px(ctx, cx - 1, cy - 9, 2, 2, '#ffffff');
  } else if (config.id === 'broly') {
    // Huge wild roaring Legendary Saiyan mane
    drawFilledCirclePx(ctx, cx - 1, cy - 9, 7.6, hairDark);
    drawSpikeLock(ctx, cx - 2, cy - 10, cx - 14, cy - 22, 6.0, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 1, cy - 10, cx - 2, cy - 27, 6.2, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx + 3, cy - 9, cx + 12, cy - 20, 5.2, hairMain, hairHi);
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 13, cy - 10, 4.2, hairDark, hairMain);
    drawSpikeLock(ctx, cx + 3, cy - 7, cx + 9, cy - 3, 3.0, hairMain, hairHi);
  } else if (config.id === 'aizen') {
    // Swept-back suave commander hair with single forehead lock
    drawFilledCirclePx(ctx, cx - 1, cy - 8, 6.8, hairDark);
    drawSpikeLock(ctx, cx + 2, cy - 10, cx - 10, cy - 17, 4.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 2, cy - 9, cx - 13, cy - 11, 3.8, hairDark, hairMain);
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 6, cy - 1, 2.2, hairMain, hairHi);
    if (formLevel >= 2) {
      drawSpikeLock(ctx, cx - 4, cy - 6, cx - 13, cy + 5, 4.2, '#4c1d95', '#e9d5ff', '#1e1b4b');
    }
  } else if (config.id === 'killua') {
    // Iconic fluffy jagged silver-white spiky hair with electric cyan glint!
    drawFilledCirclePx(ctx, cx, cy - 8, 7.2, hairDark);
    drawSpikeLock(ctx, cx - 3, cy - 10, cx - 13, cy - 15, 4.4, hairMain, hairHi, hairDark);
    drawSpikeLock(ctx, cx - 1, cy - 11, cx - 4, cy - 22, 4.6, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 2, cy - 11, cx + 10, cy - 20, 4.4, hairMain, hairHi);
    drawSpikeLock(ctx, cx + 4, cy - 8, cx + 12, cy - 11, 3.8, hairMain, formLevel >= 1 ? '#38bdf8' : hairHi);
    drawSpikeLock(ctx, cx + 2, cy - 8, cx + 7, cy - 1, 2.6, hairMain, '#e0f2fe');
  } else if (config.id === 'jinwoo') {
    // Sleek midnight black Shadow Monarch hair swept sharp across forehead
    drawFilledCirclePx(ctx, cx, cy - 8, 6.8, '#020617');
    drawSpikeLock(ctx, cx - 2, cy - 10, cx - 11, cy - 17, 4.2, hairMain, hairHi, '#020617');
    drawSpikeLock(ctx, cx + 1, cy - 11, cx + 9, cy - 18, 4.0, hairMain, '#a855f7');
    drawSpikeLock(ctx, cx + 3, cy - 8, cx + 8, cy - 1, 2.6, hairMain, '#c084fc');
    drawSpikeLock(ctx, cx - 3, cy - 8, cx - 9, cy - 2, 2.6, '#020617', hairMain);
  } else if (config.id === 'rengoku') {
    // Iconic blazing golden hair tipped with fierce crimson-red spikes!
    drawFilledCirclePx(ctx, cx - 1, cy - 9, 7.6, '#b45309');
    drawSpikeLock(ctx, cx - 2, cy - 11, cx - 13, cy - 21, 5.2, '#facc15', '#ef4444', '#7f1d1d');
    drawSpikeLock(ctx, cx + 1, cy - 11, cx, cy - 25, 5.6, '#facc15', '#ef4444', '#991b1b');
    drawSpikeLock(ctx, cx + 3, cy - 10, cx + 12, cy - 19, 4.8, '#facc15', '#dc2626');
    drawSpikeLock(ctx, cx - 4, cy - 8, cx - 12, cy - 5, 4.2, '#f59e0b', '#dc2626');
    drawSpikeLock(ctx, cx + 4, cy - 7, cx + 10, cy - 1, 3.0, '#facc15', '#ef4444');
  } else if (config.id === 'escanor') {
    // Proud swept golden lion hair + iconic refined golden moustache!
    drawFilledCirclePx(ctx, cx, cy - 9, 7.2, '#a16207');
    drawSpikeLock(ctx, cx + 1, cy - 11, cx - 10, cy - 19, 4.6, hairMain, hairHi, '#78350f');
    drawSpikeLock(ctx, cx + 2, cy - 10, cx + 11, cy - 18, 4.2, hairMain, hairHi);
    // Iconic moustache on lower face
    drawLinePixels(ctx, cx - 1, cy - 1, cx + 6, cy - 1, 2.2, '#b45309');
    drawLinePixels(ctx, cx + 1, cy - 1, cx + 5, cy - 2, 1.2, '#facc15');
  }
}

function drawWeapon(
  ctx: CanvasRenderingContext2D,
  config: FighterConfig,
  hx: number,
  hy: number,
  pose: Pose,
  formLevel: 0 | 1 | 2
) {
  if (!hasSword(config.id)) return;
  const p = config.palette;
  const ang = pose.weaponAngle;
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const nx = -sin;
  const ny = cos;
  const ex = hx + cos * (pose.weaponLen + 6);
  const ey = hy + sin * (pose.weaponLen + 6);

  if (config.id === 'ichigo') {
    const hiltX = hx - cos * 11;
    const hiltY = hy - sin * 11;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 1.8, 1.8, '#09090b', '#09090b', '#f8fafc');
    if (formLevel >= 1) {
      drawLinePixels(ctx, hiltX, hiltY, hiltX - 5, hiltY + 9, 1.8, '#09090b');
      drawLinePixels(ctx, hiltX - 5, hiltY + 9, hiltX - 11, hiltY + 14, 1.2, '#ef4444');
    }
    const baseW = formLevel >= 1 ? 2.6 : 4.6;
    const tipW = formLevel >= 1 ? 0.7 : 2.2;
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
    drawLinePixels(ctx, hx - nx * (baseW - 1), hy - ny * (baseW - 1), ex - nx * (tipW - 0.5), ey - ny * (tipW - 0.5), 1.6, edgeCol);
    if (formLevel >= 1 || pose.weaponStyle === 'slash') {
      drawLinePixels(ctx, hx + cos * 3 - nx, hy + sin * 3 - ny, ex, ey, 1, '#ffffff');
    }
  } else if (config.id === 'madara') {
    // Iconic Uchiha Gunbai war fan with crimson rim & tomoe!
    const fx = hx + cos * 20;
    const fy = hy + sin * 20;
    drawTaperedLimbPx(ctx, hx - cos * 9, hy - sin * 9, fx, fy, 1.8, 2.2, '#78350f', '#451a03', '#b45309');
    drawFilledCirclePx(ctx, fx, fy, 11, '#09090b');
    drawFilledCirclePx(ctx, fx, fy, 9, '#f1f5f9');
    drawFilledCirclePx(ctx, fx, fy, 7, '#cbd5e1');
    drawFilledCirclePx(ctx, fx + 1, fy - 1, 6, '#ffffff');
    drawFilledCirclePx(ctx, fx, fy, 3.2, '#dc2626');
    drawFilledCirclePx(ctx, fx + 3, fy - 3, 1.4, '#09090b');
    drawFilledCirclePx(ctx, fx - 3, fy + 3, 1.4, '#09090b');
  } else if (config.id === 'toji') {
    // Iconic pronged Inverted Spear of Heaven!
    const tx = hx + cos * 22;
    const ty = hy + sin * 22;
    drawTaperedLimbPx(ctx, hx - cos * 6, hy - sin * 6, hx, hy, 1.5, 1.5, '#7c2d12', '#431407', '#fb923c');
    px(ctx, hx - 2, hy - 3, 4, 6, '#facc15');
    drawSpikeLock(ctx, hx, hy, tx, ty, 3.2, '#38bdf8', '#e0f2fe', '#09090b');
    drawSpikeLock(ctx, hx + cos * 6, hy + sin * 6, hx + cos * 14 + nx * 7, hy + sin * 14 + ny * 7, 1.8, '#7dd3fc', '#ffffff');
  } else if (config.id === 'escanor') {
    // Divine Axe Rhitta: towering ornate golden single-bladed crescent battle-axe!
    drawTaperedLimbPx(ctx, hx - cos * 10, hy - sin * 10, ex, ey, 2.4, 2.2, '#92400e', '#451a03', '#facc15');
    const ax = hx + cos * 28;
    const ay = hy + sin * 28;
    drawFilledCirclePx(ctx, ax + nx * 9, ay + ny * 9, 10, '#f59e0b');
    drawFilledCirclePx(ctx, ax + nx * 10, ay + ny * 10, 7.5, '#fde047');
    drawFilledCirclePx(ctx, ax + nx * 6, ay + ny * 6, 4.5, '#fefce8');
    drawFilledCirclePx(ctx, ax - nx * 4, ay - ny * 4, 3.2, '#f59e0b');
    drawLinePixels(ctx, ax + nx * 16, ay + ny * 16, ax + nx * 20, ay + ny * 20, 2, '#ffffff');
  } else if (config.id === 'jinwoo') {
    // Kamish's Wrath: glowing violet-edged curved cursed dagger!
    drawTaperedLimbPx(ctx, hx - cos * 5, hy - sin * 5, hx, hy, 1.4, 1.4, '#1e1b4b', '#020617');
    drawSpikeLock(ctx, hx, hy, ex, ey, 3.0, '#7c3aed', '#f5d0fe', '#020617');
    drawLinePixels(ctx, hx + cos * 2, hy + sin * 2, hx + cos * 14, hy + sin * 14, 1.4, '#ffffff');
  } else if (config.id === 'rengoku') {
    // Flame Hashira Nichirin katana wreathed in blazing amber-crimson!
    const hiltX = hx - cos * 9;
    const hiltY = hy - sin * 9;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 1.5, 1.5, '#f8fafc', '#991b1b');
    drawFilledCirclePx(ctx, hx, hy, 4.5, '#ef4444');
    drawFilledCirclePx(ctx, hx, hy, 2.8, '#facc15');
    drawSpikeLock(ctx, hx, hy, ex, ey, 2.6, '#ea580c', '#fef08a', '#7f1d1d');
    drawLinePixels(ctx, hx + cos * 4, hy + sin * 4, ex, ey, 1.5, '#ffffff');
  } else {
    // Sleek sculpted katana (Sasuke Kusanagi / Yuta Cursed / Zoro Enma / Tanjiro Nichirin / Levi ODM / Aizen Kyoka)
    const hiltX = hx - cos * 9;
    const hiltY = hy - sin * 9;
    drawTaperedLimbPx(ctx, hiltX, hiltY, hx, hy, 1.4, 1.5, p.scarf, '#09090b');
    // Distinct ornate handguard (tsuba)
    drawLinePixels(
      ctx,
      hx + nx * 4,
      hy + ny * 4,
      hx - nx * 4,
      hy - ny * 4,
      2,
      config.id === 'zoro' ? '#eab308' : config.id === 'tanjiro' ? '#09090b' : config.id === 'aizen' ? '#c084fc' : '#e2e8f0'
    );
    const bladeCol =
      config.id === 'tanjiro'
        ? formLevel >= 1
          ? '#ef4444'
          : '#334155'
        : p.weaponBlade;
    drawSpikeLock(
      ctx,
      hx,
      hy,
      ex,
      ey,
      config.id === 'levi' ? 1.8 : 2.2,
      bladeCol,
      config.id === 'tanjiro' && formLevel >= 1 ? '#fef08a' : '#ffffff',
      '#09090b'
    );
    const energy =
      config.id === 'zoro'
        ? formLevel >= 1
          ? '#4ade80'
          : '#a855f7'
        : config.id === 'yuta'
          ? '#f472b6'
          : formLevel >= 1 || pose.weaponStyle === 'slash' || pose.weaponStyle === 'thrust'
            ? p.accentBright
            : p.weaponEdge;
    drawLinePixels(ctx, hx + cos * 2 - nx, hy + sin * 2 - ny, ex, ey, 1.5, energy);
    drawLinePixels(ctx, hx + cos * 4 - nx, hy + sin * 4 - ny, ex, ey, 0.9, '#ffffff');
  }
}

function drawFighterPoseToBuffer(
  ctx: CanvasRenderingContext2D,
  config: FighterConfig,
  state: FighterState,
  frame: number,
  formLevel: 0 | 1 | 2
) {
  ctx.clearRect(0, 0, BUF_W, BUF_H);
  const p = config.palette;
  const pose = computePose(config, state, frame);
  const activeForm = getActiveForm(config, formLevel);
  const sway = Math.sin(frame * 0.14) * (state === 'walk' || state === 'dash' || state === 'backdash' ? 5 : 2);

  const ox = ORIGIN_X;
  const oy = ORIGIN_Y;
  const hipX = ox + pose.torsoX;
  const hipY = oy + pose.torsoY;
  const shoulderX = hipX + pose.lean;
  const shoulderY = hipY - 13;
  const headX = ox + pose.headX;
  const headY = oy + pose.headY - 1;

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

  const bareArms =
    config.id === 'goku' ||
    config.id === 'luffy' ||
    config.id === 'sukuna' ||
    config.id === 'toji' ||
    config.id === 'broly';
  const armBase = bareArms ? p.skin : config.id === 'vegeta' ? '#1d4ed8' : config.id === 'saitama' ? '#facc15' : p.primary;
  const armShadow = bareArms ? p.skinShadow : config.id === 'vegeta' ? '#1e3a8a' : config.id === 'saitama' ? '#ca8a04' : p.primaryShadow;
  const armHi = bareArms ? shadeHex(p.skin, 1.12) : shadeHex(armBase, 1.24);

  const legBack =
    config.id === 'goku' || config.id === 'naruto' ? p.primaryShadow : config.id === 'saitama' ? '#ca8a04' : p.secondaryShadow;
  const legFront = config.id === 'goku' || config.id === 'naruto' ? p.primary : config.id === 'saitama' ? '#facc15' : p.secondary;
  const legHi = shadeHex(legFront, 1.28);

  // Back billowing cloak / coat tail layer
  if (
    config.id === 'itachi' ||
    config.id === 'ichigo' ||
    config.id === 'zoro' ||
    config.id === 'madara' ||
    config.id === 'tanjiro' ||
    config.id === 'levi' ||
    config.id === 'saitama' ||
    config.id === 'aizen'
  ) {
    const tailCol =
      config.id === 'zoro' || config.id === 'levi'
        ? '#14532d'
        : config.id === 'madara'
          ? '#7f1d1d'
          : config.id === 'tanjiro'
            ? '#059669'
            : config.id === 'saitama' || config.id === 'aizen'
              ? '#f8fafc'
              : '#09090b';
    drawQuadPx(
      ctx,
      hipX - 8, hipY - 2,
      hipX + 5, hipY - 2,
      hipX + 2 + sway * 0.4, hipY + (config.id === 'saitama' ? 17 : 14),
      hipX - (config.id === 'saitama' ? 19 : 15) + sway, hipY + (config.id === 'saitama' ? 18 : 15),
      tailCol
    );
    if (config.id === 'saitama') {
      drawLinePixels(ctx, hipX - 15 + sway, hipY + 15, hipX + 1 + sway * 0.4, hipY + 13, 1.6, '#cbd5e1');
    }
    if (config.id === 'tanjiro') {
      px(ctx, hipX - 10 + sway * 0.6, hipY + 6, 4, 4, '#09090b');
      px(ctx, hipX - 4 + sway * 0.5, hipY + 10, 4, 4, '#09090b');
    }
  }

  // Back arm (2-segment tapered bicep -> forearm + sculpted fist)
  drawTaperedLimbPx(ctx, shoulderX - 3, shoulderY + 2, bElbowX, bElbowY, 3.2, 2.5, armShadow, shadeHex(armShadow, 0.8));
  drawTaperedLimbPx(ctx, bElbowX, bElbowY, backHandX, backHandY, 2.5, 2.0, armShadow, shadeHex(armShadow, 0.78));
  drawFilledCirclePx(
    ctx,
    backHandX,
    backHandY,
    config.id === 'saitama' ? 3.2 : 2.6,
    config.id === 'vegeta' ? '#cbd5e1' : config.id === 'saitama' ? '#b91c1c' : p.skinShadow
  );

  // Back leg (2-segment thigh -> calf + sculpted boot/sandal)
  const isBaggy =
    config.id === 'toji' ||
    config.id === 'gojo' ||
    config.id === 'sukuna' ||
    config.id === 'ichigo' ||
    config.id === 'aizen' ||
    config.id === 'broly';
  drawTaperedLimbPx(ctx, hipX - 2, hipY + 2, bKneeX, bKneeY, isBaggy ? 5 : 4.2, isBaggy ? 4.3 : 3.2, legBack, shadeHex(legBack, 0.76));
  drawTaperedLimbPx(ctx, bKneeX, bKneeY, backFootX, backFootY - 4, isBaggy ? 4.1 : 3.1, 2.3, legBack, shadeHex(legBack, 0.76));
  drawShoePx(
    ctx,
    backFootX,
    backFootY,
    config.id === 'vegeta' ? '#e2e8f0' : config.id === 'goku' ? '#1e3a8a' : config.id === 'saitama' ? '#dc2626' : p.outline,
    config.id === 'goku' ? '#ca8a04' : config.id === 'saitama' ? '#991b1b' : '#334155',
    config.id === 'vegeta' ? '#eab308' : config.id === 'goku' ? '#eab308' : config.id === 'saitama' ? '#fca5a5' : '#475569',
    config.id === 'goku' || config.id === 'vegeta' || config.id === 'saitama',
    config.id === 'naruto' || config.id === 'sasuke' || config.id === 'itachi' ? p.skinShadow : undefined
  );

  // Front leg (sculpted thigh -> calf with directional cel highlight + distinct footwear)
  drawTaperedLimbPx(ctx, hipX + 3, hipY + 2, fKneeX, fKneeY, isBaggy ? 5.2 : 4.5, isBaggy ? 4.5 : 3.4, legFront, legBack, legHi);
  drawTaperedLimbPx(ctx, fKneeX, fKneeY, frontFootX, frontFootY - 4, isBaggy ? 4.2 : 3.3, 2.5, legFront, legBack, legHi);
  drawShoePx(
    ctx,
    frontFootX,
    frontFootY,
    config.id === 'vegeta' ? '#f8fafc' : config.id === 'goku' ? '#1d4ed8' : config.id === 'luffy' ? '#78350f' : '#18181b',
    config.id === 'goku' || config.id === 'vegeta' ? '#facc15' : config.id === 'luffy' ? '#d97706' : '#64748b',
    config.id === 'goku' ? '#ef4444' : config.id === 'vegeta' ? '#eab308' : config.id === 'luffy' ? '#fef08a' : '#e2e8f0',
    config.id === 'goku' || config.id === 'vegeta',
    config.id === 'naruto' || config.id === 'sasuke' || config.id === 'itachi' ? p.skin : undefined
  );
  // Luffy rolled shorts fluffy white cuff!
  if (config.id === 'luffy') {
    px(ctx, fKneeX - 4, fKneeY - 1, 8, 3, '#f8fafc');
    px(ctx, bKneeX - 3, bKneeY - 1, 7, 3, '#e2e8f0');
  }

  // Flared front skirts / Akatsuki cloak / shihakusho hakama / Sasuke purple rope apron
  if (config.id === 'itachi' || config.id === 'ichigo' || config.id === 'sukuna' || config.id === 'sasuke') {
    const skMain = config.id === 'sasuke' ? '#312e81' : p.primary;
    const skDark = config.id === 'sasuke' ? '#1e1b4b' : p.primaryShadow;
    drawQuadPx(
      ctx,
      hipX - 8, hipY - 2,
      hipX + 8, hipY - 2,
      hipX + 11 - sway * 0.25, hipY + 13,
      hipX - 13 + sway, hipY + 14,
      skMain
    );
    drawQuadPx(
      ctx,
      hipX - 8, hipY - 2,
      hipX - 1, hipY - 2,
      hipX - 4 + sway * 0.6, hipY + 13,
      hipX - 13 + sway, hipY + 14,
      skDark
    );
    if (config.id === 'itachi') {
      // Crisp white-rimmed Akatsuki red cloud!
      drawFilledCirclePx(ctx, hipX + 1, hipY + 6, 3.6, '#f8fafc');
      drawFilledCirclePx(ctx, hipX + 4, hipY + 7, 2.4, '#f8fafc');
      drawFilledCirclePx(ctx, hipX + 1, hipY + 6, 2.2, '#dc2626');
      drawFilledCirclePx(ctx, hipX + 4, hipY + 7, 1.4, '#ef4444');
    } else if (config.id === 'sukuna') {
      drawLinePixels(ctx, hipX - 11 + sway, hipY + 12, hipX + 10 - sway * 0.25, hipY + 11, 2, '#991b1b');
    } else if (config.id === 'ichigo') {
      // Crisp split shihakusho bottom edge
      drawTriPx(ctx, hipX + 2, hipY + 5, hipX + 6, hipY + 13, hipX - 1, hipY + 13, '#09090b');
    }
  }

  // Yuta: diagonal back katana scabbard
  if (config.id === 'yuta') {
    drawTaperedLimbPx(ctx, shoulderX - 11, shoulderY - 9, hipX + 9, hipY + 4, 2, 1.6, '#09090b', '#09090b', '#f8fafc');
  }

  // Athletic V-taper cel-shaded torso (wider sculpted shoulders -> trim waist)
  const torsoMain = config.id === 'luffy' || config.id === 'sukuna' || config.id === 'zoro' ? p.skin : p.primary;
  const torsoShade = config.id === 'luffy' || config.id === 'sukuna' || config.id === 'zoro' ? p.skinShadow : p.primaryShadow;
  const torsoHi = shadeHex(torsoMain, 1.24);
  drawQuadPx(
    ctx,
    shoulderX - 9, shoulderY - 2,
    shoulderX + 9, shoulderY - 2,
    hipX + 6, hipY + 1,
    hipX - 6, hipY + 1,
    torsoMain
  );
  // Left shadow plane
  drawQuadPx(
    ctx,
    shoulderX - 9, shoulderY - 2,
    shoulderX - 1, shoulderY - 2,
    hipX - 1, hipY + 1,
    hipX - 6, hipY + 1,
    torsoShade
  );
  // Crisp right-edge rim light
  drawLinePixels(ctx, shoulderX + 8, shoulderY - 1, hipX + 5, hipY, 1.5, activeForm ? activeForm.auraBright : torsoHi);

  // Signature anime costumes & chest details
  if (config.id === 'goku') {
    // Deep blue gi undershirt V-neck + crisp orange gi lapel crease
    drawTriPx(ctx, shoulderX - 4, shoulderY - 2, shoulderX + 5, shoulderY - 2, shoulderX + 2, shoulderY + 6, p.secondary);
    drawLinePixels(ctx, shoulderX - 4, shoulderY - 1, shoulderX + 2, shoulderY + 6, 1.4, p.primaryShadow);
    px(ctx, shoulderX + 3, shoulderY + 2, 3, 2, '#1e3a8a'); // kanji seal patch
    px(ctx, shoulderX + 4, shoulderY + 2, 1, 1, '#f8fafc');
  } else if (config.id === 'gojo' || config.id === 'megumi') {
    // Sleek fitted Jujutsu Tech high-collar jacket + gold swirl buttons
    drawQuadPx(ctx, shoulderX - 6, shoulderY - 6, shoulderX + 7, shoulderY - 6, shoulderX + 8, shoulderY, shoulderX - 7, shoulderY, p.primary);
    px(ctx, shoulderX - 5, shoulderY - 5, 11, 1, '#64748b');
    drawLinePixels(ctx, shoulderX + 1, shoulderY - 2, hipX + 1, hipY, 1.4, '#09090b');
    px(ctx, shoulderX + 3, shoulderY + 1, 2, 2, '#facc15');
    px(ctx, shoulderX + 2, shoulderY + 6, 2, 2, '#facc15');
  } else if (config.id === 'luffy') {
    // Open crimson captain vest wings + sculpted X chest scar
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 2, shoulderX - 2, shoulderY - 2, hipX - 2, hipY + 1, hipX - 7, hipY + 1, p.primary);
    drawQuadPx(ctx, shoulderX + 4, shoulderY - 2, shoulderX + 9, shoulderY - 2, hipX + 7, hipY + 1, hipX + 3, hipY + 1, p.primary);
    drawLinePixels(ctx, shoulderX - 1, shoulderY + 2, shoulderX + 3, shoulderY + 7, 1.3, '#9a3412');
    drawLinePixels(ctx, shoulderX + 3, shoulderY + 2, shoulderX - 1, shoulderY + 7, 1.3, '#9a3412');
    px(ctx, shoulderX - 5, shoulderY + 1, 2, 2, '#facc15');
    px(ctx, shoulderX - 5, shoulderY + 5, 2, 2, '#facc15');
  } else if (config.id === 'itachi') {
    // Flared Akatsuki crimson-lined high collar + vivid cloud
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 7, shoulderX + 8, shoulderY - 7, shoulderX + 9, shoulderY, shoulderX - 9, shoulderY, '#09090b');
    drawLinePixels(ctx, shoulderX - 7, shoulderY - 5, shoulderX + 7, shoulderY - 5, 2, '#dc2626');
    drawFilledCirclePx(ctx, shoulderX + 1, shoulderY + 5, 3.2, '#f8fafc');
    drawFilledCirclePx(ctx, shoulderX + 1, shoulderY + 5, 2, '#dc2626');
  } else if (config.id === 'yuta') {
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 4, shoulderX + 8, shoulderY - 4, hipX + 6, hipY, hipX - 6, hipY, '#f8fafc');
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 4, shoulderX - 2, shoulderY - 4, hipX - 2, hipY, hipX - 6, hipY, '#cbd5e1');
    drawLinePixels(ctx, shoulderX + 2, shoulderY - 2, hipX + 2, hipY, 1.6, '#0f172a');
    px(ctx, shoulderX + 4, shoulderY + 2, 2, 2, '#facc15');
  } else if (config.id === 'sukuna') {
    // Sculpted bare torso + bold Ryomen Sukuna tribal tattoos
    px(ctx, shoulderX - 7, shoulderY, 5, 2, '#09090b');
    px(ctx, shoulderX + 2, shoulderY + 1, 6, 2, '#09090b');
    px(ctx, shoulderX - 4, shoulderY + 4, 3, 2, '#09090b');
    px(ctx, shoulderX + 1, shoulderY + 5, 5, 2, '#09090b');
    drawLinePixels(ctx, shoulderX - 8, shoulderY - 1, hipX - 6, hipY, 2.2, '#18181b');
  } else if (config.id === 'ichigo') {
    // Crisp shihakusho white inner collar + diagonal crimson strap
    drawTriPx(ctx, shoulderX - 4, shoulderY - 2, shoulderX + 4, shoulderY - 2, shoulderX, shoulderY + 5, '#f8fafc');
    drawLinePixels(ctx, shoulderX - 7, shoulderY - 2, hipX + 5, hipY, 2.6, '#dc2626');
    px(ctx, shoulderX - 1, shoulderY + 3, 3, 2, '#e2e8f0');
  } else if (config.id === 'sasuke') {
    drawQuadPx(ctx, shoulderX - 7, shoulderY - 5, shoulderX + 7, shoulderY - 5, shoulderX + 7, shoulderY + 1, shoulderX - 7, shoulderY + 1, '#f8fafc');
    drawTriPx(ctx, shoulderX - 3, shoulderY - 1, shoulderX + 4, shoulderY - 1, shoulderX + 1, shoulderY + 6, p.skin);
  } else if (config.id === 'yuji') {
    // Jujutsu Tech uniform + vibrant crimson hoodie collar & front zipper
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 2, shoulderX + 8, shoulderY - 2, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#1e293b');
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 6, shoulderX + 8, shoulderY - 6, shoulderX + 8, shoulderY, shoulderX - 8, shoulderY, '#dc2626');
    drawLinePixels(ctx, shoulderX - 6, shoulderY - 4, shoulderX + 6, shoulderY - 4, 2, '#ef4444');
    px(ctx, shoulderX + 2, shoulderY + 3, 2, 2, '#facc15');
  } else if (config.id === 'zoro') {
    // Open emerald coat + diagonal chest scar + green haramaki waist wrap
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 2, shoulderX - 2, shoulderY - 2, hipX - 2, hipY + 1, hipX - 7, hipY + 1, '#14532d');
    drawQuadPx(ctx, shoulderX + 4, shoulderY - 2, shoulderX + 9, shoulderY - 2, hipX + 7, hipY + 1, hipX + 3, hipY + 1, '#166534');
    drawLinePixels(ctx, shoulderX - 2, shoulderY, shoulderX + 4, shoulderY + 9, 1.5, '#9a3412');
    px(ctx, hipX - 6, hipY - 3, 13, 5, '#22c55e');
  } else if (config.id === 'vegeta') {
    // Sculpted white & gold Saiyan battle armor with flared pauldrons!
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 3, shoulderX + 8, shoulderY - 3, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#f8fafc');
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 3, shoulderX + 8, shoulderY - 3, shoulderX + 6, shoulderY + 2, shoulderX - 6, shoulderY + 2, '#eab308');
    drawTriPx(ctx, shoulderX - 13, shoulderY - 4, shoulderX - 6, shoulderY - 4, shoulderX - 7, shoulderY + 3, '#facc15');
    drawTriPx(ctx, shoulderX + 13, shoulderY - 4, shoulderX + 6, shoulderY - 4, shoulderX + 7, shoulderY + 3, '#eab308');
    px(ctx, hipX - 5, hipY - 4, 11, 5, '#1d4ed8');
  } else if (config.id === 'madara') {
    // Layered Sengoku crimson samurai chest & shoulder plates
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 3, shoulderX + 9, shoulderY - 3, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#b91c1c');
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 3, shoulderX - 2, shoulderY - 3, hipX - 2, hipY + 1, hipX - 6, hipY + 1, '#7f1d1d');
    px(ctx, shoulderX - 7, shoulderY + 1, 14, 1.5, '#09090b');
    px(ctx, shoulderX - 6, shoulderY + 5, 13, 1.5, '#09090b');
    drawQuadPx(ctx, shoulderX - 13, shoulderY - 4, shoulderX - 6, shoulderY - 4, shoulderX - 6, shoulderY + 4, shoulderX - 12, shoulderY + 3, '#dc2626');
    drawQuadPx(ctx, shoulderX + 6, shoulderY - 4, shoulderX + 13, shoulderY - 4, shoulderX + 12, shoulderY + 3, shoulderX + 6, shoulderY + 4, '#b91c1c');
  } else if (config.id === 'toji') {
    // Athletic black compression tee + coiled white Inventory Curse worm scarf!
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 2, shoulderX + 8, shoulderY - 2, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#18181b');
    drawLinePixels(ctx, shoulderX - 2, shoulderY + 3, shoulderX + 5, shoulderY + 3, 1, '#3f3f46'); // sculpted pec highlight
    drawTaperedLimbPx(ctx, shoulderX - 8, shoulderY - 3, shoulderX + 8, shoulderY - 2, 3.2, 2.8, '#e2e8f0', '#94a3b8', '#f8fafc');
    drawFilledCirclePx(ctx, shoulderX + 6, shoulderY - 2, 2.8, '#cbd5e1');
    px(ctx, shoulderX + 7, shoulderY - 3, 1, 1, '#a855f7');
  } else if (config.id === 'tanjiro') {
    // Black Demon Slayer uniform + green/black checkered haori!
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 2, shoulderX + 8, shoulderY - 2, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#18181b');
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 2, shoulderX - 2, shoulderY - 2, hipX - 2, hipY + 1, hipX - 7, hipY + 1, '#10b981');
    drawQuadPx(ctx, shoulderX + 4, shoulderY - 2, shoulderX + 9, shoulderY - 2, hipX + 7, hipY + 1, hipX + 3, hipY + 1, '#10b981');
    px(ctx, shoulderX - 8, shoulderY, 3, 3, '#09090b');
    px(ctx, shoulderX - 5, shoulderY + 4, 3, 3, '#09090b');
    px(ctx, shoulderX + 5, shoulderY + 1, 3, 3, '#09090b');
    px(ctx, shoulderX + 3, shoulderY + 5, 3, 3, '#09090b');
  } else if (config.id === 'levi') {
    // Survey Corps cropped brown jacket + white cravat + dark green cloak shoulders
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 2, shoulderX + 8, shoulderY - 2, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#78350f');
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 4, shoulderX + 9, shoulderY - 4, shoulderX + 8, shoulderY + 2, shoulderX - 8, shoulderY + 2, '#166534');
    drawTriPx(ctx, shoulderX - 2, shoulderY - 3, shoulderX + 4, shoulderY - 3, shoulderX + 1, shoulderY + 5, '#f8fafc');
    drawLinePixels(ctx, shoulderX - 6, shoulderY + 1, hipX + 5, hipY, 1.4, '#18181b');
  } else if (config.id === 'saitama') {
    // Iconic yellow hero jumpsuit + red cape clasp buttons + black belt
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 2, shoulderX + 8, shoulderY - 2, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#facc15');
    drawLinePixels(ctx, shoulderX + 1, shoulderY, hipX + 1, hipY, 1.4, '#ca8a04');
    drawFilledCirclePx(ctx, shoulderX - 4, shoulderY - 2, 2, '#18181b');
    drawFilledCirclePx(ctx, shoulderX + 4, shoulderY - 2, 2, '#18181b');
    px(ctx, hipX - 6, hipY - 2, 12, 3, '#18181b');
    px(ctx, hipX - 1, hipY - 2, 4, 3, '#eab308');
  } else if (config.id === 'broly') {
    // Bare muscular Saiyan chest with diagonal scar + green pelt waist wrap
    drawQuadPx(ctx, shoulderX - 10, shoulderY - 3, shoulderX + 10, shoulderY - 3, hipX + 7, hipY + 1, hipX - 7, hipY + 1, p.skin);
    drawLinePixels(ctx, shoulderX - 4, shoulderY, shoulderX + 5, shoulderY + 9, 1.6, '#9a3412');
    px(ctx, shoulderX - 6, shoulderY + 4, 12, 1, p.skinShadow);
    drawQuadPx(ctx, hipX - 8, hipY - 4, hipX + 8, hipY - 4, hipX + 9, hipY + 5, hipX - 9, hipY + 5, '#15803d');
    px(ctx, hipX - 6, hipY - 3, 12, 2, '#4ade80');
  } else if (config.id === 'aizen') {
    // Crisp white Shinigami coat + dark indigo sash
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 3, shoulderX + 8, shoulderY - 3, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#f8fafc');
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 3, shoulderX - 2, shoulderY - 3, hipX - 2, hipY + 1, hipX - 6, hipY + 1, '#cbd5e1');
    drawLinePixels(ctx, shoulderX - 3, shoulderY - 2, shoulderX + 3, shoulderY + 7, 1.8, '#1e1b4b');
    px(ctx, hipX - 6, hipY - 2, 12, 3, '#312e81');
  } else if (config.id === 'killua') {
    // White turtleneck + deep navy short-sleeve V-shirt
    drawQuadPx(ctx, shoulderX - 7, shoulderY - 3, shoulderX + 7, shoulderY - 3, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#f8fafc');
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 1, shoulderX + 8, shoulderY - 1, hipX + 6, hipY + 1, hipX - 6, hipY + 1, '#1e3a8a');
    drawTriPx(ctx, shoulderX - 3, shoulderY - 2, shoulderX + 4, shoulderY - 2, shoulderX + 1, shoulderY + 5, '#f8fafc');
  } else if (config.id === 'jinwoo') {
    // Long obsidian Shadow Monarch trench coat with glowing violet lapel trim
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 3, shoulderX + 9, shoulderY - 3, hipX + 8, hipY + 3, hipX - 8, hipY + 3, '#09090b');
    drawLinePixels(ctx, shoulderX - 2, shoulderY - 2, shoulderX + 3, shoulderY + 9, 2, '#8b5cf6');
    drawLinePixels(ctx, shoulderX + 3, shoulderY - 2, shoulderX + 1, shoulderY + 9, 1.4, '#e9d5ff');
    px(ctx, hipX - 7, hipY - 2, 14, 3, '#1e1b4b');
  } else if (config.id === 'rengoku') {
    // White Demon Slayer flame haori with jagged crimson-orange hem over black uniform!
    drawQuadPx(ctx, shoulderX - 9, shoulderY - 3, shoulderX + 9, shoulderY - 3, hipX + 8, hipY + 2, hipX - 8, hipY + 2, '#f8fafc');
    drawQuadPx(ctx, shoulderX - 3, shoulderY - 2, shoulderX + 3, shoulderY - 2, hipX + 2, hipY + 1, hipX - 2, hipY + 1, '#18181b');
    drawQuadPx(ctx, hipX - 8, hipY - 3, hipX + 8, hipY - 3, hipX + 9, hipY + 3, hipX - 9, hipY + 3, '#ea580c');
    px(ctx, hipX - 7, hipY - 1, 14, 2, '#facc15');
    px(ctx, shoulderX - 2, shoulderY - 1, 4, 2, '#facc15');
  } else if (config.id === 'escanor') {
    // Heavy golden Lion Sin armor pauldrons + dark brown waistcoat + crimson sash
    drawQuadPx(ctx, shoulderX - 10, shoulderY - 4, shoulderX + 10, shoulderY - 4, hipX + 8, hipY + 2, hipX - 8, hipY + 2, '#eab308');
    drawQuadPx(ctx, shoulderX - 6, shoulderY - 2, shoulderX + 6, shoulderY - 2, hipX + 5, hipY + 1, hipX - 5, hipY + 1, '#78350f');
    drawFilledCirclePx(ctx, shoulderX - 9, shoulderY - 2, 4.5, '#facc15');
    drawFilledCirclePx(ctx, shoulderX + 9, shoulderY - 2, 4.5, '#facc15');
    px(ctx, hipX - 7, hipY - 2, 14, 3, '#dc2626');
  } else {
    // Naruto zippered orange-black Hokage/Shippuden jacket
    drawQuadPx(ctx, shoulderX - 8, shoulderY - 3, shoulderX + 8, shoulderY - 3, shoulderX + 7, shoulderY + 2, shoulderX - 7, shoulderY + 2, '#0f172a');
    drawLinePixels(ctx, shoulderX + 1, shoulderY, hipX + 1, hipY, 1.6, '#facc15');
  }

  // Sculpted waist obi / sash / braided purple rope
  const obiCol = config.id === 'sasuke' ? '#7e22ce' : p.scarf;
  const obiShade = config.id === 'sasuke' ? '#581c87' : p.scarfShadow;
  drawQuadPx(ctx, hipX - 7, hipY - 3, hipX + 7, hipY - 3, hipX + 8, hipY + 1, hipX - 8, hipY + 1, obiCol);
  px(ctx, hipX - 7, hipY - 1, 15, 2, obiShade);
  if (config.id === 'sasuke') {
    drawFilledCirclePx(ctx, hipX - 9, hipY - 2, 3.2, '#a855f7');
    drawFilledCirclePx(ctx, hipX - 9, hipY - 2, 1.2, '#d8b4fe');
  } else if (config.id === 'goku' || config.id === 'luffy') {
    drawSpikeLock(ctx, hipX - 4, hipY, hipX - 14 + sway, hipY + 7, 2.5, obiCol, shadeHex(obiCol, 1.25));
  }

  // Sculpted head & layered spiky anime hair
  drawHeadAndHair(ctx, config, headX, headY, formLevel, pose.eyeGlint);

  // Front arm (2-segment shoulder -> elbow -> wrist with bicep taper & cuff/glove!)
  drawTaperedLimbPx(ctx, shoulderX + 3, shoulderY + 2, fElbowX, fElbowY, 3.5, 2.8, armBase, armShadow, armHi);
  drawTaperedLimbPx(ctx, fElbowX, fElbowY, frontHandX, frontHandY, 2.7, 2.2, armBase, armShadow, armHi);
  drawFilledCirclePx(ctx, frontHandX, frontHandY, 2.8, config.id === 'vegeta' ? '#f8fafc' : p.skin);
  px(ctx, frontHandX - 1, frontHandY - 2, 2, 1, config.id === 'vegeta' ? '#ffffff' : shadeHex(p.skin, 1.14));

  // Signature wrist gear
  if (config.id === 'goku') drawLinePixels(ctx, frontHandX - 3, frontHandY, frontHandX, frontHandY, 4.5, p.secondary);
  if (config.id === 'yuji') drawLinePixels(ctx, frontHandX - 3, frontHandY, frontHandX, frontHandY, 4, '#dc2626');
  if (config.id === 'sukuna') drawLinePixels(ctx, frontHandX - 2, frontHandY, frontHandX - 1, frontHandY, 4.5, '#09090b');

  // Live crackling fist VFX (Chidori & Black Flash)
  if (config.id === 'sasuke' && (state === 'skill1' || state === 'm1_4' || formLevel === 2)) {
    const spX = frontHandX + 2;
    const spY = frontHandY;
    drawFilledCirclePx(ctx, spX, spY, 5.5, '#38bdf8');
    drawFilledCirclePx(ctx, spX, spY, 2.5, '#ffffff');
    drawLinePixels(ctx, spX, spY, spX + Math.sin(frame * 1.4) * 10, spY + Math.cos(frame * 1.7) * 9, 1.5, '#e0f2fe');
  }
  if (config.id === 'yuji' && (state === 'skill1' || state === 'skill2' || state === 'm1_4' || formLevel >= 1)) {
    const spX = frontHandX + 2;
    const spY = frontHandY;
    drawFilledCirclePx(ctx, spX, spY, 5.8, '#09090b');
    drawFilledCirclePx(ctx, spX, spY, 3.2, '#ef4444');
    drawLinePixels(ctx, spX, spY, spX + Math.sin(frame * 1.8) * 12, spY + Math.cos(frame * 1.5) * 10, 2, '#ef4444');
    drawLinePixels(ctx, spX, spY, spX - Math.cos(frame * 1.3) * 10, spY + Math.sin(frame * 2.1) * 9, 1.5, '#09090b');
  }

  drawWeapon(ctx, config, frontHandX, frontHandY, pose, formLevel);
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
  const baseShadowW = config.id === 'mahoraga' ? 54 : 36;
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
  } else if ((config.id === 'naruto' || config.id === 'madara') && formLevel === 2 && state !== 'ko') {
    // Orbiting Truth-Seeking Orbs behind Naruto Baryon / Madara Six Paths!
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const ang = nowT * 0.7 + (i * Math.PI) / 4 - Math.PI * 0.95;
      const ox = rx - facing * 4 + Math.cos(ang) * 24;
      const oy = ry - 34 + Math.sin(ang) * 20;
      drawFilledCirclePx(ctx, ox, oy, 3.5, '#09090b');
      px(ctx, ox - 1, oy - 1, 2, 2, config.id === 'madara' ? '#e879f9' : '#fde047');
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
  } else {
    // Standard 15 anime legends sculpted sprite pipeline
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
      drawScarfRibbon(ctx, fighter.ribbon, config.palette.scarf, config.palette.scarfShadow, config.palette.outline);
    }

    drawFighterPoseToBuffer(spriteCtx, config, state, stateFrame, formLevel);

    const activeForm = getActiveForm(config, formLevel);
    if (flashFrames === 0 && activeForm) {
      // Crisp glowing aura rim around transformed silhouettes!
      outlineCtx.globalCompositeOperation = 'source-over';
      outlineCtx.clearRect(0, 0, BUF_W, BUF_H);
      outlineCtx.drawImage(spriteBuf, 0, 0);
      outlineCtx.globalCompositeOperation = 'source-in';
      outlineCtx.fillStyle = activeForm.auraBright;
      outlineCtx.fillRect(0, 0, BUF_W, BUF_H);
      outlineCtx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = 0.26 + Math.sin(stateFrame * 0.25) * 0.1;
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
    outlineCtx.fillStyle = flashFrames > 0 ? '#ffffff' : config.palette.outline;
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

export function drawSummon(ctx: CanvasRenderingContext2D, s: SummonRuntime) {
  const rx = Math.round(s.x);
  const ry = Math.round(s.y);
  const fade = Math.min(1, s.life / 30);
  const bob = Math.round(Math.sin(s.frame * 0.14) * 3);
  const atkProg = s.attackAnim > 0 ? 1 - s.attackAnim / 14 : 0;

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
      0.95,
      s.brightColor
    );
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.translate(rx, ry);
  ctx.scale(s.facing, 1);

  if (s.kind === 'rika') {
    // Huge haunting Queen of Curses Rika Orimoto!
    const fy = -20 + bob;
    // Swirling magenta cursed aura behind
    ctx.fillStyle = 'rgba(236,72,153,0.22)';
    drawFilledCirclePx(ctx, -2, -46 + fy, 34, 'rgba(236,72,153,0.22)');
    ctx.fillStyle = 'rgba(131,24,67,0.3)';
    drawFilledCirclePx(ctx, -2, -44 + fy, 25, 'rgba(131,24,67,0.3)');

    // Trailing jagged cursed ectoplasm tail wisps
    for (let i = -2; i <= 2; i++) {
      const sway = Math.sin(s.frame * 0.16 + i * 1.1) * 5;
      drawLinePixels(ctx, i * 6, -24 + fy, i * 9 - 8 + sway, 4 + fy * 0.3, 6, '#0f172a');
      drawLinePixels(ctx, i * 6, -24 + fy, i * 9 - 6 + sway, -2 + fy * 0.3, 2, '#ec4899');
    }

    // Wild flowing dark hair/mane spikes framing the skull face
    px(ctx, -24, -76 + fy, 36, 34, '#09090b');
    for (let i = 0; i < 6; i++) {
      const sp = Math.sin(s.frame * 0.12 + i) * 3;
      drawLinePixels(ctx, -18, -68 + fy + i * 5, -34 + sp, -60 + fy + i * 7, 5, '#09090b');
    }

    // Broad spectral hunched shoulders & torso
    px(ctx, -20, -48 + fy, 38, 30, '#09090b');
    px(ctx, -18, -46 + fy, 34, 26, '#e2e8f0');
    px(ctx, -18, -46 + fy, 11, 26, '#94a3b8');

    // Armored skull-mask face with terrifying grin
    px(ctx, -14, -70 + fy, 30, 26, '#09090b');
    px(ctx, -12, -68 + fy, 26, 22, '#f8fafc');
    px(ctx, -12, -68 + fy, 7, 22, '#cbd5e1');
    // Hair tendrils drooping over top of face
    px(ctx, -10, -70 + fy, 24, 6, '#09090b');
    px(ctx, -2, -66 + fy, 4, 9, '#09090b');

    // Haunting glowing magenta cyclops eye + light cross!
    px(ctx, 1, -59 + fy, 11, 7, '#09090b');
    px(ctx, 2, -58 + fy, 9, 5, '#ec4899');
    px(ctx, 5, -57 + fy, 4, 3, '#ffffff');
    ctx.strokeStyle = '#fbcfe8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(7, -64 + fy);
    ctx.lineTo(7, -48 + fy);
    ctx.stroke();

    // Jagged grinning teeth jaw
    px(ctx, -2, -49 + fy, 16, 5, '#09090b');
    for (let tx = 0; tx < 14; tx += 4) {
      px(ctx, tx, -48 + fy, 2, 3, '#f8fafc');
    }

    // Back clawed spectral arm
    drawLinePixels(ctx, -12, -38 + fy, -24, -22 + fy, 9, '#09090b');
    drawLinePixels(ctx, -12, -38 + fy, -24, -22 + fy, 6, '#cbd5e1');

    // Huge oversized clawed swipe arm!
    const ext = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 28 : 4;
    drawLinePixels(ctx, 10, -38 + fy, 24 + ext, -32 + fy, 12, '#09090b');
    drawLinePixels(ctx, 10, -38 + fy, 24 + ext, -32 + fy, 8, '#f8fafc');
    // Sharp glowing claws
    for (let cy = -6; cy <= 6; cy += 4) {
      drawLinePixels(ctx, 24 + ext, -32 + fy + cy * 0.4, 34 + ext, -35 + fy + cy, 3, '#09090b');
      drawLinePixels(ctx, 24 + ext, -32 + fy + cy * 0.4, 33 + ext, -35 + fy + cy, 1.5, '#f472b6');
    }
    if (s.attackAnim > 0) {
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(14 + ext * 0.5, -34 + fy, 26, -1.0, 0.9);
      ctx.stroke();
    }
  } else if (s.kind === 'susanoo_purple' || s.kind === 'susanoo_red') {
    // Towering Armored Samurai Tengu Susanoo!
    const isRed = s.kind === 'susanoo_red';
    const c = s.color;
    const b = s.brightColor;
    const dark = isRed ? '#450a0a' : '#1e1b4b';
    ctx.globalAlpha = fade * 0.92;

    // Sweeping flared chakra wings behind back!
    const wingFlap = Math.sin(s.frame * 0.1) * 5;
    for (let w = 0; w < 3; w++) {
      drawLinePixels(ctx, -12, -52 + bob, -46 - w * 6, -78 + w * 14 + wingFlap, 9, dark);
      drawLinePixels(ctx, -12, -52 + bob, -44 - w * 6, -78 + w * 14 + wingFlap, 5, c);
      drawLinePixels(ctx, -12, -52 + bob, -42 - w * 6, -79 + w * 14 + wingFlap, 2, b);
    }

    // Glowing inner chakra ribcage torso core
    px(ctx, -22, -62 + bob, 44, 42, '#09090b');
    px(ctx, -20, -60 + bob, 40, 38, dark);
    for (let ry2 = -52; ry2 <= -28; ry2 += 8) {
      px(ctx, -16, ry2 + bob, 32, 4, c);
      px(ctx, -12, ry2 + bob, 24, 1, b);
    }
    px(ctx, -4, -58 + bob, 8, 32, c);
    px(ctx, -2, -56 + bob, 4, 28, b);

    // Massive layered samurai shoulder pauldrons
    px(ctx, -30, -66 + bob, 16, 22, '#09090b');
    px(ctx, -28, -64 + bob, 12, 18, c);
    px(ctx, -26, -62 + bob, 9, 4, b);
    px(ctx, 14, -66 + bob, 16, 22, '#09090b');
    px(ctx, 16, -64 + bob, 12, 18, c);
    px(ctx, 17, -62 + bob, 9, 4, b);

    // Fierce horned Tengu samurai helmet & mask!
    px(ctx, -14, -84 + bob, 28, 22, '#09090b');
    px(ctx, -12, -82 + bob, 24, 18, c);
    px(ctx, -10, -80 + bob, 20, 14, dark);
    // Curved golden/white horns
    drawLinePixels(ctx, -10, -82 + bob, -19, -95 + bob, 5, '#09090b');
    drawLinePixels(ctx, -10, -82 + bob, -18, -94 + bob, 3, b);
    drawLinePixels(ctx, 10, -82 + bob, 19, -95 + bob, 5, '#09090b');
    drawLinePixels(ctx, 10, -82 + bob, 18, -94 + bob, 3, b);
    // Forehead gem diamond
    px(ctx, -2, -80 + bob, 5, 5, b);
    // Blazing tengu eyes & sharp nose
    px(ctx, -6, -73 + bob, 6, 3, b);
    px(ctx, 4, -73 + bob, 6, 3, b);
    px(ctx, 2, -68 + bob, 7, 3, c);

    // Offhand Yata Mirror Shield (Itachi) or Indra Lightning Arc (Sasuke)
    if (isRed) {
      ctx.fillStyle = '#ea580c';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-28, -40 + bob, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-24, -44 + bob, 16, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();
    }

    // Gigantic Spirit Greatsword / Flaming Totsuka Blade!
    const swing = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 0.95 : -0.4;
    const sx = 22 + Math.cos(swing) * 44;
    const sy = -46 + bob + Math.sin(swing) * 44;
    drawLinePixels(ctx, 18, -46 + bob, sx, sy, 10, '#09090b');
    drawLinePixels(ctx, 18, -46 + bob, sx, sy, 7, c);
    drawLinePixels(ctx, 18, -46 + bob, sx, sy, 3, b);
    if (s.attackAnim > 0) {
      ctx.strokeStyle = b;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(16, -46 + bob, 48, -1.1, 0.78);
      ctx.stroke();
    }
  } else if (s.kind === 'kurama') {
    // Colossal Blazing Nine-Tails Fox Avatar!
    const c = s.color;
    const b = s.brightColor;
    ctx.globalAlpha = fade * 0.92;

    // 9 individually swaying blazing chakra tails fanning behind!
    for (let i = -4; i <= 4; i++) {
      const sway = Math.sin(s.frame * 0.14 + i * 0.75) * 6;
      const ty = -46 + i * 7 + sway;
      const tx = -42 - Math.abs(i) * 2;
      drawLinePixels(ctx, -10, -24 + bob, tx, ty, 7, '#7c2d12');
      drawLinePixels(ctx, -10, -24 + bob, tx + 2, ty, 4, c);
      drawLinePixels(ctx, -14, -26 + bob, tx + 5, ty, 2, b);
    }

    // Broad muscular fox chakra torso + dark magma seal lines
    px(ctx, -20, -48 + bob, 42, 34, '#7c2d12');
    px(ctx, -18, -46 + bob, 38, 30, c);
    px(ctx, -10, -42 + bob, 24, 20, b);
    // Seal swirls
    px(ctx, -8, -40 + bob, 18, 2, '#09090b');
    px(ctx, -4, -32 + bob, 14, 2, '#09090b');

    // Sculpted Fierce Fox Head & Snout
    px(ctx, -8, -62 + bob, 28, 22, '#7c2d12');
    px(ctx, -6, -60 + bob, 24, 18, c);
    px(ctx, 14, -52 + bob, 12, 10, c); // jutting snout
    px(ctx, 16, -46 + bob, 10, 3, '#09090b'); // fangs mouth
    px(ctx, 19, -46 + bob, 2, 3, '#ffffff');
    // Tall pointed fox ears
    drawLinePixels(ctx, -4, -60 + bob, -10, -78 + bob, 7, '#7c2d12');
    drawLinePixels(ctx, -4, -60 + bob, -9, -76 + bob, 4, c);
    drawLinePixels(ctx, 10, -60 + bob, 16, -78 + bob, 7, '#7c2d12');
    drawLinePixels(ctx, 10, -60 + bob, 15, -76 + bob, 4, c);
    // Blazing crimson slit eyes & whiskers
    px(ctx, 6, -54 + bob, 8, 4, '#09090b');
    px(ctx, 7, -53 + bob, 6, 2, '#ef4444');
    px(ctx, 10, -53 + bob, 2, 2, '#ffffff');
    px(ctx, 8, -49 + bob, 8, 1, '#09090b');
    px(ctx, 8, -46 + bob, 8, 1, '#09090b');

    // Claw swipe burst
    const ext = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 20 : 0;
    drawLinePixels(ctx, 14, -30 + bob, 28 + ext, -26 + bob, 8, c);
    drawLinePixels(ctx, 20 + ext, -26 + bob, 32 + ext, -28 + bob, 4, b);
  } else if (s.kind === 'igris') {
    // Arise: Blood-Red Commander Igris — shadow knight with billowing crimson plume & broadsword!
    const fy = -8 + bob;
    // Swirling violet shadow smoke behind
    drawFilledCirclePx(ctx, -2, -36 + fy, 26, 'rgba(124,58,237,0.28)');
    // Billowing crimson helmet plume
    for (let i = 0; i < 4; i++) {
      const sway = Math.sin(s.frame * 0.16 + i) * 5;
      drawLinePixels(ctx, -4, -64 + fy, -24 + sway - i * 4, -56 + fy + i * 7, 5, '#dc2626');
      drawLinePixels(ctx, -4, -64 + fy, -18 + sway - i * 3, -58 + fy + i * 6, 2, '#f87171');
    }
    // Dark obsidian knight cape
    drawQuadPx(ctx, -12, -48 + fy, 8, -48 + fy, -24, 0, -34, -4, '#1e1b4b');
    // Armored shadow torso
    px(ctx, -11, -48 + fy, 22, 30, '#020617');
    px(ctx, -9, -46 + fy, 18, 24, '#0f172a');
    drawLinePixels(ctx, -8, -44 + fy, 8, -44 + fy, 2, '#8b5cf6');
    px(ctx, -6, -34 + fy, 12, 2, '#a855f7');
    // Knight greaves
    px(ctx, -8, -18 + fy, 6, 18, '#020617');
    px(ctx, 2, -18 + fy, 6, 18, '#020617');
    // Pointed shadow helm + glowing violet visor slit
    px(ctx, -8, -64 + fy, 18, 18, '#020617');
    px(ctx, -6, -62 + fy, 14, 14, '#0f172a');
    px(ctx, 0, -56 + fy, 8, 3, '#c084fc');
    px(ctx, 3, -55 + fy, 4, 2, '#ffffff');
    // Towering crimson-violet greatsword
    const swing = s.attackAnim > 0 ? Math.sin(atkProg * Math.PI) * 1.4 : 0;
    const ang = -0.8 + swing;
    const sx = 8;
    const sy = -36 + fy;
    const ex = sx + Math.cos(ang) * 44;
    const ey = sy + Math.sin(ang) * 44;
    drawLinePixels(ctx, sx, sy, ex, ey, 5.5, '#020617');
    drawLinePixels(ctx, sx, sy, ex, ey, 3, '#a855f7');
    drawLinePixels(ctx, sx + 4, sy - 2, ex, ey, 1.4, '#f5d0fe');
  } else if (s.kind === 'shrine_spirit') {
    // Gojo's Swirling Lapse Blue Gravitational Singularity!
    const fy = -36 + bob * 1.4;
    ctx.fillStyle = 'rgba(56,189,248,0.25)';
    drawFilledCirclePx(ctx, 0, fy, 26, 'rgba(56,189,248,0.25)');
    drawFilledCirclePx(ctx, 0, fy, 17, '#0369a1');
    drawFilledCirclePx(ctx, 0, fy, 11, '#38bdf8');
    drawFilledCirclePx(ctx, 0, fy, 6, '#ffffff');

    // Spinning gravitational rings & orbiting debris rocks
    for (let i = 0; i < 2; i++) {
      ctx.strokeStyle = i === 0 ? '#e9d5ff' : '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, fy, 18 + i * 5, s.frame * 0.18 + i * 2.1, s.frame * 0.18 + i * 2.1 + 2.8);
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const a = s.frame * 0.14 + (i * Math.PI) / 2;
      px(ctx, Math.cos(a) * 22 - 2, fy + Math.sin(a) * 14 - 2, 4, 4, i % 2 === 0 ? '#0f172a' : '#e0f2fe');
    }
  } else if (s.kind === 'vegeta_assist') {
    // Detailed Super Saiyan Vegeta in iconic royal-blue + gold/white battle armor!
    const fy = bob;
    // Golden SSJ Aura
    ctx.fillStyle = 'rgba(250,204,21,0.22)';
    drawFilledCirclePx(ctx, 0, -28 + fy, 24, 'rgba(250,204,21,0.22)');

    // Legs & white Saiyan boots
    px(ctx, -9, -18 + fy, 7, 16, '#09090b');
    px(ctx, -8, -16 + fy, 5, 11, '#1d4ed8');
    px(ctx, -8, -6 + fy, 6, 6, '#f8fafc');
    px(ctx, 2, -18 + fy, 7, 16, '#09090b');
    px(ctx, 3, -16 + fy, 5, 11, '#1d4ed8');
    px(ctx, 3, -6 + fy, 6, 6, '#f8fafc');

    // Armored torso & gold chest straps
    px(ctx, -10, -34 + fy, 20, 18, '#09090b');
    px(ctx, -8, -32 + fy, 16, 14, '#f8fafc');
    px(ctx, -7, -30 + fy, 14, 4, '#eab308');
    px(ctx, -11, -33 + fy, 6, 5, '#eab308');
    px(ctx, 5, -33 + fy, 6, 5, '#eab308');

    // Head + stern eyes + spiky sweeping SSJ hair
    px(ctx, -7, -45 + fy, 14, 12, '#09090b');
    px(ctx, -5, -43 + fy, 10, 10, '#f2c49b');
    px(ctx, 0, -39 + fy, 5, 2, '#22d3ee');
    px(ctx, -9, -52 + fy, 18, 9, '#facc15');
    px(ctx, -6, -59 + fy, 12, 9, '#fef08a');
    px(ctx, -3, -62 + fy, 6, 5, '#facc15');

    // Charging Final Flash beam/sphere!
    const ext = s.attackAnim > 0 ? 18 : 6;
    drawLinePixels(ctx, 6, -26 + fy, 12 + ext, -26 + fy, 5, '#f8fafc');
    drawFilledCirclePx(ctx, 16 + ext, -26 + fy, s.attackAnim > 0 ? 11 : 6, '#fde047');
    drawFilledCirclePx(ctx, 16 + ext, -26 + fy, s.attackAnim > 0 ? 6 : 3, '#ffffff');
  } else if (s.kind === 'zoro_assist') {
    // Detailed 3-Sword Style Roronoa Zoro!
    const fy = bob;
    // Green Haki aura
    ctx.fillStyle = 'rgba(34,197,94,0.22)';
    drawFilledCirclePx(ctx, 0, -28 + fy, 24, 'rgba(34,197,94,0.22)');

    // Legs & dark coat lower skirt
    px(ctx, -9, -18 + fy, 18, 16, '#09090b');
    px(ctx, -7, -17 + fy, 14, 14, '#14532d');
    px(ctx, -8, -5 + fy, 6, 5, '#09090b');
    px(ctx, 3, -5 + fy, 6, 5, '#09090b');

    // Torso + iconic green haramaki waist sash
    px(ctx, -10, -35 + fy, 20, 19, '#09090b');
    px(ctx, -8, -33 + fy, 16, 15, '#15803d');
    px(ctx, -8, -22 + fy, 16, 5, '#22c55e');

    // Head, black bandana, green hair tuft
    px(ctx, -7, -45 + fy, 14, 11, '#09090b');
    px(ctx, -5, -43 + fy, 10, 9, '#f2c49e');
    px(ctx, -7, -48 + fy, 14, 5, '#09090b'); // bandana
    px(ctx, -4, -50 + fy, 8, 3, '#22c55e');
    px(ctx, 1, -40 + fy, 4, 2, '#18181b');

    // THREE KATANAS (Wado mouth blade + 2 hand blades, Enma purple glow!)
    const ext = s.attackAnim > 0 ? 16 : 0;
    drawLinePixels(ctx, 4, -36 + fy, 26 + ext, -34 + fy, 2, '#f8fafc');
    drawLinePixels(ctx, 6, -26 + fy, 30 + ext, -38 + fy, 3, '#a855f7');
    drawLinePixels(ctx, 6, -26 + fy, 30 + ext, -38 + fy, 1, '#e9d5ff');
    drawLinePixels(ctx, -6, -28 + fy, 24 + ext, -18 + fy, 2, '#22c55e');
  } else {
    // Vasto Lorde / Hollow Ichigo!
    const fy = bob;
    ctx.fillStyle = 'rgba(225,29,72,0.22)';
    drawFilledCirclePx(ctx, 0, -30 + fy, 26, 'rgba(225,29,72,0.22)');

    // Tattered black shihakusho coat
    px(ctx, -11, -34 + fy, 22, 30, '#09090b');
    px(ctx, -8, -32 + fy, 16, 20, '#18181b');
    px(ctx, -2, -28 + fy, 5, 5, '#09090b'); // hollow hole core
    px(ctx, -1, -27 + fy, 3, 3, '#e11d48');

    // Wild spiky orange/black mane + white skull mask with horns!
    px(ctx, -12, -52 + fy, 24, 18, '#f97316');
    px(ctx, -8, -46 + fy, 16, 13, '#09090b');
    px(ctx, -6, -44 + fy, 12, 10, '#f8fafc');
    // Curved bull horns
    drawLinePixels(ctx, -6, -46 + fy, -14, -58 + fy, 4, '#f8fafc');
    drawLinePixels(ctx, 6, -46 + fy, 14, -58 + fy, 4, '#f8fafc');
    // Red tribal stripe & yellow eye
    px(ctx, 2, -42 + fy, 3, 6, '#e11d48');
    px(ctx, 0, -40 + fy, 4, 2, '#fde047');

    // Crimson Getsuga / Cero blast!
    const ext = s.attackAnim > 0 ? 18 : 2;
    drawLinePixels(ctx, 8, -26 + fy, 22 + ext, -26 + fy, 6, '#e11d48');
    drawFilledCirclePx(ctx, 20 + ext, -26 + fy, s.attackAnim > 0 ? 10 : 5, '#09090b');
    drawFilledCirclePx(ctx, 20 + ext, -26 + fy, s.attackAnim > 0 ? 7 : 3, '#e11d48');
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

  // Flowing back hair behind shoulders
  if (fighterId === 'madara') {
    drawSpikeLock(ctx, 18, 18, 2, 62, 10, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 46, 18, 62, 56, 9, p.hair, p.hairHighlight, hairDark);
  }

  // Sloped athletic shoulders & torso silhouette
  drawQuadPx(ctx, 1, 64, 12, 44, 52, 44, 63, 64, p.outline);
  drawQuadPx(ctx, 4, 64, 14, 46, 50, 46, 60, 64, p.primary);
  drawQuadPx(ctx, 4, 64, 14, 46, 26, 46, 22, 64, p.primaryShadow);
  drawLinePixels(ctx, 50, 47, 58, 63, 2, p.accentBright);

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
  } else if (fighterId === 'yuta') {
    drawQuadPx(ctx, 14, 42, 50, 42, 54, 64, 10, 64, '#f8fafc');
    drawLinePixels(ctx, 24, 45, 40, 45, 5, '#0f172a');
  } else if (fighterId === 'naruto') {
    drawQuadPx(ctx, 14, 46, 50, 46, 54, 54, 10, 54, p.secondary);
    px(ctx, 31, 47, 2, 17, '#e2e8f0');
  } else if (fighterId === 'yuji') {
    drawQuadPx(ctx, 12, 42, 52, 42, 56, 64, 8, 64, '#1e293b');
    drawQuadPx(ctx, 13, 42, 51, 42, 52, 52, 12, 52, '#dc2626');
    px(ctx, 16, 43, 32, 3, '#ef4444');
  } else if (fighterId === 'zoro') {
    drawQuadPx(ctx, 20, 46, 44, 46, 42, 64, 22, 64, p.skin);
    drawLinePixels(ctx, 20, 48, 41, 63, 2.5, '#9a3412');
    drawQuadPx(ctx, 6, 46, 20, 46, 22, 64, 4, 64, '#14532d');
    drawQuadPx(ctx, 44, 46, 58, 46, 60, 64, 42, 64, '#166534');
  } else if (fighterId === 'vegeta') {
    drawQuadPx(ctx, 12, 44, 52, 44, 54, 64, 10, 64, '#f8fafc');
    drawQuadPx(ctx, 10, 43, 54, 43, 52, 51, 12, 51, '#eab308');
    px(ctx, 24, 51, 16, 13, '#1d4ed8');
  } else if (fighterId === 'madara') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#b91c1c');
    drawLinePixels(ctx, 10, 50, 54, 50, 2.5, '#09090b');
    drawLinePixels(ctx, 10, 58, 54, 58, 2.5, '#09090b');
  } else if (fighterId === 'toji') {
    drawQuadPx(ctx, 12, 46, 52, 46, 54, 64, 10, 64, '#18181b');
    drawTaperedLimbPx(ctx, 11, 44, 53, 45, 5.5, 5, '#e2e8f0', '#94a3b8', '#f8fafc');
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
  } else if (fighterId === 'saitama') {
    drawQuadPx(ctx, 10, 44, 54, 44, 56, 64, 8, 64, '#facc15');
    drawFilledCirclePx(ctx, 18, 49, 4, '#18181b');
    drawFilledCirclePx(ctx, 46, 49, 4, '#18181b');
    drawLinePixels(ctx, 32, 45, 32, 64, 2.5, '#ca8a04');
  } else if (fighterId === 'broly') {
    drawQuadPx(ctx, 8, 44, 56, 44, 58, 64, 6, 64, p.skin);
    drawLinePixels(ctx, 18, 47, 45, 62, 3, '#9a3412');
    drawQuadPx(ctx, 8, 56, 56, 56, 58, 64, 6, 64, '#15803d');
  } else if (fighterId === 'aizen') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#f8fafc');
    drawLinePixels(ctx, 22, 43, 42, 63, 4.5, '#1e1b4b');
    drawLinePixels(ctx, 42, 43, 28, 58, 2.5, '#c084fc');
  } else if (fighterId === 'killua') {
    drawQuadPx(ctx, 8, 44, 56, 44, 58, 64, 6, 64, '#1e3a8a');
    drawTriPx(ctx, 24, 44, 40, 44, 32, 60, '#f8fafc');
  } else if (fighterId === 'jinwoo') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#09090b');
    drawLinePixels(ctx, 22, 44, 32, 64, 4, '#8b5cf6');
    drawLinePixels(ctx, 42, 44, 32, 64, 4, '#8b5cf6');
  } else if (fighterId === 'rengoku') {
    drawQuadPx(ctx, 8, 42, 56, 42, 58, 64, 6, 64, '#f8fafc');
    drawTriPx(ctx, 26, 44, 38, 44, 32, 64, '#18181b');
    drawQuadPx(ctx, 8, 56, 56, 56, 58, 64, 6, 64, '#ea580c');
  } else if (fighterId === 'escanor') {
    drawQuadPx(ctx, 6, 42, 58, 42, 58, 64, 6, 64, '#eab308');
    drawQuadPx(ctx, 18, 46, 46, 46, 44, 64, 20, 64, '#78350f');
    drawLinePixels(ctx, 12, 56, 52, 56, 4, '#dc2626');
  } else {
    drawTriPx(ctx, 23, 46, 41, 46, 32, 60, p.skin);
  }

  // Sculpted neck with shadow
  drawQuadPx(ctx, 25, 39, 39, 39, 41, 48, 23, 48, p.skinShadow);
  drawTriPx(ctx, 32, 40, 39, 40, 39, 47, p.skin);

  // Chiseled anime jawline & cel-shaded face
  drawQuadPx(ctx, 17, 17, 47, 17, 47, 34, 17, 34, p.outline);
  drawTriPx(ctx, 17, 34, 47, 34, 34, 46, p.outline);
  drawQuadPx(ctx, 19, 19, 45, 19, 45, 33, 19, 33, p.skin);
  drawTriPx(ctx, 19, 33, 45, 33, 34, 44, p.skin);
  // Left cheek shadow & brow cast shadow
  drawQuadPx(ctx, 19, 19, 27, 19, 25, 37, 19, 33, p.skinShadow);
  px(ctx, 19, 19, 26, 4, p.skinShadow);
  // Nose ridge & subtle anime mouth/smirk
  drawTriPx(ctx, 36, 30, 39, 34, 35, 34, p.skinShadow);
  px(ctx, 31, 38, 7, 1, p.outline);
  if (fighterId === 'gojo' || fighterId === 'sukuna' || fighterId === 'toji' || fighterId === 'vegeta' || fighterId === 'aizen') {
    px(ctx, 38, 37, 2, 1, p.outline);
  }

  // Face marks
  if (fighterId === 'sukuna') {
    px(ctx, 22, 22, 22, 2, '#09090b');
    drawTriPx(ctx, 31, 22, 35, 22, 33, 27, '#09090b');
    px(ctx, 22, 34, 7, 2, '#09090b');
    px(ctx, 39, 34, 7, 2, '#09090b');
    px(ctx, 27, 34, 4, 2, '#ef4444');
    px(ctx, 37, 34, 4, 2, '#ef4444');
  } else if (fighterId === 'naruto') {
    px(ctx, 21, 34, 6, 1, '#b45309');
    px(ctx, 21, 36, 6, 1, '#b45309');
    px(ctx, 40, 34, 5, 1, '#b45309');
    px(ctx, 40, 36, 5, 1, '#b45309');
  } else if (fighterId === 'itachi') {
    drawLinePixels(ctx, 27, 32, 25, 37, 1.4, '#3f3f46');
    drawLinePixels(ctx, 39, 32, 41, 37, 1.4, '#3f3f46');
  } else if (fighterId === 'zoro') {
    drawLinePixels(ctx, 28, 25, 28, 37, 2, '#9a3412');
  } else if (fighterId === 'toji') {
    px(ctx, 38, 37, 2, 3, '#9a3412');
  } else if (fighterId === 'tanjiro') {
    px(ctx, 21, 18, 9, 5, '#dc2626');
    px(ctx, 23, 20, 4, 5, '#991b1b');
    px(ctx, 14, 34, 4, 8, '#f8fafc');
    px(ctx, 14, 36, 4, 2, '#dc2626');
  }

  // Expressive anime eyes or Gojo's blindfold
  if (fighterId === 'gojo') {
    drawQuadPx(ctx, 16, 22, 48, 21, 48, 32, 16, 31, '#090d16');
    drawLinePixels(ctx, 18, 24, 46, 23, 2, '#334155');
    px(ctx, 37, 26, 6, 2, '#38bdf8');
    px(ctx, 40, 26, 2, 2, '#e0f2fe');
  } else {
    const isSharingan = fighterId === 'itachi' || fighterId === 'madara' || fighterId === 'sasuke';
    const eyeCol = isSharingan ? '#ef4444' : p.eye;
    drawAnimeEyePx(ctx, 24, 28, 8, 4, eyeCol, p.outline, hairDark, 2, true, isSharingan ? '#fca5a5' : undefined);
    drawAnimeEyePx(ctx, 37, 28, 7, 4, eyeCol, p.outline, hairDark, -2, false, isSharingan ? '#fca5a5' : undefined);
  }

  // Sculpted angular anime hair locks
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
    drawFilledCirclePx(ctx, 32, 15, 16, hairDark);
    drawSpikeLock(ctx, 20, 16, 1, 7, 8, p.hair, p.hairHighlight, hairDark);
    drawSpikeLock(ctx, 27, 12, 14, 0, 8.5, p.hair, '#22c55e', hairDark);
    drawSpikeLock(ctx, 36, 12, 46, 0, 8.5, p.hair, '#22c55e');
    drawSpikeLock(ctx, 44, 16, 61, 8, 8, p.hair, p.hairHighlight);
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
    drawFilledCirclePx(ctx, 32, 15, 16, '#b45309');
    drawSpikeLock(ctx, 19, 16, 2, 6, 8, '#facc15', '#ef4444', '#7f1d1d');
    drawSpikeLock(ctx, 27, 12, 16, 0, 8.5, '#facc15', '#ef4444', '#991b1b');
    drawSpikeLock(ctx, 37, 12, 48, 0, 8.5, '#facc15', '#dc2626');
    drawSpikeLock(ctx, 45, 16, 61, 8, 8, '#facc15', '#ef4444');
  } else if (fighterId === 'escanor') {
    drawFilledCirclePx(ctx, 32, 15, 15, '#a16207');
    drawSpikeLock(ctx, 22, 14, 12, 2, 7.5, p.hair, '#fde047', '#78350f');
    drawSpikeLock(ctx, 40, 14, 52, 4, 7, p.hair, '#fde047');
    // Portrait golden moustache
    drawLinePixels(ctx, 23, 35, 41, 35, 3.8, '#b45309');
    drawLinePixels(ctx, 26, 34, 38, 34, 2, '#facc15');
  }

  ctx.restore();
}
