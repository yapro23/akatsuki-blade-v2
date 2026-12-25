import { HelpCircle, Pause, Volume2, VolumeX } from 'lucide-react';
import {
  DOMAIN_BACKDROP_ART,
  DOMAIN_EYES_ART,
  DOMAIN_POSE_ART,
  HudSnapshot,
  InputState,
  WINS_NEEDED,
} from '../game/types';
import { PixelCanvasPortrait } from './PixelCanvasPortrait';

interface BattleHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onOpenControls: () => void;
  onTouchChange: (partial: Partial<InputState>) => void;
  onTriggerAbility: (slot: 'skill1' | 'skill2' | 'summon' | 'domain' | 'transform' | 'extra') => void;
}

const ABILITY_SLOTS: Array<'skill1' | 'skill2' | 'summon' | 'domain'> = [
  'skill1',
  'skill2',
  'summon',
  'domain',
];

const SLOT_ROLE_LABELS = ['SKILL 1', 'SKILL 2', 'SPECIAL', 'ULTIMATE'];

export function BattleHud({
  hud,
  muted,
  onToggleMute,
  onPause,
  onOpenControls,
  onTouchChange,
  onTriggerAbility,
}: BattleHudProps) {
  const p1Pct = Math.max(0, Math.min(100, (hud.p1.hp / hud.p1.maxHp) * 100));
  const p1TrailPct = Math.max(p1Pct, Math.min(100, (hud.p1.displayHp / hud.p1.maxHp) * 100));
  const p2Pct = Math.max(0, Math.min(100, (hud.p2.hp / hud.p2.maxHp) * 100));
  const p2TrailPct = Math.max(p2Pct, Math.min(100, (hud.p2.displayHp / hud.p2.maxHp) * 100));

  const timerUrgent = hud.timer <= 15;

  const touchBind = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      onTouchChange({ [key]: true });
    },
    onPointerUp: () => onTouchChange({ [key]: false }),
    onPointerLeave: () => onTouchChange({ [key]: false }),
    onPointerCancel: () => onTouchChange({ [key]: false }),
  });

  const isMaxForm = hud.p1.hasExtraForm ? hud.p1.formLevel >= 3 : hud.p1.formLevel >= 2;
  const awakenPct = Math.max(0, Math.min(100, hud.p1.awaken));
  const nextThreshold = hud.p1.formLevel === 0 ? 50 : 100;
  const lowHp = p1Pct > 0 && p1Pct <= 25;
  const getComboRank = (c: number) => {
    if (c >= 15) return { label: 'SSS · GODLIKE', color: '#fb7185' };
    if (c >= 10) return { label: 'S · SAVAGE', color: '#fbbf24' };
    if (c >= 6) return { label: 'A · BRUTAL', color: '#c084fc' };
    if (c >= 4) return { label: 'B · GREAT', color: '#38bdf8' };
    return { label: 'HIT COMBO', color: '#f5efe6' };
  };
  const p1Rank = getComboRank(hud.p1.combo);
  const p2Rank = getComboRank(hud.p2.combo);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Low HP Pulsing Desperation Edge Glow */}
      {lowHp && hud.phase === 'FIGHT' && (
        <div
          className="animate-low-hp pointer-events-none fixed inset-0 z-0"
          style={{
            boxShadow: 'inset 0 0 84px rgba(225, 29, 72, 0.58)',
          }}
          aria-hidden="true"
        />
      )}
      {/* Top Arena HUD */}
      <div className="w-full px-3 pt-2.5 sm:px-5 sm:pt-3">
        <div className="mx-auto max-w-6xl flex items-start gap-2 sm:gap-3.5">
          {/* P1 Side */}
          <div className="flex-1 flex items-start gap-2 sm:gap-2.5 min-w-0">
            <div
              className="shrink-0 w-10 h-10 sm:w-13 sm:h-13 border-2 bg-[#140d1a] overflow-hidden shadow-lg"
              style={{
                borderColor: hud.p1.nextFormReady
                  ? '#fbbf24'
                  : hud.p1.formLevel > 0
                    ? '#fef08a'
                    : hud.p1.accent,
              }}
            >
              <PixelCanvasPortrait fighterId={hud.p1.id} facing={1} size={52} className="w-full h-full" />
            </div>

            <div className="flex-1 min-w-0 pt-0.5">
              <div className="flex items-baseline justify-between gap-2 mb-0.5">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-pixel text-[11px] sm:text-xs text-white text-stroke-sm truncate">
                    {hud.p1.name}
                  </span>
                  {hud.p1.level && (
                    <span className="font-pixel text-[8px] px-1 py-0.5 bg-amber-500/20 border border-amber-400/45 text-amber-200 leading-none">
                      LV{hud.p1.level}
                    </span>
                  )}
                  {hud.p1.isKlmActive && (
                    <span className="font-pixel text-[8px] px-1 py-0.5 bg-yellow-400/25 border border-yellow-300 text-yellow-100 leading-none shadow-[0_0_8px_rgba(250,204,21,0.55)]">
                      KLM
                    </span>
                  )}
                  <span
                    className={`hidden sm:inline font-pixel text-[9px] truncate text-stroke-sm ${
                      hud.p1.formLevel === 3
                        ? 'text-yellow-200'
                        : hud.p1.formLevel === 2
                          ? 'text-amber-300'
                          : hud.p1.formLevel === 1
                            ? 'text-sky-300'
                            : 'text-stone-400'
                    }`}
                  >
                    {hud.p1.formName}
                    {hud.p1.formBuffLabel ? ` · ${hud.p1.formBuffLabel}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0" aria-label={`Player 1 round wins: ${hud.p1.wins}`}>
                  <span className="hidden md:inline font-mono-num text-[11px] text-stone-300/90 text-stroke-sm mr-1">
                    {Math.max(0, Math.round(hud.p1.hp))}/{hud.p1.maxHp}
                  </span>
                  {Array.from({ length: WINS_NEEDED }).map((_, i) => (
                    <span
                      key={i}
                      className={`inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rotate-45 border border-black/80 ${
                        i < hud.p1.wins ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]' : 'bg-stone-800/80'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="relative h-3.5 sm:h-4.5 bg-[#120b18]/90 border-2 border-[#f5efe6]/75 hp-skew-left overflow-hidden shadow-md">
                <div
                  className="absolute inset-y-0 right-0 bg-amber-100/85 transition-all duration-150"
                  style={{ width: `${p1TrailPct}%` }}
                />
                <div
                  className="absolute inset-y-0 right-0 transition-all duration-75"
                  style={{
                    width: `${p1Pct}%`,
                    background:
                      p1Pct < 25
                        ? 'linear-gradient(90deg, #991b1b 0%, #ef4444 100%)'
                        : 'linear-gradient(90deg, #be123c 0%, #e11d48 55%, #fb7185 100%)',
                  }}
                />
              </div>

              {/* Awaken Bar */}
              <div className="mt-1 flex items-center gap-2">
                <div className="relative h-1.5 flex-1 max-w-[190px] bg-[#120b18]/90 border border-white/35 hp-skew-left overflow-hidden">
                  <div
                    className="h-full transition-all duration-100"
                    style={{
                      width: `${isMaxForm ? 100 : awakenPct}%`,
                      background: isMaxForm
                        ? 'linear-gradient(90deg, #f59e0b 0%, #fef08a 100%)'
                        : hud.p1.nextFormReady
                          ? 'linear-gradient(90deg, #fbbf24 0%, #ffffff 100%)'
                          : 'linear-gradient(90deg, #6366f1 0%, #38bdf8 100%)',
                    }}
                  />
                  {hud.p1.formLevel === 0 && (
                    <span
                      className="absolute inset-y-0 w-px bg-amber-200/80"
                      style={{ left: '50%' }}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span
                  className={`font-pixel text-[8px] sm:text-[9px] tracking-wide whitespace-nowrap text-stroke-sm ${
                    hud.p1.formLockedLevel
                      ? 'text-rose-300'
                      : hud.p1.isMahoragaSwapReady || hud.p1.nextFormReady
                        ? 'text-amber-300'
                        : 'text-stone-300/85'
                  }`}
                >
                  {isMaxForm
                    ? 'MAX FORM'
                    : hud.p1.formLockedLevel
                      ? `LV ${hud.p1.formLockedLevel} FOR FORM`
                      : hud.p1.nextFormReady
                        ? `AWAKEN READY [G]`
                        : `AWK ${hud.p1.awaken}%`}
                </span>
              </div>

              {/* Guard Bar (shown when damaged) + Status/Debuff Badges */}
              {(hud.p1.guardPct < 99 || hud.p1.statusBadges.length > 0) && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {hud.p1.guardPct < 99 && (
                    <div
                      className="relative h-1 w-20 bg-[#120b18]/90 border border-sky-300/40 overflow-hidden"
                      title={`Guard ${hud.p1.guardPct}%`}
                    >
                      <div
                        className="h-full transition-all duration-75"
                        style={{
                          width: `${Math.max(0, Math.min(100, hud.p1.guardPct))}%`,
                          backgroundColor:
                            hud.p1.guardPct < 25
                              ? '#f43f5e'
                              : hud.p1.guardPct < 50
                                ? '#fbbf24'
                                : '#38bdf8',
                        }}
                      />
                    </div>
                  )}
                  {hud.p1.statusBadges.map((b, i) => (
                    <span
                      key={`${b.label}-${i}`}
                      className="font-pixel text-[7px] sm:text-[8px] px-1.5 py-0.5 border border-white/25 uppercase tracking-wide animate-pulse"
                      style={{ color: b.color, backgroundColor: b.bg }}
                    >
                      {b.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Center Round Timer */}
          <div className="shrink-0 flex flex-col items-center px-1 sm:px-2">
            <div
              className={`font-pixel text-[8px] sm:text-[9px] text-stroke-sm tracking-widest leading-none mb-0.5 ${
                hud.raid
                  ? 'text-amber-300'
                  : hud.isTraining
                    ? 'text-cyan-300'
                    : 'text-amber-300/90'
              }`}
            >
              {hud.raid ? `P${hud.raid.phase} RAID` : hud.isTraining ? 'LAB' : `R${hud.roundNumber}`}
            </div>
            <div
              className={`font-pixel text-xl sm:text-3xl leading-none font-bold text-stroke-dark font-mono-num ${
                hud.raid
                  ? 'text-amber-200'
                  : hud.isTraining
                    ? 'text-cyan-200'
                    : timerUrgent
                      ? 'text-rose-400'
                      : 'text-[#fff7ed]'
              }`}
            >
              {hud.raid ? `P${hud.raid.phase}` : hud.isTraining ? '∞' : String(Math.max(0, hud.timer)).padStart(2, '0')}
            </div>
          </div>

          {/* P2 Side */}
          <div className="flex-1 flex flex-row-reverse items-start gap-2 sm:gap-2.5 min-w-0">
            <div
              className="shrink-0 w-10 h-10 sm:w-13 sm:h-13 border-2 bg-[#140d1a] overflow-hidden shadow-lg"
              style={{
                borderColor: hud.p2.formLevel > 0 ? '#fef08a' : hud.p2.accent,
              }}
            >
              <PixelCanvasPortrait fighterId={hud.p2.id} facing={-1} size={52} className="w-full h-full" />
            </div>

            <div className="flex-1 min-w-0 pt-0.5">
              <div className="flex flex-row-reverse items-baseline justify-between gap-2 mb-0.5">
                <div className="flex flex-row-reverse items-baseline gap-2 min-w-0">
                  <span className="font-pixel text-[11px] sm:text-xs text-white text-stroke-sm truncate">
                    {hud.p2.name}
                  </span>
                  <span
                    className={`hidden sm:inline font-pixel text-[9px] truncate text-stroke-sm ${
                      hud.p2.formLevel >= 2
                        ? 'text-amber-300'
                        : hud.p2.formLevel === 1
                          ? 'text-sky-300'
                          : 'text-stone-400'
                    }`}
                  >
                    {hud.p2.formName}
                    {hud.p2.formBuffLabel ? ` · ${hud.p2.formBuffLabel}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0" aria-label={`Player 2 round wins: ${hud.p2.wins}`}>
                  {hud.raid ? (
                    <span className="font-pixel text-[7px] sm:text-[8px] px-1.5 py-0.5 bg-amber-950/90 border border-amber-400/60 text-amber-200 uppercase">
                      {hud.raid.bossName}
                    </span>
                  ) : hud.isTraining ? (
                    <span className="font-pixel text-[7px] sm:text-[8px] px-1.5 py-0.5 bg-cyan-950/90 border border-cyan-400/50 text-cyan-200 uppercase">
                      DUMMY · {(hud.dummyBehavior ?? 'stand').toUpperCase()}
                    </span>
                  ) : (
                    Array.from({ length: WINS_NEEDED }).map((_, i) => (
                      <span
                        key={i}
                        className={`inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rotate-45 border border-black/80 ${
                          i < hud.p2.wins ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]' : 'bg-stone-800/80'
                        }`}
                      />
                    ))
                  )}
                  <span className="hidden md:inline font-mono-num text-[11px] text-stone-300/90 text-stroke-sm ml-1">
                    {Math.max(0, Math.round(hud.p2.hp))}/{hud.p2.maxHp}
                  </span>
                </div>
              </div>

              <div className="relative h-3.5 sm:h-4.5 bg-[#120b18]/90 border-2 border-[#f5efe6]/75 hp-skew-right overflow-hidden shadow-md">
                <div
                  className="absolute inset-y-0 left-0 bg-amber-100/85 transition-all duration-150"
                  style={{ width: `${p2TrailPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 transition-all duration-75"
                  style={{
                    width: `${p2Pct}%`,
                    background:
                      p2Pct < 25
                        ? 'linear-gradient(270deg, #991b1b 0%, #ef4444 100%)'
                        : 'linear-gradient(270deg, #0369a1 0%, #0284c7 55%, #38bdf8 100%)',
                  }}
                />
              </div>

              <div className="mt-1 flex flex-row-reverse items-center gap-2">
                <div className="relative h-1.5 flex-1 max-w-[190px] bg-[#120b18]/90 border border-white/35 hp-skew-right overflow-hidden">
                  <div
                    className="h-full ml-auto transition-all duration-100"
                    style={{
                      width: `${hud.p2.formLevel >= 2 ? 100 : hud.p2.awaken}%`,
                      background:
                        hud.p2.formLevel >= 2
                          ? 'linear-gradient(270deg, #f59e0b 0%, #fef08a 100%)'
                          : 'linear-gradient(270deg, #6366f1 0%, #38bdf8 100%)',
                    }}
                  />
                </div>
                <span className="font-pixel text-[8px] sm:text-[9px] tracking-wide whitespace-nowrap text-stone-300/85 text-stroke-sm">
                  {hud.p2.formLevel === 3 ? 'FINAL FORM' : hud.p2.formLevel === 2 ? 'MAX FORM' : `AWK ${hud.p2.awaken}%`}
                </span>
              </div>

              {(hud.p2.guardPct < 99 || hud.p2.statusBadges.length > 0) && (
                <div className="mt-1 flex flex-row-reverse flex-wrap items-center gap-1.5">
                  {hud.p2.guardPct < 99 && (
                    <div
                      className="relative h-1 w-20 bg-[#120b18]/90 border border-sky-300/40 overflow-hidden"
                      title={`Guard ${hud.p2.guardPct}%`}
                    >
                      <div
                        className="h-full ml-auto transition-all duration-75"
                        style={{
                          width: `${Math.max(0, Math.min(100, hud.p2.guardPct))}%`,
                          backgroundColor:
                            hud.p2.guardPct < 25
                              ? '#f43f5e'
                              : hud.p2.guardPct < 50
                                ? '#fbbf24'
                                : '#38bdf8',
                        }}
                      />
                    </div>
                  )}
                  {hud.p2.statusBadges.map((b, i) => (
                    <span
                      key={`${b.label}-${i}`}
                      className="font-pixel text-[7px] sm:text-[8px] px-1.5 py-0.5 border border-white/25 uppercase tracking-wide animate-pulse"
                      style={{ color: b.color, backgroundColor: b.bg }}
                    >
                      {b.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Utility Buttons */}
          <div className="pointer-events-auto shrink-0 flex items-center gap-1 ml-0.5">
            <button
              onClick={onOpenControls}
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-[#140d1a]/80 border border-white/25 text-stone-200 hover:text-amber-300 hover:border-amber-300/60 transition-colors cursor-pointer"
              aria-label="Controls"
              title="Controls"
            >
              <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <button
              onClick={onToggleMute}
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-[#140d1a]/80 border border-white/25 text-stone-200 hover:text-amber-300 hover:border-amber-300/60 transition-colors cursor-pointer"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
            </button>
            <button
              onClick={onPause}
              className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center bg-[#140d1a]/80 border border-white/25 text-stone-200 hover:text-amber-300 hover:border-amber-300/60 transition-colors cursor-pointer"
              aria-label="Pause game"
              title="Pause (Esc)"
            >
              <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Active Domain Expansion Strip */}
        {hud.activeDomain && (
          <div className="mx-auto mt-2 w-fit px-4 py-1 border-y-2 bg-[#0b0612]/80 text-center shadow-xl"
            style={{ borderColor: hud.activeDomain.accent }}
          >
            <span className="font-pixel text-[9px] sm:text-[10px] tracking-widest uppercase text-white text-stroke-sm">
              {hud.activeDomain.ownerName} ·{' '}
              <span style={{ color: hud.activeDomain.accent }}>{hud.activeDomain.name}</span>
              {hud.activeDomain.effectLabel ? (
                <>
                  {' '}· <span className="text-rose-200">{hud.activeDomain.effectLabel}</span>
                </>
              ) : null}{' '}
              · <span className="font-mono-num text-amber-200">{hud.activeDomain.remainingSec}s</span>
            </span>
          </div>
        )}

        {/* Active Raid Party Allies Compact Strip */}
        {hud.raid && hud.raid.allies.length > 0 && (
          <div className="mx-auto max-w-6xl mt-1.5 flex flex-wrap gap-2 px-1 sm:px-2">
            {hud.raid.allies.map((ally) => {
              const pct = Math.max(0, Math.min(100, (ally.hp / Math.max(1, ally.maxHp)) * 100));
              return (
                <div
                  key={ally.slot}
                  className={`w-36 bg-[#0d0814]/85 border px-2 py-1 ${
                    ally.ko ? 'border-rose-500/50 opacity-60' : 'border-sky-400/40'
                  }`}
                >
                  <div className="flex justify-between items-center text-[8px] font-pixel leading-none mb-1">
                    <span className="truncate text-sky-200">{ally.name}</span>
                    <span className="font-mono-num text-stone-300 ml-1">
                      {ally.ko ? 'KO' : `${ally.hp}/${ally.maxHp}`}
                    </span>
                  </div>
                  <div className="h-1 bg-black/70 overflow-hidden">
                    <div className="h-full bg-sky-400 transition-all duration-100" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Active Summons Compact Bars & Live Combos */}
        <div className="mx-auto max-w-6xl mt-2 flex justify-between items-start px-1 sm:px-2">
          <div className="flex flex-col gap-1.5 items-start">
            {hud.activeSummons
              .filter((s) => s.owner === 0)
              .map((s, idx) => (
                <div key={`${s.name}-${idx}`} className="w-36 bg-[#0d0814]/80 border border-white/20 px-2 py-1">
                  <div className="flex justify-between items-center text-[9px] font-pixel leading-none mb-1">
                    <span className="truncate text-white">{s.name}</span>
                    <span className="font-mono-num text-stone-300 ml-1">{s.pct}%</span>
                  </div>
                  <div className="h-1 bg-black/70 overflow-hidden">
                    <div
                      className="h-full transition-all duration-100"
                      style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                    />
                  </div>
                </div>
              ))}
            {hud.p1.combo >= 2 && (
              <div key={`p1-${hud.p1.combo}`} className="animate-callout flex flex-col items-start mt-1">
                <span className="font-pixel text-2xl sm:text-4xl text-amber-300 text-stroke-dark leading-none font-mono-num">
                  {hud.p1.combo}
                </span>
                <span
                  className="font-pixel text-[9px] sm:text-[10px] text-stroke-sm tracking-wider"
                  style={{ color: p1Rank.color }}
                >
                  {p1Rank.label}
                </span>
                {hud.p1.comboDamage > 0 && (
                  <span className="font-mono-num font-pixel text-[8px] sm:text-[9px] text-rose-200 text-stroke-sm mt-0.5">
                    {hud.p1.comboDamage} DMG
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 items-end">
            {hud.activeSummons
              .filter((s) => s.owner === 1)
              .map((s, idx) => (
                <div key={`${s.name}-${idx}`} className="w-36 bg-[#0d0814]/80 border border-white/20 px-2 py-1">
                  <div className="flex justify-between items-center text-[9px] font-pixel leading-none mb-1">
                    <span className="font-mono-num text-stone-300 mr-1">{s.pct}%</span>
                    <span className="truncate text-white">{s.name}</span>
                  </div>
                  <div className="h-1 bg-black/70 overflow-hidden">
                    <div
                      className="h-full ml-auto transition-all duration-100"
                      style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                    />
                  </div>
                </div>
              ))}
            {hud.p2.combo >= 2 && (
              <div key={`p2-${hud.p2.combo}`} className="animate-callout flex flex-col items-end mt-1">
                <span className="font-pixel text-2xl sm:text-4xl text-sky-300 text-stroke-dark leading-none font-mono-num">
                  {hud.p2.combo}
                </span>
                <span
                  className="font-pixel text-[9px] sm:text-[10px] text-stroke-sm tracking-wider"
                  style={{ color: p2Rank.color }}
                >
                  {p2Rank.label}
                </span>
                {hud.p2.comboDamage > 0 && (
                  <span className="font-mono-num font-pixel text-[8px] sm:text-[9px] text-rose-200 text-stroke-sm mt-0.5">
                    {hud.p2.comboDamage} DMG
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Cut-In Banner (Full-Screen Edit Cutscene for Domain Expansion / Dramatic Banner for Ultimates & Forms) */}
      {hud.cutIn && !hud.domainClash && (() => {
        const poseArt = DOMAIN_POSE_ART[hud.cutIn.fighterId];
        const eyesArt = DOMAIN_EYES_ART[hud.cutIn.fighterId] ?? poseArt;
        const backdropArt = hud.cutIn.domainKind
          ? DOMAIN_BACKDROP_ART[hud.cutIn.domainKind]
          : undefined;
        if (hud.cutIn.isDomain) {
          const elapsed = hud.cutIn.maxTimer - hud.cutIn.timer;
          // 3-beat cinema sequence (210f = 3.5s):
          // Beat 1 (0–64f): Extreme Eye Close-Up Zoom + "領域展開"
          // Beat 2 (64–140f): B&W Impact Frame Snap-Out to Full Hand-Sign Pose + Slash Beam
          // Beat 3 (140–210f): Full Domain World Takeover Reveal + Title Slam!
          const beat: 'eyes' | 'pose' | 'world' =
            elapsed < 64 ? 'eyes' : elapsed < 140 ? 'pose' : 'world';
          const activeArt =
            beat === 'eyes' ? eyesArt : beat === 'pose' ? poseArt : backdropArt ?? poseArt;

          return (
            <div
              key={`${hud.cutIn.fighterId}-${hud.cutIn.headline}`}
              className="animate-cutin-three fixed inset-0 z-40 overflow-hidden bg-black"
            >
              {activeArt ? (
                <>
                  <img
                    key={beat}
                    src={activeArt}
                    alt={`${hud.cutIn.fighterName} ${hud.cutIn.headline}`}
                    referrerPolicy="no-referrer"
                    className={`${
                      beat === 'eyes'
                        ? 'animate-eye-zoom'
                        : beat === 'pose'
                          ? 'animate-pose-snap'
                          : 'animate-edit-zoom'
                    } absolute inset-0 w-full h-full object-cover object-center`}
                  />
                  <img
                    key={`${beat}-rgb`}
                    src={activeArt}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="animate-rgb-glitch pointer-events-none absolute inset-0 w-full h-full object-cover object-center mix-blend-screen"
                    style={{ filter: 'contrast(1.6) saturate(1.4)' }}
                  />
                </>
              ) : (
                <div
                  className="absolute inset-0 flex items-center justify-center"
                  style={{
                    background: `radial-gradient(circle at center, ${hud.cutIn.accent}99 0%, #090612 72%)`,
                  }}
                >
                  <div
                    key={beat}
                    className={`${beat === 'eyes' ? 'animate-eye-zoom' : 'animate-pose-snap'} w-64 h-64 sm:w-80 sm:h-80 border-4 border-white bg-[#120919] overflow-hidden shadow-2xl`}
                  >
                    <PixelCanvasPortrait
                      fighterId={hud.cutIn.fighterId}
                      facing={hud.cutIn.slot === 0 ? 1 : -1}
                      size={256}
                      className="w-full h-full"
                    />
                  </div>
                </div>
              )}

              {/* Subtle spinning speedlines on Pose & World beats */}
              {beat !== 'eyes' && (
                <svg
                  className="animate-speedline-spin pointer-events-none absolute top-1/2 left-1/2 w-[150vmax] h-[150vmax] opacity-30"
                  viewBox="0 0 200 200"
                  aria-hidden="true"
                >
                  {Array.from({ length: 24 }).map((_, i) => {
                    const ang = (i * Math.PI) / 12;
                    return (
                      <line
                        key={i}
                        x1={100 + Math.cos(ang) * 32}
                        y1={100 + Math.sin(ang) * 32}
                        x2={100 + Math.cos(ang) * 105}
                        y2={100 + Math.sin(ang) * 105}
                        stroke={i % 3 === 0 ? '#ffffff' : hud.cutIn!.accent}
                        strokeWidth={i % 4 === 0 ? 1.8 : 0.9}
                      />
                    );
                  })}
                </svg>
              )}

              {beat !== 'eyes' && (
                <div
                  key={`${beat}-slash`}
                  className="animate-slash-sweep pointer-events-none absolute top-1/2 -left-1/4 w-[150%] h-9 -translate-y-1/2"
                  style={{
                    background: `linear-gradient(90deg, transparent 0%, #ffffff 50%, ${hud.cutIn.accent} 58%, transparent 100%)`,
                    boxShadow: `0 0 38px ${hud.cutIn.accent}`,
                  }}
                />
              )}

              <div className="film-scanlines pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />
              <div className="animate-letterbox-in origin-top pointer-events-none absolute inset-x-0 top-0 h-14 sm:h-20 bg-black" />
              <div className="animate-letterbox-in origin-bottom pointer-events-none absolute inset-x-0 bottom-0 h-14 sm:h-20 bg-black" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/92 via-transparent to-black/52" />
              <div
                key={`flash-${beat}`}
                className="animate-edit-flash pointer-events-none absolute inset-0"
                style={{ backgroundColor: beat === 'eyes' ? '#ffffff' : hud.cutIn.accent }}
              />

              <div className="relative z-10 flex h-full flex-col justify-between px-6 sm:px-14 py-16 sm:py-24">
                <div className="flex items-center justify-between">
                  <span
                    className="font-pixel text-xs sm:text-sm tracking-[0.32em] uppercase text-stroke-dark"
                    style={{ color: hud.cutIn.accent }}
                  >
                    {beat === 'eyes'
                      ? `${hud.cutIn.fighterName} · 領域展開`
                      : beat === 'pose'
                        ? 'DOMAIN EXPANSION'
                        : 'SURE-HIT BARRIER ACTIVE'}
                  </span>
                  <span className="font-pixel text-xs sm:text-sm text-white/90 text-stroke-dark">
                    {hud.cutIn.fighterName}
                  </span>
                </div>
                <div className={hud.cutIn.slot === 0 ? 'text-left' : 'text-right'}>
                  <h2
                    key={beat}
                    className="animate-clash-slam inline-block font-display text-6xl sm:text-8xl lg:text-9xl font-black italic uppercase leading-[0.84] text-white"
                    style={{
                      textShadow: `0 0 42px ${hud.cutIn.accent}, 0 6px 0 #09040e, -3px -3px 0 #09040e, 3px 3px 0 #09040e`,
                    }}
                  >
                    {beat === 'eyes' ? '領域展開' : hud.cutIn.headline}
                  </h2>
                </div>
              </div>
            </div>
          );
        }
        return (
          <div className="fixed inset-x-0 top-1/2 -translate-y-1/2 z-40 overflow-hidden">
            <div
              className="animate-cutin-short flex items-center justify-center gap-5 sm:gap-7 py-5 px-6 border-y-4 border-white shadow-2xl"
              style={{
                background: `linear-gradient(90deg, #0b0610 0%, ${hud.cutIn.accent} 45%, #0b0610 100%)`,
              }}
            >
              <div className="w-20 h-20 sm:w-28 sm:h-28 border-2 border-white bg-[#140d1a] shrink-0 overflow-hidden">
                <PixelCanvasPortrait
                  fighterId={hud.cutIn.fighterId}
                  facing={hud.cutIn.slot === 0 ? 1 : -1}
                  size={112}
                  className="w-full h-full"
                />
              </div>
              <div className="text-left min-w-0">
                <div className="font-pixel text-[10px] sm:text-xs text-amber-200 tracking-[0.2em] uppercase">
                  {hud.cutIn.kicker} · {hud.cutIn.fighterName}
                </div>
                <div className="font-display text-4xl sm:text-6xl font-extrabold text-white text-stroke-dark leading-none tracking-wide uppercase truncate">
                  {hud.cutIn.headline}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Center Callout Banner */}
      {hud.callout && !hud.cutIn && !hud.domainClash && (
        <div className="fixed inset-0 flex items-center justify-center z-30 pointer-events-none">
          <div key={hud.callout.id} className="animate-callout flex flex-col items-center text-center px-4">
            <div
              className={`font-display text-5xl sm:text-8xl font-extrabold tracking-wider leading-none text-stroke-dark ${
                hud.callout.tone === 'gold'
                  ? 'text-amber-300'
                  : hud.callout.tone === 'crimson'
                    ? 'text-rose-500'
                    : hud.callout.tone === 'ice'
                      ? 'text-sky-300'
                      : hud.callout.tone === 'purple'
                        ? 'text-purple-300'
                        : 'text-white'
              }`}
            >
              {hud.callout.text}
            </div>
            {hud.callout.subtext && (
              <div className="font-pixel text-xs sm:text-base text-white text-stroke-sm mt-2 tracking-widest uppercase">
                {hud.callout.subtext}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Roblox Battlegrounds Ability Hotbar + Mobile Touch */}
      {!hud.domainClash && (
      <div className="w-full px-2.5 pb-2.5 sm:px-6 sm:pb-3 flex flex-col gap-2">
        {/* Desktop Hotbar */}
        <div className="hidden md:flex flex-col items-center gap-1.5">
          {(hud.p1.formLevel > 0 || hud.p1.isPlayingMahoraga) && (
            <div className="font-pixel text-[8px] sm:text-[9px] tracking-[0.2em] uppercase text-amber-300 text-stroke-sm">
              ★ {hud.p1.formName} · {hud.p1.formLevel === 3 ? '3rd Final Form Moveset Active' : hud.p1.formLevel === 2 ? 'Form 2 Moveset Active' : 'Form 1 Moveset Active'} ★
            </div>
          )}
          <div className="pointer-events-auto flex items-stretch gap-2">
            {hud.p1.abilities.map((ab, idx) => {
              const slot = ABILITY_SLOTS[idx];
              const cdPct = ab.maxCd > 0 ? Math.max(0, Math.min(100, (ab.cd / ab.maxCd) * 100)) : 0;
              const cdSec = Math.ceil(ab.cd / 60);
              return (
                <button
                  key={ab.key}
                  onClick={() => onTriggerAbility(slot)}
                  title={`${ab.name} [${ab.key}]`}
                  className={`relative w-32 h-15 px-2.5 py-1.5 flex flex-col justify-between text-left border-2 overflow-hidden transition-transform cursor-pointer ${
                    ab.ready ? 'hover:-translate-y-0.5' : 'opacity-80'
                  }`}
                  style={{
                    background: ab.awakened
                      ? 'linear-gradient(160deg, #241336 0%, #110a1a 70%)'
                      : 'rgba(17,10,26,0.9)',
                    borderColor: ab.active
                      ? '#fef08a'
                      : ab.ready
                        ? ab.accent
                        : 'rgba(255,255,255,0.18)',
                    boxShadow: ab.active
                      ? `0 0 16px ${ab.accent}`
                      : ab.awakened && ab.ready
                        ? `0 0 12px ${ab.accent}55`
                        : undefined,
                  }}
                >
                  {ab.awakened && (
                    <div
                      className="pointer-events-none absolute inset-x-0 top-0 h-0.5"
                      style={{ backgroundColor: ab.accent }}
                    />
                  )}
                  {!ab.ready && (
                    <div
                      className="absolute inset-x-0 bottom-0 bg-black/75 pointer-events-none"
                      style={{ height: `${cdPct}%` }}
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between w-full">
                    <span
                      className="font-pixel text-[10px] leading-none px-1 py-0.5 bg-black/70 border border-white/25 text-white"
                    >
                      {ab.key}
                    </span>
                    <span
                      className="font-pixel text-[8px] tracking-wider uppercase"
                      style={{ color: ab.ready ? ab.accent : '#a8a29e' }}
                    >
                      {ab.active ? 'ACTIVE' : ab.roleLabel ?? SLOT_ROLE_LABELS[idx]}
                    </span>
                  </div>
                  <div className="relative z-10 flex items-baseline justify-between gap-1">
                    <span className="font-display text-base font-bold leading-none text-white truncate">
                      {ab.shortLabel}
                    </span>
                    {!ab.ready && (
                      <span className="font-mono-num font-pixel text-[10px] text-amber-200 shrink-0">
                        {cdSec}s
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            {/* [5] Extra Ability / Unlocked Form Slot */}
            {hud.p1.extra && (() => {
              const ex = hud.p1.extra;
              const isForm = ex.roleLabel === 'FORM';
              const cdPct = !isForm && ex.maxCd > 0 ? Math.max(0, Math.min(100, (ex.cd / ex.maxCd) * 100)) : 0;
              const cdSec = Math.ceil(ex.cd / 60);
              return (
                <button
                  onClick={() => {
                    if (!isForm) onTriggerAbility('extra');
                  }}
                  title={isForm ? `${ex.name} (Form Active)` : `${ex.name} [5 / U]`}
                  className={`relative w-32 h-15 px-2.5 py-1.5 flex flex-col justify-between text-left border-2 overflow-hidden transition-transform ${
                    isForm
                      ? 'cursor-default'
                      : ex.ready
                        ? 'hover:-translate-y-0.5 cursor-pointer'
                        : 'opacity-80 cursor-pointer'
                  }`}
                  style={{
                    background: isForm
                      ? 'linear-gradient(160deg, #4f3204 0%, #1c1205 75%)'
                      : 'linear-gradient(160deg, #3b1f06 0%, #160c1f 75%)',
                    borderColor: ex.active ? '#fde047' : ex.ready ? '#fde047' : 'rgba(253,224,71,0.35)',
                    boxShadow: ex.active
                      ? '0 0 20px rgba(250,204,21,0.75)'
                      : ex.ready
                        ? '0 0 14px rgba(251,191,36,0.45)'
                        : undefined,
                  }}
                >
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-amber-300" />
                  {!isForm && !ex.ready && (
                    <div
                      className="absolute inset-x-0 bottom-0 bg-black/75 pointer-events-none"
                      style={{ height: `${cdPct}%` }}
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between w-full">
                    <span className="font-pixel text-[10px] leading-none px-1 py-0.5 bg-black/70 border border-amber-300/60 text-amber-200">
                      {isForm ? '★' : '5'}
                    </span>
                    <span className="font-pixel text-[8px] tracking-wider uppercase text-amber-300">
                      {ex.active ? 'ACTIVE' : isForm ? 'LV 15' : 'EXTRA'}
                    </span>
                  </div>
                  <div className="relative z-10 flex items-baseline justify-between gap-1">
                    <span className="font-display text-base font-bold leading-none text-white truncate">
                      {ex.shortLabel}
                    </span>
                    {!isForm && !ex.ready && (
                      <span className="font-mono-num font-pixel text-[10px] text-amber-200 shrink-0">
                        {cdSec}s
                      </span>
                    )}
                  </div>
                </button>
              );
            })()}

            {/* [G] Awaken / Transform Slot */}
            <button
              onClick={() => onTriggerAbility('transform')}
              title={
                hud.p1.isMahoragaSwapReady
                  ? `Switch to ${hud.p1.nextFormName} [G]`
                  : isMaxForm
                    ? 'Maximum Form Active'
                    : `Transform into ${hud.p1.nextFormName} [G]`
              }
              className={`relative w-34 h-15 px-2.5 py-1.5 flex flex-col justify-between text-left border-2 overflow-hidden transition-transform cursor-pointer ${
                hud.p1.isMahoragaSwapReady || hud.p1.nextFormReady ? 'hover:-translate-y-0.5' : ''
              }`}
              style={{
                borderColor:
                  hud.p1.isMahoragaSwapReady || hud.p1.nextFormReady
                    ? '#fbbf24'
                    : isMaxForm
                      ? '#fef08a'
                      : 'rgba(255,255,255,0.2)',
                background:
                  hud.p1.isMahoragaSwapReady || hud.p1.nextFormReady
                    ? 'linear-gradient(135deg, #451a03 0%, #1c1026 100%)'
                    : '#110a1a',
                boxShadow:
                  hud.p1.isMahoragaSwapReady || hud.p1.nextFormReady
                    ? '0 0 18px rgba(251,191,36,0.55)'
                    : undefined,
              }}
            >
              {!isMaxForm && !hud.p1.nextFormReady && !hud.p1.isMahoragaSwapReady && (
                <div
                  className="absolute inset-x-0 bottom-0 bg-amber-500/20 pointer-events-none"
                  style={{ height: `${Math.min(100, (hud.p1.awaken / nextThreshold) * 100)}%` }}
                />
              )}
              <div className="relative z-10 flex items-center justify-between w-full">
                <span className="font-pixel text-[10px] leading-none px-1 py-0.5 bg-black/70 border border-amber-300/40 text-amber-200">
                  G
                </span>
                <span
                  className={`font-pixel text-[8px] tracking-wider uppercase ${
                    hud.p1.formLockedLevel
                      ? 'text-rose-300'
                      : hud.p1.isMahoragaSwapReady || isMaxForm || hud.p1.nextFormReady
                        ? 'text-amber-300'
                        : 'text-stone-400'
                  }`}
                >
                  {isMaxForm
                    ? 'PEAK'
                    : hud.p1.formLockedLevel
                      ? `LV ${hud.p1.formLockedLevel}`
                      : hud.p1.nextFormReady
                        ? 'READY'
                        : 'FORM'}
                </span>
              </div>
              <div className="relative z-10 flex items-baseline justify-between gap-1">
                <span className="font-display text-base font-bold leading-none text-white truncate">
                  {hud.p1.nextFormName}
                </span>
                {!isMaxForm && !hud.p1.nextFormReady && !hud.p1.isMahoragaSwapReady && (
                  <span className="font-mono-num font-pixel text-[9px] text-amber-200/90 shrink-0">
                    {hud.p1.awaken}%
                  </span>
                )}
              </div>
            </button>
          </div>

          {/* Minimal unboxed control hint */}
          <div className="flex items-center gap-3 text-[11px] text-stone-300/90 text-stroke-sm">
            <span>A/D Move</span>
            <span aria-hidden="true">·</span>
            <span>W Jump</span>
            <span aria-hidden="true">·</span>
            <span>Q/Shift Dash</span>
            <span aria-hidden="true">·</span>
            <span>F Block/Parry</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-200">L-Click / J M1 x4</span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-300">R-Click / K Guard Break</span>
          </div>
        </div>

        {/* Mobile Touch Controls */}
        <div className="flex md:hidden flex-col gap-2 pointer-events-auto">
          <div className="flex items-center justify-center gap-1.5">
            {hud.p1.abilities.map((ab, idx) => {
              const slot = ABILITY_SLOTS[idx];
              const cdSec = Math.ceil(ab.cd / 60);
              return (
                <button
                  key={ab.key}
                  onClick={() => onTriggerAbility(slot)}
                  className="flex-1 max-w-[74px] py-1.5 px-1 border bg-[#140d1a]/88 text-center"
                  style={{ borderColor: ab.ready ? ab.accent : 'rgba(255,255,255,0.2)' }}
                >
                  <div className="font-pixel text-[8px] text-white truncate">{ab.shortLabel}</div>
                  <div className="font-mono-num font-pixel text-[8px] text-amber-200 mt-0.5">
                    {ab.ready ? ab.key : `${cdSec}s`}
                  </div>
                </button>
              );
            })}
            {hud.p1.extra && (() => {
              const ex = hud.p1.extra;
              const isForm = ex.roleLabel === 'FORM';
              return (
                <button
                  onClick={() => {
                    if (!isForm) onTriggerAbility('extra');
                  }}
                  className="flex-1 max-w-[70px] py-1.5 px-1 border bg-[#2d1a07]/95 text-center"
                  style={{ borderColor: ex.active || ex.ready ? '#fde047' : 'rgba(253,224,71,0.25)' }}
                >
                  <div className="font-pixel text-[8px] text-amber-200 truncate">{ex.shortLabel}</div>
                  <div className="font-mono-num font-pixel text-[8px] text-amber-100 mt-0.5">
                    {isForm ? (ex.active ? 'ON' : 'LV15') : ex.ready ? '5' : `${Math.ceil(ex.cd / 60)}s`}
                  </div>
                </button>
              );
            })()}
            <button
              onClick={() => onTriggerAbility('transform')}
              className="flex-1 max-w-[70px] py-1.5 px-1 border bg-[#1c1026]/90 text-center"
              style={{
                borderColor:
                  hud.p1.isMahoragaSwapReady || hud.p1.nextFormReady
                    ? '#fbbf24'
                    : 'rgba(255,255,255,0.2)',
              }}
            >
              <div className="font-pixel text-[8px] text-amber-200 truncate">{hud.p1.nextFormName}</div>
              <div className="font-pixel text-[8px] text-stone-300 mt-0.5">
                {hud.p1.isMahoragaSwapReady
                  ? 'SWAP'
                  : isMaxForm
                    ? 'MAX'
                    : hud.p1.nextFormReady
                      ? 'G'
                      : `${hud.p1.awaken}%`}
              </div>
            </button>
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                {...touchBind('left')}
                className="w-11 h-11 bg-[#140d1a]/80 border border-white/30 text-white font-pixel text-sm active:bg-rose-600/80"
                aria-label="Move Left"
              >
                ←
              </button>
              <div className="flex flex-col gap-1.5">
                <button
                  {...touchBind('up')}
                  className="w-11 h-9 bg-[#140d1a]/80 border border-white/30 text-white font-pixel text-xs active:bg-rose-600/80"
                  aria-label="Jump"
                >
                  ↑
                </button>
                <button
                  {...touchBind('dash')}
                  className="w-11 h-9 bg-[#140d1a]/80 border border-amber-300/45 text-amber-200 font-pixel text-[8px] active:bg-amber-600/80"
                  aria-label="Dash"
                >
                  DSH
                </button>
              </div>
              <button
                {...touchBind('right')}
                className="w-11 h-11 bg-[#140d1a]/80 border border-white/30 text-white font-pixel text-sm active:bg-rose-600/80"
                aria-label="Move Right"
              >
                →
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                {...touchBind('block')}
                className="w-11 h-11 bg-sky-950/85 border border-sky-300/60 text-sky-100 font-pixel text-[9px] active:bg-sky-600"
                aria-label="Block"
              >
                BLK
              </button>
              <button
                {...touchBind('light')}
                className="w-12 h-11 bg-[#140d1a]/85 border border-stone-200/50 text-white font-pixel text-[10px] active:bg-stone-500"
                aria-label="M1 Combo"
              >
                M1
              </button>
              <button
                {...touchBind('heavy')}
                className="w-12 h-11 bg-rose-950/85 border border-rose-400/65 text-rose-100 font-pixel text-[10px] active:bg-rose-600"
                aria-label="Heavy Guard Break"
              >
                HVY
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
