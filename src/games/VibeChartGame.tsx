import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, MapPin, RefreshCw, Sparkles } from 'lucide-react';
import { PlayerProfile, VibeScenario } from '../types';
import { sound } from '../utils/sound';

interface VibeChartGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  scenarios: VibeScenario[];
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onRecordSync: (prompt: string, score: number, hostAns: string, guestAns: string) => void;
}

function describeCoords(x: number, y: number, sc: VibeScenario): string {
  const xDesc = x < 0.42 ? sc.xLeft : x > 0.58 ? sc.xRight : 'Balanced';
  const yDesc = y < 0.42 ? sc.yTop : y > 0.58 ? sc.yBottom : 'Neutral';
  return `${xDesc} · ${yDesc}`;
}

export const VibeChartGame: React.FC<VibeChartGameProps> = ({
  me,
  partner,
  scenarios,
  onBack,
  onSendEvent,
  incomingEvent,
  onRecordSync,
}) => {
  const [idx, setIdx] = useState(0);
  const current = scenarios[idx % scenarios.length];

  const [myPin, setMyPin] = useState<{ x: number; y: number }>({ x: 0.35, y: 0.35 });
  const [myLocked, setMyLocked] = useState<{ x: number; y: number } | null>(null);
  const [partnerLocked, setPartnerLocked] = useState<{ x: number; y: number } | null>(null);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const recordedRef = useRef<string>('');

  const revealed = myLocked !== null && partnerLocked !== null;

  useEffect(() => {
    if (!myLocked || !partnerLocked) return;
    const key = `${current.id}_${idx}`;
    if (recordedRef.current === key) return;
    recordedRef.current = key;

    const dist = Math.hypot(myLocked.x - partnerLocked.x, myLocked.y - partnerLocked.y);
    const score = Math.max(0, Math.min(100, Math.round((1 - dist / 1.15) * 100)));

    if (score >= 82) {
      sound.playSuccess();
      confetti({ particleCount: 70, spread: 65, origin: { y: 0.6 } });
    } else {
      sound.playReveal();
    }

    const myText = describeCoords(myLocked.x, myLocked.y, current);
    const pText = describeCoords(partnerLocked.x, partnerLocked.y, current);
    const hostAns = me.role === 'host' ? myText : pText;
    const guestAns = me.role === 'guest' ? myText : pText;
    onRecordSync(`2D Vibe: ${current.title}`, score, hostAns, guestAns);
  }, [myLocked, partnerLocked, current, idx, me.role, onRecordSync]);

  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'VC_LOCK') {
      if (data.idx === idx) {
        setPartnerLocked({ x: data.x, y: data.y });
        sound.playLockIn();
      }
    } else if (action === 'VC_NEXT') {
      setIdx(data.idx);
      setMyLocked(null);
      setPartnerLocked(null);
      setMyPin({ x: 0.5, y: 0.5 });
      sound.playPop();
    }
  }, [incomingEvent, idx]);

  const updatePinFromPointer = (clientX: number, clientY: number) => {
    if (myLocked || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const x = Math.max(0.05, Math.min(0.95, (clientX - rect.left) / rect.width));
    const y = Math.max(0.05, Math.min(0.95, (clientY - rect.top) / rect.height));
    setMyPin({ x, y });
  };

  const lockPin = () => {
    if (myLocked) return;
    setMyLocked(myPin);
    sound.playLockIn();
    onSendEvent('VC_LOCK', { idx, x: myPin.x, y: myPin.y });
  };

  const nextScenario = () => {
    const next = (idx + 1) % scenarios.length;
    setIdx(next);
    setMyLocked(null);
    setPartnerLocked(null);
    setMyPin({ x: 0.5, y: 0.5 });
    onSendEvent('VC_NEXT', { idx: next });
    sound.playPop();
  };

  const syncScore =
    myLocked && partnerLocked
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              (1 -
                Math.hypot(myLocked.x - partnerLocked.x, myLocked.y - partnerLocked.y) /
                  1.15) *
                100
            )
          )
        )
      : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-20" data-sync-zone="vibe-chart-stage">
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
          <span className="text-[11px] font-bold tracking-widest text-emerald-300 uppercase">
            2D Vibe Chart • Drag & Lock Pins
          </span>
          <h2 className="font-display text-base font-bold text-white sm:text-lg">
            {current.emoji} “{current.title}”
          </h2>
        </div>
        <button
          type="button"
          onClick={nextScenario}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Skip
        </button>
      </div>

      {/* 2D Coordinate Grid */}
      <div className="rounded-3xl border border-white/10 bg-[#1a1729] p-5 shadow-2xl">
        {/* Top Y Label */}
        <div className="mb-2 text-center text-xs font-extrabold tracking-wider text-emerald-300 uppercase">
          ↑ {current.yTop}
        </div>

        <div className="flex items-center gap-2">
          {/* Left X Label */}
          <div className="w-16 text-right text-[11px] font-extrabold text-amber-300 uppercase sm:w-22">
            ← {current.xLeft}
          </div>

          {/* Interactive Plane */}
          <div
            ref={boardRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updatePinFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (e.buttons > 0) updatePinFromPointer(e.clientX, e.clientY);
            }}
            className="relative mx-auto aspect-square w-full max-w-[390px] cursor-crosshair touch-none overflow-hidden rounded-3xl border-2 border-white/15 bg-[#12101e] shadow-inner"
            style={{
              backgroundImage:
                'radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          >
            {/* Crosshair Axes */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed border-white/25" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-white/25" />

            {/* Distance Connector Line on Reveal */}
            {revealed && myLocked && partnerLocked && (
              <svg className="pointer-events-none absolute inset-0 h-full w-full">
                <line
                  x1={`${myLocked.x * 100}%`}
                  y1={`${myLocked.y * 100}%`}
                  x2={`${partnerLocked.x * 100}%`}
                  y2={`${partnerLocked.y * 100}%`}
                  stroke="#fbbf24"
                  strokeWidth="3"
                  strokeDasharray="6 5"
                />
              </svg>
            )}

            {/* My Avatar Pin */}
            <div
              style={{
                left: `${(myLocked ? myLocked.x : myPin.x) * 100}%`,
                top: `${(myLocked ? myLocked.y : myPin.y) * 100}%`,
                borderColor: me.color,
                boxShadow: `0 0 18px ${me.color}`,
              }}
              className="pointer-events-none absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-3 bg-[#1d192e] text-xl transition-transform"
            >
              {me.avatar}
            </div>

            {/* Partner Avatar Pin (Hidden until BOTH lock!) */}
            {revealed && partnerLocked && (
              <div
                style={{
                  left: `${partnerLocked.x * 100}%`,
                  top: `${partnerLocked.y * 100}%`,
                  borderColor: partner.color,
                  boxShadow: `0 0 18px ${partner.color}`,
                }}
                className="animate-card-reveal pointer-events-none absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-3 bg-[#1d192e] text-xl"
              >
                {partner.avatar}
              </div>
            )}
          </div>

          {/* Right X Label */}
          <div className="w-16 text-left text-[11px] font-extrabold text-rose-300 uppercase sm:w-22">
            {current.xRight} →
          </div>
        </div>

        {/* Bottom Y Label */}
        <div className="mt-2 text-center text-xs font-extrabold tracking-wider text-purple-300 uppercase">
          ↓ {current.yBottom}
        </div>

        {/* Controls / Reveal Footer */}
        {!revealed ? (
          <div className="mt-5 flex flex-col items-center gap-2.5">
            <button
              type="button"
              disabled={!!myLocked}
              onClick={lockPin}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-7 py-3 text-sm font-extrabold text-stone-950 shadow-lg transition hover:scale-105 disabled:opacity-50"
            >
              <MapPin className="h-4 w-4" />
              {myLocked ? 'Pin Locked! Waiting on Partner...' : 'Lock My Pin 📍'}
            </button>
            <div className="text-xs text-stone-400">
              {partnerLocked
                ? `🔒 ${partner.name} placed their pin! Lock yours to reveal!`
                : `Drag your ${me.avatar} pin anywhere on the grid`}
            </div>
          </div>
        ) : (
          <div className="animate-card-reveal mt-5 rounded-2xl border border-white/10 bg-black/40 p-4 text-center">
            <div className="inline-flex items-center gap-1.5 text-base font-extrabold text-amber-300">
              <Sparkles className="h-4 w-4" />
              {syncScore >= 88
                ? `${syncScore}% Pinpoint Bullseye!! 🎯`
                : syncScore >= 65
                  ? `${syncScore}% Neighboring Quadrant Vibe!`
                  : `${syncScore}% Polar Opposites 😂`}
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={nextScenario}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-extrabold text-stone-950 hover:bg-emerald-400"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Next 2D Vibe Scenario
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
