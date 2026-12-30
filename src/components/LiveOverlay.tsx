import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, SmilePlus, ChevronDown } from 'lucide-react';
import {
  CursorPosition,
  CustomSticker,
  FloatingReaction,
  PlayerProfile,
  TapRipple,
} from '../types';
import { sound } from '../utils/sound';

const QUICK_REACTIONS = [
  { emoji: '💖', label: 'Love' },
  { emoji: '✨', label: 'Sparkle' },
  { emoji: '😘', label: 'Kiss' },
  { emoji: '🧋', label: 'Boba' },
  { emoji: '😭', label: 'Crying' },
  { emoji: '🔥', label: 'Fire' },
  { emoji: '🥺', label: 'Please' },
  { emoji: '🎉', label: 'Hype' },
];

interface LiveOverlayProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  partnerCursor: CursorPosition | null;
  reactions: FloatingReaction[];
  ripples: TapRipple[];
  customStickers: CustomSticker[];
  onSendCursor: (pos: CursorPosition) => void;
  onSendRipple: (x: number, y: number) => void;
  onSendReaction: (content: string, isImage?: boolean, label?: string) => void;
}

function resolveScreenCoords(cursor: CursorPosition): { px: number; py: number } {
  if (
    cursor.zoneId &&
    typeof cursor.zx === 'number' &&
    typeof cursor.zy === 'number' &&
    typeof document !== 'undefined'
  ) {
    const el = document.querySelector(`[data-sync-zone="${cursor.zoneId}"]`);
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          px: rect.left + cursor.zx * rect.width,
          py: rect.top + cursor.zy * rect.height,
        };
      }
    }
  }
  return {
    px: cursor.x * window.innerWidth,
    py: cursor.y * window.innerHeight,
  };
}

export const LiveOverlay: React.FC<LiveOverlayProps> = ({
  partner,
  partnerCursor,
  reactions,
  ripples,
  customStickers,
  onSendCursor,
  onSendRipple,
  onSendReaction,
}) => {
  const [barExpanded, setBarExpanded] = useState(true);
  const cursorDomRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef<{ x: number; y: number; visible: boolean }>({
    x: -100,
    y: -100,
    visible: false,
  });
  const currentRef = useRef<{ x: number; y: number }>({ x: -100, y: -100 });
  const lastSentAtRef = useRef<number>(0);

  // Smooth 60fps cursor interpolation loop
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const target = targetRef.current;
      const cur = currentRef.current;
      cur.x += (target.x - cur.x) * 0.28;
      cur.y += (target.y - cur.y) * 0.28;

      if (cursorDomRef.current) {
        cursorDomRef.current.style.transform = `translate3d(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px, 0)`;
        cursorDomRef.current.style.opacity = target.visible ? '1' : '0';
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (!partnerCursor || !partner.connected) {
      targetRef.current.visible = false;
      return;
    }
    const { px, py } = resolveScreenCoords(partnerCursor);
    if (!targetRef.current.visible) {
      currentRef.current = { x: px, y: py };
    }
    targetRef.current = {
      x: px,
      y: py,
      visible: Date.now() - partnerCursor.updatedAt < 12000,
    };
  }, [partnerCursor, partner.connected]);

  // Global pointer tracking for live cursor + tap ripples
  useEffect(() => {
    const computeCursorPayload = (clientX: number, clientY: number, pressing: boolean): CursorPosition => {
      const nx = Math.max(0, Math.min(1, clientX / Math.max(1, window.innerWidth)));
      const ny = Math.max(0, Math.min(1, clientY / Math.max(1, window.innerHeight)));
      const targetEl = document.elementFromPoint(clientX, clientY);
      const zoneEl = targetEl?.closest?.('[data-sync-zone]') as HTMLElement | null;
      if (zoneEl) {
        const zoneId = zoneEl.getAttribute('data-sync-zone') || undefined;
        const rect = zoneEl.getBoundingClientRect();
        if (zoneId && rect.width > 0 && rect.height > 0) {
          return {
            x: nx,
            y: ny,
            zoneId,
            zx: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
            zy: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
            pressing,
            updatedAt: Date.now(),
          };
        }
      }
      return { x: nx, y: ny, pressing, updatedAt: Date.now() };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = Date.now();
      if (now - lastSentAtRef.current < 38) return;
      lastSentAtRef.current = now;
      onSendCursor(computeCursorPayload(e.clientX, e.clientY, e.buttons > 0));
    };

    const handlePointerDown = (e: PointerEvent) => {
      const nx = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
      const ny = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
      onSendCursor(computeCursorPayload(e.clientX, e.clientY, true));
      // Don't fire distracting ripples when drawing rapidly on a canvas
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag !== 'canvas') {
        onSendRipple(nx, ny);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [onSendCursor, onSendRipple]);

  const fireSticker = (content: string, isImage?: boolean, label?: string) => {
    sound.playSparkle();
    onSendReaction(content, isImage, label);
  };

  return (
    <>
      {/* Viewport Overlay for Partner Cursor, Tap Ripples & Floating Stickers */}
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        {/* Tap Ripples */}
        {ripples.map((r) => (
          <div
            key={r.id}
            className="animate-tap-ripple absolute flex items-center justify-center rounded-full border-2"
            style={{
              left: `${r.x * 100}%`,
              top: `${r.y * 100}%`,
              width: 52,
              height: 52,
              borderColor: r.color,
              boxShadow: `0 0 20px ${r.color}66`,
              backgroundColor: `${r.color}22`,
            }}
          >
            {r.avatar && <span className="text-xs select-none">{r.avatar}</span>}
          </div>
        ))}

        {/* Floating Reactions & Custom Stickers */}
        {reactions.map((rx, idx) => {
          const drift = ((idx % 5) - 2) * 26;
          return (
            <div
              key={rx.id}
              className="animate-sticker-float absolute select-none"
              style={
                {
                  left: `${rx.x * 100}%`,
                  top: `${rx.y * 100}%`,
                  '--drift-x': `${drift}px`,
                } as React.CSSProperties
              }
            >
              {rx.isImage ? (
                <div className="flex flex-col items-center gap-1">
                  <img
                    src={rx.content}
                    alt={rx.label || 'Sticker'}
                    className="h-16 w-16 rounded-2xl border-2 border-white/80 object-cover shadow-xl"
                  />
                  {rx.label && (
                    <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {rx.label}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-4xl drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]">
                  {rx.content}
                </div>
              )}
            </div>
          );
        })}

        {/* Partner Live Cursor */}
        <div
          ref={cursorDomRef}
          className="fixed top-0 left-0 opacity-0 transition-opacity duration-300 will-change-transform"
          style={{ transform: 'translate3d(-100px, -100px, 0)' }}
        >
          <div className="relative -top-1 -left-1 flex items-start">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              className="drop-shadow-[0_3px_8px_rgba(0,0,0,0.5)]"
            >
              <path
                d="M4 3L11.5 20.5L14.2 13.8L21 11L4 3Z"
                fill={partner.color}
                stroke="white"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
            <div
              className="ml-0.5 mt-3 flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow-lg backdrop-blur-md"
              style={{
                backgroundColor: partner.color,
                boxShadow: `0 4px 14px ${partner.color}77`,
              }}
            >
              <span>{partner.avatar}</span>
              <span className="max-w-[90px] truncate">{partner.name}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Sticker & Ping Bar */}
      <div className="fixed right-3 bottom-3 z-40 flex items-center sm:right-auto sm:bottom-4 sm:left-1/2 sm:-translate-x-1/2">
        {barExpanded ? (
          <div className="flex max-w-[94vw] items-center gap-1 overflow-x-auto rounded-full border border-white/15 bg-[#1b1829]/90 px-2.5 py-1.5 shadow-2xl backdrop-blur-xl">
            <span className="hidden items-center gap-1 pr-1 pl-1.5 text-[11px] font-semibold tracking-wide text-rose-300/90 uppercase sm:flex">
              <Sparkles className="h-3.5 w-3.5" />
              Ping
            </span>
            {QUICK_REACTIONS.map((item) => (
              <button
                key={item.emoji}
                type="button"
                onClick={() => fireSticker(item.emoji)}
                title={`Send ${item.label}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl transition-transform hover:scale-125 hover:bg-white/10 active:scale-90"
              >
                {item.emoji}
              </button>
            ))}
            {customStickers.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => fireSticker(st.imageUrl, true, st.label)}
                title={`Send ${st.label}`}
                className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-rose-400/50 transition-transform hover:scale-120 active:scale-90"
              >
                <img src={st.imageUrl} alt={st.label} className="h-full w-full object-cover" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setBarExpanded(false)}
              title="Minimize sticker bar"
              className="ml-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-400 hover:bg-white/10 hover:text-white"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setBarExpanded(true)}
            className="flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-[#1b1829]/95 px-3.5 py-2 text-xs font-bold text-rose-200 shadow-xl backdrop-blur-xl transition hover:scale-105 hover:border-rose-400/60"
          >
            <SmilePlus className="h-4 w-4 text-rose-400" />
            <span>Stickers</span>
          </button>
        )}
      </div>
    </>
  );
};
