import React, { useCallback, useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Cpu,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { PlayerProfile } from '../types';
import { sound } from '../utils/sound';

interface EscapeRoomGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onMissionComplete: (stagesCleared: number, won: boolean) => void;
}

interface RuneDef {
  id: number;
  title: string;
  clueDesc: string;
  mhzAdd: number;
  priority: number;
}

const RUNES: RuneDef[] = [
  { id: 0, title: 'Crescent Cradle', clueDesc: 'A crescent moon holding a tiny dot inside', mhzAdd: 3.5, priority: 1 },
  { id: 1, title: 'Twin Peaks', clueDesc: 'Two triangles stacked point-to-base like mountains', mhzAdd: 6.0, priority: 2 },
  { id: 2, title: 'Hollow Star-Diamond', clueDesc: 'A diamond frame with a cross/plus sign inside', mhzAdd: 2.0, priority: 3 },
  { id: 3, title: 'Orbit Ring', clueDesc: 'A circle sliced diagonally by a planetary ring', mhzAdd: 5.5, priority: 4 },
  { id: 4, title: 'Hourglass Chalice', clueDesc: 'Two opposing triangles meeting at the center waist', mhzAdd: 4.0, priority: 5 },
  { id: 5, title: 'Triple Wave', clueDesc: 'Three horizontal wavy lines stacked together', mhzAdd: 1.5, priority: 6 },
];

const WIRE_COLORS = [
  { id: 'coral', label: 'Coral Red', hex: '#f43f5e' },
  { id: 'gold', label: 'Solar Gold', hex: '#f59e0b' },
  { id: 'mint', label: 'Emerald Mint', hex: '#10b981' },
  { id: 'violet', label: 'Nebula Violet', hex: '#8b5cf6' },
];

const MAZE_LAYOUTS = [
  {
    walls: new Set(['1,0', '1,1', '3,1', '3,2', '0,3', '1,3', '4,3', '2,4', '4,4']),
    keys: ['2,1', '0,4'],
    exit: '5,5',
  },
  {
    walls: new Set(['2,0', '2,1', '4,1', '1,2', '4,2', '1,3', '3,3', '3,4', '0,4']),
    keys: ['5,0', '2,4'],
    exit: '5,5',
  },
  {
    walls: new Set(['0,1', '2,1', '3,1', '1,3', '2,3', '4,3', '4,4', '1,5']),
    keys: ['4,0', '0,5'],
    exit: '5,5',
  },
];

function renderRuneSvg(id: number) {
  switch (id) {
    case 0:
      return (
        <svg viewBox="0 0 48 48" className="h-10 w-10 stroke-amber-300" fill="none" strokeWidth="2.6">
          <path d="M30 10a14 14 0 1 0 0 28 11 11 0 1 1 0-28z" />
          <circle cx="29" cy="24" r="2.5" fill="currentColor" />
        </svg>
      );
    case 1:
      return (
        <svg viewBox="0 0 48 48" className="h-10 w-10 stroke-amber-300" fill="none" strokeWidth="2.6">
          <polygon points="24,7 12,24 36,24" />
          <polygon points="24,23 10,40 38,40" />
        </svg>
      );
    case 2:
      return (
        <svg viewBox="0 0 48 48" className="h-10 w-10 stroke-amber-300" fill="none" strokeWidth="2.6">
          <polygon points="24,6 42,24 24,42 6,24" />
          <line x1="17" y1="24" x2="31" y2="24" />
          <line x1="24" y1="17" x2="24" y2="31" />
        </svg>
      );
    case 3:
      return (
        <svg viewBox="0 0 48 48" className="h-10 w-10 stroke-amber-300" fill="none" strokeWidth="2.6">
          <circle cx="24" cy="24" r="10" />
          <ellipse cx="24" cy="24" rx="20" ry="6" transform="rotate(-25 24 24)" />
        </svg>
      );
    case 4:
      return (
        <svg viewBox="0 0 48 48" className="h-10 w-10 stroke-amber-300" fill="none" strokeWidth="2.6">
          <polygon points="12,9 36,9 24,24" />
          <polygon points="24,24 12,39 36,39" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" className="h-10 w-10 stroke-amber-300" fill="none" strokeWidth="2.6">
          <path d="M9 16c5-4 10 4 15 0s10 4 15 0" />
          <path d="M9 24c5-4 10 4 15 0s10 4 15 0" />
          <path d="M9 32c5-4 10 4 15 0s10 4 15 0" />
        </svg>
      );
  }
}

function buildPuzzleFromSeed(seed: number) {
  const leds = ['ROSE', 'AMBER', 'CYAN'] as const;
  const led = leds[seed % 3];
  const serialNum = 10 + (seed % 89);
  const isEven = serialNum % 2 === 0;
  const serial = `SN-${isEven ? 'E' : 'X'}${serialNum}`;

  // Stage 1 Rules Table
  const ruleMatrix: Record<string, { switches: boolean[]; wire: string }> = {
    'ROSE-true': { switches: [true, false, true, false], wire: 'mint' },
    'ROSE-false': { switches: [false, true, true, false], wire: 'gold' },
    'AMBER-true': { switches: [true, true, false, true], wire: 'violet' },
    'AMBER-false': { switches: [false, false, true, true], wire: 'coral' },
    'CYAN-true': { switches: [true, false, false, true], wire: 'gold' },
    'CYAN-false': { switches: [false, true, false, true], wire: 'mint' },
  };
  const stage1Target = ruleMatrix[`${led}-${isEven}`];

  // Stage 2: Pick 3 distinct runes
  const pickedRunes = [
    RUNES[seed % 6],
    RUNES[(seed + 2) % 6],
    RUNES[(seed + 5) % 6],
  ];
  const targetMhz = Number(
    (90.0 + pickedRunes.reduce((acc, r) => acc + r.mhzAdd, 0)).toFixed(1)
  );
  const orderedRuneIds = [...pickedRunes]
    .sort((a, b) => a.priority - b.priority)
    .map((r) => r.id);

  // Stage 3: Maze
  const maze = MAZE_LAYOUTS[seed % MAZE_LAYOUTS.length];

  return {
    led,
    serial,
    isEven,
    ruleMatrix,
    stage1Target,
    pickedRunes,
    targetMhz,
    orderedRuneIds,
    maze,
  };
}

export const EscapeRoomGame: React.FC<EscapeRoomGameProps> = ({
  me,
  partner,
  onBack,
  onSendEvent,
  incomingEvent,
  onMissionComplete,
}) => {
  const [seed, setSeed] = useState<number>(42);
  const [swappedRoles, setSwappedRoles] = useState<boolean>(false);
  const [stage, setStage] = useState<'briefing' | 1 | 2 | 3 | 'won' | 'lost'>('briefing');
  const [timeLeft, setTimeLeft] = useState<number>(150);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Stage 1 state
  const [switches, setSwitches] = useState<boolean[]>([false, false, false, false]);
  const [cutWire, setCutWire] = useState<string | null>(null);

  // Stage 2 state
  const [dialMhz, setDialMhz] = useState<number>(94.0);
  const [tappedRunes, setTappedRunes] = useState<number[]>([]);

  // Stage 3 state
  const [botPos, setBotPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [collectedKeys, setCollectedKeys] = useState<string[]>([]);
  const [hitWallFlash, setHitWallFlash] = useState<boolean>(false);

  const isOperator = swappedRoles ? me.role === 'guest' : me.role === 'host';
  const puzzle = useMemo(() => buildPuzzleFromSeed(seed), [seed]);

  const resetForMission = useCallback((newSeed: number, nextSwap: boolean) => {
    setSeed(newSeed);
    setSwappedRoles(nextSwap);
    setSwitches([false, false, false, false]);
    setCutWire(null);
    setDialMhz(94.0);
    setTappedRunes([]);
    setBotPos({ x: 0, y: 0 });
    setCollectedKeys([]);
    setFeedback(null);
    setTimeLeft(150);
    setStage(1);
    sound.playReveal();
  }, []);

  useEffect(() => {
    if (stage !== 1 && stage !== 2 && stage !== 3) return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(id);
          setStage('lost');
          sound.playBuzz();
          onMissionComplete(typeof stage === 'number' ? stage - 1 : 0, false);
          return 0;
        }
        if (t <= 12) sound.playTick(true);
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [stage, onMissionComplete]);

  // Sync incoming events
  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'ESC_START') {
      resetForMission(data.seed, data.swappedRoles);
    } else if (action === 'ESC_SWAP_ROLES') {
      setSwappedRoles(data.swappedRoles);
      sound.playPop();
    } else if (action === 'ESC_SYNC_STATE') {
      if (data.switches) setSwitches(data.switches);
      if (typeof data.dialMhz === 'number') setDialMhz(data.dialMhz);
      if (data.tappedRunes) setTappedRunes(data.tappedRunes);
      if (data.botPos) setBotPos(data.botPos);
      if (data.collectedKeys) setCollectedKeys(data.collectedKeys);
      if (data.feedback !== undefined) setFeedback(data.feedback);
      if (typeof data.timePenalty === 'number') {
        setTimeLeft((prev) => Math.max(1, prev - data.timePenalty));
      }
      if (data.nextStage) {
        setStage(data.nextStage);
        if (data.nextStage === 'won') {
          sound.playSuccess();
          confetti({ particleCount: 90, spread: 75, origin: { y: 0.6 } });
          onMissionComplete(3, true);
        } else {
          sound.playSuccess();
        }
      }
    }
  }, [incomingEvent, resetForMission, onMissionComplete]);

  const startMission = () => {
    const nextSeed = Math.floor(Math.random() * 900) + 10;
    resetForMission(nextSeed, swappedRoles);
    onSendEvent('ESC_START', { seed: nextSeed, swappedRoles });
  };

  const toggleRoleSwap = () => {
    const next = !swappedRoles;
    setSwappedRoles(next);
    onSendEvent('ESC_SWAP_ROLES', { swappedRoles: next });
    sound.playPop();
  };

  // Operator actions - Stage 1
  const toggleSwitch = (idx: number) => {
    if (!isOperator || stage !== 1) return;
    const next = switches.map((v, i) => (i === idx ? !v : v));
    setSwitches(next);
    sound.playPop(next[idx] ? 620 : 420);
    onSendEvent('ESC_SYNC_STATE', { switches: next });
  };

  const handleCutWire = (wireId: string) => {
    if (!isOperator || stage !== 1) return;
    setCutWire(wireId);
    const switchesMatch = switches.every((v, i) => v === puzzle.stage1Target.switches[i]);
    if (switchesMatch && wireId === puzzle.stage1Target.wire) {
      sound.playSuccess();
      setFeedback('Stage 1 Cleared! Advancing to Frequency Lock...');
      setStage(2);
      onSendEvent('ESC_SYNC_STATE', {
        nextStage: 2,
        feedback: 'Stage 1 Cleared!',
      });
    } else {
      sound.playBuzz();
      setCutWire(null);
      const msg = !switchesMatch
        ? 'Spark! Switch pattern was wrong (-8s)!'
        : 'Wrong wire snipped (-8s)! Check LED & Serial parity!';
      setFeedback(msg);
      setTimeLeft((t) => Math.max(1, t - 8));
      onSendEvent('ESC_SYNC_STATE', { feedback: msg, timePenalty: 8 });
    }
  };

  // Operator actions - Stage 2
  const handleRuneTap = (runeId: number) => {
    if (!isOperator || stage !== 2) return;
    if (Math.abs(dialMhz - puzzle.targetMhz) > 0.05) {
      sound.playBuzz();
      const msg = `Frequency mismatch! Dial exact MHz before tapping runes (-5s).`;
      setFeedback(msg);
      setTimeLeft((t) => Math.max(1, t - 5));
      setTappedRunes([]);
      onSendEvent('ESC_SYNC_STATE', { tappedRunes: [], feedback: msg, timePenalty: 5 });
      return;
    }

    const nextTapped = [...tappedRunes, runeId];
    const stepIdx = nextTapped.length - 1;
    if (puzzle.orderedRuneIds[stepIdx] !== runeId) {
      sound.playBuzz();
      const msg = 'Wrong rune priority order! Sequence reset (-5s).';
      setFeedback(msg);
      setTappedRunes([]);
      setTimeLeft((t) => Math.max(1, t - 5));
      onSendEvent('ESC_SYNC_STATE', { tappedRunes: [], feedback: msg, timePenalty: 5 });
      return;
    }

    sound.playLockIn();
    setTappedRunes(nextTapped);
    if (nextTapped.length === 3) {
      sound.playSuccess();
      setStage(3);
      setFeedback('Frequency Unlocked! Final Stage: Guide the Blind Bot!');
      onSendEvent('ESC_SYNC_STATE', {
        tappedRunes: nextTapped,
        nextStage: 3,
        feedback: 'Stage 2 Cleared!',
      });
    } else {
      onSendEvent('ESC_SYNC_STATE', { tappedRunes: nextTapped });
    }
  };

  // Operator actions - Stage 3 (Maze movement)
  const moveBot = useCallback(
    (dx: number, dy: number) => {
      if (!isOperator || stage !== 3) return;
      const nx = Math.max(0, Math.min(5, botPos.x + dx));
      const ny = Math.max(0, Math.min(5, botPos.y + dy));
      if (nx === botPos.x && ny === botPos.y) return;

      const key = `${nx},${ny}`;
      if (puzzle.maze.walls.has(key)) {
        sound.playBuzz();
        setHitWallFlash(true);
        setTimeout(() => setHitWallFlash(false), 450);
        setBotPos({ x: 0, y: 0 });
        const msg = 'ZAP! Hit an invisible laser wall — reset to (1,1) (-5s)!';
        setFeedback(msg);
        setTimeLeft((t) => Math.max(1, t - 5));
        onSendEvent('ESC_SYNC_STATE', {
          botPos: { x: 0, y: 0 },
          feedback: msg,
          timePenalty: 5,
        });
        return;
      }

      sound.playPop(560);
      let nextKeys = collectedKeys;
      if (puzzle.maze.keys.includes(key) && !collectedKeys.includes(key)) {
        nextKeys = [...collectedKeys, key];
        sound.playSparkle();
      }
      setBotPos({ x: nx, y: ny });
      setCollectedKeys(nextKeys);

      if (key === puzzle.maze.exit) {
        if (nextKeys.length >= puzzle.maze.keys.length) {
          sound.playSuccess();
          setStage('won');
          confetti({ particleCount: 95, spread: 75, origin: { y: 0.6 } });
          onMissionComplete(3, true);
          onSendEvent('ESC_SYNC_STATE', {
            botPos: { x: nx, y: ny },
            collectedKeys: nextKeys,
            nextStage: 'won',
          });
          return;
        } else {
          setFeedback('Exit locked! Collect both 🔑 Keycards on the Navigator map first!');
        }
      }

      onSendEvent('ESC_SYNC_STATE', {
        botPos: { x: nx, y: ny },
        collectedKeys: nextKeys,
      });
    },
    [isOperator, stage, botPos, puzzle, collectedKeys, onSendEvent, onMissionComplete]
  );

  // Keyboard arrows / WASD for Maze
  useEffect(() => {
    if (stage !== 3 || !isOperator) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        moveBot(0, -1);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        moveBot(0, 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        moveBot(-1, 0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        moveBot(1, 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, isOperator, moveBot]);

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-20" data-sync-zone="escape-room-stage">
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
          <span className="text-[11px] font-bold tracking-widest text-cyan-300 uppercase">
            Asymmetric Co-Op Vault • Talk Out Loud!
          </span>
          <h2 className="font-display text-lg font-bold text-white">
            Starlight Escape Protocol
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-xl px-3.5 py-1.5 font-mono-code text-sm font-extrabold ${
              timeLeft <= 20 && typeof stage === 'number'
                ? 'animate-pulse bg-rose-500 text-white'
                : 'bg-cyan-500/15 text-cyan-200'
            }`}
          >
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
        </div>
      </div>

      {/* Role Pill Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-400/20 bg-cyan-500/5 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          {isOperator ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 font-bold text-rose-200">
              <Cpu className="h-3.5 w-3.5" /> Your Screen: LIVE CONTROL PANEL (No Manual!)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 font-bold text-indigo-200">
              <BookOpen className="h-3.5 w-3.5" /> Your Screen: SECRET CIPHER MANUAL & MAP (No Controls!)
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={toggleRoleSwap}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 font-bold text-white hover:bg-white/15"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Swap Roles
        </button>
      </div>

      {feedback && typeof stage === 'number' && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2 text-center text-xs font-bold text-amber-200">
          {feedback}
        </div>
      )}

      {/* Briefing Screen */}
      {stage === 'briefing' && (
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1a1729] p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-300">
            <KeyRound className="h-7 w-7" />
          </div>
          <h3 className="font-display text-2xl font-bold text-white">
            Two Screens. Half the Puzzle Each.
          </h3>
          <p className="mx-auto max-w-lg text-sm text-stone-300">
            {isOperator
              ? `You (${me.name}) have the physical switches, wires, frequency dial, and rescue rover. ${partner.name} has the secret disarm manual and laser blueprint!`
              : `${partner.name} has the live control panel. You (${me.name}) have the secret manual, symbol cipher, and hidden laser map!`}
          </p>
          <button
            type="button"
            onClick={startMission}
            className="rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-7 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-cyan-500/25 transition hover:scale-105"
          >
            Start 2:30 Escape Mission 🔐
          </button>
        </div>
      )}

      {/* STAGE 1: SWITCHES & WIRES */}
      {stage === 1 && (
        <div className="rounded-3xl border border-white/10 bg-[#1a1729] p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-cyan-300 uppercase">
              Stage 1 of 3 • Quantum Relay Bay
            </span>
            <span className="text-xs text-stone-400">Tell your partner what you see!</span>
          </div>

          {isOperator ? (
            <div className="space-y-6">
              {/* Serial + Reactor LED */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-black/35 p-4 text-center">
                  <span className="text-[10px] font-bold tracking-widest text-stone-400 uppercase">
                    Chassis Serial Plate
                  </span>
                  <div className="mt-1 font-mono-code text-xl font-extrabold text-white">
                    {puzzle.serial}
                  </div>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/35 p-4 text-center">
                  <span className="text-[10px] font-bold tracking-widest text-stone-400 uppercase">
                    Reactor Core LED
                  </span>
                  <div className="mt-1.5 flex items-center justify-center gap-2">
                    <span
                      className="h-5 w-5 animate-pulse rounded-full"
                      style={{
                        backgroundColor:
                          puzzle.led === 'ROSE'
                            ? '#f43f5e'
                            : puzzle.led === 'AMBER'
                              ? '#f59e0b'
                              : '#06b6d4',
                        boxShadow: '0 0 16px currentColor',
                      }}
                    />
                    <span className="font-mono-code text-base font-bold text-stone-200">
                      {puzzle.led}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 Toggle Switches */}
              <div>
                <p className="mb-2 text-xs font-bold text-stone-300">
                  1. Flip the 4 Toggles to match Navigator’s manual BEFORE cutting a wire:
                </p>
                <div className="grid grid-cols-4 gap-3">
                  {switches.map((on, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleSwitch(idx)}
                      className={`flex flex-col items-center justify-center rounded-2xl border-2 py-4 transition ${
                        on
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-lg shadow-emerald-500/15'
                          : 'border-white/10 bg-white/5 text-stone-400'
                      }`}
                    >
                      <span className="font-mono-code text-xs font-bold">SW-{idx + 1}</span>
                      <span className="mt-1 text-base font-extrabold">{on ? 'ON' : 'OFF'}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 4 Colored Wires */}
              <div>
                <p className="mb-2 text-xs font-bold text-stone-300">
                  2. Snip the single disarm wire:
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {WIRE_COLORS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleCutWire(w.id)}
                      className="group relative overflow-hidden rounded-2xl border border-white/15 bg-black/40 p-3.5 text-center transition hover:scale-103 hover:border-white/40"
                    >
                      <div
                        className="mx-auto mb-2 h-3 w-full rounded-full"
                        style={{
                          backgroundColor: w.hex,
                          boxShadow: `0 0 12px ${w.hex}`,
                        }}
                      />
                      <span className="text-xs font-bold text-white">
                        {cutWire === w.id ? 'Snipped!' : `Cut ${w.label}`}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* NAVIGATOR MANUAL FOR STAGE 1 */
            <div className="space-y-3">
              <p className="text-xs text-stone-300">
                Ask {partner.name} for the <strong>Reactor LED Color</strong> and whether the{' '}
                <strong>Serial Number ends in an EVEN or ODD digit</strong>:
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {[
                  { led: 'ROSE', even: true, label: 'ROSE LED + EVEN Serial' },
                  { led: 'ROSE', even: false, label: 'ROSE LED + ODD Serial' },
                  { led: 'AMBER', even: true, label: 'AMBER LED + EVEN Serial' },
                  { led: 'AMBER', even: false, label: 'AMBER LED + ODD Serial' },
                  { led: 'CYAN', even: true, label: 'CYAN LED + EVEN Serial' },
                  { led: 'CYAN', even: false, label: 'CYAN LED + ODD Serial' },
                ].map((row) => {
                  const rule = puzzle.ruleMatrix[`${row.led}-${row.even}`];
                  const wireName = WIRE_COLORS.find((w) => w.id === rule.wire)?.label;
                  return (
                    <div
                      key={row.label}
                      className="rounded-2xl border border-white/10 bg-black/35 p-3.5 text-xs"
                    >
                      <div className="font-bold text-cyan-200">{row.label}</div>
                      <div className="mt-1 font-mono-code text-stone-300">
                        Switches:{' '}
                        <strong className="text-white">
                          {rule.switches.map((b) => (b ? 'ON' : 'OFF')).join(' · ')}
                        </strong>
                      </div>
                      <div className="mt-0.5 text-amber-300">
                        Then Cut: <strong>{wireName}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STAGE 2: FREQUENCY DIAL & RUNES */}
      {stage === 2 && (
        <div className="rounded-3xl border border-white/10 bg-[#1a1729] p-5 shadow-xl">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-amber-300 uppercase">
              Stage 2 of 3 • Celestial Frequency Cipher
            </span>
            <span className="text-xs text-stone-400">Describe the 3 symbols to each other!</span>
          </div>

          {isOperator ? (
            <div className="space-y-6">
              <div className="rounded-2xl border border-amber-400/20 bg-black/40 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200">
                    <Sliders className="h-4 w-4" /> 1. Tune Radio Dial (Base 90.0 MHz + 3 rune offsets)
                  </span>
                  <span className="font-mono-code text-xl font-extrabold text-amber-300">
                    {dialMhz.toFixed(1)} MHz
                  </span>
                </div>
                <input
                  type="range"
                  min={90}
                  max={110}
                  step={0.5}
                  value={dialMhz}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setDialMhz(v);
                    onSendEvent('ESC_SYNC_STATE', { dialMhz: v });
                  }}
                  className="cozy-slider w-full"
                />
              </div>

              <div>
                <p className="mb-3 text-xs font-bold text-stone-300">
                  2. Describe these 3 glowing symbols to {partner.name}, dial the total MHz, then tap them in Priority Order:
                </p>
                <div className="grid grid-cols-3 gap-3">
                  {puzzle.pickedRunes.map((r) => {
                    const orderIdx = tappedRunes.indexOf(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={orderIdx !== -1}
                        onClick={() => handleRuneTap(r.id)}
                        className={`flex flex-col items-center justify-center rounded-2xl border-2 py-5 transition ${
                          orderIdx !== -1
                            ? 'border-emerald-400 bg-emerald-500/20'
                            : 'border-amber-400/30 bg-black/40 hover:border-amber-300'
                        }`}
                      >
                        {renderRuneSvg(r.id)}
                        <span className="mt-2 font-mono-code text-xs font-bold text-stone-300">
                          {orderIdx !== -1 ? `LOCKED #${orderIdx + 1}` : 'TAP RUNE'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* NAVIGATOR CIPHER CHART FOR STAGE 2 */
            <div className="space-y-3">
              <div className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-200">
                <strong>Formula:</strong> Start at <strong className="font-mono-code">90.0 MHz</strong> + add the MHz of the 3 runes {partner.name} describes. Once dialed, tell them to tap the 3 runes from <strong>Lowest Priority # (1) to Highest (6)</strong>!
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {RUNES.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-white/10 bg-black/35 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-amber-300">
                      <span>Priority #{r.priority}</span>
                      <span className="font-mono-code">+{r.mhzAdd.toFixed(1)} MHz</span>
                    </div>
                    <p className="mt-1 text-stone-200">{r.clueDesc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STAGE 3: INVISIBLE WALL CO-OP MAZE */}
      {stage === 3 && (
        <div className="rounded-3xl border border-white/10 bg-[#1a1729] p-5 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold tracking-wider text-emerald-300 uppercase">
              Stage 3 of 3 • Blind Laser Maze
            </span>
            <span className="font-mono-code text-xs font-bold text-amber-300">
              Keycards: {collectedKeys.length} / {puzzle.maze.keys.length} 🔑
            </span>
          </div>

          <div className="grid items-center gap-6 md:grid-cols-2">
            {/* 6x6 Grid */}
            <div
              className={`mx-auto grid aspect-square w-full max-w-[330px] grid-cols-6 gap-1.5 rounded-2xl border p-2.5 transition ${
                hitWallFlash
                  ? 'border-rose-500 bg-rose-500/30'
                  : 'border-white/15 bg-black/45'
              }`}
            >
              {Array.from({ length: 36 }).map((_, idx) => {
                const x = idx % 6;
                const y = Math.floor(idx / 6);
                const key = `${x},${y}`;
                const isBot = botPos.x === x && botPos.y === y;
                const isExit = key === puzzle.maze.exit;
                const isWall = puzzle.maze.walls.has(key);
                const hasKey =
                  puzzle.maze.keys.includes(key) && !collectedKeys.includes(key);

                // ASYMMETRY: Operator CANNOT see walls or keys! Navigator sees EVERYTHING!
                const showWall = !isOperator && isWall;
                const showKey = !isOperator && hasKey;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (!isOperator) return;
                      if (Math.abs(x - botPos.x) + Math.abs(y - botPos.y) === 1) {
                        moveBot(x - botPos.x, y - botPos.y);
                      }
                    }}
                    className={`flex aspect-square items-center justify-center rounded-lg text-base font-bold transition ${
                      isBot
                        ? 'bg-emerald-400 text-stone-950 shadow-lg shadow-emerald-400/50'
                        : showWall
                          ? 'border border-rose-500/60 bg-rose-500/25 text-rose-300'
                          : isExit
                            ? 'border border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                            : 'bg-white/[0.05] text-stone-400 hover:bg-white/10'
                    }`}
                  >
                    {isBot ? '🤖' : showWall ? '⚡' : showKey ? '🔑' : isExit ? '🚪' : ''}
                  </button>
                );
              })}
            </div>

            {/* Instructions & Touch D-Pad */}
            <div className="space-y-4 text-center md:text-left">
              {isOperator ? (
                <>
                  <p className="text-xs text-stone-300">
                    <strong>Warning:</strong> Laser walls (⚡) and Keycards (🔑) are{' '}
                    <span className="text-rose-300 underline">INVISIBLE</span> on your screen! Listen to {partner.name}’s directions carefully!
                  </p>
                  <div className="mx-auto grid w-44 grid-cols-3 gap-2">
                    <div />
                    <button
                      type="button"
                      onClick={() => moveBot(0, -1)}
                      className="flex h-13 items-center justify-center rounded-2xl bg-white/10 text-white active:bg-emerald-500"
                    >
                      <ArrowUp className="h-6 w-6" />
                    </button>
                    <div />
                    <button
                      type="button"
                      onClick={() => moveBot(-1, 0)}
                      className="flex h-13 items-center justify-center rounded-2xl bg-white/10 text-white active:bg-emerald-500"
                    >
                      <ArrowLeft className="h-6 w-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveBot(0, 1)}
                      className="flex h-13 items-center justify-center rounded-2xl bg-white/10 text-white active:bg-emerald-500"
                    >
                      <ArrowDown className="h-6 w-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveBot(1, 0)}
                      className="flex h-13 items-center justify-center rounded-2xl bg-white/10 text-white active:bg-emerald-500"
                    >
                      <ArrowRight className="h-6 w-6" />
                    </button>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Tip: Use D-Pad, tap adjacent squares, or WASD / Arrow Keys
                  </p>
                </>
              ) : (
                <div className="space-y-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-4 text-xs text-stone-200">
                  <p className="font-bold text-emerald-300">
                    🗺️ Blueprint Navigator Mode
                  </p>
                  <p>
                    {partner.name} can ONLY see the robot 🤖 and the exit 🚪. Guide them step-by-step around the red ⚡ lasers to pick up <strong>both 🔑 Keycards</strong> before entering 🚪!
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WIN / LOSS END SCREEN */}
      {(stage === 'won' || stage === 'lost') && (
        <div className="animate-card-reveal space-y-4 rounded-3xl border border-white/15 bg-[#1a1729] p-7 text-center shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <h3 className="font-display text-2xl font-bold text-white">
            {stage === 'won'
              ? `Vault Cleared with ${timeLeft}s Left! 🎉`
              : 'Vault Lockdown Triggered! ⏰'}
          </h3>
          <p className="text-sm text-stone-300">
            {stage === 'won'
              ? 'Elite communication under pressure — +100% Co-Op Sync added to tonight’s receipt!'
              : 'Swap roles or run a fresh randomized blueprint right now!'}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={toggleRoleSwap}
              className="rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/15"
            >
              Swap Roles ({isOperator ? 'Take Manual Next' : 'Take Controls Next'})
            </button>
            <button
              type="button"
              onClick={startMission}
              className="rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg"
            >
              New Randomized Mission
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
