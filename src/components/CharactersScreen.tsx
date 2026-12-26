import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Coins,
  Lock,
  Sparkles,
  Shield,
  Swords,
  Zap,
  Check,
  TrendingUp,
} from 'lucide-react';
import { FIGHTERS } from '../game/fighters';
import {
  EXTRA_ABILITIES,
  ExtraAbilityId,
  FighterId,
  getForm1UnlockLevel,
  getForm2UnlockLevel,
  getLevelDmgMult,
  getLevelHpMult,
  getLevelUpgradeCost,
  getRaidForFighter,
  MAX_FIGHTER_LEVEL,
  PersistentStats,
  RARITY_META,
  TitleId,
  TITLES,
  TOKENS,
} from '../game/types';
import { PixelCanvasPortrait } from './PixelCanvasPortrait';

interface CharactersScreenProps {
  stats: PersistentStats;
  onUpgradeFighter: (fighterId: FighterId) => void;
  onEquipExtra: (fighterId: FighterId, extraId: ExtraAbilityId | null) => void;
  onEquipTitle: (titleId: TitleId | null) => void;
  onOpenRaid: () => void;
  onOpenPacks: () => void;
  onBack: () => void;
}

export function CharactersScreen({
  stats,
  onUpgradeFighter,
  onEquipExtra,
  onEquipTitle,
  onOpenRaid,
  onOpenPacks,
  onBack,
}: CharactersScreenProps) {
  const [selectedId, setSelectedId] = useState<FighterId>(
    stats.unlocked.includes('sukuna') ? 'sukuna' : (stats.unlocked[0] ?? 'goku')
  );
  const [filter, setFilter] = useState<'all' | 'owned'>('all');

  const list = useMemo(() => {
    const base = filter === 'owned' ? FIGHTERS.filter((f) => stats.unlocked.includes(f.id)) : FIGHTERS;
    return base;
  }, [filter, stats.unlocked]);

  const fighter = FIGHTERS.find((f) => f.id === selectedId) ?? FIGHTERS[0];
  const isOwned = stats.unlocked.includes(fighter.id);
  const rarity = RARITY_META[fighter.rarity];
  const level = Math.max(1, stats.fighterLevels[fighter.id] ?? 1);
  const isMaxLevel = level >= MAX_FIGHTER_LEVEL;
  const upgradeCost = getLevelUpgradeCost(level);
  const canAfford = stats.coins >= upgradeCost;

  const hpMult = getLevelHpMult(level);
  const dmgMult = getLevelDmgMult(level);
  const nextHpMult = getLevelHpMult(Math.min(MAX_FIGHTER_LEVEL, level + 1));
  const nextDmgMult = getLevelDmgMult(Math.min(MAX_FIGHTER_LEVEL, level + 1));
  const currentHp = Math.round(fighter.maxHp * hpMult);
  const nextHp = Math.round(fighter.maxHp * nextHpMult);

  const form1ReqLv = getForm1UnlockLevel(fighter.id);
  const form2ReqLv = getForm2UnlockLevel(fighter.id);
  const form1Unlocked = level >= form1ReqLv;
  const form2Unlocked = level >= form2ReqLv;

  const availableExtras = Object.values(EXTRA_ABILITIES).filter((ex) =>
    ex.allowedFighters.includes(fighter.id)
  );
  const unlockedForFighter = stats.extraUnlocked[fighter.id] ?? [];
  const equippedExtra = stats.equippedExtra[fighter.id] ?? null;

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[#060913] text-white overflow-hidden">
      {/* Background atmospheric glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          background: `radial-gradient(circle at 24% 20%, ${fighter.palette.accent}55, transparent 48%), radial-gradient(circle at 80% 80%, #f59e0b33, transparent 45%)`,
        }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#0b1020]/90 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider cursor-pointer transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-black uppercase tracking-[0.14em] text-white leading-none">
              Characters
            </h1>
            <p className="text-[10px] text-slate-400 tracking-wide mt-0.5">
              Upgrade HP, damage &amp; unlock forms (LV 5/10 · Kenjaku, Kaguya &amp; Pain LV 8/15) · Extra Abilities &amp; Titles
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-yellow-400/40 bg-yellow-500/10 px-2.5 py-1.5" title={TOKENS.six_paths_seal.sourceLabel}>
            <Sparkles className="h-3.5 w-3.5 text-yellow-300" />
            <span className="text-[11px] font-black text-yellow-200 tabular-nums">
              {stats.tokens?.six_paths_seal ?? 0} Seal
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5">
            <Coins className="h-3.5 w-3.5 text-amber-300" />
            <span className="text-xs font-black text-amber-200 tabular-nums">
              {stats.coins.toLocaleString()}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenPacks}
            className="hidden sm:flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-200 cursor-pointer transition"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Packs
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-4 p-4 overflow-hidden">
        {/* Left: Roster Grid */}
        <div className="flex flex-col min-h-0 rounded-2xl border border-white/10 bg-[#0c1222]/85 p-3">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                  filter === 'all'
                    ? 'bg-white/15 text-white border border-white/25'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                All ({FIGHTERS.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('owned')}
                className={`px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                  filter === 'owned'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                Owned ({stats.unlocked.length})
              </button>
            </div>
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
              Online allows owned fighters only
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pr-1 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2 content-start">
            {list.map((f) => {
              const owned = stats.unlocked.includes(f.id);
              const lv = Math.max(1, stats.fighterLevels[f.id] ?? 1);
              const r = RARITY_META[f.rarity];
              const isSelected = f.id === fighter.id;
              const hasExtra = (stats.extraUnlocked[f.id] ?? []).length > 0;
              const raidSource = !owned ? getRaidForFighter(f.id) : null;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedId(f.id)}
                  className={`relative rounded-xl p-1.5 border text-left transition cursor-pointer flex flex-col items-center gap-1 ${
                    isSelected
                      ? 'bg-white/12 border-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.3)] scale-[1.02]'
                      : owned
                        ? 'bg-slate-900/80 border-white/10 hover:border-white/30'
                        : 'bg-slate-950/80 border-white/5 opacity-60 hover:opacity-85'
                  }`}
                >
                  <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-slate-950 flex items-center justify-center">
                    <PixelCanvasPortrait fighterId={f.id} size={62} />
                    {!owned && (
                      <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-1">
                        <Lock className={`h-4 w-4 ${raidSource ? 'text-rose-300' : 'text-slate-300'}`} />
                        {raidSource && (
                          <span className="rounded px-1 py-0.5 text-[6px] font-black uppercase bg-rose-600/90 text-white leading-none">
                            RAID
                          </span>
                        )}
                      </div>
                    )}
                    {owned && (
                      <span className="absolute top-1 left-1 rounded px-1 py-0.5 text-[8px] font-black bg-black/80 text-amber-200 border border-amber-400/40 leading-none">
                        LV {lv}
                      </span>
                    )}
                    {hasExtra && (
                      <span className="absolute top-1 right-1 rounded px-1 py-0.5 text-[7px] font-black bg-rose-600/90 text-white leading-none">
                        EX
                      </span>
                    )}
                  </div>
                  <div className="w-full text-center">
                    <div className="text-[10px] font-black uppercase tracking-wide text-white truncate">
                      {f.name}
                    </div>
                    <div
                      className="text-[8px] font-bold uppercase tracking-wider leading-none mt-0.5"
                      style={{ color: r.color }}
                    >
                      {r.label}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Fighter Inspector, Leveling & Extra Abilities */}
        <div className="flex flex-col min-h-0 rounded-2xl border border-white/10 bg-[#0c1222]/90 p-4 overflow-y-auto gap-4">
          {/* Fighter Header */}
          <div className="flex items-center gap-3.5">
            <div
              className="relative rounded-xl border-2 bg-slate-950 p-1 shrink-0"
              style={{ borderColor: rarity.color, boxShadow: `0 0 24px ${rarity.glow}` }}
            >
              <PixelCanvasPortrait fighterId={fighter.id} size={86} />
              {!isOwned && (
                <div className="absolute inset-0 rounded-lg bg-black/55 flex items-center justify-center">
                  <Lock className="h-6 w-6 text-slate-200" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider"
                  style={{ color: rarity.color, backgroundColor: rarity.bg }}
                >
                  {rarity.label}
                </span>
                <span className="rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-200 border border-amber-400/35">
                  LV {level} / {MAX_FIGHTER_LEVEL}
                </span>
              </div>
              <h2 className="text-xl font-black uppercase tracking-wider text-white mt-1 leading-tight">
                {fighter.name}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {fighter.series} · {fighter.title}
              </p>
            </div>
          </div>

          {/* Stats & Upgrade Box */}
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-300 flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-amber-300" />
                Level Progression
              </span>
              <span className="text-[10px] text-slate-400">
                +4% HP &amp; +3.5% DMG per level
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                  <Shield className="h-3 w-3" /> Max HP
                </div>
                <div className="text-lg font-black text-white tabular-nums mt-0.5">
                  {currentHp}
                  {!isMaxLevel && (
                    <span className="text-xs font-bold text-emerald-300 ml-1.5">→ {nextHp}</span>
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-rose-300">
                  <Swords className="h-3 w-3" /> Damage
                </div>
                <div className="text-lg font-black text-white tabular-nums mt-0.5">
                  {Math.round(dmgMult * 100)}%
                  {!isMaxLevel && (
                    <span className="text-xs font-bold text-rose-300 ml-1.5">
                      → {Math.round(nextDmgMult * 100)}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Upgrade Action */}
            {!isOwned ? (
              (() => {
                const unlockRaid = getRaidForFighter(fighter.id);
                if (unlockRaid) {
                  return (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-400/30 bg-rose-950/35 px-3 py-2">
                      <span className="text-xs text-rose-200 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 shrink-0" /> Raid Only · Clear &ldquo;{unlockRaid.title}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={onOpenRaid}
                        className="shrink-0 rounded-md bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-rose-100 cursor-pointer"
                      >
                        Go to Raids
                      </button>
                    </div>
                  );
                }
                return (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                    <span className="text-xs text-slate-300 flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" /> Summon in Packs to unlock
                    </span>
                    <button
                      type="button"
                      onClick={onOpenPacks}
                      className="rounded-md bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/50 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-sky-100 cursor-pointer"
                    >
                      Open Packs
                    </button>
                  </div>
                );
              })()
            ) : isMaxLevel ? (
              <div className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-center text-xs font-black uppercase tracking-wider text-amber-200">
                Max Level Reached
              </div>
            ) : (
              <button
                type="button"
                disabled={!canAfford}
                onClick={() => onUpgradeFighter(fighter.id)}
                className={`w-full rounded-xl py-2.5 px-4 flex items-center justify-center gap-2 text-xs font-black uppercase tracking-wider transition ${
                  canAfford
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-110 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.35)] cursor-pointer'
                    : 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed'
                }`}
              >
                <Coins className="h-4 w-4" />
                Upgrade to LV {level + 1} · {upgradeCost} Coins
              </button>
            )}
          </div>

          {/* Form Unlock Milestones */}
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3.5 flex flex-col gap-2">
            <div className="text-[10px] font-black uppercase tracking-[0.14em] text-slate-300 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-sky-300" />
              Form Unlocks
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 p-2">
                <div className="text-[9px] font-black uppercase text-emerald-300">LV 1</div>
                <div className="text-[11px] font-black text-white mt-0.5 truncate">Base Form</div>
                <div className="text-[9px] text-emerald-200/80 mt-0.5">Unlocked</div>
              </div>
              <div
                className={`rounded-lg border p-2 ${
                  form1Unlocked
                    ? 'border-amber-400/45 bg-amber-500/15'
                    : 'border-white/10 bg-white/5 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-black uppercase text-amber-300">
                    LV {form1ReqLv}
                  </span>
                  {form1Unlocked ? (
                    <Check className="h-3 w-3 text-amber-300" />
                  ) : (
                    <Lock className="h-3 w-3 text-slate-400" />
                  )}
                </div>
                <div className="text-[11px] font-black text-white mt-0.5 truncate">
                  {fighter.form1.name}
                </div>
                <div className="text-[9px] text-slate-300 mt-0.5">
                  {form1Unlocked ? 'Unlocked' : `Need LV ${form1ReqLv}`}
                </div>
              </div>
              <div
                className={`rounded-lg border p-2 ${
                  form2Unlocked
                    ? 'border-rose-400/45 bg-rose-500/15'
                    : 'border-white/10 bg-white/5 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-black uppercase text-rose-300">
                    LV {form2ReqLv}
                  </span>
                  {form2Unlocked ? (
                    <Check className="h-3 w-3 text-rose-300" />
                  ) : (
                    <Lock className="h-3 w-3 text-slate-400" />
                  )}
                </div>
                <div className="text-[11px] font-black text-white mt-0.5 truncate">
                  {fighter.form2.name}
                </div>
                <div className="text-[9px] text-slate-300 mt-0.5">
                  {form2Unlocked ? 'Unlocked' : `Need LV ${form2ReqLv}`}
                </div>
              </div>
            </div>
          </div>

          {/* Extra Abilities / Unlocked Forms */}
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-amber-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Extra Ability / Unlocked Form
              </span>
              {equippedExtra && (
                <button
                  type="button"
                  onClick={() => onEquipExtra(fighter.id, null)}
                  className="text-[9px] font-bold uppercase tracking-wider text-slate-400 hover:text-white cursor-pointer"
                >
                  Unequip
                </button>
              )}
            </div>

            {availableExtras.length === 0 ? (
              <div className="rounded-lg border border-white/10 bg-white/5 p-3 text-xs text-slate-400 leading-relaxed">
                No raid-exclusive reward is available for {fighter.name} yet. Clear raids with matching fighters to unlock exclusives:
                <div className="mt-1.5 space-y-0.5 text-[11px]">
                  <div><span className="text-amber-300 font-semibold">Taming Mahoraga</span> · <span className="text-white">Sukuna</span> → Summon Mahoraga (Key 5)</div>
                  <div><span className="text-rose-300 font-semibold">Arising Igris</span> · <span className="text-white">Sung Jin-Woo</span> → Summon Igris (Key 5)</div>
                  <div><span className="text-orange-300 font-semibold">Taming Kurama</span> · <span className="text-white">Naruto</span> → Kurama Link Mode (LV 15 Form)</div>
                  <div><span className="text-purple-300 font-semibold">The Shibuya Incident</span> · <span className="text-white">JJK Fighters</span> → Kenjaku + &quot;Special Grade&quot; Title</div>
                  <div><span className="text-violet-300 font-semibold">The Destruction of Konoha</span> · <span className="text-white">Any Fighter</span> → Pain + &quot;God of Amegakure&quot; Title</div>
                </div>
              </div>
            ) : (
              availableExtras.map((ex) => {
                const isUnlocked = unlockedForFighter.includes(ex.id);
                const isEquipped = equippedExtra === ex.id;
                const reqLv = ex.requiredLevel ?? 1;
                const meetsLevel = level >= reqLv;
                const isForm = ex.kind === 'form';
                return (
                  <div
                    key={ex.id}
                    className={`rounded-xl border p-3 flex flex-col gap-2 ${
                      isEquipped
                        ? 'border-amber-400/70 bg-amber-500/15'
                        : isUnlocked
                          ? 'border-white/20 bg-white/5'
                          : 'border-rose-500/30 bg-rose-950/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-black uppercase tracking-wide text-white">
                            {ex.name}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[8px] font-black uppercase border ${
                              isForm
                                ? 'bg-yellow-400/20 text-yellow-200 border-yellow-300/50'
                                : 'bg-amber-500/25 text-amber-200 border-amber-400/40'
                            }`}
                          >
                            {isForm ? `FORM · LV ${reqLv}` : 'KEY 5'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                          {ex.description}
                        </p>
                      </div>
                    </div>

                    {isUnlocked ? (
                      !isEquipped && !meetsLevel ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-lg py-2 text-[11px] font-black uppercase tracking-wider bg-slate-800 border border-white/10 text-rose-200 cursor-not-allowed flex items-center justify-center gap-1.5"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Requires LV {reqLv} (Currently LV {level})
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEquipExtra(fighter.id, isEquipped ? null : ex.id)}
                          className={`w-full rounded-lg py-2 text-[11px] font-black uppercase tracking-wider cursor-pointer transition ${
                            isEquipped
                              ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-100'
                              : isForm
                                ? 'bg-gradient-to-r from-yellow-400 to-amber-500 hover:brightness-110 text-slate-950'
                                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                          }`}
                        >
                          {isEquipped
                            ? isForm
                              ? 'Form Equipped (Active in Match)'
                              : 'Equipped on Key 5'
                            : isForm
                              ? 'Equip Form'
                              : 'Equip on Key 5'}
                        </button>
                      )
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] text-rose-200 flex items-center gap-1">
                          <Lock className="h-3 w-3 shrink-0" />
                          {ex.sourceLabel}
                        </span>
                        <button
                          type="button"
                          onClick={onOpenRaid}
                          className="shrink-0 rounded-lg border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-100 cursor-pointer"
                        >
                          Go to Raid
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Equippable Overhead Titles */}
          <div className="rounded-xl border border-white/10 bg-slate-950/75 p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-[0.14em] text-purple-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Overhead Title
              </span>
              {stats.equippedTitle && (
                <button
                  type="button"
                  onClick={() => onEquipTitle(null)}
                  className="text-[9px] font-bold uppercase tracking-wider text-slate-400 hover:text-white cursor-pointer"
                >
                  Unequip
                </button>
              )}
            </div>
            {(Object.keys(TITLES) as TitleId[]).map((tid) => {
              const t = TITLES[tid];
              const unlocked = (stats.unlockedTitles ?? []).includes(tid);
              const equipped = stats.equippedTitle === tid;
              return (
                <div
                  key={tid}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                    equipped
                      ? 'border-purple-400/75 bg-purple-500/20'
                      : unlocked
                        ? 'border-white/20 bg-white/5'
                        : 'border-white/10 bg-white/5 opacity-75'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider border"
                        style={{
                          color: t.color,
                          backgroundColor: t.bg,
                          borderColor: `${t.color}88`,
                        }}
                      >
                        {t.label}
                      </span>
                      {equipped && (
                        <span className="text-[9px] font-black uppercase text-emerald-300">Active</span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {unlocked
                        ? 'Displays above your fighter in matches and decorates your online profile.'
                        : t.sourceLabel}
                    </p>
                  </div>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => onEquipTitle(equipped ? null : tid)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                        equipped
                          ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-100'
                          : 'bg-purple-500 hover:bg-purple-400 text-white'
                      }`}
                    >
                      {equipped ? 'Equipped' : 'Equip'}
                    </button>
                  ) : t.sourceLabel.startsWith('Redeem') ? (
                    <span className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
                      Code
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenRaid}
                      className="shrink-0 rounded-lg border border-purple-400/50 bg-purple-500/20 hover:bg-purple-500/30 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-purple-100 cursor-pointer"
                    >
                      Go to Raid
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
