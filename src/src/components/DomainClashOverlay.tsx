import { useEffect, useRef } from 'react';
import { FastForward, Zap } from 'lucide-react';
import {
  DOMAIN_BACKDROP_ART,
  DOMAIN_EYES_ART,
  DOMAIN_POSE_ART,
  DomainClashHud,
  DomainKind,
  GameMode,
} from '../game/types';
import { sound } from '../game/sound';
import { PixelCanvasPortrait } from './PixelCanvasPortrait';

interface DomainClashOverlayProps {
  clash: DomainClashHud;
  mode: GameMode;
  onTap: (slot: 0 | 1) => void;
  onSkipIntro?: () => void;
}

interface ShardParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  color: string;
  pts: Array<{ x: number; y: number }>;
  alpha: number;
}

interface Shockwave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  lineW: number;
}

interface KanjiFloat {
  x: number;
  y: number;
  vy: number;
  size: number;
  char: string;
  color: string;
  alpha: number;
  rot: number;
}

interface EnergySpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface SlashCut {
  x: number;
  y: number;
  angle: number;
  len: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

const DOMAIN_KANJI: Record<string, string[]> = {
  void: ['無', '量', '空', '処', '∞', '領', '域'],
  shrine: ['伏', '魔', '御', '廚', '子', '斬', '解'],
  shadow_garden: ['嵌', '合', '暗', '翳', '庭', '影'],
  mutual_love: ['真', '贋', '相', '愛', '模', '倣'],
  default: ['領', '域', '展', '開', '呪', '力'],
};

function getKanjiSet(kind: DomainKind): string[] {
  return DOMAIN_KANJI[kind] ?? DOMAIN_KANJI.default;
}

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  segments: number,
  color: string,
  width: number
) {
  ctx.save();
  const points: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    points.push({
      x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * jitter,
      y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * (jitter * 0.25),
    });
  }
  points.push({ x: x2, y: y2 });

  // Outer glow pass
  ctx.strokeStyle = color;
  ctx.lineWidth = width * 2.8;
  ctx.globalAlpha = 0.45;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke();

  // Inner white-hot core
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = width;
  ctx.globalAlpha = 0.96;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke();
  ctx.restore();
}

export function DomainClashOverlay({ clash, mode, onTap, onSkipIntro }: DomainClashOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const eqBarsRef = useRef<Array<HTMLDivElement | null>>([]);
  const clashRef = useRef<DomainClashHud>(clash);
  const prevP1ClicksRef = useRef(clash.p1Clicks);
  const prevP2ClicksRef = useRef(clash.p2Clicks);
  const prevPhaseRef = useRef(clash.phase);
  const prevBeatRef = useRef(clash.introBeat);
  const tapBurstQueueRef = useRef<Array<{ slot: 0 | 1; xPct: number }>>([]);
  const startWallRef = useRef<number>(performance.now());
  const p1HistoryRef = useRef<number[]>([]);
  const p2HistoryRef = useRef<number[]>([]);

  clashRef.current = clash;

  // Detect new taps & push shockwave bursts into VFX canvas queue
  if (clash.p1Clicks > prevP1ClicksRef.current) {
    const diff = clash.p1Clicks - prevP1ClicksRef.current;
    for (let i = 0; i < Math.min(3, diff); i++) {
      tapBurstQueueRef.current.push({ slot: 0, xPct: clash.meter });
      p1HistoryRef.current.push(performance.now());
    }
    prevP1ClicksRef.current = clash.p1Clicks;
  }
  if (clash.p2Clicks > prevP2ClicksRef.current) {
    const diff = clash.p2Clicks - prevP2ClicksRef.current;
    for (let i = 0; i < Math.min(3, diff); i++) {
      tapBurstQueueRef.current.push({ slot: 1, xPct: clash.meter });
      p2HistoryRef.current.push(performance.now());
    }
    prevP2ClicksRef.current = clash.p2Clicks;
  }

  // Compute live CPS (clicks per second over trailing 1.5s window)
  const nowMs = performance.now();
  const windowMs = 1500;
  p1HistoryRef.current = p1HistoryRef.current.filter((t) => nowMs - t < windowMs);
  p2HistoryRef.current = p2HistoryRef.current.filter((t) => nowMs - t < windowMs);
  const p1Cps = Math.round((p1HistoryRef.current.length / (windowMs / 1000)) * 10) / 10;
  const p2Cps = Math.round((p2HistoryRef.current.length / (windowMs / 1000)) * 10) / 10;

  // Full-screen 60fps Canvas 2D Cinema VFX Loop (beat-reactive speedlines, kanji, lightning, slashes, glass shards!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const shards: ShardParticle[] = [];
    const waves: Shockwave[] = [];
    const sparks: EnergySpark[] = [];
    const slashes: SlashCut[] = [];
    const kanji: KanjiFloat[] = [];
    let angleSpin = 0;
    let frameTick = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const seedKanji = (w: number, h: number, c: DomainClashHud) => {
      kanji.length = 0;
      const set = [...getKanjiSet(c.p1DomainKind), ...getKanjiSet(c.p2DomainKind)];
      for (let i = 0; i < 18; i++) {
        const isP1 = i % 2 === 0;
        kanji.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vy: -0.45 - Math.random() * 1.15,
          size: 28 + Math.random() * 52,
          char: set[i % set.length],
          color: isP1 ? c.p1Bright : c.p2Bright,
          alpha: 0.14 + Math.random() * 0.28,
          rot: (Math.random() - 0.5) * 0.28,
        });
      }
    };

    seedKanji(window.innerWidth, window.innerHeight, clashRef.current);

    const spawnShardExplosion = (w: number, h: number, c: DomainClashHud) => {
      const winColor = c.winner === 0 ? c.p1Bright : c.p2Bright;
      const loseColor = c.winner === 0 ? c.p2Accent : c.p1Accent;
      const cx = w * 0.5;
      const cy = h * 0.5;
      for (let i = 0; i < 36; i++) {
        const ang = (i / 36) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const speed = 7 + Math.random() * 18;
        const size = 24 + Math.random() * 58;
        const pts: Array<{ x: number; y: number }> = [];
        const sides = 3 + (i % 3);
        for (let s = 0; s < sides; s++) {
          const sa = (s / sides) * Math.PI * 2 + Math.random() * 0.5;
          const sr = size * (0.45 + Math.random() * 0.65);
          pts.push({ x: Math.cos(sa) * sr, y: Math.sin(sa) * sr });
        }
        shards.push({
          x: cx + (Math.random() - 0.5) * w * 0.45,
          y: cy + (Math.random() - 0.5) * h * 0.35,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 3.5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.22,
          size,
          color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? loseColor : winColor,
          pts,
          alpha: 1,
        });
      }
      waves.push({ x: cx, y: cy, r: 20, maxR: Math.max(w, h) * 0.9, color: '#ffffff', lineW: 16 });
      waves.push({ x: cx, y: cy, r: 6, maxR: Math.max(w, h) * 0.72, color: winColor, lineW: 10 });
    };

    const spawnBurstAt = (x: number, y: number, color: string, bright: string, count: number) => {
      waves.push({ x, y, r: 10, maxR: 190, color: bright, lineW: 5 });
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 4 + Math.random() * 12;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 18 + Math.random() * 18,
          maxLife: 36,
          color: i % 3 === 0 ? '#ffffff' : color,
          size: 2 + Math.random() * 4,
        });
      }
    };

    const loop = () => {
      frameTick++;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const c = clashRef.current;
      const elapsedFallback = (performance.now() - startWallRef.current) / 1000;
      const energy = sound.getClashBeatEnergy(c.introElapsedSec || elapsedFallback);

      ctx.clearRect(0, 0, w, h);

      // Update live 16-bar audio visualizer DOM directly at 60fps (zero React re-renders!)
      for (let i = 0; i < 16; i++) {
        const bar = eqBarsRef.current[i];
        if (!bar) continue;
        const v = Math.max(0.14, energy.spectrum[i] ?? 0.14);
        bar.style.transform = `scaleY(${v.toFixed(3)})`;
      }

      // Beat-reactive subtle camera pump on the entire scene wrapper!
      if (!prefersReduced && cameraRef.current) {
        const beatScale =
          c.phase === 'MASH'
            ? 1 + energy.bass * 0.032 + energy.pulse * 0.018
            : c.introBeat === 'DROP' || c.introBeat === 'MONTAGE'
              ? 1 + energy.bass * 0.048 + energy.pulse * 0.024
              : 1 + energy.bass * 0.018;
        const microX =
          (c.phase === 'MASH' || c.introBeat === 'MONTAGE' || c.introBeat === 'DROP') && energy.pulse > 0.45
            ? (Math.random() - 0.5) * energy.pulse * 12
            : 0;
        const microY =
          (c.phase === 'MASH' || c.introBeat === 'MONTAGE' || c.introBeat === 'DROP') && energy.pulse > 0.45
            ? (Math.random() - 0.5) * energy.pulse * 8
            : 0;
        cameraRef.current.style.transform = `translate3d(${microX.toFixed(1)}px, ${microY.toFixed(1)}px, 0) scale(${beatScale.toFixed(4)})`;
      }

      // Detect phase/beat transitions to trigger cinematic bursts
      if (c.phase !== prevPhaseRef.current) {
        if (c.phase === 'RESOLVE') {
          spawnShardExplosion(w, h, c);
        } else if (c.phase === 'MASH') {
          waves.push({ x: w * 0.5, y: h * 0.5, r: 20, maxR: Math.max(w, h) * 0.75, color: '#fef08a', lineW: 12 });
        }
        prevPhaseRef.current = c.phase;
      }

      if (c.introBeat !== prevBeatRef.current) {
        const isP1 = c.introBeat === 'P1_EYES' || c.introBeat === 'P1_POSE';
        const col = isP1 ? c.p1Accent : c.p2Accent;
        const br = isP1 ? c.p1Bright : c.p2Bright;
        waves.push({ x: w * 0.5, y: h * 0.5, r: 16, maxR: Math.max(w, h) * 0.65, color: br, lineW: 9 });
        if (c.introBeat === 'P1_POSE' || c.introBeat === 'P2_POSE' || c.introBeat === 'MONTAGE' || c.introBeat === 'DROP') {
          for (let s = 0; s < 5; s++) {
            slashes.push({
              x: w * (0.2 + Math.random() * 0.6),
              y: h * (0.2 + Math.random() * 0.6),
              angle: (Math.random() - 0.5) * Math.PI,
              len: Math.max(w, h) * 0.9,
              life: 20,
              maxLife: 20,
              color: s % 2 === 0 ? '#ffffff' : col,
              width: 3 + Math.random() * 6,
            });
          }
        }
        prevBeatRef.current = c.introBeat;
      }

      // Consume queued player tap shockwaves
      while (tapBurstQueueRef.current.length > 0) {
        const tap = tapBurstQueueRef.current.shift();
        if (!tap) continue;
        const sx = (Math.max(4, Math.min(96, tap.xPct)) / 100) * w;
        const sy = h * (0.34 + Math.random() * 0.34);
        const col = tap.slot === 0 ? c.p1Accent : c.p2Accent;
        const br = tap.slot === 0 ? c.p1Bright : c.p2Bright;
        spawnBurstAt(sx, sy, col, br, 12);
      }

      // 1. Beat-reactive Radial Anime Speedlines
      if (!prefersReduced) {
        const speedBoost = c.phase === 'MASH' ? 0.025 : c.introBeat === 'MONTAGE' ? 0.065 : 0.014;
        angleSpin += speedBoost * (1 + energy.bass * 1.4);
        const isBlackout = c.phase === 'INTRO' && c.introBeat === 'BLACKOUT';
        const lineAlpha =
          c.phase === 'RESOLVE'
            ? 0.24
            : c.introBeat === 'MONTAGE'
              ? 0.48
              : 0.14 + energy.bass * 0.26;
        const lineCount = c.introBeat === 'MONTAGE' ? 42 : 30;
        const cx = w * 0.5;
        const cy = h * 0.5;
        const outerR = Math.hypot(w, h) * 0.65;
        const innerBase = Math.min(w, h) * (isBlackout ? 0.18 : 0.26) - energy.bass * 36;

        ctx.save();
        ctx.globalAlpha = lineAlpha;
        for (let i = 0; i < lineCount; i++) {
          const ang = (i / lineCount) * Math.PI * 2 + angleSpin + Math.sin(frameTick * 0.07 + i) * 0.02;
          const inner = Math.max(40, innerBase + (i % 3) * 28);
          ctx.strokeStyle =
            i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? c.p1Bright : c.p2Bright;
          ctx.lineWidth = (i % 3 === 0 ? 3 : 1.3) * (1 + energy.bass * 0.8);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
          ctx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2. Floating Cursed Energy Kanji Rain (Parallax atmosphere!)
      if (!prefersReduced) {
        for (const k of kanji) {
          k.y += k.vy * (1 + energy.bass * 1.1);
          if (k.y < -80) {
            k.y = h + 80;
            k.x = Math.random() * w;
          }
          ctx.save();
          ctx.translate(k.x, k.y);
          ctx.rotate(k.rot);
          ctx.font = `900 ${Math.round(k.size)}px "Noto Sans JP", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = k.color;
          ctx.globalAlpha = Math.min(0.65, k.alpha * (0.85 + energy.bass * 0.85));
          ctx.shadowColor = k.color;
          ctx.shadowBlur = 18;
          ctx.fillText(k.char, 0, 0);
          ctx.restore();
        }
      }

      // 3. Periodic domain slash cuts on Sukuna / Montage / Mash energy peaks
      if (
        !prefersReduced &&
        ((c.introBeat === 'P2_POSE' && frameTick % 14 === 0) ||
          (c.introBeat === 'MONTAGE' && frameTick % 9 === 0) ||
          (c.phase === 'MASH' && energy.pulse > 0.65 && frameTick % 8 === 0))
      ) {
        const isP1Side = c.introBeat === 'P1_POSE' || (c.phase === 'MASH' && c.meter >= 50);
        slashes.push({
          x: w * (0.15 + Math.random() * 0.7),
          y: h * (0.18 + Math.random() * 0.64),
          angle: (Math.random() - 0.5) * Math.PI * 0.9,
          len: 260 + Math.random() * Math.max(w, h) * 0.5,
          life: 16,
          maxLife: 16,
          color: isP1Side ? c.p1Bright : c.p2Accent,
          width: 2 + Math.random() * 4.5,
        });
      }

      // Render active slash cuts
      for (let i = slashes.length - 1; i >= 0; i--) {
        const sl = slashes[i];
        sl.life--;
        const a = Math.max(0, sl.life / sl.maxLife);
        const dx = Math.cos(sl.angle) * sl.len * 0.5;
        const dy = Math.sin(sl.angle) * sl.len * 0.5;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = sl.width * 2.4;
        ctx.beginPath();
        ctx.moveTo(sl.x - dx, sl.y - dy);
        ctx.lineTo(sl.x + dx, sl.y + dy);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, sl.width * 0.75);
        ctx.beginPath();
        ctx.moveTo(sl.x - dx, sl.y - dy);
        ctx.lineTo(sl.x + dx, sl.y + dy);
        ctx.stroke();
        ctx.restore();
        if (sl.life <= 0) slashes.splice(i, 1);
      }

      // 4. Crackling Diagonal Plasma Lightning Down the Clash Seam!
      if (
        (c.phase === 'MASH' ||
          c.introBeat === 'DROP' ||
          c.introBeat === 'COUNTDOWN') &&
        c.phase !== 'RESOLVE'
      ) {
        const seamPct = Math.max(4, Math.min(96, c.meter));
        const topX = (Math.min(100, seamPct + 8) / 100) * w;
        const botX = (Math.max(0, seamPct - 8) / 100) * w;
        const dominantColor = c.meter >= 50 ? c.p1Accent : c.p2Accent;
        const altColor = c.meter >= 50 ? c.p2Accent : c.p1Accent;
        const intensity = c.phase === 'MASH' ? 1.1 + energy.bass * 1.1 : 0.8 + energy.bass * 0.7;

        drawLightningBolt(ctx, topX, 0, botX, h, 38 * intensity, 16, dominantColor, 3.2 * intensity);
        if (frameTick % 2 === 0 || energy.bass > 0.4) {
          drawLightningBolt(ctx, topX, 0, botX, h, 56 * intensity, 12, altColor, 1.8 * intensity);
        }
        // Horizontal arc crackles across center during MASH!
        if (c.phase === 'MASH' && frameTick % 3 === 0) {
          const midX = (topX + botX) * 0.5;
          const midY = h * (0.28 + Math.random() * 0.44);
          const dir = Math.random() > 0.5 ? 1 : -1;
          drawLightningBolt(
            ctx,
            midX,
            midY,
            midX + dir * (120 + energy.bass * 140),
            midY + (Math.random() - 0.5) * 90,
            26,
            7,
            dir > 0 ? c.p2Bright : c.p1Bright,
            1.6
          );
        }
      }

      // 5. Shockwave Rings
      for (let i = waves.length - 1; i >= 0; i--) {
        const wv = waves[i];
        wv.r += (wv.maxR - wv.r) * 0.14 + 6;
        const a = Math.max(0, 1 - wv.r / wv.maxR);
        ctx.save();
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = wv.color;
        ctx.lineWidth = wv.lineW * a;
        ctx.beginPath();
        ctx.arc(wv.x, wv.y, wv.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        if (wv.r >= wv.maxR - 2) waves.splice(i, 1);
      }

      // 6. Flying Energy Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life--;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
        const a = Math.max(0, sp.life / sp.maxLife);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = sp.color;
        ctx.shadowColor = sp.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * a + 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (sp.life <= 0) sparks.splice(i, 1);
      }

      // 7. Shattered Domain Glass Polygons with Specular Glints (RESOLVE!)
      for (let i = shards.length - 1; i >= 0; i--) {
        const sh = shards[i];
        sh.x += sh.vx;
        sh.y += sh.vy;
        sh.vy += 0.34;
        sh.rot += sh.vrot;
        sh.alpha -= 0.0085;
        if (sh.alpha <= 0) {
          shards.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.globalAlpha = Math.max(0, sh.alpha);
        ctx.beginPath();
        ctx.moveTo(sh.pts[0].x, sh.pts[0].y);
        for (let p = 1; p < sh.pts.length; p++) ctx.lineTo(sh.pts[p].x, sh.pts[p].y);
        ctx.closePath();
        ctx.fillStyle = sh.color;
        ctx.globalAlpha = Math.max(0, sh.alpha * 0.62);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = Math.max(0, sh.alpha);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Beat-hit Vignette Pulse Flash on DROP / MONTAGE
      if (!prefersReduced && energy.pulse > 0.55 && (c.introBeat === 'DROP' || c.introBeat === 'MONTAGE' || c.phase === 'MASH')) {
        const col = c.meter >= 50 ? c.p1Accent : c.p2Accent;
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.25, w * 0.5, h * 0.5, w * 0.65);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, col);
        ctx.save();
        ctx.globalAlpha = (energy.pulse - 0.45) * 0.38;
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const isIntro = clash.phase === 'INTRO';
  const isMash = clash.phase === 'MASH';
  const isResolve = clash.phase === 'RESOLVE';

  const p1Pose = DOMAIN_POSE_ART[clash.p1Id];
  const p2Pose = DOMAIN_POSE_ART[clash.p2Id];
  const p1Eyes = DOMAIN_EYES_ART[clash.p1Id] ?? p1Pose;
  const p2Eyes = DOMAIN_EYES_ART[clash.p2Id] ?? p2Pose;
  const p1Backdrop = DOMAIN_BACKDROP_ART[clash.p1DomainKind];
  const p2Backdrop = DOMAIN_BACKDROP_ART[clash.p2DomainKind];
  const p1Winning = clash.meter >= 50;
  const seamPct = Math.max(4, Math.min(96, clash.meter));

  // Shared persistent outer shell: guarantees the 60fps Canvas 2D VFX engine stays mounted smoothly across ALL beats!
  const renderBeatContent = () => {
    // BEAT 0: Pitch-Black Kanji Opening ("領域展開") with cosmic/crimson horizon split!
    if (isIntro && clash.introBeat === 'BLACKOUT') {
      return (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-black overflow-hidden select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Domain Clash Intro"
        >
          <div
            ref={cameraRef}
            className="relative z-40 flex flex-col items-center justify-center text-center px-6"
          >
            <div
              className="pointer-events-none absolute w-[60vmax] h-[60vmax] rounded-full blur-3xl opacity-35"
              style={{
                background: `radial-gradient(circle, ${clash.p1Accent} 0%, ${clash.p2Accent} 45%, transparent 72%)`,
              }}
            />
            <div className="animate-clash-slam font-pixel text-xs sm:text-sm tracking-[0.44em] text-amber-300 uppercase mb-4 text-stroke-sm">
              {clash.p1Name} VS {clash.p2Name}
            </div>
            <div
              className="animate-clash-slam font-display text-8xl sm:text-[10rem] lg:text-[12rem] font-black tracking-widest text-white leading-none"
              style={{
                textShadow: `0 0 42px ${clash.p1Accent}, 0 0 90px ${clash.p2Accent}, 0 8px 0 #000`,
              }}
            >
              領域展開
            </div>
            <div className="animate-flare-sweep w-[80vw] max-w-3xl h-1 mt-4 bg-gradient-to-r from-transparent via-white to-transparent" />
            <div className="font-pixel text-xs sm:text-base tracking-[0.38em] text-stone-200 mt-4 uppercase">
              RYŌIKI TENKAI
            </div>
          </div>
        </div>
      );
    }

    // BEATS 1–4: Solo Eye Close-Up Zoom (dedicated eyes keyframe!) -> B&W Impact Frame Hand-Sign Snap-Out!
    if (
      isIntro &&
      (clash.introBeat === 'P1_EYES' ||
        clash.introBeat === 'P1_POSE' ||
        clash.introBeat === 'P2_EYES' ||
        clash.introBeat === 'P2_POSE')
    ) {
      const isP1 = clash.introBeat === 'P1_EYES' || clash.introBeat === 'P1_POSE';
      const isEyes = clash.introBeat === 'P1_EYES' || clash.introBeat === 'P2_EYES';
      const art = isEyes ? (isP1 ? p1Eyes : p2Eyes) : isP1 ? p1Pose : p2Pose;
      const backdrop = isP1 ? p1Backdrop : p2Backdrop;
      const fId = isP1 ? clash.p1Id : clash.p2Id;
      const fName = isP1 ? clash.p1Name : clash.p2Name;
      const dName = isP1 ? clash.p1Domain : clash.p2Domain;
      const accent = isP1 ? clash.p1Accent : clash.p2Accent;
      const bright = isP1 ? clash.p1Bright : clash.p2Bright;

      return (
        <div
          key={clash.introBeat}
          className="fixed inset-0 z-40 overflow-hidden bg-black select-none"
          role="dialog"
          aria-modal="true"
          aria-label={`${fName} Domain Expansion`}
        >
          <div ref={cameraRef} className="absolute inset-0 will-change-transform">
            {backdrop && (
              <img
                src={backdrop}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-50 scale-110 blur-[2px]"
              />
            )}

            {art ? (
              <>
                <img
                  src={art}
                  alt={`${fName} Domain Expansion keyframe`}
                  referrerPolicy="no-referrer"
                  className={`${isEyes ? 'animate-eye-zoom' : 'animate-pose-snap'} absolute inset-0 w-full h-full object-cover object-center`}
                />
                <img
                  src={art}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="animate-rgb-glitch pointer-events-none absolute inset-0 w-full h-full object-cover object-center mix-blend-screen"
                  style={{ filter: `hue-rotate(${isP1 ? '20deg' : '-25deg'}) contrast(1.6)` }}
                />
              </>
            ) : (
              <div
                className="absolute inset-0 flex items-center justify-center"
                style={{ background: `radial-gradient(circle at center, ${accent}cc 0%, #06030a 72%)` }}
              >
                <div
                  className={`${isEyes ? 'animate-eye-zoom' : 'animate-pose-snap'} w-72 h-72 sm:w-88 sm:h-88 border-4 border-white bg-[#120919] overflow-hidden shadow-2xl`}
                >
                  <PixelCanvasPortrait fighterId={fId} facing={isP1 ? 1 : -1} size={256} className="w-full h-full" />
                </div>
              </div>
            )}

            <div
              className="animate-slash-sweep pointer-events-none absolute top-1/2 -left-1/4 w-[150%] h-10 -translate-y-1/2"
              style={{
                background: `linear-gradient(90deg, transparent 0%, ${bright} 44%, #ffffff 50%, ${accent} 56%, transparent 100%)`,
                boxShadow: `0 0 42px ${accent}, 0 0 90px ${bright}`,
              }}
            />
          </div>

          <div className="animate-letterbox-in origin-top pointer-events-none absolute inset-x-0 top-0 h-14 sm:h-20 bg-black z-[46]" />
          <div className="animate-letterbox-in origin-bottom pointer-events-none absolute inset-x-0 bottom-0 h-14 sm:h-20 bg-black z-[46]" />

          <div
            className="pointer-events-none absolute inset-0 z-[43]"
            style={{
              background: `linear-gradient(180deg, rgba(0,0,0,0.52) 0%, transparent 25%, transparent 56%, rgba(0,0,0,0.92) 100%)`,
            }}
          />

          <div
            className="animate-edit-flash pointer-events-none absolute inset-0 z-[47]"
            style={{ backgroundColor: isEyes ? '#ffffff' : bright }}
          />

          <div className="relative z-[48] flex h-full flex-col justify-between px-6 sm:px-14 py-16 sm:py-24">
            <div className={`flex items-center ${isP1 ? 'justify-start' : 'justify-end'}`}>
              <span
                className="font-pixel text-xs sm:text-sm tracking-[0.34em] uppercase text-stroke-dark"
                style={{ color: bright }}
              >
                {isEyes ? `${fName} · AWAKENING` : '領域展開 · DOMAIN EXPANSION'}
              </span>
            </div>

            <div className={isP1 ? 'text-left' : 'text-right'}>
              {isEyes ? (
                <div className="animate-clash-slam inline-block">
                  <div
                    className="font-display text-6xl sm:text-8xl lg:text-9xl font-black italic uppercase text-white tracking-wide"
                    style={{ textShadow: `0 0 38px ${accent}, 0 6px 0 #08030c` }}
                  >
                    {isP1 ? '“DOMAIN...”' : '“...EXPANSION”'}
                  </div>
                </div>
              ) : (
                <div className="animate-clash-slam inline-block">
                  <div className="font-pixel text-xs sm:text-base tracking-[0.28em] text-amber-300 text-stroke-dark uppercase mb-1">
                    {fName}
                  </div>
                  <h2
                    className="font-display text-6xl sm:text-8xl lg:text-9xl font-black italic uppercase leading-[0.84] text-white"
                    style={{
                      textShadow: `0 0 42px ${accent}, 0 6px 0 #09040e, -3px -3px 0 #09040e, 3px 3px 0 #09040e`,
                    }}
                  >
                    {dName}
                  </h2>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // BEAT 5: Ultra-Fast AMV Montage Cycling Eyes -> Pose -> Domain Backdrop right before the Judas DROP!
    if (isIntro && clash.introBeat === 'MONTAGE') {
      const cutIdx = Math.floor(clash.introElapsedSec * 5.2);
      const showP1 = cutIdx % 2 === 0;
      const artPick = cutIdx % 3;
      const art = showP1
        ? artPick === 0
          ? p1Eyes
          : artPick === 1
            ? p1Pose
            : p1Backdrop ?? p1Pose
        : artPick === 0
          ? p2Eyes
          : artPick === 1
            ? p2Pose
            : p2Backdrop ?? p2Pose;
      const fId = showP1 ? clash.p1Id : clash.p2Id;
      const fName = showP1 ? clash.p1Name : clash.p2Name;
      const accent = showP1 ? clash.p1Accent : clash.p2Accent;
      const bright = showP1 ? clash.p1Bright : clash.p2Bright;
      const flashWord = cutIdx % 4 === 0 ? 'RYŌIKI' : cutIdx % 4 === 1 ? 'TENKAI' : cutIdx % 4 === 2 ? '領域' : '展開';

      return (
        <div
          className="fixed inset-0 z-40 overflow-hidden bg-black select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Domain Clash Montage"
        >
          <div ref={cameraRef} className="absolute inset-0 will-change-transform">
            <div key={cutIdx} className="animate-montage-cut absolute inset-0">
              {art ? (
                <img
                  src={art}
                  alt={`${fName} flash cut`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center"
                  style={{ background: `radial-gradient(circle, ${accent} 0%, #090612 70%)` }}
                >
                  <PixelCanvasPortrait fighterId={fId} facing={showP1 ? 1 : -1} size={256} className="w-72 h-72" />
                </div>
              )}
            </div>
          </div>
          <div className="pointer-events-none fixed inset-0 z-[48] flex items-center justify-center">
            <div
              key={cutIdx}
              className="animate-clash-slam font-display text-8xl sm:text-[10rem] lg:text-[12rem] font-black italic uppercase tracking-tighter text-white"
              style={{
                textShadow: `0 0 48px ${accent}, 0 0 24px ${bright}, 0 10px 0 #000`,
              }}
            >
              {flashWord}
            </div>
          </div>
        </div>
      );
    }

    // BEATS 6–7 (DROP / COUNTDOWN), MASH, AND RESOLVE
    const winnerBackdrop = clash.winner === 0 ? p1Backdrop : p2Backdrop;
    const winnerPose = clash.winner === 0 ? p1Pose : p2Pose;

    return (
      <div
        className="fixed inset-0 z-40 flex flex-col items-center justify-between overflow-hidden select-none"
        role="dialog"
        aria-modal="true"
        aria-label="Domain Clash"
        onPointerDown={(e) => {
          if (isMash && !(e.target as HTMLElement).closest('button')) {
            e.preventDefault();
            onTap(mode === '2P' && e.button === 2 ? 1 : 0);
          }
        }}
      >
        <div ref={cameraRef} className="pointer-events-none absolute inset-0 bg-black will-change-transform">
          {isResolve && winnerBackdrop && (
            <img
              src={winnerBackdrop}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="animate-pose-snap absolute inset-0 w-full h-full object-cover object-center opacity-85"
            />
          )}

          {/* Left Panel (P1) */}
          <div
            className="absolute inset-0 transition-all duration-75 overflow-hidden"
            style={{
              clipPath: isResolve
                ? clash.winner === 0
                  ? 'polygon(0 0, 100% 0, 100% 100%, 0 100%)'
                  : 'polygon(0 0, 0 0, 0 100%, 0 100%)'
                : `polygon(0 0, ${Math.min(100, seamPct + 8)}% 0, ${Math.max(0, seamPct - 8)}% 100%, 0 100%)`,
            }}
          >
            {p1Backdrop && (
              <img
                src={p1Backdrop}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
              />
            )}
            {p1Pose ? (
              <img
                src={isResolve && clash.winner === 0 ? winnerPose ?? p1Pose : p1Pose}
                alt={`${clash.p1Name} Domain pose`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center mix-blend-screen"
                style={{
                  filter: isMash && p1Winning ? 'brightness(1.18) contrast(1.25)' : 'brightness(0.84) contrast(1.14)',
                  transform: isResolve && clash.winner === 0 ? 'scale(1.08)' : 'scale(1.05)',
                }}
              />
            ) : (
              <div
                className="w-full h-full"
                style={{ background: `radial-gradient(circle at 24% 50%, ${clash.p1Accent}aa 0%, #090612 72%)` }}
              />
            )}
            <div
              className="absolute inset-0"
              style={{ background: `linear-gradient(90deg, ${clash.p1Accent}36 0%, rgba(0,0,0,0.22) 100%)` }}
            />
          </div>

          {/* Right Panel (P2) */}
          <div
            className="absolute inset-0 transition-all duration-75 overflow-hidden"
            style={{
              clipPath: isResolve
                ? clash.winner === 1
                  ? 'polygon(0 0, 100% 0, 100% 100%, 0 100%)'
                  : 'polygon(100% 0, 100% 0, 100% 100%, 100% 100%)'
                : `polygon(${Math.min(100, seamPct + 8)}% 0, 100% 0, 100% 100%, ${Math.max(0, seamPct - 8)}% 100%)`,
            }}
          >
            {p2Backdrop && (
              <img
                src={p2Backdrop}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
              />
            )}
            {p2Pose ? (
              <img
                src={isResolve && clash.winner === 1 ? winnerPose ?? p2Pose : p2Pose}
                alt={`${clash.p2Name} Domain pose`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center mix-blend-screen"
                style={{
                  filter: isMash && !p1Winning ? 'brightness(1.18) contrast(1.25)' : 'brightness(0.84) contrast(1.14)',
                  transform: isResolve && clash.winner === 1 ? 'scale(1.08)' : 'scale(1.05)',
                }}
              />
            ) : (
              <div
                className="w-full h-full"
                style={{ background: `radial-gradient(circle at 76% 50%, ${clash.p2Accent}aa 0%, #120408 72%)` }}
              />
            )}
            <div
              className="absolute inset-0"
              style={{ background: `linear-gradient(270deg, ${clash.p2Accent}36 0%, rgba(0,0,0,0.22) 100%)` }}
            />
          </div>

          {isMash && (
            <div
              className="animate-beat-pulse absolute inset-0 border-[8px]"
              style={{ borderColor: p1Winning ? clash.p1Accent : clash.p2Accent }}
            />
          )}

          {!isResolve && (
            <div
              className="animate-seam-glow absolute top-0 bottom-0 w-2 -translate-x-1/2 transition-all duration-75"
              style={{
                left: `${seamPct}%`,
                background: 'linear-gradient(180deg, #ffffff 0%, #fef08a 50%, #ffffff 100%)',
                boxShadow: `0 0 28px 6px #ffffff, 0 0 64px 16px ${p1Winning ? clash.p1Accent : clash.p2Accent}`,
                transform: 'skewX(-11deg)',
              }}
            />
          )}

          {(clash.introBeat === 'DROP' || isResolve) && (
            <div
              key={isResolve ? 'resolve-flash' : 'drop-flash'}
              className="animate-edit-flash absolute inset-0"
              style={{ backgroundColor: '#ffffff' }}
            />
          )}

          <div className="absolute inset-0 bg-gradient-to-b from-black/82 via-black/14 to-black/88" />
        </div>

        {/* Top Bold DOMAIN CLASH Header */}
        <div className="relative z-[48] flex flex-col items-center pt-5 sm:pt-7 px-4 text-center">
          <div className="font-pixel text-[10px] sm:text-xs tracking-[0.34em] text-amber-300 uppercase text-stroke-sm">
            {isResolve
              ? 'DOMAIN SHATTERED'
              : isMash
                ? `SPAM TO OVERWHELM · ${clash.remainingSec.toFixed(1)}s`
                : '領域展開 · THE DROP'}
          </div>
          <h2
            className={`font-display font-black italic uppercase tracking-tight leading-[0.85] text-white mt-1 ${
              isIntro || isResolve
                ? 'text-6xl sm:text-8xl lg:text-9xl animate-clash-slam'
                : 'text-5xl sm:text-7xl lg:text-8xl'
            }`}
            style={{
              textShadow: `0 0 38px ${p1Winning ? clash.p1Accent : clash.p2Accent}, 0 6px 0 #09040e, -3px -3px 0 #09040e, 3px 3px 0 #09040e`,
            }}
          >
            {isResolve ? 'SHATTERED!' : 'DOMAIN CLASH'}
          </h2>
        </div>

        {/* Center Fighter Info + Countdown / Power Bar / Live Audio Visualizer */}
        <div className="relative z-[48] w-full max-w-5xl px-4 sm:px-8 flex flex-col items-center gap-4 sm:gap-5">
          <div className="w-full flex items-center justify-between gap-3 sm:gap-6">
            <div className="flex items-center gap-3 min-w-0">
              {!p1Pose && (
                <div
                  className="w-16 h-16 sm:w-24 sm:h-24 border-4 bg-[#120919] shrink-0 overflow-hidden shadow-2xl"
                  style={{ borderColor: clash.p1Accent }}
                >
                  <PixelCanvasPortrait fighterId={clash.p1Id} facing={1} size={96} className="w-full h-full" />
                </div>
              )}
              <div className="text-left min-w-0">
                <div className="font-pixel text-[10px] sm:text-xs text-rose-300 text-stroke-sm">P1</div>
                <div className="font-display text-3xl sm:text-5xl font-black text-white leading-none text-stroke-dark truncate">
                  {clash.p1Name}
                </div>
                <div
                  className="font-pixel text-[9px] sm:text-xs mt-1 truncate text-stroke-sm"
                  style={{ color: clash.p1Bright }}
                >
                  {clash.p1Domain}
                </div>
                {(isMash || isResolve) && (
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="font-mono-num font-pixel text-base sm:text-2xl text-amber-300 text-stroke-dark">
                      ×{clash.p1Clicks}
                    </span>
                    {isMash && p1Cps > 0 && (
                      <span className="font-mono-num text-xs sm:text-sm text-sky-200 text-stroke-sm">
                        {p1Cps.toFixed(1)}/s
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="hidden sm:flex flex-col items-center justify-center px-2 shrink-0 text-center">
              {isIntro && (
                <div
                  key={clash.countdownLabel}
                  className="animate-clash-slam font-display text-6xl lg:text-8xl font-black italic text-amber-300 text-stroke-dark leading-none"
                >
                  {clash.countdownLabel}
                </div>
              )}
              {isMash && (
                <div className="flex flex-col items-center">
                  <Zap className="w-9 h-9 text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.95)]" />
                  <div className="font-mono-num font-pixel text-2xl text-white text-stroke-dark mt-0.5">
                    {clash.remainingSec.toFixed(1)}s
                  </div>
                </div>
              )}
              {isResolve && (
                <div className="animate-clash-slam font-display text-5xl lg:text-6xl font-black italic text-amber-300 text-stroke-dark leading-none uppercase">
                  {clash.countdownLabel}
                </div>
              )}
            </div>

            <div className="flex flex-row-reverse items-center gap-3 min-w-0">
              {!p2Pose && (
                <div
                  className="w-16 h-16 sm:w-24 sm:h-24 border-4 bg-[#120919] shrink-0 overflow-hidden shadow-2xl"
                  style={{ borderColor: clash.p2Accent }}
                >
                  <PixelCanvasPortrait fighterId={clash.p2Id} facing={-1} size={96} className="w-full h-full" />
                </div>
              )}
              <div className="text-right min-w-0">
                <div className="font-pixel text-[10px] sm:text-xs text-sky-300 text-stroke-sm">
                  {mode === '1P' ? 'AI' : mode === 'TRAINING' ? 'DUMMY' : 'P2'}
                </div>
                <div className="font-display text-3xl sm:text-5xl font-black text-white leading-none text-stroke-dark truncate">
                  {clash.p2Name}
                </div>
                <div
                  className="font-pixel text-[9px] sm:text-xs mt-1 truncate text-stroke-sm"
                  style={{ color: clash.p2Bright }}
                >
                  {clash.p2Domain}
                </div>
                {(isMash || isResolve) && (
                  <div className="flex flex-row-reverse items-baseline gap-2 mt-1">
                    <span className="font-mono-num font-pixel text-base sm:text-2xl text-amber-300 text-stroke-dark">
                      ×{clash.p2Clicks}
                    </span>
                    {isMash && p2Cps > 0 && (
                      <span className="font-mono-num text-xs sm:text-sm text-rose-200 text-stroke-sm">
                        {p2Cps.toFixed(1)}/s
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="sm:hidden text-center">
            <div
              key={clash.countdownLabel}
              className="animate-clash-slam font-display text-5xl font-black italic text-amber-300 text-stroke-dark leading-none"
            >
              {isMash ? `${clash.remainingSec.toFixed(1)}s · SPAM!` : clash.countdownLabel}
            </div>
          </div>

          <div className="w-full max-w-3xl">
            <div className="relative h-7 sm:h-10 bg-[#0b0610] border-4 border-white shadow-[0_0_32px_rgba(255,255,255,0.45)] overflow-visible">
              <div
                className="absolute inset-y-0 left-0 transition-all duration-75"
                style={{
                  width: `${seamPct}%`,
                  background: `linear-gradient(90deg, ${clash.p1Accent} 0%, ${clash.p1Bright} 100%)`,
                }}
              />
              <div
                className="absolute inset-y-0 right-0 transition-all duration-75"
                style={{
                  width: `${100 - seamPct}%`,
                  background: `linear-gradient(270deg, ${clash.p2Accent} 0%, ${clash.p2Bright} 100%)`,
                }}
              />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-0.5 bg-white/55 -translate-x-1/2" />
              <div
                className="pointer-events-none absolute top-1/2 w-6 h-12 sm:w-7 sm:h-15 bg-white animate-clash-spark transition-all duration-75"
                style={{
                  left: `${seamPct}%`,
                  boxShadow: `0 0 24px 6px #ffffff, 0 0 42px 10px ${p1Winning ? clash.p1Accent : clash.p2Accent}`,
                }}
              />
            </div>

            <div className="mt-2.5 flex items-end justify-center gap-1 h-6" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, idx) => (
                <div
                  key={idx}
                  ref={(el) => {
                    eqBarsRef.current[idx] = el;
                  }}
                  className="w-2 sm:w-3 h-full origin-bottom transition-none opacity-85"
                  style={{
                    transform: 'scaleY(0.18)',
                    background:
                      idx < 8
                        ? `linear-gradient(to top, ${clash.p1Accent}, #ffffff)`
                        : `linear-gradient(to top, ${clash.p2Accent}, #ffffff)`,
                  }}
                />
              ))}
            </div>

            <div className="flex items-center justify-between mt-1 font-mono-num font-pixel text-[10px] sm:text-xs text-white text-stroke-sm">
              <span>{clash.meter}%</span>
              <span>{100 - clash.meter}%</span>
            </div>
          </div>
        </div>

        <div className="relative z-[48] pb-6 sm:pb-9 px-4 flex flex-col items-center gap-2 text-center">
          {isMash ? (
            <>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onTap(0);
                }}
                className="px-10 sm:px-14 py-3 sm:py-4 bg-amber-400 hover:bg-amber-300 active:scale-95 text-[#120914] font-display text-3xl sm:text-4xl font-black italic tracking-wider uppercase border-4 border-white shadow-[0_6px_0_#78350f,0_0_32px_rgba(251,191,36,0.75)] transition-transform cursor-pointer whitespace-nowrap"
              >
                {mode === '2P' ? 'P1 SPAM / CLICK!' : 'SPAM KEYS & CLICK!'}
              </button>
              <div className="font-pixel text-[9px] sm:text-[11px] text-stone-200 text-stroke-sm tracking-wider">
                {mode === '2P'
                  ? 'P1: WASD / KEYS / LEFT CLICK · P2: ARROWS / NUMPAD / RIGHT CLICK'
                  : 'MASH ANY KEY OR CLICK FAST TO SHATTER THEIR DOMAIN!'}
              </div>
            </>
          ) : isIntro ? (
            <div className="font-pixel text-xs sm:text-sm text-amber-200 text-stroke-sm tracking-[0.2em] uppercase">
              GET READY TO SPAM KEYS &amp; CLICKS...
            </div>
          ) : (
            <div className="font-pixel text-xs sm:text-sm text-white text-stroke-sm tracking-[0.2em] uppercase">
              {clash.winner === 0
                ? `${clash.p1Name}'S ${clash.p1Domain.toUpperCase()} TAKES OVER!`
                : `${clash.p2Name}'S ${clash.p2Domain.toUpperCase()} TAKES OVER!`}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {renderBeatContent()}
      <canvas
        ref={canvasRef}
        className="pointer-events-none fixed inset-0 z-[45]"
        aria-hidden="true"
      />
      <div className="film-scanlines pointer-events-none fixed inset-0 z-[44] opacity-40" aria-hidden="true" />
      {isIntro && onSkipIntro && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSkipIntro();
          }}
          className="fixed top-4 right-4 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 bg-black/75 hover:bg-white/20 border border-white/35 text-stone-100 hover:text-white font-pixel text-[10px] tracking-wider uppercase cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Skip</span>
          <FastForward className="w-3.5 h-3.5" />
        </button>
      )}
    </>
  );
}
