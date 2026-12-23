import { useEffect } from 'react';
import {
  Flame,
  Heart,
  Shield,
  Sparkles,
  Swords,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { FIGHTERS, getFighterConfig, MAHORAGA_CONFIG } from '../game/fighters';
import { AWAKENED_DUAL_KITS } from '../game/awakenedMoves';
import { AWAKENED_ULTIMATES } from '../game/awakenedUltimates';
import {
  FIGHTER_GUIDES,
  framesToSec,
  getComboTotalDamage,
  PERK_LABELS,
} from '../game/fighterDescriptions';
import { FighterId, FormConfig, RARITY_META } from '../game/types';
import { PixelCanvasPortrait } from './PixelCanvasPortrait';

interface FighterInfoModalProps {
  fighterId: FighterId;
  onSelectFighter: (id: FighterId) => void;
  onClose: () => void;
}

const ALL_GUIDE_FIGHTERS = [...FIGHTERS, MAHORAGA_CONFIG];

function StatBlocks({ value, color }: { value: number; color: string }) {
  return (
    <div className="flex items-center gap-1">
      {Array.from({ length: 5 }).map((_, i) => (
        <span
          key={i}
          className="inline-block w-3 h-2 border border-black/60"
          style={{
            backgroundColor: i < value ? color : 'rgba(255,255,255,0.12)',
          }}
        />
      ))}
    </div>
  );
}

function pctDiff(mult: number): string {
  const diff = Math.round((mult - 1) * 100);
  if (diff === 0) return '±0%';
  return diff > 0 ? `+${diff}%` : `${diff}%`;
}

function cdReduction(mult?: number): string {
  if (!mult || mult === 1) return 'Normal';
  const pct = Math.round((1 - mult) * 100);
  return pct > 0 ? `-${pct}% CD` : `+${Math.abs(pct)}% CD`;
}

function FormCard({
  form,
  triggerLabel,
  accent,
}: {
  form: FormConfig;
  triggerLabel: string;
  accent: string;
}) {
  const perk = form.perk ? PERK_LABELS[form.perk] : null;
  return (
    <div
      className="flex flex-col gap-2 border-2 bg-[#120b1a] p-3.5"
      style={{ borderColor: `${form.auraColor}88` }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="font-pixel text-[8px] px-1.5 py-0.5 border border-white/20 text-white"
              style={{ backgroundColor: `${form.auraColor}44` }}
            >
              FORM {form.level}
            </span>
            <span className="font-mono-num text-[11px] text-amber-200 font-semibold">
              {triggerLabel}
            </span>
          </div>
          <h4 className="font-display text-xl font-extrabold text-white leading-tight mt-1 truncate">
            {form.name}
          </h4>
        </div>
        {form.buffTag && (
          <span
            className="shrink-0 font-pixel text-[7px] px-1.5 py-1 border border-white/20 text-white uppercase"
            style={{ color: accent }}
          >
            {form.buffTag}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs">
        <div className="bg-black/45 border border-white/10 px-2 py-1.5">
          <div className="text-[10px] text-stone-400 uppercase">Max HP</div>
          <div className="font-mono-num font-bold text-emerald-300">
            {form.hpBonus ? `+${form.hpBonus} HP` : '+0 HP'}
          </div>
        </div>
        <div className="bg-black/45 border border-white/10 px-2 py-1.5">
          <div className="text-[10px] text-stone-400 uppercase">Heal</div>
          <div className="font-mono-num font-bold text-teal-300">
            {form.healAmount ? `+${form.healAmount} HP` : '0 HP'}
          </div>
        </div>
        <div className="bg-black/45 border border-white/10 px-2 py-1.5">
          <div className="text-[10px] text-stone-400 uppercase">Damage</div>
          <div className="font-mono-num font-bold text-rose-300">
            {pctDiff(form.damageMult)}
          </div>
        </div>
        <div className="bg-black/45 border border-white/10 px-2 py-1.5">
          <div className="text-[10px] text-stone-400 uppercase">Speed</div>
          <div className="font-mono-num font-bold text-sky-300">
            {pctDiff(form.speedMult)}
          </div>
        </div>
        <div className="bg-black/45 border border-white/10 px-2 py-1.5 col-span-2">
          <div className="text-[10px] text-stone-400 uppercase">Cooldowns</div>
          <div className="font-mono-num font-bold text-amber-200">
            {cdReduction(form.cooldownMult)}
          </div>
        </div>
      </div>

      {perk && (
        <div className="border-t border-white/10 pt-2 mt-0.5 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-amber-300">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Perk: {perk.title}</span>
          </div>
          <p className="text-stone-300 mt-0.5 leading-snug">{perk.desc}</p>
        </div>
      )}
    </div>
  );
}

export function FighterInfoModal({
  fighterId,
  onSelectFighter,
  onClose,
}: FighterInfoModalProps) {
  const c = getFighterConfig(fighterId);
  const guide = FIGHTER_GUIDES[c.id];
  const dualKit = AWAKENED_DUAL_KITS[c.id];
  const dualUlt = AWAKENED_ULTIMATES[c.id];
  const rMeta = RARITY_META[c.rarity];
  const m1Total = getComboTotalDamage(c);
  const maxHpPeak = c.maxHp + (c.form1.hpBonus ?? 0) + (c.form2.hpBonus ?? 0);
  const totalFormHeal = (c.form1.healAmount ?? 0) + (c.form2.healAmount ?? 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${c.name} character description and stats`}
    >
      <div
        className="relative flex flex-col w-full max-w-5xl max-h-[92vh] bg-[#140d1a] border-2 border-amber-300/45 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Fighter Switcher Strip */}
        <div className="shrink-0 bg-[#100916] border-b border-white/10 px-4 pt-3 pb-2.5 sm:px-6">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Swords className="w-5 h-5 text-amber-300 shrink-0" />
              <h2 className="font-display text-2xl font-extrabold tracking-wide text-white truncate">
                Fighter Stats &amp; Move Sheet
              </h2>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-stone-300 hover:text-white border border-white/15 hover:border-amber-300/60 transition-colors cursor-pointer"
              aria-label="Close character info"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {ALL_GUIDE_FIGHTERS.map((f) => {
              const active = f.id === c.id;
              return (
                <button
                  key={f.id}
                  onClick={() => onSelectFighter(f.id)}
                  className={`shrink-0 flex items-center gap-1.5 px-2 py-1 border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#2a173b] border-amber-300 text-white'
                      : 'bg-[#170f21] border-white/15 text-stone-300 hover:border-white/40 hover:text-white'
                  }`}
                >
                  <div className="w-6 h-6 border border-white/25 overflow-hidden bg-black shrink-0">
                    <PixelCanvasPortrait fighterId={f.id} facing={1} size={24} className="w-full h-full" />
                  </div>
                  <span className="font-display text-sm font-bold leading-none whitespace-nowrap">
                    {f.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 space-y-5">
          {/* Hero Summary */}
          <div
            className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-4 p-4 border-2 bg-[#1a1024]"
            style={{ borderColor: `${c.palette.accent}99` }}
          >
            <div className="flex flex-col items-center gap-2">
              <div
                className="w-28 h-28 sm:w-32 sm:h-32 border-2 bg-[#0d0814] overflow-hidden shadow-lg"
                style={{ borderColor: c.palette.accent }}
              >
                <PixelCanvasPortrait fighterId={c.id} facing={1} size={128} className="w-full h-full" />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <span
                  className="font-pixel text-[8px] px-1.5 py-0.5 border"
                  style={{
                    color: rMeta.color,
                    borderColor: `${rMeta.color}88`,
                    backgroundColor: rMeta.bg,
                  }}
                >
                  {rMeta.label}
                </span>
                {c.domain.isDomain && (
                  <span className="font-pixel text-[8px] px-1.5 py-0.5 bg-purple-950 border border-purple-400/70 text-purple-200">
                    DOMAIN CLASH
                  </span>
                )}
              </div>
            </div>

            <div className="min-w-0 flex flex-col justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h3 className="font-display text-4xl font-extrabold text-white leading-none">
                    {c.name}
                  </h3>
                  <span className="text-sm font-semibold text-amber-300">{c.title}</span>
                  <span className="text-xs text-stone-400">· {c.series}</span>
                </div>
                <div className="mt-1 font-pixel text-[9px] tracking-wider uppercase" style={{ color: c.palette.accentBright }}>
                  {guide.playstyle}
                </div>
                <p className="mt-2 text-sm text-stone-200 leading-relaxed">{guide.summary}</p>
                {c.id === 'megumi' && (
                  <button
                    onClick={() => onSelectFighter('mahoraga')}
                    className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-amber-200 bg-amber-950/60 border border-amber-400/60 hover:bg-amber-900/70 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Inspect Playable Mahoraga Form →</span>
                  </button>
                )}
                {c.id === 'mahoraga' && (
                  <button
                    onClick={() => onSelectFighter('megumi')}
                    className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-sky-200 bg-sky-950/60 border border-sky-400/60 hover:bg-sky-900/70 transition-colors cursor-pointer"
                  >
                    <span>← Back to Megumi Fushiguro</span>
                  </button>
                )}
              </div>

              {/* Core Stat Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-black/45 border border-white/10 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-stone-400 uppercase">
                    <Heart className="w-3 h-3 text-rose-400" />
                    <span>Base HP</span>
                  </div>
                  <div className="font-mono-num text-lg font-bold text-white leading-tight mt-0.5">
                    {c.maxHp}
                  </div>
                  <div className="text-[10px] text-emerald-300 font-mono-num">
                    Peak {maxHpPeak} (+{totalFormHeal} heal)
                  </div>
                </div>
                <div className="bg-black/45 border border-white/10 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-stone-400 uppercase">
                    <Wind className="w-3 h-3 text-sky-400" />
                    <span>Mobility</span>
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white mt-0.5">
                    Spd {c.walkSpeed.toFixed(1)} · Dash {c.dashSpeed.toFixed(1)}
                  </div>
                  <div className="text-[10px] text-stone-400 font-mono-num">
                    Jump {Math.abs(c.jumpForce).toFixed(1)}
                  </div>
                </div>
                <div className="bg-black/45 border border-white/10 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-stone-400 uppercase">
                    <Swords className="w-3 h-3 text-amber-400" />
                    <span>M1 Combo</span>
                  </div>
                  <div className="font-mono-num text-lg font-bold text-amber-200 leading-tight mt-0.5">
                    {m1Total} DMG
                  </div>
                  <div className="text-[10px] text-stone-400 font-mono-num">
                    Heavy {c.moves.heavy.damage} · Chip {c.moves.heavy.chipDamage}
                  </div>
                </div>
                <div className="bg-black/45 border border-white/10 px-2.5 py-2 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-stone-400">PWR</span>
                    <StatBlocks value={c.stats.power} color={c.palette.accent} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-stone-400">SPD</span>
                    <StatBlocks value={c.stats.speed} color={c.palette.accent} />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-stone-400">RNG</span>
                    <StatBlocks value={c.stats.range} color={c.palette.accent} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Basic Combat Moves */}
          <section>
            <h3 className="font-pixel text-[10px] text-amber-300 tracking-widest uppercase mb-2 flex items-center gap-2">
              <Swords className="w-3.5 h-3.5" />
              <span>Basic Combat Moves</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="bg-[#120b1a] border border-white/15 p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-display text-base font-bold text-white">4-Hit M1 Chain [LMB / J]</span>
                  <span className="font-mono-num font-bold text-amber-200">{m1Total} total</span>
                </div>
                <div className="font-mono-num text-stone-300">
                  {c.moves.m1_1.damage} → {c.moves.m1_2.damage} → {c.moves.m1_3.damage} →{' '}
                  <span className="text-rose-300 font-bold">{c.moves.m1_4.damage}</span> dmg
                </div>
                <div className="text-[11px] text-stone-400 mt-1">
                  4th hit launches the opponent. Guard drain: 15 per blocked hit.
                </div>
              </div>
              <div className="bg-[#120b1a] border border-white/15 p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-display text-base font-bold text-white">Heavy Attack [RMB / K]</span>
                  <span className="font-mono-num font-bold text-rose-300">{c.moves.heavy.damage} dmg</span>
                </div>
                <div className="font-mono-num text-stone-300">
                  Block chip: {c.moves.heavy.chipDamage} · Guard drain: 34
                </div>
                <div className="text-[11px] text-stone-400 mt-1">
                  Heavy guard-pressure strike that shatters low shields into GUARD BREAK.
                </div>
              </div>
              <div className="bg-[#120b1a] border border-white/15 p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-display text-base font-bold text-white">Air Attack [Air + J]</span>
                  <span className="font-mono-num font-bold text-sky-300">{c.moves.airAttack.damage} dmg</span>
                </div>
                <div className="font-mono-num text-stone-300">
                  Block chip: {c.moves.airAttack.chipDamage} · Reach {c.moves.airAttack.reachX}px
                </div>
                <div className="text-[11px] text-stone-400 mt-1">
                  Fast mid-air combo starter for chasing launched opponents.
                </div>
              </div>
            </div>
          </section>

          {/* Active Abilities */}
          <section>
            <h3 className="font-pixel text-[10px] text-sky-300 tracking-widest uppercase mb-2 flex items-center gap-2">
              <Zap className="w-3.5 h-3.5" />
              <span>Abilities &amp; Domain / Ultimate</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {/* Skill 1 */}
              <div className="bg-[#120b1a] border-2 p-3.5" style={{ borderColor: `${c.skill1.accent}66` }}>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-pixel text-[8px] px-1.5 py-0.5 bg-black/70 border border-white/25 text-white">
                        1 / E
                      </span>
                      <span className="font-pixel text-[8px] uppercase" style={{ color: c.skill1.accent }}>
                        Skill 1
                      </span>
                    </div>
                    <h4 className="font-display text-xl font-extrabold text-white mt-1 leading-none">
                      {c.skill1.name}
                    </h4>
                  </div>
                  <span className="font-mono-num text-[11px] px-2 py-0.5 bg-black/50 border border-white/15 text-amber-200 shrink-0">
                    CD {framesToSec(c.skill1.cooldownFrames)}
                  </span>
                </div>
                <p className="text-stone-300 leading-snug">{guide.skill1Desc}</p>
                <div className="mt-2 pt-2 border-t border-white/10 font-mono-num text-amber-200 font-semibold">
                  {guide.skill1Hits ? guide.skill1Hits(c) : `${c.moves.skill1.damage} dmg · chip ${c.moves.skill1.chipDamage}`}
                </div>
              </div>

              {/* Skill 2 */}
              <div className="bg-[#120b1a] border-2 p-3.5" style={{ borderColor: `${c.skill2.accent}66` }}>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-pixel text-[8px] px-1.5 py-0.5 bg-black/70 border border-white/25 text-white">
                        2 / L
                      </span>
                      <span className="font-pixel text-[8px] uppercase" style={{ color: c.skill2.accent }}>
                        Skill 2
                      </span>
                    </div>
                    <h4 className="font-display text-xl font-extrabold text-white mt-1 leading-none">
                      {c.skill2.name}
                    </h4>
                  </div>
                  <span className="font-mono-num text-[11px] px-2 py-0.5 bg-black/50 border border-white/15 text-amber-200 shrink-0">
                    CD {framesToSec(c.skill2.cooldownFrames)}
                  </span>
                </div>
                <p className="text-stone-300 leading-snug">{guide.skill2Desc}</p>
                <div className="mt-2 pt-2 border-t border-white/10 font-mono-num text-amber-200 font-semibold">
                  {guide.skill2Hits ? guide.skill2Hits(c) : `${c.moves.skill2.damage} dmg · chip ${c.moves.skill2.chipDamage}`}
                </div>
              </div>

              {/* Special / Summon / Adapt */}
              <div className="bg-[#120b1a] border-2 p-3.5" style={{ borderColor: `${c.summon.color}77` }}>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-pixel text-[8px] px-1.5 py-0.5 bg-black/70 border border-white/25 text-white">
                        3 / C
                      </span>
                      <span className="font-pixel text-[8px] uppercase" style={{ color: c.summon.color }}>
                        {c.summon.roleLabel ?? 'SUMMON'} · {guide.summonEffect}
                      </span>
                    </div>
                    <h4 className="font-display text-xl font-extrabold text-white mt-1 leading-none">
                      {c.summon.name}
                    </h4>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num text-[11px] px-2 py-0.5 bg-black/50 border border-white/15 text-amber-200">
                      CD {framesToSec(c.summon.cooldownFrames)}
                    </div>
                    {c.summon.durationFrames > 0 && (
                      <div className="font-mono-num text-[10px] text-stone-400 mt-0.5">
                        Lasts {framesToSec(c.summon.durationFrames)}
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-stone-300 leading-snug">{guide.summonDesc}</p>
                {guide.summonNumbers && (
                  <div className="mt-2 pt-2 border-t border-white/10 font-mono-num text-emerald-300 font-semibold">
                    {guide.summonNumbers(c)}
                  </div>
                )}
              </div>

              {/* Domain / Ultimate */}
              <div
                className="bg-[#120b1a] border-2 p-3.5"
                style={{
                  borderColor: c.domain.accent,
                  boxShadow: `inset 0 0 24px ${c.domain.accent}1a`,
                }}
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-pixel text-[8px] px-1.5 py-0.5 bg-black/70 border border-white/25 text-white">
                        4 / V
                      </span>
                      <span className="font-pixel text-[8px] uppercase" style={{ color: c.domain.bright }}>
                        {c.domain.roleLabel ?? (c.domain.isDomain ? 'DOMAIN' : 'ULTIMATE')}
                      </span>
                      {c.domain.isDomain && (
                        <span className="font-pixel text-[7px] px-1 py-0.5 bg-purple-950 border border-purple-400/70 text-purple-200">
                          CLASH
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-xl font-extrabold text-white mt-1 leading-none">
                      {c.domain.name}
                    </h4>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num text-[11px] px-2 py-0.5 bg-black/50 border border-white/15 text-amber-200">
                      CD {framesToSec(c.domain.cooldownFrames)}
                    </div>
                    {c.domain.durationFrames > 0 && (
                      <div className="font-mono-num text-[10px] text-stone-400 mt-0.5">
                        Lasts {framesToSec(c.domain.durationFrames)}
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-stone-200 leading-snug">{guide.domainDesc}</p>
                {guide.domainNumbers && (
                  <div className="mt-2 pt-2 border-t border-white/10 font-mono-num font-bold" style={{ color: c.domain.bright }}>
                    {guide.domainNumbers(c)}
                  </div>
                )}
                {guide.domainMechanics.length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-stone-300">
                    {guide.domainMechanics.map((m, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span style={{ color: c.domain.accent }} aria-hidden="true">
                          ▸
                        </span>
                        <span>{m}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* Transformations */}
          <section>
            <h3 className="font-pixel text-[10px] text-rose-300 tracking-widest uppercase mb-2 flex items-center gap-2">
              <Flame className="w-3.5 h-3.5" />
              <span>Transformations &amp; Awaken Bonuses [G]</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormCard form={c.form1} triggerLabel="50% AWAKEN" accent={c.palette.accentBright} />
              <FormCard form={c.form2} triggerLabel="100% AWAKEN" accent={c.palette.accentBright} />
            </div>
          </section>

          {/* Form 1 & Form 2 Dual Awakened Movesets */}
          <section className="space-y-4">
            <h3 className="font-pixel text-[10px] text-amber-300 tracking-widest uppercase flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Dual Transformed Movesets (Form 1 &amp; Final Form)</span>
            </h3>

            {(
              [
                {
                  level: 1 as const,
                  label: `FORM 1 · ${c.form1.name.toUpperCase()}`,
                  trigger: '50% AWAKEN [G]',
                  aura: c.form1.auraColor,
                  kit: dualKit.form1,
                  ult: dualUlt.form1,
                },
                {
                  level: 2 as const,
                  label: `FINAL FORM · ${c.form2.name.toUpperCase()}`,
                  trigger: '100% AWAKEN [G]',
                  aura: c.form2.auraColor,
                  kit: dualKit.form2,
                  ult: dualUlt.form2,
                },
              ]
            ).map(({ level, label, trigger, aura, kit, ult }) => (
              <div
                key={level}
                className="border-2 bg-[#120b1c]/80 p-3 space-y-2.5"
                style={{ borderColor: `${aura}77` }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-pixel text-[8px] px-1.5 py-0.5 border border-white/25 text-white"
                      style={{ backgroundColor: `${aura}44` }}
                    >
                      {level === 1 ? 'FORM 1' : 'FORM 2'}
                    </span>
                    <span className="font-display text-lg font-extrabold text-white leading-none">
                      {label}
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold text-amber-200">
                    {trigger}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                  {([
                    { key: '1 / E', spec: kit.skill1 },
                    { key: '2 / L', spec: kit.skill2 },
                    { key: '3 / C', spec: kit.skill3 },
                  ] as const).map(({ key, spec }) => (
                    <div
                      key={`${level}-${key}`}
                      className="flex flex-col justify-between border-2 bg-[#160e24] p-3"
                      style={{
                        borderColor: `${spec.accent}99`,
                        boxShadow: `inset 0 2px 0 ${spec.accent}`,
                      }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-pixel text-[8px] px-1.5 py-0.5 bg-black/70 border border-amber-300/40 text-amber-200">
                                {key}
                              </span>
                              <span
                                className="font-pixel text-[7px] uppercase"
                                style={{ color: spec.accent }}
                              >
                                {spec.roleLabel}
                              </span>
                            </div>
                            <h4 className="font-display text-lg font-extrabold text-white mt-1 leading-none">
                              {spec.name}
                            </h4>
                          </div>
                          <span className="font-mono-num text-[10px] px-1.5 py-0.5 bg-black/50 border border-white/15 text-amber-200 shrink-0">
                            CD {framesToSec(spec.cooldownFrames)}
                          </span>
                        </div>
                        <p className="text-stone-200 leading-snug">{spec.description}</p>
                      </div>
                      <div className="mt-2 pt-2 border-t border-white/10 font-mono-num font-semibold text-amber-300">
                        {spec.detail}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Evolved Form Ultimate / Domain Expansion [4 / V] */}
                <div
                  className="border-2 bg-gradient-to-r from-[#1c0f2d] to-[#120b1f] p-3 text-xs"
                  style={{
                    borderColor: ult.accent,
                    boxShadow: `inset 0 2px 0 ${ult.bright}88, 0 0 18px ${ult.accent}28`,
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-1.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="font-pixel text-[8px] px-1.5 py-0.5 border text-white"
                          style={{
                            borderColor: `${ult.bright}99`,
                            backgroundColor: `${ult.accent}55`,
                          }}
                        >
                          4 / V
                        </span>
                        <span
                          className="font-pixel text-[7px] uppercase"
                          style={{ color: ult.bright }}
                        >
                          {level === 1 ? 'EVOLVED' : 'FINAL'} {ult.roleLabel}
                        </span>
                        {ult.isDomain && (
                          <span className="font-pixel text-[7px] px-1.5 py-0.5 bg-fuchsia-950/90 border border-fuchsia-400/50 text-fuchsia-200">
                            CLASHABLE DOMAIN
                          </span>
                        )}
                      </div>
                      <h4 className="font-display text-xl font-extrabold text-white mt-1 leading-none">
                        {ult.name}
                      </h4>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono-num text-[10px] px-1.5 py-0.5 bg-black/60 border border-white/15 text-amber-200">
                        CD {framesToSec(ult.cooldownFrames)}
                      </span>
                    </div>
                  </div>
                  <p className="text-stone-200 leading-snug">{ult.description}</p>
                  <div className="mt-2 pt-2 border-t border-white/10 font-mono-num font-semibold text-amber-300 flex flex-wrap items-center justify-between gap-2">
                    <span>{ult.detail}</span>
                    {ult.effectLabel && (
                      <span className="text-[10px] tracking-wide uppercase" style={{ color: ult.bright }}>
                        {ult.effectLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Quick Guard Break Note */}
          <div className="flex items-center gap-2 text-xs text-stone-400 border-t border-white/10 pt-3">
            <Shield className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              All fighters start with <strong className="text-stone-200">100 Guard</strong>. Blocked hits drain guard (M1: -15, Heavy: -34, Sukuna Shrine: -10/tick); hitting 0 triggers a <strong className="text-rose-300">GUARD BREAK</strong> stun.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
