import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Lock, RefreshCw, Sparkles } from 'lucide-react';
import { BlindSyncPrompt, PlayerProfile } from '../types';
import { sound } from '../utils/sound';

interface BlindSyncGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  items: BlindSyncPrompt[];
  overallSync: number | null;
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onRecordSync: (prompt: string, score: number, hostAns: string, guestAns: string) => void;
}

export const BlindSyncGame: React.FC<BlindSyncGameProps> = ({
  me,
  partner,
  items,
  overallSync,
  onBack,
  onSendEvent,
  incomingEvent,
  onRecordSync,
}) => {
  const [idx, setIdx] = useState(0);
  const current = items[idx % items.length];

  const [sliderVal, setSliderVal] = useState<number>(6);
  const [choiceIdx, setChoiceIdx] = useState<number | null>(null);

  const [myLocked, setMyLocked] = useState<{ val: number; label: string } | null>(null);
  const [partnerLocked, setPartnerLocked] = useState<{ val: number; label: string } | null>(
    null
  );
  const recordedRoundRef = useRef<string>('');

  const revealed = myLocked !== null && partnerLocked !== null;

  useEffect(() => {
    if (!myLocked || !partnerLocked) return;
    const roundKey = `${current.id}_${idx}`;
    if (recordedRoundRef.current === roundKey) return;
    recordedRoundRef.current = roundKey;

    let score = 0;
    if (current.type === 'choice') {
      score = myLocked.val === partnerLocked.val ? 100 : 20;
    } else {
      const diff = Math.abs(myLocked.val - partnerLocked.val);
      score = diff === 0 ? 100 : diff === 1 ? 88 : Math.max(0, 100 - diff * 13);
    }

    if (score >= 85) {
      sound.playSuccess();
      confetti({ particleCount: 70, spread: 65, origin: { y: 0.62 } });
    } else {
      sound.playReveal();
    }

    const hostAns = me.role === 'host' ? myLocked.label : partnerLocked.label;
    const guestAns = me.role === 'guest' ? myLocked.label : partnerLocked.label;
    onRecordSync(current.prompt, score, hostAns, guestAns);
  }, [myLocked, partnerLocked, current, idx, me.role, onRecordSync]);

  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'BS_LOCK') {
      if (data.idx === idx) {
        setPartnerLocked({ val: data.val, label: data.label });
        sound.playLockIn();
      }
    } else if (action === 'BS_NEXT') {
      setIdx(data.idx);
      setMyLocked(null);
      setPartnerLocked(null);
      setChoiceIdx(null);
      setSliderVal(6);
      sound.playPop();
    }
  }, [incomingEvent, idx]);

  const handleLock = () => {
    if (myLocked) return;
    let payload: { val: number; label: string };
    if (current.type === 'choice') {
      if (choiceIdx === null || !current.options) return;
      const opt = current.options[choiceIdx];
      payload = { val: choiceIdx, label: `${opt.emoji} ${opt.label}` };
    } else {
      payload = { val: sliderVal, label: `${sliderVal} / 10` };
    }
    setMyLocked(payload);
    sound.playLockIn();
    onSendEvent('BS_LOCK', { idx, ...payload });
  };

  const nextPrompt = () => {
    const next = (idx + 1) % items.length;
    setIdx(next);
    setMyLocked(null);
    setPartnerLocked(null);
    setChoiceIdx(null);
    setSliderVal(6);
    onSendEvent('BS_NEXT', { idx: next });
    sound.playPop();
  };

  const computeRoundScore = (): number => {
    if (!myLocked || !partnerLocked) return 0;
    if (current.type === 'choice') {
      return myLocked.val === partnerLocked.val ? 100 : 20;
    }
    const diff = Math.abs(myLocked.val - partnerLocked.val);
    return diff === 0 ? 100 : diff === 1 ? 88 : Math.max(0, 100 - diff * 13);
  };

  const roundScore = computeRoundScore();

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-20" data-sync-zone="blind-sync-stage">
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
          <span className="text-[11px] font-bold tracking-widest text-rose-300 uppercase">
            Blind Sync • Simultaneous Card Flip
          </span>
          <h2 className="font-display text-base font-bold text-white">
            Card #{(idx % items.length) + 1} of {items.length}
          </h2>
        </div>
        <div className="rounded-xl bg-rose-500/15 px-3 py-1.5 text-xs font-extrabold text-rose-200">
          Tonight’s Sync: {overallSync !== null ? `${overallSync}%` : '—'}
        </div>
      </div>

      {/* Main Prompt Card */}
      <div className="rounded-3xl border border-white/10 bg-[#1a1729] p-6 shadow-2xl">
        <div className="mb-5 text-center">
          <span className="inline-block rounded-full bg-rose-500/15 px-3 py-1 text-[11px] font-bold text-rose-300">
            {current.category}
          </span>
          <h3 className="mt-3 font-display text-xl font-bold text-white sm:text-2xl">
            {current.prompt}
          </h3>
        </div>

        {!revealed ? (
          <div className="space-y-6">
            {current.type === 'slider' ? (
              <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-white/10 bg-black/30 p-5">
                <div className="text-center">
                  <span className="font-display text-5xl font-extrabold text-rose-400">
                    {sliderVal}
                  </span>
                  <span className="text-lg font-bold text-stone-400"> / 10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  disabled={!!myLocked}
                  value={sliderVal}
                  onChange={(e) => {
                    setSliderVal(Number(e.target.value));
                    sound.playPop(420 + Number(e.target.value) * 32);
                  }}
                  className="cozy-slider w-full"
                />
                <div className="flex justify-between text-xs font-semibold text-stone-300">
                  <span>{current.minLabel || '1 · Low'}</span>
                  <span>{current.maxLabel || '10 · High'}</span>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {current.options?.map((opt, i) => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={!!myLocked}
                    onClick={() => {
                      setChoiceIdx(i);
                      sound.playPop(520);
                    }}
                    className={`flex items-center gap-3 rounded-2xl border-2 p-4 text-left transition ${
                      choiceIdx === i
                        ? 'border-rose-400 bg-rose-500/20 text-white shadow-lg shadow-rose-500/15'
                        : 'border-white/10 bg-white/[0.03] text-stone-200 hover:border-white/25'
                    }`}
                  >
                    <span className="text-3xl">{opt.emoji}</span>
                    <span className="text-sm font-bold">{opt.label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Lock-in Button & Partner Status */}
            <div className="flex flex-col items-center gap-3 pt-2">
              <button
                type="button"
                disabled={!!myLocked || (current.type === 'choice' && choiceIdx === null)}
                onClick={handleLock}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-500 px-8 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-rose-500/25 transition hover:scale-105 disabled:opacity-45"
              >
                <Lock className="h-4 w-4" />
                {myLocked ? 'Locked In Blindly!' : 'Lock In Answer'}
              </button>

              <div className="flex items-center gap-4 text-xs">
                <span className={myLocked ? 'font-bold text-emerald-300' : 'text-stone-400'}>
                  {me.avatar} {myLocked ? 'Ready ✓' : 'Deciding...'}
                </span>
                <span
                  className={
                    partnerLocked
                      ? 'animate-pulse font-bold text-emerald-300'
                      : 'text-stone-400'
                  }
                >
                  {partner.avatar}{' '}
                  {partnerLocked ? `${partner.name} Locked In! 🔒` : `${partner.name} thinking...`}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* SIMULTANEOUS 3D CARD FLIP REVEAL */
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div
                className="animate-card-reveal rounded-2xl border-2 p-5 text-center"
                style={{
                  borderColor: `${me.color}88`,
                  backgroundColor: `${me.color}16`,
                }}
              >
                <div className="text-2xl">{me.avatar}</div>
                <div className="mt-1 text-xs font-bold text-stone-300">{me.name}</div>
                <div className="mt-2 font-display text-2xl font-extrabold text-white">
                  {myLocked?.label}
                </div>
              </div>

              <div
                className="animate-card-reveal rounded-2xl border-2 p-5 text-center"
                style={{
                  borderColor: `${partner.color}88`,
                  backgroundColor: `${partner.color}16`,
                }}
              >
                <div className="text-2xl">{partner.avatar}</div>
                <div className="mt-1 text-xs font-bold text-stone-300">{partner.name}</div>
                <div className="mt-2 font-display text-2xl font-extrabold text-white">
                  {partnerLocked?.label}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/35 p-4 text-center">
              <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-amber-300">
                <Sparkles className="h-4 w-4" />
                {roundScore === 100
                  ? '100% EXACT MIND MELD!! ✨'
                  : roundScore >= 75
                    ? `${roundScore}% High Wavelength!`
                    : `${roundScore}% Sync — Spicy Disagreement Logged!`}
              </div>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={nextPrompt}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-indigo-500 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Next Blind Sync Card
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
