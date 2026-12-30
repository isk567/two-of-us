import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Check, Heart, Lock, RefreshCw, X } from 'lucide-react';
import { PlayerProfile } from '../types';
import { sound } from '../utils/sound';

interface MemoryCheckGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  prompts: string[];
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onRecordSync: (prompt: string, score: number, hostAns: string, guestAns: string) => void;
}

function countWords(s: string): number {
  const trimmed = s.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function clampToThreeWords(raw: string): string {
  const leading = raw.trimStart();
  const parts = leading.split(/\s+/);
  if (parts.length <= 3) return leading;
  return parts.slice(0, 3).join(' ');
}

function computeAutoSimilarity(a: string, b: string): number {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);
  const wa = norm(a);
  const wb = norm(b);
  if (wa.join(' ') === wb.join(' ')) return 100;
  const setB = new Set(wb);
  const shared = wa.filter((w) => setB.has(w)).length;
  if (shared >= 2) return 90;
  if (shared === 1) return 65;
  return 30;
}

export const MemoryCheckGame: React.FC<MemoryCheckGameProps> = ({
  me,
  partner,
  prompts,
  onBack,
  onSendEvent,
  incomingEvent,
  onRecordSync,
}) => {
  const [idx, setIdx] = useState(0);
  const prompt = prompts[idx % prompts.length];

  const [text, setText] = useState('');
  const [myLocked, setMyLocked] = useState<string | null>(null);
  const [partnerLocked, setPartnerLocked] = useState<string | null>(null);
  const [judgedScore, setJudgedScore] = useState<number | null>(null);
  const loggedRef = useRef<string>('');

  const revealed = myLocked !== null && partnerLocked !== null;
  const wordsUsed = countWords(text);

  useEffect(() => {
    if (!myLocked || !partnerLocked) return;
    const auto = computeAutoSimilarity(myLocked, partnerLocked);
    if (auto >= 90) {
      sound.playSuccess();
      confetti({ particleCount: 65, spread: 65, origin: { y: 0.62 } });
    } else {
      sound.playReveal();
    }
  }, [myLocked, partnerLocked]);

  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'MC_LOCK') {
      if (data.idx === idx) {
        setPartnerLocked(data.answer);
        sound.playLockIn();
      }
    } else if (action === 'MC_JUDGE') {
      if (data.idx === idx) {
        setJudgedScore(data.score);
      }
    } else if (action === 'MC_NEXT') {
      setIdx(data.idx);
      setText('');
      setMyLocked(null);
      setPartnerLocked(null);
      setJudgedScore(null);
      sound.playPop();
    }
  }, [incomingEvent, idx]);

  const handleLock = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = clampToThreeWords(text).trim();
    if (!clean || myLocked) return;
    setMyLocked(clean);
    sound.playLockIn();
    onSendEvent('MC_LOCK', { idx, answer: clean });
  };

  const commitScore = (score: number) => {
    if (!myLocked || !partnerLocked) return;
    const key = `${idx}_${prompt}`;
    setJudgedScore(score);
    onSendEvent('MC_JUDGE', { idx, score });
    if (loggedRef.current !== key) {
      loggedRef.current = key;
      const hostAns = me.role === 'host' ? myLocked : partnerLocked;
      const guestAns = me.role === 'guest' ? myLocked : partnerLocked;
      onRecordSync(prompt, score, hostAns, guestAns);
    }
    if (score >= 85) {
      sound.playSparkle();
    } else {
      sound.playPop();
    }
  };

  const nextQuestion = () => {
    if (myLocked && partnerLocked && judgedScore === null) {
      commitScore(computeAutoSimilarity(myLocked, partnerLocked));
    }
    const next = (idx + 1) % prompts.length;
    setIdx(next);
    setText('');
    setMyLocked(null);
    setPartnerLocked(null);
    setJudgedScore(null);
    onSendEvent('MC_NEXT', { idx: next });
    sound.playPop();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-20" data-sync-zone="memory-check-stage">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" /> Lobby
        </button>
        <div className="text-center">
          <span className="text-[11px] font-bold tracking-widest text-amber-300 uppercase">
            Memory Check • Max 3 Words
          </span>
          <h2 className="font-display text-base font-bold text-white">
            Prompt #{(idx % prompts.length) + 1} of {prompts.length}
          </h2>
        </div>
        <button
          type="button"
          onClick={nextQuestion}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Next
        </button>
      </div>

      {/* Main Prompt Card */}
      <div className="space-y-6 rounded-3xl border border-white/10 bg-[#1a1729] p-6 shadow-2xl">
        <div className="text-center">
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-200">
            <Heart className="h-3 w-3" /> Shared Habit & Memory Test
          </span>
          <h3 className="mt-3 font-display text-xl font-bold text-white sm:text-2xl">
            “{prompt}”
          </h3>
        </div>

        {!revealed ? (
          <form onSubmit={handleLock} className="mx-auto max-w-md space-y-4">
            <div className="relative">
              <input
                value={text}
                disabled={!!myLocked}
                onChange={(e) => setText(clampToThreeWords(e.target.value))}
                placeholder="Type up to 3 words..."
                className="w-full rounded-2xl border border-white/15 bg-black/40 px-4 py-3.5 pr-16 text-center text-base font-bold text-white placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
              />
              <span
                className={`absolute top-1/2 right-3 -translate-y-1/2 rounded-full px-2.5 py-0.5 font-mono-code text-[11px] font-bold ${
                  wordsUsed === 3
                    ? 'bg-amber-400 text-stone-950'
                    : 'bg-white/10 text-stone-300'
                }`}
              >
                {wordsUsed}/3w
              </span>
            </div>

            {/* Quick Helper Chips for "Who..." prompts */}
            {!myLocked && (
              <div className="flex flex-wrap justify-center gap-2 text-xs">
                {[me.name, partner.name, 'Definitely Both'].map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => setText(clampToThreeWords(quick))}
                    className="rounded-full border border-white/10 bg-white/5 px-3 py-1 font-semibold text-stone-300 hover:bg-white/10 hover:text-white"
                  >
                    {quick}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col items-center gap-3">
              <button
                type="submit"
                disabled={!text.trim() || !!myLocked}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 px-8 py-3 text-sm font-extrabold text-white shadow-lg disabled:opacity-45"
              >
                <Lock className="h-4 w-4" />
                {myLocked ? 'Answer Sealed!' : 'Lock 3-Word Answer'}
              </button>

              <div className="flex gap-5 text-xs text-stone-400">
                <span className={myLocked ? 'font-bold text-emerald-300' : ''}>
                  {me.avatar} {myLocked ? 'Sealed ✓' : 'Typing...'}
                </span>
                <span className={partnerLocked ? 'font-bold text-emerald-300' : ''}>
                  {partner.avatar}{' '}
                  {partnerLocked ? `${partner.name} Sealed ✓` : `${partner.name} typing...`}
                </span>
              </div>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="animate-card-reveal rounded-2xl border border-white/15 bg-[#faf7f2] p-5 text-center text-stone-900 shadow-xl">
                <div className="text-2xl">{me.avatar}</div>
                <div className="text-xs font-bold text-stone-500">{me.name} wrote</div>
                <div className="mt-2 font-display text-2xl font-extrabold text-stone-900">
                  “{myLocked}”
                </div>
              </div>

              <div className="animate-card-reveal rounded-2xl border border-white/15 bg-[#faf7f2] p-5 text-center text-stone-900 shadow-xl">
                <div className="text-2xl">{partner.avatar}</div>
                <div className="text-xs font-bold text-stone-500">{partner.name} wrote</div>
                <div className="mt-2 font-display text-2xl font-extrabold text-stone-900">
                  “{partnerLocked}”
                </div>
              </div>
            </div>

            {/* Couple Self-Judge Bar */}
            <div className="rounded-2xl border border-white/10 bg-black/35 p-4 text-center">
              {judgedScore === null ? (
                <div className="space-y-2.5">
                  <span className="text-xs font-semibold text-stone-300">
                    Did your two versions match?
                  </span>
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => commitScore(100)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-stone-950 hover:bg-emerald-400"
                    >
                      <Check className="h-4 w-4" /> Same Thing! Match 💕 (100%)
                    </button>
                    <button
                      type="button"
                      onClick={() => commitScore(65)}
                      className="rounded-xl bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                    >
                      Half Right 😄 (65%)
                    </button>
                    <button
                      type="button"
                      onClick={() => commitScore(15)}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                    >
                      <X className="h-4 w-4" /> Exposed / Different 😂
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-sm font-extrabold text-emerald-300">
                    ✓ Logged {judgedScore}% Sync to Tonight’s Receipt!
                  </div>
                  <button
                    type="button"
                    onClick={nextQuestion}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 px-6 py-2.5 text-xs font-extrabold text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Next Memory Prompt
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
