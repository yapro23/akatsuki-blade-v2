import {
  ChevronDown,
  ChevronUp,
  Infinity as InfinityIcon,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  User,
  Zap,
} from 'lucide-react';
import { DummyBehavior, FighterId, TrainingConfig } from '../game/types';
import { FIGHTERS } from '../game/fighters';

interface TrainingPanelProps {
  config: TrainingConfig;
  p1Id: FighterId;
  p2Id: FighterId;
  open: boolean;
  onToggleOpen: () => void;
  onChangeConfig: (partial: Partial<TrainingConfig>) => void;
  onSwapFighter: (slot: 0 | 1, fighterId: FighterId) => void;
  onTriggerDummyDomain: () => void;
  onResetPositions: () => void;
  onResetMeters: () => void;
}

const BEHAVIORS: Array<{
  id: DummyBehavior;
  label: string;
  accent: string;
  desc: string;
}> = [
  { id: 'stand', label: 'Stand', accent: '#94a3b8', desc: 'Stands still for combos' },
  { id: 'block', label: 'Block', accent: '#38bdf8', desc: 'Holds guard to test breaks' },
  { id: 'hit', label: 'Hit', accent: '#fb7185', desc: 'Walks up & swings attacks' },
  { id: 'domain', label: 'Domain', accent: '#c084fc', desc: 'Casts Domain / Ultimate' },
  { id: 'ai', label: 'AI', accent: '#fbbf24', desc: 'Full sparring opponent' },
];

export function TrainingPanel({
  config,
  p1Id,
  p2Id,
  open,
  onToggleOpen,
  onChangeConfig,
  onSwapFighter,
  onTriggerDummyDomain,
  onResetPositions,
  onResetMeters,
}: TrainingPanelProps) {
  const dummyFighter = FIGHTERS.find((f) => f.id === p2Id);
  const dummyHasDomain = Boolean(dummyFighter?.domain.isDomain);

  if (!open) {
    return (
      <div className="pointer-events-auto fixed top-20 right-3 sm:top-24 sm:right-5 z-30 flex flex-col items-end gap-1.5">
        <button
          onClick={onToggleOpen}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#120917]/90 hover:bg-[#1e1028] border border-cyan-400/60 text-cyan-200 font-pixel text-[8px] sm:text-[9px] tracking-wider cursor-pointer shadow-lg"
          title="Open Training Panel [Tab]"
        >
          <Zap className="w-3 h-3 text-amber-300" />
          <span>LAB [TAB]</span>
          <ChevronDown className="w-3 h-3" />
        </button>
        <div className="flex items-center gap-1">
          <button
            onClick={onResetPositions}
            className="px-2 py-1 bg-[#120917]/85 hover:bg-[#1e1028] border border-white/20 text-stone-200 font-pixel text-[7px] cursor-pointer"
            title="Reset Positions [T]"
          >
            [T] RST
          </button>
          <button
            onClick={onTriggerDummyDomain}
            className="px-2 py-1 bg-purple-950/85 hover:bg-purple-900/90 border border-purple-400/50 text-purple-200 font-pixel text-[7px] cursor-pointer"
            title="Dummy Domain Now [Y]"
          >
            [Y] DOM
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-auto fixed top-20 right-3 sm:top-24 sm:right-5 z-30 w-[236px] sm:w-[252px] bg-[#100816]/92 border border-cyan-400/55 shadow-[0_8px_28px_rgba(0,0,0,0.65)] text-[#f5efe6]"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <button
        onClick={onToggleOpen}
        className="w-full flex items-center justify-between px-2.5 py-1.5 bg-[#160e24] border-b border-white/15 hover:bg-[#201434] cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5 font-pixel text-[9px] text-cyan-300 tracking-wider">
          <Zap className="w-3 h-3 text-amber-300" />
          TRAINING LAB
        </span>
        <span className="inline-flex items-center gap-1 font-pixel text-[7px] text-stone-400">
          TAB
          <ChevronUp className="w-3 h-3" />
        </span>
      </button>

      <div className="p-2.5 flex flex-col gap-2.5 max-h-[62vh] overflow-y-auto">
        {/* Dummy Behavior */}
        <div>
          <div className="font-pixel text-[7px] text-stone-400 uppercase tracking-wider mb-1">
            Dummy Mode
          </div>
          <div className="grid grid-cols-5 gap-1">
            {BEHAVIORS.map((b) => {
              const active = config.dummyBehavior === b.id;
              return (
                <button
                  key={b.id}
                  onClick={() => onChangeConfig({ dummyBehavior: b.id })}
                  title={b.desc}
                  className="py-1.5 text-[9px] font-bold border transition-colors cursor-pointer leading-none"
                  style={{
                    backgroundColor: active ? b.accent : 'rgba(255,255,255,0.04)',
                    borderColor: active ? '#ffffff' : 'rgba(255,255,255,0.16)',
                    color: active ? '#0b0610' : '#e7e5e4',
                  }}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
          <div className="mt-1 text-[10px] text-stone-300/85">
            {BEHAVIORS.find((b) => b.id === config.dummyBehavior)?.desc}
          </div>
        </div>

        {/* Domain Dummy Interval & Instant Cast */}
        <div className="border border-purple-400/35 bg-purple-950/25 p-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="font-pixel text-[7px] text-purple-200 tracking-wide inline-flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5" />
              {dummyHasDomain ? 'DOMAIN EXP.' : 'ULTIMATE'}
            </span>
            {config.dummyBehavior === 'domain' && (
              <div className="flex items-center gap-0.5">
                {[3, 6, 10].map((sec) => (
                  <button
                    key={sec}
                    onClick={() => onChangeConfig({ domainIntervalSec: sec })}
                    className={`px-1.5 py-0.5 text-[9px] font-mono-num font-bold border cursor-pointer ${
                      config.domainIntervalSec === sec
                        ? 'bg-purple-400 text-[#0b0610] border-white'
                        : 'bg-black/35 text-purple-200 border-purple-400/30 hover:border-purple-300'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={onTriggerDummyDomain}
            className="w-full py-1.5 bg-purple-600 hover:bg-purple-500 border border-purple-200/70 text-white text-[10px] font-bold tracking-wide cursor-pointer inline-flex items-center justify-center gap-1"
          >
            <Sparkles className="w-3 h-3" />
            <span>Cast Dummy {dummyHasDomain ? 'Domain' : 'Ult'} [Y]</span>
          </button>
        </div>

        {/* Toggles */}
        <div className="grid grid-cols-2 gap-1">
          <ToggleChip
            active={config.dummyInfiniteHp}
            label="Dummy ∞ HP"
            icon={<InfinityIcon className="w-3 h-3" />}
            activeClass="bg-emerald-500/25 border-emerald-400 text-emerald-200"
            onClick={() => onChangeConfig({ dummyInfiniteHp: !config.dummyInfiniteHp })}
          />
          <ToggleChip
            active={config.playerInfiniteHp}
            label="Player ∞ HP"
            icon={<Shield className="w-3 h-3" />}
            activeClass="bg-sky-500/25 border-sky-400 text-sky-200"
            onClick={() => onChangeConfig({ playerInfiniteHp: !config.playerInfiniteHp })}
          />
          <ToggleChip
            active={config.infiniteAwaken}
            label="∞ Awaken"
            icon={<Zap className="w-3 h-3" />}
            activeClass="bg-amber-500/25 border-amber-400 text-amber-200"
            onClick={() => onChangeConfig({ infiniteAwaken: !config.infiniteAwaken })}
          />
          <ToggleChip
            active={config.zeroCooldowns}
            label="No CD"
            icon={<Swords className="w-3 h-3" />}
            activeClass="bg-rose-500/25 border-rose-400 text-rose-200"
            onClick={() => onChangeConfig({ zeroCooldowns: !config.zeroCooldowns })}
          />
        </div>

        {/* Live Fighter Swappers */}
        <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2">
          <label className="flex items-center justify-between gap-2 text-[10px]">
            <span className="inline-flex items-center gap-1 text-rose-300 font-bold shrink-0">
              <User className="w-3 h-3" />
              You
            </span>
            <select
              value={p1Id}
              onChange={(e) => {
                onSwapFighter(0, e.target.value as FighterId);
                e.currentTarget.blur();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Tab') {
                  e.currentTarget.blur();
                }
              }}
              className="flex-1 min-w-0 bg-[#1a1026] border border-white/20 text-white text-[11px] px-1.5 py-1 outline-none focus:border-cyan-400 cursor-pointer"
            >
              {FIGHTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                  {f.domain.isDomain ? ' ★' : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 text-[10px]">
            <span className="inline-flex items-center gap-1 text-sky-300 font-bold shrink-0">
              <User className="w-3 h-3" />
              Dummy
            </span>
            <select
              value={p2Id}
              onChange={(e) => {
                onSwapFighter(1, e.target.value as FighterId);
                e.currentTarget.blur();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Tab') {
                  e.currentTarget.blur();
                }
              }}
              className="flex-1 min-w-0 bg-[#1a1026] border border-white/20 text-white text-[11px] px-1.5 py-1 outline-none focus:border-purple-400 cursor-pointer"
            >
              {FIGHTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                  {f.domain.isDomain ? ' ★' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="text-[9px] text-stone-400 text-right">★ = Domain Expansion</div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-1 border-t border-white/10 pt-2">
          <button
            onClick={onResetPositions}
            className="inline-flex items-center justify-center gap-1 py-1.5 bg-[#1b1228] hover:bg-[#2a1c3d] border border-white/20 text-stone-100 text-[10px] font-bold cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset [T]</span>
          </button>
          <button
            onClick={onResetMeters}
            className="inline-flex items-center justify-center gap-1 py-1.5 bg-[#1b1228] hover:bg-[#2a1c3d] border border-amber-300/35 text-amber-200 text-[10px] font-bold cursor-pointer"
          >
            <Zap className="w-3 h-3" />
            <span>Full All</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleChip({
  active,
  label,
  icon,
  activeClass,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  activeClass: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 border text-[10px] font-bold transition-colors cursor-pointer ${
        active
          ? activeClass
          : 'bg-black/30 border-white/15 text-stone-400 hover:text-stone-200'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}
