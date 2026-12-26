import { useState } from 'react';
import { ArrowLeft, Coins, PackageOpen, Sparkles, Swords } from 'lucide-react';
import {
  FighterConfig,
  FighterId,
  isRaidExclusiveFighter,
  PACK_TIERS,
  PackTierConfig,
  RARITY_META,
  Rarity,
} from '../game/types';
import { FIGHTERS } from '../game/fighters';
import { sound } from '../game/sound';
import { PixelCanvasPortrait } from './PixelCanvasPortrait';

interface PackOpeningScreenProps {
  coins: number;
  unlocked: FighterId[];
  packsOpened: number;
  onBack: () => void;
  onOpenPack: (tier: PackTierConfig) => {
    fighter: FighterConfig;
    isNew: boolean;
    refundCoins: number;
  } | null;
  onEquipAndPlay: (fighterId: FighterId) => void;
}

type PullPhase = 'BROWSE' | 'SEALED' | 'RIPPING' | 'REVEALED';

export function PackOpeningScreen({
  coins,
  unlocked,
  packsOpened,
  onBack,
  onOpenPack,
  onEquipAndPlay,
}: PackOpeningScreenProps) {
  const [phase, setPhase] = useState<PullPhase>('BROWSE');
  const [activeTier, setActiveTier] = useState<PackTierConfig | null>(null);
  const [result, setResult] = useState<{
    fighter: FighterConfig;
    isNew: boolean;
    refundCoins: number;
  } | null>(null);

  const handleSelectPack = (tier: PackTierConfig) => {
    if (coins < tier.cost) return;
    sound.unlock();
    sound.menuConfirm();
    setActiveTier(tier);
    setResult(null);
    setPhase('SEALED');
  };

  const handleRipPack = () => {
    if (!activeTier || phase !== 'SEALED') return;
    sound.packRip();
    const pulled = onOpenPack(activeTier);
    if (!pulled) {
      setPhase('BROWSE');
      return;
    }
    setResult(pulled);
    setPhase('RIPPING');
    window.setTimeout(() => {
      sound.packReveal(pulled.fighter.rarity);
      setPhase('REVEALED');
    }, 520);
  };

  const handleReset = () => {
    sound.menuSelect();
    setPhase('BROWSE');
    setResult(null);
    setActiveTier(null);
  };

  const rarityInfo = result ? RARITY_META[result.fighter.rarity] : null;
  const packEligibleFighters = FIGHTERS.filter((f) => !isRaidExclusiveFighter(f.id));
  const raidExclusiveNames = FIGHTERS.filter((f) => isRaidExclusiveFighter(f.id)).map((f) => f.name);
  const packUnlockedCount = packEligibleFighters.filter((f) => unlocked.includes(f.id)).length;
  const lockedCount = Math.max(0, packEligibleFighters.length - packUnlockedCount);

  return (
    <div className="relative h-full w-full flex flex-col bg-[#0e0814] text-[#f5efe6] overflow-y-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-5 py-3.5 sm:px-8 border-b border-white/10 bg-[#140d1d] shrink-0">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm text-stone-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <span className="text-white/20" aria-hidden="true">|</span>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            All-Star Packs
          </h2>
        </div>

        <div className="flex items-center gap-5 text-sm">
          <span className="hidden sm:inline text-stone-300">
            Pack Pool {packUnlockedCount}/{packEligibleFighters.length} · Roster {unlocked.length}/{FIGHTERS.length} · Opened {packsOpened}
          </span>
          <div className="inline-flex items-center gap-1.5 font-mono-num font-bold text-amber-300">
            <Coins className="w-4 h-4" />
            <span>{coins}</span>
          </div>
        </div>
      </div>

      {/* Main Stage */}
      <div className="flex-1 mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 flex flex-col justify-center">
        {phase === 'BROWSE' && (
          <div className="space-y-7">
            <div className="text-center max-w-xl mx-auto">
              <p className="font-pixel text-xs text-amber-300 tracking-[0.2em] mb-2">
                {lockedCount > 0 ? `${lockedCount} Pack Legends Left To Unlock` : `All ${packEligibleFighters.length} Pack Legends Unlocked`}
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-white tracking-wide">
                Crack Open Anime Packs
              </h1>
              <p className="text-stone-300 text-sm sm:text-base mt-1.5">
                Pull Gojo, Sukuna, Toji, Madara, Vegeta, Zoro, Yuji, Yuta, Megumi, Itachi, Sasuke, Ichigo &amp; more. Duplicates refund bonus coins.
              </p>
              {raidExclusiveNames.length > 0 && (
                <p className="text-rose-300/90 text-xs mt-2 font-semibold">
                  Raid-only fighters ({raidExclusiveNames.join(', ')}) cannot be pulled from packs — earn them by clearing their raids.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
              {PACK_TIERS.map((tier) => {
                const canAfford = coins >= tier.cost;
                return (
                  <div
                    key={tier.id}
                    className="flex flex-col border-2 bg-[#160e20] overflow-hidden transition-transform hover:-translate-y-1"
                    style={{ borderColor: canAfford ? tier.accent : 'rgba(255,255,255,0.14)' }}
                  >
                    {/* Visual Sealed Pack Graphic */}
                    <div
                      className="relative h-44 flex flex-col items-center justify-center p-4 overflow-hidden"
                      style={{
                        background: `radial-gradient(circle at 50% 35%, ${tier.accent}33 0%, ${tier.secondary} 58%, #0d0713 100%)`,
                      }}
                    >
                      <div
                        className="relative w-28 h-36 border-2 flex flex-col items-center justify-between p-2.5 shadow-2xl"
                        style={{
                          borderColor: tier.accent,
                          background: `linear-gradient(155deg, ${tier.secondary} 0%, #100817 100%)`,
                          boxShadow: `0 12px 30px ${tier.accent}40`,
                        }}
                      >
                        <div className="w-full h-2 border-b border-dashed border-white/40" />
                        <div className="flex flex-col items-center text-center">
                          <PackageOpen className="w-7 h-7 mb-1.5" style={{ color: tier.accent }} />
                          <span className="font-pixel text-[8px] text-white leading-snug tracking-wider uppercase">
                            {tier.id === 'vault'
                              ? 'VAULT'
                              : tier.id === 'mythic'
                                ? 'DOMAIN'
                                : tier.id === 'gold'
                                  ? 'AWAKEN'
                                  : 'ALL-STAR'}
                          </span>
                          <span className="font-pixel text-[7px] text-stone-300 mt-0.5">PACK</span>
                        </div>
                        <div className="w-full h-2 border-t border-dashed border-white/40" />
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-display text-2xl font-extrabold text-white">{tier.name}</h3>
                          <span className="text-xs font-semibold whitespace-nowrap" style={{ color: tier.accent }}>
                            {tier.guaranteeLabel}
                          </span>
                        </div>
                        <p className="text-xs text-stone-400 mt-0.5">{tier.subtitle}</p>

                        <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                          {(Object.keys(tier.odds) as Rarity[])
                            .filter((r) => tier.odds[r] > 0)
                            .map((r) => (
                              <div key={r} className="flex justify-between">
                                <span style={{ color: RARITY_META[r].color }}>{RARITY_META[r].label}</span>
                                <span className="font-mono-num text-stone-300">{tier.odds[r]}%</span>
                              </div>
                            ))}
                        </div>
                      </div>

                      <button
                        onClick={() => handleSelectPack(tier)}
                        disabled={!canAfford}
                        className={`w-full py-2.5 inline-flex items-center justify-center gap-2 font-display text-xl font-extrabold tracking-wide transition-colors ${
                          canAfford
                            ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
                            : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                        }`}
                      >
                        <Coins className="w-4 h-4" />
                        <span>{canAfford ? `Open · ${tier.cost}` : `Need ${tier.cost}`}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Interactive Sealed Pack */}
        {(phase === 'SEALED' || phase === 'RIPPING') && activeTier && (
          <div className="flex flex-col items-center justify-center text-center py-6">
            <p className="font-pixel text-xs text-amber-300 tracking-[0.22em] mb-4">
              {phase === 'RIPPING' ? 'UNSEALING...' : 'CLICK PACK TO OPEN'}
            </p>
            <button
              onClick={handleRipPack}
              disabled={phase === 'RIPPING'}
              className={`relative w-52 h-72 border-4 flex flex-col items-center justify-between p-5 transition-all cursor-pointer ${
                phase === 'RIPPING' ? 'scale-125 opacity-0 duration-500' : 'hover:scale-105 duration-200'
              }`}
              style={{
                borderColor: activeTier.accent,
                background: `linear-gradient(155deg, ${activeTier.secondary} 0%, #0d0714 100%)`,
                boxShadow: `0 0 60px ${activeTier.accent}66`,
              }}
              aria-label={`Rip open ${activeTier.name}`}
            >
              <div className="w-full h-4 border-b-2 border-dashed border-white/50 flex items-center justify-center">
                <span className="font-pixel text-[8px] text-white/70">TEAR HERE</span>
              </div>

              <div className="flex flex-col items-center">
                <Sparkles className="w-12 h-12 mb-3" style={{ color: activeTier.accent }} />
                <div className="font-display text-3xl font-extrabold text-white tracking-wider leading-none">
                  {activeTier.name}
                </div>
                <div className="text-xs text-stone-300 mt-2">{activeTier.guaranteeLabel}</div>
              </div>

              <div className="w-full h-4 border-t-2 border-dashed border-white/50" />
            </button>

            {phase === 'SEALED' && (
              <button
                onClick={handleReset}
                className="mt-6 text-sm text-stone-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {/* Revealed Fighter Card */}
        {phase === 'REVEALED' && result && rarityInfo && (
          <div className="flex flex-col items-center justify-center text-center py-4">
            <div
              className="animate-callout mb-3 font-pixel text-xs sm:text-sm tracking-[0.24em] uppercase"
              style={{ color: rarityInfo.color }}
            >
              {rarityInfo.label} · {result.isNew ? 'NEW UNLOCK!' : `DUPLICATE +${result.refundCoins} COINS`}
            </div>

            <div
              className="animate-callout relative w-full max-w-md border-4 p-5 flex flex-col items-center shadow-2xl overflow-hidden"
              style={{
                borderColor: rarityInfo.color,
                background: `radial-gradient(circle at 50% 25%, ${rarityInfo.glow} 0%, ${rarityInfo.bg} 45%, #110918 100%)`,
                boxShadow: `0 0 64px ${rarityInfo.glow}`,
              }}
            >
              {(result.fighter.rarity === 'mythic' || result.fighter.rarity === 'legendary') && (
                <div
                  className="animate-card-shine pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                  aria-hidden="true"
                />
              )}
              <div
                className="w-40 h-40 sm:w-44 sm:h-44 border-2 bg-[#0e0814] overflow-hidden mb-4"
                style={{ borderColor: rarityInfo.color }}
              >
                <PixelCanvasPortrait
                  fighterId={result.fighter.id}
                  facing={1}
                  size={176}
                  className="w-full h-full"
                />
              </div>

              <h3 className="font-display text-5xl font-extrabold text-white leading-none text-stroke-dark">
                {result.fighter.name}
              </h3>
              <p className="text-sm text-stone-200 mt-1">
                {result.fighter.series} · {result.fighter.title}
              </p>

              <div className="w-full mt-4 pt-3 border-t border-white/15 grid grid-cols-1 gap-1.5 text-xs text-left">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-400">Forms</span>
                  <span className="text-amber-200 font-semibold text-right">
                    {result.fighter.form1.shortLabel} → {result.fighter.form2.shortLabel}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-400">Summon</span>
                  <span className="text-purple-200 font-semibold text-right">
                    {result.fighter.summon.name}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-400">Domain</span>
                  <span className="text-sky-200 font-semibold text-right">
                    {result.fighter.domain.name}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onEquipAndPlay(result.fighter.id)}
                className="inline-flex items-center gap-2 px-7 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-display text-xl font-extrabold tracking-wide border-2 border-amber-200/80 cursor-pointer"
              >
                <Swords className="w-5 h-5" />
                <span>Play as {result.fighter.name}</span>
              </button>
              <button
                onClick={handleReset}
                className="px-6 py-2.5 bg-[#20142c] hover:bg-[#2d1d3f] text-stone-100 font-display text-xl font-bold border border-white/25 cursor-pointer"
              >
                Open Another
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
