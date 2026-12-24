import { X } from 'lucide-react';

interface ControlsModalProps {
  onClose: () => void;
}

export function ControlsModal({ onClose }: ControlsModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Controls and Combat Guide"
    >
      <div
        className="w-full max-w-2xl bg-[#140d1a] border border-amber-400/35 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-5">
          <h2 className="font-display text-2xl font-bold tracking-wide text-amber-300">
            Controls & Battlegrounds Guide
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-stone-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close controls"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
          <div>
            <h3 className="font-pixel text-xs text-rose-400 mb-3">Player 1 (Mouse + Keys)</h3>
            <dl className="space-y-1.5 text-stone-200">
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Move / Double Jump</dt>
                <dd className="font-mono-num text-stone-100">A / D · W</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Flash Step Dash</dt>
                <dd className="font-mono-num text-stone-100">Q / Shift / Space</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Block / Perfect Parry</dt>
                <dd className="font-mono-num text-sky-300">F</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">4-Hit M1 Combo</dt>
                <dd className="font-mono-num text-amber-200">Left Click / J</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Heavy Guard-Break</dt>
                <dd className="font-mono-num text-rose-300">Right Click / K</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Skill 1 / Skill 2</dt>
                <dd className="font-mono-num text-sky-300">1 (E, Z) / 2 (L, X)</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Special / Summon</dt>
                <dd className="font-mono-num text-purple-300">3 / C</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Ultimate / Domain</dt>
                <dd className="font-mono-num text-rose-400">4 / V</dd>
              </div>
              <div className="flex justify-between pb-1">
                <dt className="text-stone-400">Transform / Awaken</dt>
                <dd className="font-mono-num text-amber-300">G / R</dd>
              </div>
            </dl>
          </div>

          <div>
            <h3 className="font-pixel text-xs text-sky-400 mb-3">Player 2 (Local)</h3>
            <dl className="space-y-1.5 text-stone-200">
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Move / Jump</dt>
                <dd className="font-mono-num text-stone-100">Left / Right · Up</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Flash Step Dash</dt>
                <dd className="font-mono-num text-stone-100">Num 0 / Enter</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Block / Parry</dt>
                <dd className="font-mono-num text-sky-300">Num 5 / &apos;</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">4-Hit M1 Combo</dt>
                <dd className="font-mono-num text-amber-200">Num 1 / ,</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Heavy Guard-Break</dt>
                <dd className="font-mono-num text-rose-300">Num 2 / .</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Skill 1 / Skill 2</dt>
                <dd className="font-mono-num text-sky-300">Num 3 (/) · Num 4 (;)</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Special / Summon</dt>
                <dd className="font-mono-num text-purple-300">Num 7</dd>
              </div>
              <div className="flex justify-between border-b border-white/5 pb-1">
                <dt className="text-stone-400">Ultimate / Domain</dt>
                <dd className="font-mono-num text-rose-400">Num 8</dd>
              </div>
              <div className="flex justify-between pb-1">
                <dt className="text-stone-400">Transform / Awaken</dt>
                <dd className="font-mono-num text-amber-300">Num 9</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 text-sm text-stone-300 space-y-1">
          <p>
            Time <span className="text-sky-300 font-semibold">F (Block)</span> right before impact for a golden <span className="text-amber-300 font-semibold">Perfect Parry</span>. Break guards with <span className="text-rose-300 font-semibold">Right Click (Heavy)</span>.
          </p>
          <p>
            Press <span className="text-amber-300 font-semibold">G</span> at 50% and 100% Awaken to ascend through both forms (Super Saiyan → Ultra Instinct, Gear 2nd → Gear 5th, Six Eyes → Infinity), or click any slot on the bottom hotbar.
          </p>
          <p>
            When two <span className="text-purple-300 font-semibold">JJK Domain Expansions</span> (Gojo, Sukuna, Megumi, Yuta) collide, a <span className="text-amber-300 font-semibold">DOMAIN CLASH</span> begins—spam keys and clicks to shatter their domain!
          </p>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-display font-bold text-base tracking-wide transition-colors cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
