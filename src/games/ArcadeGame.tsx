import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Flame, Paintbrush, Play, Sparkles, Star } from 'lucide-react';
import { PlayerProfile } from '../types';
import { sound } from '../utils/sound';

type ArcadeMode = 'paint' | 'catch' | 'spot';

interface ArcadeGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  onBack: () => void;
  onSendEvent: (action: string, data: any, highFreq?: boolean) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onRecordResult: (mode: string, winner: 'host' | 'guest' | 'coop', scoreSummary: string) => void;
}

// 57-symbol pool for Order-7 projective plane Spot-It cards (8 symbols per card, 1 exact match between ANY two cards!)
const SPOT_EMOJIS = [
  '🍓', '🌙', '🐱', '🍕', '🚀', '🌈', '🦋', '🌵',
  '🎸', '🍦', '🦊', '💎', '🎈', '🍩', '🐢', '⚡',
  '🌸', '🍿', '🐧', '👑', '🥑', '🧸', '🔥', '🐳',
  '🍄', '🎯', '🦄', '🍔', '🌴', '🐝', '📷', '🍒',
  '🪐', '🐸', '🧁', '🎨', '🦉', '🍉', '🔑', '🐙',
  '🌻', '🥨', '🐼', '🪁', '🍋', '🦖', '🎧', '🥥',
  '🌟', '🐞', '🥐', '🐬', '🔮', '🌶️', '🦢', '🍪', '🛸',
];

function buildSpotItDeck(): number[][] {
  const n = 7;
  const cards: number[][] = [];
  // First card
  const first: number[] = [];
  for (let i = 0; i <= n; i++) first.push(i);
  cards.push(first);
  // n cards through point 0
  for (let j = 0; j < n; j++) {
    const c = [0];
    for (let k = 0; k < n; k++) c.push(n + 1 + n * j + k);
    cards.push(c);
  }
  // n*n remaining cards
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const c = [i + 1];
      for (let k = 0; k < n; k++) {
        c.push(n + 1 + n * k + ((i * k + j) % n));
      }
      cards.push(c);
    }
  }
  return cards;
}

const SPOT_DECK = buildSpotItDeck();

const COLS = 12;
const ROWS = 9;

interface FallingStar {
  id: number;
  x: number; // 0..1
  y: number; // 0..1
  vy: number;
  kind: 'star' | 'berry' | 'letter' | 'meteor';
}

export const ArcadeGame: React.FC<ArcadeGameProps> = ({
  me,
  partner,
  onBack,
  onSendEvent,
  incomingEvent,
  onRecordResult,
}) => {
  const [mode, setMode] = useState<ArcadeMode>('paint');
  const [running, setRunning] = useState<boolean>(false);
  const [finished, setFinished] = useState<boolean>(false);
  const [timeLeft, setTimeLeft] = useState<number>(60);

  // --- Mode 1: Paint-the-Floor ---
  const [grid, setGrid] = useState<(0 | 1 | 2)[]>(() => new Array(COLS * ROWS).fill(0));
  const [bombCell, setBombCell] = useState<number | null>(null);
  const myPosRef = useRef<{ x: number; y: number }>(
    me.role === 'host' ? { x: 1, y: 1 } : { x: COLS - 2, y: ROWS - 2 }
  );
  const partnerPosRef = useRef<{ x: number; y: number }>(
    me.role === 'host' ? { x: COLS - 2, y: ROWS - 2 } : { x: 1, y: 1 }
  );
  const targetPosRef = useRef<{ x: number; y: number } | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const paintCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridRef = useRef<(0 | 1 | 2)[]>(grid);
  gridRef.current = grid;

  // --- Mode 2: Co-Op Starlight Catch ---
  const myCatchXRef = useRef<number>(me.role === 'host' ? 0.35 : 0.65);
  const partnerCatchXRef = useRef<number>(me.role === 'host' ? 0.65 : 0.35);
  const starsRef = useRef<FallingStar[]>([]);
  const [catchScore, setCatchScore] = useState<number>(0);
  const [catchCombo, setCatchCombo] = useState<number>(0);
  const catchCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // --- Mode 3: Emoji Speed-Match ---
  const [centerCardIdx, setCenterCardIdx] = useState<number>(0);
  const [hostCardIdx, setHostCardIdx] = useState<number>(1);
  const [guestCardIdx, setGuestCardIdx] = useState<number>(2);
  const [nextDeckPtr, setNextDeckPtr] = useState<number>(3);
  const [spotScores, setSpotScores] = useState<{ host: number; guest: number }>({
    host: 0,
    guest: 0,
  });
  const [frozenUntil, setFrozenUntil] = useState<number>(0);

  const hostColor = me.role === 'host' ? me.color : partner.color;
  const guestColor = me.role === 'guest' ? me.color : partner.color;

  const paintCell = useCallback(
    (gx: number, gy: number, who: 1 | 2, splash = false) => {
      setGrid((prev) => {
        let changed = false;
        const copy = [...prev];
        const radius = splash ? 1 : 0;
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            const cx = gx + dx;
            const cy = gy + dy;
            if (cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS) {
              const idx = cy * COLS + cx;
              if (copy[idx] !== who) {
                copy[idx] = who;
                changed = true;
              }
            }
          }
        }
        return changed ? copy : prev;
      });
    },
    []
  );

  const startRound = useCallback(
    (selectedMode: ArcadeMode, broadcast = true) => {
      setMode(selectedMode);
      setTimeLeft(60);
      setRunning(true);
      setFinished(false);

      if (selectedMode === 'paint') {
        const fresh = new Array(COLS * ROWS).fill(0) as (0 | 1 | 2)[];
        fresh[1 * COLS + 1] = 1;
        fresh[(ROWS - 2) * COLS + (COLS - 2)] = 2;
        setGrid(fresh);
        setBombCell(Math.floor((ROWS / 2)) * COLS + Math.floor(COLS / 2));
        myPosRef.current =
          me.role === 'host' ? { x: 1, y: 1 } : { x: COLS - 2, y: ROWS - 2 };
        partnerPosRef.current =
          me.role === 'host' ? { x: COLS - 2, y: ROWS - 2 } : { x: 1, y: 1 };
        targetPosRef.current = null;
      } else if (selectedMode === 'catch') {
        myCatchXRef.current = me.role === 'host' ? 0.36 : 0.64;
        partnerCatchXRef.current = me.role === 'host' ? 0.64 : 0.36;
        starsRef.current = [];
        setCatchScore(0);
        setCatchCombo(0);
      } else {
        const offset = Math.floor(Math.random() * 20);
        setCenterCardIdx(offset % SPOT_DECK.length);
        setHostCardIdx((offset + 1) % SPOT_DECK.length);
        setGuestCardIdx((offset + 2) % SPOT_DECK.length);
        setNextDeckPtr(offset + 3);
        setSpotScores({ host: 0, guest: 0 });
      }

      sound.playReveal();
      if (broadcast) {
        onSendEvent('ARC_START', { mode: selectedMode });
      }
    },
    [me.role, onSendEvent]
  );

  // Shared 60s countdown
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timer);
          setRunning(false);
          setFinished(true);
          sound.playSuccess();
          confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } });
          return 0;
        }
        if (t <= 6) sound.playTick(true);
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  // Record results when finished
  useEffect(() => {
    if (!finished) return;
    if (mode === 'paint') {
      const hCount = gridRef.current.filter((c) => c === 1).length;
      const gCount = gridRef.current.filter((c) => c === 2).length;
      onRecordResult(
        'Paint-the-Floor',
        hCount >= gCount ? 'host' : 'guest',
        `${hCount} vs ${gCount} tiles`
      );
    } else if (mode === 'catch') {
      onRecordResult('Starlight Catch', 'coop', `${catchScore} pts`);
    } else {
      onRecordResult(
        'Emoji Speed-Match',
        spotScores.host >= spotScores.guest ? 'host' : 'guest',
        `${spotScores.host} vs ${spotScores.guest}`
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  // Keyboard listeners for Paint & Catch
  useEffect(() => {
    const down = (e: KeyboardEvent) => keysRef.current.add(e.key.toLowerCase());
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Periodic Paint Bomb spawner (Host authoritative)
  useEffect(() => {
    if (!running || mode !== 'paint' || me.role !== 'host') return;
    const id = window.setInterval(() => {
      const cell = Math.floor(Math.random() * (COLS * ROWS));
      setBombCell(cell);
      onSendEvent('ARC_BOMB_SPAWN', { cell });
    }, 7500);
    return () => clearInterval(id);
  }, [running, mode, me.role, onSendEvent]);

  // Mode 1 Loop: Paint-the-Floor movement & 60fps canvas render
  useEffect(() => {
    if (mode !== 'paint') return;
    let raf = 0;
    let lastNet = 0;
    const myWho: 1 | 2 = me.role === 'host' ? 1 : 2;

    const loop = () => {
      if (running) {
        const speed = 0.11;
        let dx = 0;
        let dy = 0;
        const k = keysRef.current;
        if (k.has('arrowleft') || k.has('a')) dx -= speed;
        if (k.has('arrowright') || k.has('d')) dx += speed;
        if (k.has('arrowup') || k.has('w')) dy -= speed;
        if (k.has('arrowdown') || k.has('s')) dy += speed;

        if (dx === 0 && dy === 0 && targetPosRef.current) {
          const tx = targetPosRef.current.x - myPosRef.current.x;
          const ty = targetPosRef.current.y - myPosRef.current.y;
          const dist = Math.hypot(tx, ty);
          if (dist > 0.08) {
            dx = (tx / dist) * speed;
            dy = (ty / dist) * speed;
          }
        }

        if (dx !== 0 || dy !== 0) {
          myPosRef.current = {
            x: Math.max(0.3, Math.min(COLS - 0.3, myPosRef.current.x + dx)),
            y: Math.max(0.3, Math.min(ROWS - 0.3, myPosRef.current.y + dy)),
          };
          const gx = Math.floor(myPosRef.current.x);
          const gy = Math.floor(myPosRef.current.y);
          const cellIdx = gy * COLS + gx;
          const hitBomb = bombCell !== null && cellIdx === bombCell;
          if (hitBomb) {
            setBombCell(null);
            sound.playSparkle();
            paintCell(gx, gy, myWho, true);
            onSendEvent('ARC_PAINT_STEP', {
              x: myPosRef.current.x,
              y: myPosRef.current.y,
              gx,
              gy,
              who: myWho,
              splash: true,
            });
          } else {
            paintCell(gx, gy, myWho, false);
            const now = Date.now();
            if (now - lastNet > 45) {
              lastNet = now;
              onSendEvent(
                'ARC_PAINT_STEP',
                {
                  x: myPosRef.current.x,
                  y: myPosRef.current.y,
                  gx,
                  gy,
                  who: myWho,
                  splash: false,
                },
                true
              );
            }
          }
        }
      }

      // Draw Canvas
      const canvas = paintCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          const cw = W / COLS;
          const ch = H / ROWS;
          ctx.fillStyle = '#151221';
          ctx.fillRect(0, 0, W, H);

          const g = gridRef.current;
          for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              const owner = g[r * COLS + c];
              ctx.fillStyle =
                owner === 1
                  ? `${hostColor}cc`
                  : owner === 2
                    ? `${guestColor}cc`
                    : 'rgba(255,255,255,0.05)';
              ctx.beginPath();
              ctx.roundRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6, 8);
              ctx.fill();

              if (bombCell === r * COLS + c) {
                ctx.font = '22px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('💣', c * cw + cw / 2, r * ch + ch / 2);
              }
            }
          }

          // Draw Partner & Me avatars
          const drawAvatar = (pos: { x: number; y: number }, emoji: string, ring: string) => {
            const px = pos.x * cw;
            const py = pos.y * ch;
            ctx.save();
            ctx.fillStyle = '#191627';
            ctx.strokeStyle = ring;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(px, py, 20, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.font = '20px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(emoji, px, py + 1);
            ctx.restore();
          };

          drawAvatar(partnerPosRef.current, partner.avatar, partner.color);
          drawAvatar(myPosRef.current, me.avatar, '#ffffff');
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, running, bombCell, hostColor, guestColor, me, partner, paintCell, onSendEvent]);

  // Mode 2 Loop: Co-Op Starlight Catch
  useEffect(() => {
    if (mode !== 'catch') return;
    let raf = 0;
    let spawnTick = 0;
    let nextId = 1;

    const loop = () => {
      if (running) {
        const k = keysRef.current;
        if (k.has('arrowleft') || k.has('a')) {
          myCatchXRef.current = Math.max(0.06, myCatchXRef.current - 0.014);
          onSendEvent('ARC_CATCH_X', { x: myCatchXRef.current }, true);
        }
        if (k.has('arrowright') || k.has('d')) {
          myCatchXRef.current = Math.min(0.94, myCatchXRef.current + 0.014);
          onSendEvent('ARC_CATCH_X', { x: myCatchXRef.current }, true);
        }

        // Host spawns & simulates items, syncs catches
        if (me.role === 'host') {
          spawnTick++;
          if (spawnTick % 36 === 0) {
            const roll = Math.random();
            const kind: FallingStar['kind'] =
              roll < 0.18
                ? 'meteor'
                : roll < 0.35
                  ? 'letter'
                  : roll < 0.65
                    ? 'berry'
                    : 'star';
            const item: FallingStar = {
              id: nextId++,
              x: 0.1 + Math.random() * 0.8,
              y: -0.05,
              vy: 0.0048 + Math.random() * 0.003,
              kind,
            };
            starsRef.current.push(item);
            onSendEvent('ARC_STAR_SPAWN', { item }, true);
          }
        }

        const leftX = Math.min(myCatchXRef.current, partnerCatchXRef.current);
        const rightX = Math.max(myCatchXRef.current, partnerCatchXRef.current);
        const span = rightX - leftX;
        const basketValid = span >= 0.08 && span <= 0.46;

        const remaining: FallingStar[] = [];
        for (const s of starsRef.current) {
          s.y += s.vy;
          if (
            basketValid &&
            s.y >= 0.81 &&
            s.y <= 0.88 &&
            s.x >= leftX &&
            s.x <= rightX
          ) {
            if (s.kind === 'meteor') {
              sound.playBuzz();
              setCatchCombo(0);
              setCatchScore((sc) => Math.max(0, sc - 15));
            } else {
              sound.playPop(720);
              const pts = s.kind === 'letter' ? 30 : s.kind === 'berry' ? 15 : 10;
              setCatchCombo((c) => c + 1);
              setCatchScore((sc) => sc + pts);
            }
            continue;
          }
          if (s.y < 1.05) remaining.push(s);
        }
        starsRef.current = remaining;
      }

      const canvas = catchCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          ctx.fillStyle = '#131022';
          ctx.fillRect(0, 0, W, H);

          const x1 = myCatchXRef.current * W;
          const x2 = partnerCatchXRef.current * W;
          const yBasket = H * 0.84;
          const span = Math.abs(myCatchXRef.current - partnerCatchXRef.current);
          const overStretched = span > 0.46 || span < 0.08;

          // Draw glowing ribbon hammock between both players
          ctx.save();
          ctx.strokeStyle = overStretched ? '#f43f5e' : '#34d399';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, yBasket);
          ctx.quadraticCurveTo((x1 + x2) / 2, yBasket + 26, x2, yBasket);
          ctx.stroke();
          ctx.restore();

          // Handles
          const drawHandle = (hx: number, emoji: string, color: string) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(hx, yBasket, 18, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = '18px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(emoji, hx, yBasket + 1);
          };
          drawHandle(x2, partner.avatar, partner.color);
          drawHandle(x1, me.avatar, me.color);

          // Falling items
          ctx.font = '26px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const s of starsRef.current) {
            const icon =
              s.kind === 'meteor'
                ? '☄️'
                : s.kind === 'letter'
                  ? '💌'
                  : s.kind === 'berry'
                    ? '🍓'
                    : '⭐';
            ctx.fillText(icon, s.x * W, s.y * H);
          }
        }
      }

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, running, me, partner, onSendEvent]);

  // Incoming network messages
  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'ARC_START') {
      startRound(data.mode, false);
    } else if (action === 'ARC_MODE_TAB') {
      setMode(data.mode);
      setRunning(false);
      setFinished(false);
    } else if (action === 'ARC_BOMB_SPAWN') {
      setBombCell(data.cell);
    } else if (action === 'ARC_PAINT_STEP') {
      partnerPosRef.current = { x: data.x, y: data.y };
      if (data.splash) setBombCell(null);
      paintCell(data.gx, data.gy, data.who, data.splash);
    } else if (action === 'ARC_CATCH_X') {
      partnerCatchXRef.current = data.x;
    } else if (action === 'ARC_STAR_SPAWN') {
      starsRef.current.push({ ...data.item });
    } else if (action === 'ARC_SPOT_CLAIM') {
      setCenterCardIdx(data.newCenter);
      setHostCardIdx(data.newHostCard);
      setGuestCardIdx(data.newGuestCard);
      setNextDeckPtr(data.nextPtr);
      setSpotScores(data.scores);
      sound.playPop(540);
    }
  }, [incomingEvent, paintCell, startRound]);

  // Paint counts
  const hostTiles = useMemo(() => grid.filter((c) => c === 1).length, [grid]);
  const guestTiles = useMemo(() => grid.filter((c) => c === 2).length, [grid]);
  const totalTiles = COLS * ROWS;

  // Spot-It tap handler
  const mySpotCard = SPOT_DECK[me.role === 'host' ? hostCardIdx : guestCardIdx];
  const centerSpotCard = SPOT_DECK[centerCardIdx];

  const handleSpotTap = (symIdx: number) => {
    if (!running || Date.now() < frozenUntil) return;
    if (centerSpotCard.includes(symIdx)) {
      sound.playSparkle();
      const updatedScores = {
        host: spotScores.host + (me.role === 'host' ? 1 : 0),
        guest: spotScores.guest + (me.role === 'guest' ? 1 : 0),
      };
      const oldCenter = centerCardIdx;
      const freshCenter = nextDeckPtr % SPOT_DECK.length;
      const newHost = me.role === 'host' ? oldCenter : hostCardIdx;
      const newGuest = me.role === 'guest' ? oldCenter : guestCardIdx;
      const nextPtr = nextDeckPtr + 1;

      setCenterCardIdx(freshCenter);
      setHostCardIdx(newHost);
      setGuestCardIdx(newGuest);
      setNextDeckPtr(nextPtr);
      setSpotScores(updatedScores);

      onSendEvent('ARC_SPOT_CLAIM', {
        newCenter: freshCenter,
        newHostCard: newHost,
        newGuestCard: newGuest,
        nextPtr,
        scores: updatedScores,
      });
    } else {
      sound.playBuzz();
      setFrozenUntil(Date.now() + 1100);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-20" data-sync-zone="arcade-stage">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" /> Lobby
        </button>

        {/* 3-Game Switcher */}
        <div className="flex flex-wrap gap-1 rounded-xl bg-black/40 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setMode('paint');
              setRunning(false);
              onSendEvent('ARC_MODE_TAB', { mode: 'paint' });
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${
              mode === 'paint' ? 'bg-rose-500 text-white' : 'text-stone-400 hover:text-white'
            }`}
          >
            <Paintbrush className="h-3.5 w-3.5" /> Paint Floor
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('catch');
              setRunning(false);
              onSendEvent('ARC_MODE_TAB', { mode: 'catch' });
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${
              mode === 'catch' ? 'bg-emerald-500 text-stone-950' : 'text-stone-400 hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5" /> Co-Op Catch
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('spot');
              setRunning(false);
              onSendEvent('ARC_MODE_TAB', { mode: 'spot' });
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${
              mode === 'spot' ? 'bg-amber-500 text-stone-950' : 'text-stone-400 hover:text-white'
            }`}
          >
            <Flame className="h-3.5 w-3.5" /> Emoji Match
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-white/10 px-3 py-1.5 font-mono-code text-sm font-extrabold text-amber-300">
            00:{String(timeLeft).padStart(2, '0')}
          </span>
          {!running && (
            <button
              type="button"
              onClick={() => startRound(mode, true)}
              className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 px-4 py-1.5 text-xs font-extrabold text-white shadow-lg"
            >
              <Play className="h-3.5 w-3.5" /> Start 60s
            </button>
          )}
        </div>
      </div>

      {/* GAME 1: PAINT THE FLOOR */}
      {mode === 'paint' && (
        <div className="space-y-3 rounded-3xl border border-white/10 bg-[#1a1729] p-4 shadow-xl">
          <div className="flex items-center justify-between text-xs font-bold">
            <span style={{ color: hostColor }}>
              {me.role === 'host' ? me.name : partner.name}:{' '}
              {Math.round((hostTiles / totalTiles) * 100)}%
            </span>
            <span className="text-stone-400">
              Drag/Touch anywhere or use WASD / Arrows • Grab 💣 Bombs!
            </span>
            <span style={{ color: guestColor }}>
              {me.role === 'guest' ? me.name : partner.name}:{' '}
              {Math.round((guestTiles / totalTiles) * 100)}%
            </span>
          </div>

          <canvas
            ref={paintCanvasRef}
            width={720}
            height={500}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              targetPosRef.current = {
                x: ((e.clientX - rect.left) / rect.width) * COLS,
                y: ((e.clientY - rect.top) / rect.height) * ROWS,
              };
            }}
            onPointerMove={(e) => {
              if (e.buttons === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              targetPosRef.current = {
                x: ((e.clientX - rect.left) / rect.width) * COLS,
                y: ((e.clientY - rect.top) / rect.height) * ROWS,
              };
            }}
            onPointerUp={() => {
              targetPosRef.current = null;
            }}
            className="mx-auto aspect-[720/500] w-full cursor-pointer touch-none rounded-2xl border border-white/10"
          />
        </div>
      )}

      {/* GAME 2: CO-OP STARLIGHT CATCH */}
      {mode === 'catch' && (
        <div className="space-y-3 rounded-3xl border border-white/10 bg-[#1a1729] p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="text-emerald-300">
              Co-Op Score: {catchScore} pts {catchCombo > 2 ? `🔥 ${catchCombo} Streak` : ''}
            </span>
            <span className="text-stone-400">
              Each of you holds ONE end of the ribbon — glide together! Dodge ☄️!
            </span>
          </div>
          <canvas
            ref={catchCanvasRef}
            width={720}
            height={460}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
              myCatchXRef.current = nx;
              if (running) {
                onSendEvent('ARC_CATCH_X', { x: nx }, true);
              }
            }}
            className="mx-auto aspect-[720/460] w-full touch-none rounded-2xl border border-white/10"
          />
        </div>
      )}

      {/* GAME 3: EMOJI SPEED-MATCH */}
      {mode === 'spot' && (
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1a1729] p-5 shadow-xl">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-rose-300">
              {me.role === 'host' ? me.name : partner.name}: {spotScores.host} cards
            </span>
            <span className="inline-flex items-center gap-1 text-amber-200">
              <Sparkles className="h-3.5 w-3.5" /> Tap the 1 shared symbol between Center & Your Card!
            </span>
            <span className="text-indigo-300">
              {me.role === 'guest' ? me.name : partner.name}: {spotScores.guest} cards
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {/* Center Target Card */}
            <div className="rounded-3xl border-2 border-amber-400/40 bg-black/40 p-5 text-center">
              <span className="text-[11px] font-extrabold tracking-widest text-amber-300 uppercase">
                Center Deck Card
              </span>
              <div className="mt-3 grid grid-cols-4 gap-3">
                {centerSpotCard.map((sym, i) => (
                  <div
                    key={sym}
                    className="flex aspect-square items-center justify-center rounded-2xl bg-white/[0.04] text-3xl select-none sm:text-4xl"
                    style={{ transform: `rotate(${(i * 37) % 30 - 15}deg)` }}
                  >
                    {SPOT_EMOJIS[sym]}
                  </div>
                ))}
              </div>
            </div>

            {/* Player's Interactive Card */}
            <div
              className={`rounded-3xl border-2 p-5 text-center transition ${
                Date.now() < frozenUntil
                  ? 'border-rose-500 bg-rose-500/15 opacity-60'
                  : 'border-emerald-400/40 bg-emerald-500/5'
              }`}
            >
              <span className="text-[11px] font-extrabold tracking-widest text-emerald-300 uppercase">
                {me.avatar} Your Hand — Tap the Match!
              </span>
              <div className="mt-3 grid grid-cols-4 gap-3">
                {mySpotCard.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    disabled={!running}
                    onClick={() => handleSpotTap(sym)}
                    className="flex aspect-square items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-3xl transition hover:scale-110 hover:border-emerald-300 active:scale-95 sm:text-4xl"
                  >
                    {SPOT_EMOJIS[sym]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
