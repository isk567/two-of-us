import React, { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Check,
  Download,
  Eraser,
  Palette,
  RefreshCw,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import { PlayerProfile, StitchedDrawing } from '../types';
import { sound } from '../utils/sound';

const CANVAS_W = 800;
const CANVAS_H = 460;
const HALF_W = 400;
const SEAM_DOT_YS = [0.26, 0.52, 0.78]; // 3 guide dots along the center seam

const PALETTE = [
  '#1e1b2e',
  '#f43f5e',
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#ec4899',
  '#ffffff',
];

interface StrokePoint {
  x: number;
  y: number;
}

interface Stroke {
  color: string;
  size: number;
  points: StrokePoint[];
}

interface SplitCanvasGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  prompts: string[];
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onSaveStitched: (drawing: StitchedDrawing, ratingScore?: number) => void;
}

export const SplitCanvasGame: React.FC<SplitCanvasGameProps> = ({
  me,
  partner,
  prompts,
  onBack,
  onSendEvent,
  incomingEvent,
  onSaveStitched,
}) => {
  const isLeftHalf = me.role === 'host';
  const [roundId, setRoundId] = useState<string>(() => 'sc_' + Date.now());
  const [promptIdx, setPromptIdx] = useState<number>(0);
  const [prompt, setPrompt] = useState<string>(
    prompts[0] || 'A sleepy cat driving a convertible sports car'
  );
  const [phase, setPhase] = useState<'ready' | 'drawing' | 'revealed'>('ready');
  const [timeLeft, setTimeLeft] = useState<number>(45);

  const [brushColor, setBrushColor] = useState<string>('#1e1b2e');
  const [brushSize, setBrushSize] = useState<number>(6);
  const [isEraser, setIsEraser] = useState<boolean>(false);

  const [myDone, setMyDone] = useState<boolean>(false);
  const [partnerDone, setPartnerDone] = useState<boolean>(false);
  const [myHalfUrl, setMyHalfUrl] = useState<string | null>(null);
  const [partnerHalfUrl, setPartnerHalfUrl] = useState<string | null>(null);
  const [stitchedUrl, setStitchedUrl] = useState<string | null>(null);
  const [partnerSeamDots, setPartnerSeamDots] = useState<(string | null)[]>([
    null,
    null,
    null,
  ]);
  const [rated, setRated] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const savedRoundRef = useRef<string | null>(null);
  const submittedRoundRef = useRef<string | null>(null);

  const redrawMyCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Warm sketch paper background
    ctx.fillStyle = '#fdfaf4';
    ctx.fillRect(0, 0, HALF_W, CANVAS_H);

    // Subtle dot grid on sketchpad
    ctx.fillStyle = 'rgba(30, 27, 46, 0.07)';
    for (let gx = 24; gx < HALF_W; gx += 28) {
      for (let gy = 24; gy < CANVAS_H; gy += 28) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const drawStroke = (s: Stroke) => {
      if (s.points.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.size;
      ctx.beginPath();
      if (s.points.length === 1) {
        ctx.fillStyle = s.color;
        ctx.arc(s.points[0].x, s.points[0].y, s.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length - 1; i++) {
          const midX = (s.points[i].x + s.points[i + 1].x) / 2;
          const midY = (s.points[i].y + s.points[i + 1].y) / 2;
          ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, midX, midY);
        }
        const last = s.points[s.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      ctx.restore();
    };

    for (const st of strokesRef.current) drawStroke(st);
    if (activeStrokeRef.current) drawStroke(activeStrokeRef.current);
  }, []);

  const resetLocalBoard = useCallback((rid: string, nextPrompt: string, goLive: boolean) => {
    setRoundId(rid);
    setPrompt(nextPrompt);
    strokesRef.current = [];
    activeStrokeRef.current = null;
    setMyDone(false);
    setPartnerDone(false);
    setMyHalfUrl(null);
    setPartnerHalfUrl(null);
    setStitchedUrl(null);
    setPartnerSeamDots([null, null, null]);
    setRated(false);
    submittedRoundRef.current = null;
    setTimeLeft(45);
    setPhase(goLive ? 'drawing' : 'ready');
    setTimeout(() => redrawMyCanvas(), 20);
  }, [redrawMyCanvas]);

  const exportAndSendMyHalf = useCallback(() => {
    if (submittedRoundRef.current === roundId) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    submittedRoundRef.current = roundId;
    redrawMyCanvas();
    const url = canvas.toDataURL('image/png');
    setMyHalfUrl(url);
    setMyDone(true);
    onSendEvent('SPLIT_SUBMIT_HALF', { roundId, dataUrl: url });
  }, [onSendEvent, redrawMyCanvas, roundId]);

  // Countdown timer during drawing phase
  useEffect(() => {
    if (phase !== 'drawing') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          exportAndSendMyHalf();
          return 0;
        }
        if (prev <= 6) {
          sound.playTick(true);
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, exportAndSendMyHalf]);

  // If both mark done early, export right away
  useEffect(() => {
    if (phase === 'drawing' && myDone && partnerDone) {
      exportAndSendMyHalf();
    }
  }, [phase, myDone, partnerDone, exportAndSendMyHalf]);

  // Stitch left & right halves when both dataURLs arrive!
  useEffect(() => {
    if (!myHalfUrl || !partnerHalfUrl || stitchedUrl) return;
    const leftSrc = isLeftHalf ? myHalfUrl : partnerHalfUrl;
    const rightSrc = isLeftHalf ? partnerHalfUrl : myHalfUrl;

    const imgL = new Image();
    const imgR = new Image();
    let loaded = 0;

    const tryComposite = () => {
      loaded++;
      if (loaded < 2) return;
      const out = document.createElement('canvas');
      out.width = CANVAS_W;
      out.height = CANVAS_H + 54;
      const ctx = out.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#fdfaf4';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(imgL, 0, 0, HALF_W, CANVAS_H);
      ctx.drawImage(imgR, HALF_W, 0, HALF_W, CANVAS_H);

      // Subtle footer caption strip on exported artwork
      ctx.fillStyle = '#191627';
      ctx.fillRect(0, CANVAS_H, CANVAS_W, 54);
      ctx.fillStyle = '#fda4af';
      ctx.font = 'bold 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`"${prompt}"`, 20, CANVAS_H + 33);

      const hostLabel = me.role === 'host' ? me.name : partner.name;
      const guestLabel = me.role === 'guest' ? me.name : partner.name;
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`Left: ${hostLabel}  •  Right: ${guestLabel}`, CANVAS_W - 20, CANVAS_H + 33);

      const compositeUrl = out.toDataURL('image/png');
      setStitchedUrl(compositeUrl);
      setPhase('revealed');
      sound.playSuccess();
      confetti({ particleCount: 70, spread: 68, origin: { y: 0.62 } });

      if (savedRoundRef.current !== roundId) {
        savedRoundRef.current = roundId;
        onSaveStitched({
          id: roundId,
          prompt,
          dataUrl: compositeUrl,
          hostName: hostLabel,
          guestName: guestLabel,
          createdAt: Date.now(),
        });
      }
    };

    imgL.onload = tryComposite;
    imgR.onload = tryComposite;
    imgL.src = leftSrc;
    imgR.src = rightSrc;
  }, [
    myHalfUrl,
    partnerHalfUrl,
    stitchedUrl,
    isLeftHalf,
    prompt,
    me,
    partner,
    roundId,
    onSaveStitched,
  ]);

  // Handle incoming network events
  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'SPLIT_START') {
      resetLocalBoard(data.roundId, data.prompt, true);
      sound.playReveal();
    } else if (action === 'SPLIT_PROMPT_PREVIEW') {
      setPrompt(data.prompt);
    } else if (action === 'SPLIT_READY_EARLY') {
      if (data.roundId === roundId) {
        setPartnerDone(true);
        sound.playLockIn();
      }
    } else if (action === 'SPLIT_SUBMIT_HALF') {
      if (data.roundId === roundId) {
        setPartnerDone(true);
        setPartnerHalfUrl(data.dataUrl);
        if (phase === 'drawing' && myDone) {
          exportAndSendMyHalf();
        }
      }
    } else if (action === 'SPLIT_SEAM_TOUCH') {
      if (data.roundId === roundId) {
        setPartnerSeamDots((prev) => {
          const copy = [...prev];
          copy[data.dotIdx] = data.color;
          return copy;
        });
      }
    }
  }, [incomingEvent, roundId, phase, myDone, exportAndSendMyHalf, resetLocalBoard]);

  useEffect(() => {
    redrawMyCanvas();
  }, [redrawMyCanvas, phase]);

  const startRound = (customPrompt?: string) => {
    const chosen = customPrompt || prompt;
    const rid = 'sc_' + Date.now();
    resetLocalBoard(rid, chosen, true);
    onSendEvent('SPLIT_START', { roundId: rid, prompt: chosen });
    sound.playReveal();
  };

  const shufflePrompt = () => {
    const nextIdx = (promptIdx + 1) % prompts.length;
    setPromptIdx(nextIdx);
    const nextP = prompts[nextIdx];
    setPrompt(nextP);
    onSendEvent('SPLIT_PROMPT_PREVIEW', { prompt: nextP });
    sound.playPop();
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * HALF_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    return {
      x: Math.max(0, Math.min(HALF_W, x)),
      y: Math.max(0, Math.min(CANVAS_H, y)),
    };
  };

  const checkSeamProximity = (pt: StrokePoint, color: string) => {
    // Seam edge on local half: right edge (x=HALF_W) for Host, left edge (x=0) for Guest
    const seamX = isLeftHalf ? HALF_W : 0;
    if (Math.abs(pt.x - seamX) < 24) {
      SEAM_DOT_YS.forEach((yf, idx) => {
        const dotY = yf * CANVAS_H;
        if (Math.abs(pt.y - dotY) < 26) {
          onSendEvent('SPLIT_SEAM_TOUCH', {
            roundId,
            dotIdx: idx,
            color: isEraser ? '#fdfaf4' : color,
          });
        }
      });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'drawing' || myDone) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    const strokeColor = isEraser ? '#fdfaf4' : brushColor;
    activeStrokeRef.current = {
      color: strokeColor,
      size: isEraser ? brushSize * 2.4 : brushSize,
      points: [pt],
    };
    checkSeamProximity(pt, strokeColor);
    redrawMyCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || phase !== 'drawing' || myDone) return;
    const pt = getCanvasPoint(e);
    activeStrokeRef.current.points.push(pt);
    checkSeamProximity(pt, activeStrokeRef.current.color);
    redrawMyCanvas();
  };

  const handlePointerUp = () => {
    if (!activeStrokeRef.current) return;
    strokesRef.current.push(activeStrokeRef.current);
    activeStrokeRef.current = null;
    redrawMyCanvas();
  };

  const handleUndo = () => {
    if (myDone || strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    redrawMyCanvas();
    sound.playPop(420);
  };

  const handleClear = () => {
    if (myDone) return;
    strokesRef.current = [];
    redrawMyCanvas();
    sound.playPop(340);
  };

  const handleMarkDoneEarly = () => {
    if (myDone) return;
    sound.playLockIn();
    exportAndSendMyHalf();
    onSendEvent('SPLIT_READY_EARLY', { roundId });
  };

  const downloadStitched = () => {
    if (!stitchedUrl) return;
    const a = document.createElement('a');
    a.href = stitchedUrl;
    a.download = `split-canvas-${Date.now()}.png`;
    a.click();
  };

  const rateStitch = (score: number) => {
    if (rated || !stitchedUrl) return;
    setRated(true);
    sound.playSparkle();
    const hostLabel = me.role === 'host' ? me.name : partner.name;
    const guestLabel = me.role === 'guest' ? me.name : partner.name;
    onSaveStitched(
      {
        id: roundId,
        prompt,
        dataUrl: stitchedUrl,
        hostName: hostLabel,
        guestName: guestLabel,
        createdAt: Date.now(),
      },
      score
    );
  };

  const renderMyHalfCanvas = () => (
    <div className="relative flex-1 overflow-hidden bg-[#fdfaf4]">
      <canvas
        ref={canvasRef}
        width={HALF_W}
        height={CANVAS_H}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="block h-full w-full cursor-crosshair touch-none"
      />
      <div className="pointer-events-none absolute top-2.5 left-3 rounded-full bg-stone-900/80 px-2.5 py-1 text-[11px] font-bold text-white shadow">
        {me.avatar} Your Side ({isLeftHalf ? 'Left Half' : 'Right Half'})
      </div>
      {myDone && phase === 'drawing' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-950/45 backdrop-blur-[2px]">
          <div className="rounded-2xl bg-emerald-500 px-4 py-2 text-xs font-extrabold text-stone-950 shadow-lg">
            ✓ Locked In! Waiting for {partner.name}...
          </div>
        </div>
      )}
    </div>
  );

  const renderMysteryHalf = () => (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#231f36] via-[#1c182c] to-[#271f38] p-4 text-center">
      <div className="animate-gentle-pulse mb-2 text-4xl">{partner.avatar}</div>
      <p className="font-display text-sm font-bold text-rose-200">
        {partnerDone
          ? `${partner.name} finished early!`
          : `${partner.name} is sketching blindly...`}
      </p>
      <p className="mt-1 max-w-[210px] text-xs text-stone-400">
        Connect your lines to the 3 glowing seam dots in the middle!
      </p>
      <div className="pointer-events-none absolute top-2.5 right-3 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-stone-300">
        Hidden ({isLeftHalf ? 'Right Half' : 'Left Half'})
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-20" data-sync-zone="split-canvas-stage">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-md">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" /> Lobby
        </button>
        <div className="text-center">
          <span className="text-[11px] font-bold tracking-widest text-rose-300 uppercase">
            Blind Split-Canvas • 45s Stitch
          </span>
          <h2 className="font-display text-base font-bold text-white sm:text-xl">
            “{prompt}”
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {phase === 'drawing' ? (
            <div
              className={`rounded-xl px-3.5 py-1.5 font-mono-code text-sm font-extrabold ${
                timeLeft <= 10
                  ? 'animate-pulse bg-rose-500 text-white'
                  : 'bg-amber-400/20 text-amber-200'
              }`}
            >
              00:{String(timeLeft).padStart(2, '0')}
            </div>
          ) : (
            <button
              type="button"
              onClick={shufflePrompt}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
            >
              <RefreshCw className="h-3.5 w-3.5" /> New Prompt
            </button>
          )}
        </div>
      </div>

      {/* Pre-round Ready Banner */}
      {phase === 'ready' && (
        <div className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-rose-400/25 bg-gradient-to-r from-rose-500/10 via-purple-500/10 to-indigo-500/10 p-6 text-center sm:flex-row sm:text-left">
          <div>
            <h3 className="font-display text-lg font-bold text-white">
              {isLeftHalf
                ? `You draw the LEFT half • ${partner.name} draws the RIGHT half`
                : `${partner.name} draws the LEFT half • You draw the RIGHT half`}
            </h3>
            <p className="mt-1 text-xs text-stone-300">
              Use the 3 center seam guide dots (Top, Middle, Base) so your blind drawings stitch together when the 45-second timer hits zero!
            </p>
          </div>
          <button
            type="button"
            onClick={() => startRound()}
            className="shrink-0 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-rose-500/30 transition hover:scale-105"
          >
            Start 45s Blind Sketch 🎨
          </button>
        </div>
      )}

      {/* Main Split Canvas or Stitched Reveal */}
      {phase !== 'revealed' ? (
        <div className="space-y-3">
          <div className="relative mx-auto flex aspect-[800/460] w-full overflow-hidden rounded-3xl border-2 border-white/15 shadow-2xl">
            {isLeftHalf ? (
              <>
                {renderMyHalfCanvas()}
                {renderMysteryHalf()}
              </>
            ) : (
              <>
                {renderMysteryHalf()}
                {renderMyHalfCanvas()}
              </>
            )}

            {/* Center Seam Line + 3 Tiny Guide Dots */}
            <div className="pointer-events-none absolute inset-y-0 left-1/2 z-20 -translate-x-1/2 border-l-2 border-dashed border-rose-400/60">
              {SEAM_DOT_YS.map((yf, idx) => {
                const partnerColor = partnerSeamDots[idx];
                const labels = ['TOP', 'MID', 'LOW'];
                return (
                  <div
                    key={idx}
                    style={{ top: `${yf * 100}%` }}
                    className="absolute left-0 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
                  >
                    <div
                      className="h-4 w-4 rounded-full border-2 border-white shadow-md transition-transform duration-300"
                      style={{
                        backgroundColor: partnerColor || '#fb7185',
                        boxShadow: partnerColor
                          ? `0 0 14px ${partnerColor}`
                          : '0 0 10px rgba(251,113,133,0.8)',
                        transform: partnerColor ? 'scale(1.25)' : 'scale(1)',
                      }}
                    />
                    <span className="mt-0.5 rounded bg-stone-950/80 px-1 text-[8px] font-extrabold tracking-wider text-rose-200">
                      {labels[idx]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drawing Toolbar */}
          {phase === 'drawing' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#1a1728]/90 px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Palette className="mr-1 h-4 w-4 text-stone-400" />
                {PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => {
                      setBrushColor(hex);
                      setIsEraser(false);
                    }}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      !isEraser && brushColor === hex
                        ? 'scale-115 border-white ring-2 ring-rose-400'
                        : 'border-white/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {[4, 8, 14].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setBrushSize(sz)}
                    className={`flex h-8 w-8 items-center justify-center rounded-xl border text-xs ${
                      brushSize === sz
                        ? 'border-rose-400 bg-rose-500/20 text-white'
                        : 'border-white/10 bg-white/5 text-stone-400'
                    }`}
                  >
                    <span
                      className="rounded-full bg-current"
                      style={{ width: sz * 0.8 + 3, height: sz * 0.8 + 3 }}
                    />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setIsEraser(!isEraser)}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold ${
                    isEraser
                      ? 'bg-rose-500 text-white'
                      : 'bg-white/5 text-stone-300 hover:bg-white/10'
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5" /> Erase
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  className="rounded-xl bg-white/5 p-2 text-stone-300 hover:bg-white/10"
                  title="Undo last stroke"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="rounded-xl bg-white/5 p-2 text-stone-300 hover:bg-white/10"
                  title="Clear my half"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={myDone}
                onClick={handleMarkDoneEarly}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  myDone
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-emerald-500 text-stone-950 hover:bg-emerald-400'
                }`}
              >
                <Check className="h-4 w-4" />
                {myDone ? 'Waiting on Partner...' : 'Done Early!'}
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Stitched Reveal View */
        <div className="animate-card-reveal space-y-4 rounded-3xl border border-rose-400/30 bg-[#1b172a] p-5 text-center shadow-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3.5 py-1 text-xs font-bold text-rose-200">
            <Sparkles className="h-3.5 w-3.5" /> Stitched Masterpiece Revealed & Added to Tonight’s Receipt!
          </div>

          {stitchedUrl && (
            <img
              src={stitchedUrl}
              alt={prompt}
              className="mx-auto max-h-[470px] w-full rounded-2xl border-2 border-white/15 object-contain shadow-xl"
            />
          )}

          {/* Sync Rating + Actions */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {!rated ? (
              <>
                <span className="text-xs font-semibold text-stone-300">Rate our seam alignment:</span>
                <button
                  type="button"
                  onClick={() => rateStitch(100)}
                  className="rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
                >
                  🤩 Seamless! (100%)
                </button>
                <button
                  type="button"
                  onClick={() => rateStitch(85)}
                  className="rounded-xl bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                >
                  😂 Chaotic Art (85%)
                </button>
                <button
                  type="button"
                  onClick={() => rateStitch(60)}
                  className="rounded-xl bg-purple-500/20 px-3.5 py-2 text-xs font-bold text-purple-200 hover:bg-purple-500/30"
                >
                  💀 Two Worlds (60%)
                </button>
              </>
            ) : (
              <span className="text-xs font-bold text-emerald-300">✓ Logged to Sync Score!</span>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={downloadStitched}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/15"
            >
              <Download className="h-4 w-4" /> Save PNG
            </button>
            <button
              type="button"
              onClick={() => {
                const nextIdx = (promptIdx + 1) % prompts.length;
                setPromptIdx(nextIdx);
                startRound(prompts[nextIdx]);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-lg"
            >
              <RefreshCw className="h-4 w-4" /> Sketch Next Prompt
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
