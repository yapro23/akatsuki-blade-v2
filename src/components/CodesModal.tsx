import React, { useState } from 'react';
import { Gift, X, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';

interface CodesModalProps {
  onClose: () => void;
  onRedeem: (rawCode: string) => { ok: boolean; status: 'success' | 'already' | 'invalid'; message: string };
  redeemedCount: number;
}

export function CodesModal({ onClose, onRedeem, redeemedCount }: CodesModalProps) {
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<{ status: 'success' | 'already' | 'invalid'; message: string } | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onRedeem(input);
    setFeedback({ status: res.status, message: res.message });
    if (res.ok) setInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl border border-amber-400/35 bg-[#0c1222]/95 p-5 shadow-[0_0_60px_rgba(251,191,36,0.18)] text-white">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Codes Modal"
          className="absolute right-3.5 top-3.5 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer transition"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/45 bg-amber-500/15 text-amber-300">
            <Gift className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-black uppercase tracking-[0.12em] text-amber-200 leading-none">
              Redeem Codes
            </h2>
            <p className="text-[11px] text-slate-400 mt-1">
              Claim coins, titles, and tokens · {redeemedCount} redeemed
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (feedback) setFeedback(null);
              }}
              placeholder="ENTER CODE (E.G. AKATSUKI)"
              autoFocus
              maxLength={40}
              className="flex-1 rounded-xl border border-white/15 bg-slate-950/90 px-3.5 py-2.5 text-sm font-black uppercase tracking-[0.12em] text-white placeholder:text-slate-500 placeholder:font-semibold placeholder:tracking-normal focus:border-amber-400/70 focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 px-5 py-2.5 text-xs font-black uppercase tracking-[0.14em] text-slate-950 shadow-lg hover:brightness-110 active:scale-[0.98] cursor-pointer transition"
            >
              Redeem
            </button>
          </div>

          <div
            className={`min-h-[42px] rounded-xl border px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold ${
              !feedback
                ? 'border-white/10 bg-white/[0.03] text-slate-400'
                : feedback.status === 'success'
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                  : feedback.status === 'already'
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-rose-400/50 bg-rose-500/15 text-rose-300'
            }`}
          >
            {feedback?.status === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />}
            {feedback && feedback.status !== 'success' && <AlertCircle className="h-4 w-4 shrink-0" />}
            {!feedback && <Sparkles className="h-4 w-4 shrink-0 text-slate-500" />}
            <span>
              {feedback
                ? feedback.message
                : 'Codes are case-insensitive and can be claimed once per account.'}
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
