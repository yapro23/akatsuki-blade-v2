import { useEffect, useRef } from 'react';
import { FighterId } from '../game/types';
import { drawPixelPortrait } from '../game/spriteRenderer';

interface PixelCanvasPortraitProps {
  fighterId: FighterId;
  facing?: 1 | -1;
  size?: number;
  className?: string;
}

export function PixelCanvasPortrait({
  fighterId,
  facing = 1,
  size = 96,
  className = '',
}: PixelCanvasPortraitProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPixelPortrait(ctx, fighterId, canvas.width, canvas.height, facing);
  }, [fighterId, facing]);

  return (
    <canvas
      ref={ref}
      width={size}
      height={size}
      className={`pixelated block ${className}`}
      aria-hidden="true"
    />
  );
}
