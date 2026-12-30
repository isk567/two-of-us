import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Check,
  Grid,
  Link2,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { PlayerProfile } from '../types';
import { CLUE_GRID_WORDS } from '../data/defaultDecks';
import { sound } from '../utils/sound';

interface WordChainGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  wordPairs: [string, string][];
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onRecordWin: (prompt: string, wordA: string, wordB: string) => void;
}

interface BridgeHistoryStep {
  leftPrompt: string;
  rightPrompt: string;
  hostWord: string;
  guestWord: string;
  matched: boolean;
}

interface GridTile {
  word: string;
  kind: 'target' | 'trap' | 'neutral';
  revealed: boolean;
}

function normalizeWord(w: string): string {
  return w
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/s$/, '');
}

function generateClueGrid(seed: number): GridTile[] {
  const pool = [...CLUE_GRID_WORDS];
  // Deterministic Fisher-Yates from seed
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const sixteen = pool.slice(0, 16);
  const indices = Array.from({ length: 16 }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const targets = new Set(indices.slice(0, 5));
  const trap = indices[5];

  return sixteen.map((word, idx) => ({
    word,
    kind: targets.has(idx) ? 'target' : idx === trap ? 'trap' : 'neutral',
    revealed: false,
  }));
}

export const WordChainGame: React.FC<WordChainGameProps> = ({
  me,
  partner,
  wordPairs,
  onBack,
  onSendEvent,
  incomingEvent,
  onRecordWin,
}) => {
  const [mode, setMode] = useState<'bridge' | 'grid'>('bridge');

  // --- Mode 1: Mind-Bridge State ---
  const [pairIdx, setPairIdx] = useState(0);
  const [currentPair, setCurrentPair] = useState<[string, string]>(
    wordPairs[0] || ['VOLCANO', 'PILLOW']
  );
  const [myInput, setMyInput] = useState('');
  const [myLockedWord, setMyLockedWord] = useState<string | null>(null);
  const [partnerLockedWord, setPartnerLockedWord] = useState<string | null>(null);
  const [history, setHistory] = useState<BridgeHistoryStep[]>([]);
  const [bridgeSolved, setBridgeSolved] = useState(false);

  // --- Mode 2: Clue Grid State ---
  const [gridSeed, setGridSeed] = useState(101);
  const [clueGiverRole, setClueGiverRole] = useState<'host' | 'guest'>('host');
  const [tiles, setTiles] = useState<GridTile[]>(() => generateClueGrid(101));
  const [clueInput, setClueInput] = useState('');
  const [clueCount, setClueCount] = useState(2);
  const [activeClue, setActiveClue] = useState<{ word: string; count: number } | null>(
    null
  );
  const [gridTime, setGridTime] = useState(75);
  const [gridStatus, setGridStatus] = useState<'playing' | 'won' | 'lost'>('playing');

  const isClueGiver = me.role === clueGiverRole;

  // Check simultaneous reveal for Mind-Bridge
  useEffect(() => {
    if (!myLockedWord || !partnerLockedWord) return;
    const hostWord = me.role === 'host' ? myLockedWord : partnerLockedWord;
    const guestWord = me.role === 'guest' ? myLockedWord : partnerLockedWord;
    const matched = normalizeWord(hostWord) === normalizeWord(guestWord);

    const step: BridgeHistoryStep = {
      leftPrompt: currentPair[0],
      rightPrompt: currentPair[1],
      hostWord,
      guestWord,
      matched,
    };

    setHistory((prev) => [...prev, step]);
    setMyLockedWord(null);
    setPartnerLockedWord(null);
    setMyInput('');

    if (matched) {
      setBridgeSolved(true);
      sound.playSuccess();
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      onRecordWin(`Mind-Bridge (${history.length + 1} hops)`, hostWord, guestWord);
    } else {
      sound.playReveal();
      setCurrentPair([hostWord.toUpperCase(), guestWord.toUpperCase()]);
    }
  }, [myLockedWord, partnerLockedWord, me.role, currentPair, history.length, onRecordWin]);

  // Clue Grid Timer
  useEffect(() => {
    if (mode !== 'grid' || gridStatus !== 'playing') return;
    const id = window.setInterval(() => {
      setGridTime((t) => {
        if (t <= 1) {
          clearInterval(id);
          setGridStatus('lost');
          sound.playBuzz();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [mode, gridStatus]);

  // Incoming network packets
  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'WC_MODE') {
      setMode(data.mode);
    } else if (action === 'WC_BRIDGE_NEW') {
      setCurrentPair(data.pair);
      setHistory([]);
      setMyLockedWord(null);
      setPartnerLockedWord(null);
      setMyInput('');
      setBridgeSolved(false);
      sound.playPop();
    } else if (action === 'WC_BRIDGE_LOCK') {
      setPartnerLockedWord(data.word);
      sound.playLockIn();
    } else if (action === 'WC_BRIDGE_HONOR_MATCH') {
      setBridgeSolved(true);
      sound.playSuccess();
      confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
    } else if (action === 'WC_GRID_NEW') {
      setGridSeed(data.seed);
      setClueGiverRole(data.clueGiverRole);
      setTiles(generateClueGrid(data.seed));
      setActiveClue(null);
      setGridTime(75);
      setGridStatus('playing');
      sound.playReveal();
    } else if (action === 'WC_GRID_CLUE') {
      setActiveClue({ word: data.word, count: data.count });
      sound.playSparkle();
    } else if (action === 'WC_GRID_TAP') {
      setTiles(data.tiles);
      if (data.timePenalty) {
        setGridTime((t) => Math.max(1, t - data.timePenalty));
        sound.playBuzz();
      } else {
        sound.playPop(680);
      }
      if (data.gridStatus && data.gridStatus !== 'playing') {
        setGridStatus(data.gridStatus);
        if (data.gridStatus === 'won') {
          sound.playSuccess();
          confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        }
      }
    }
  }, [incomingEvent]);

  const switchMode = (next: 'bridge' | 'grid') => {
    setMode(next);
    onSendEvent('WC_MODE', { mode: next });
  };

  const lockBridgeWord = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = myInput.trim().toUpperCase();
    if (!clean || myLockedWord) return;
    setMyLockedWord(clean);
    sound.playLockIn();
    onSendEvent('WC_BRIDGE_LOCK', { word: clean });
  };

  const nextBridgePair = () => {
    const nextIdx = (pairIdx + 1) % wordPairs.length;
    setPairIdx(nextIdx);
    const pair = wordPairs[nextIdx];
    setCurrentPair(pair);
    setHistory([]);
    setMyLockedWord(null);
    setPartnerLockedWord(null);
    setMyInput('');
    setBridgeSolved(false);
    onSendEvent('WC_BRIDGE_NEW', { pair });
    sound.playPop();
  };

  const honorCountAsMatch = () => {
    if (history.length === 0 || bridgeSolved) return;
    const last = history[history.length - 1];
    setBridgeSolved(true);
    sound.playSuccess();
    confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
    onRecordWin('Mind-Bridge Synonym Match', last.hostWord, last.guestWord);
    onSendEvent('WC_BRIDGE_HONOR_MATCH', {});
  };

  const startNewClueGrid = (swap = true) => {
    const nextSeed = Math.floor(Math.random() * 9000) + 100;
    const nextRole = swap ? (clueGiverRole === 'host' ? 'guest' : 'host') : clueGiverRole;
    setGridSeed(nextSeed);
    setClueGiverRole(nextRole);
    setTiles(generateClueGrid(nextSeed));
    setActiveClue(null);
    setGridTime(75);
    setGridStatus('playing');
    onSendEvent('WC_GRID_NEW', { seed: nextSeed, clueGiverRole: nextRole });
    sound.playReveal();
  };

  const sendClue = (e: React.FormEvent) => {
    e.preventDefault();
    const oneWord = clueInput.trim().split(/\s+/)[0]?.toUpperCase();
    if (!oneWord) return;
    setActiveClue({ word: oneWord, count: clueCount });
    setClueInput('');
    sound.playSparkle();
    onSendEvent('WC_GRID_CLUE', { word: oneWord, count: clueCount });
  };

  const tapGridTile = (idx: number) => {
    if (isClueGiver || gridStatus !== 'playing' || tiles[idx].revealed) return;
    const nextTiles = tiles.map((t, i) => (i === idx ? { ...t, revealed: true } : t));
    const tapped = nextTiles[idx];
    let penalty = 0;
    let nextStatus: 'playing' | 'won' | 'lost' = 'playing';

    if (tapped.kind === 'trap') {
      penalty = 15;
      sound.playBuzz();
      setGridTime((t) => Math.max(1, t - 15));
    } else if (tapped.kind === 'target') {
      sound.playPop(740);
    } else {
      sound.playPop(380);
    }

    const remainingTargets = nextTiles.filter(
      (t) => t.kind === 'target' && !t.revealed
    ).length;
    if (remainingTargets === 0) {
      nextStatus = 'won';
      sound.playSuccess();
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      onRecordWin('Co-Op Clue Grid Cleared', '5/5 Gold Words', `${gridTime}s left`);
    }

    setTiles(nextTiles);
    setGridStatus(nextStatus);
    onSendEvent('WC_GRID_TAP', {
      tiles: nextTiles,
      timePenalty: penalty,
      gridStatus: nextStatus,
      gridSeed,
    });
  };

  const targetsLeft = tiles.filter((t) => t.kind === 'target' && !t.revealed).length;

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-20" data-sync-zone="word-chain-stage">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" /> Lobby
        </button>

        {/* Mode Switcher */}
        <div className="flex rounded-xl bg-black/40 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => switchMode('bridge')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              mode === 'bridge' ? 'bg-indigo-500 text-white' : 'text-stone-400 hover:text-white'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" /> Mind-Bridge
          </button>
          <button
            type="button"
            onClick={() => switchMode('grid')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              mode === 'grid' ? 'bg-indigo-500 text-white' : 'text-stone-400 hover:text-white'
            }`}
          >
            <Grid className="h-3.5 w-3.5" /> Clue Grid Rush
          </button>
        </div>

        <button
          type="button"
          onClick={() => (mode === 'bridge' ? nextBridgePair() : startNewClueGrid(true))}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
        >
          <RefreshCw className="h-3.5 w-3.5" /> New Round
        </button>
      </div>

      {mode === 'bridge' ? (
        /* MODE 1: MIND-BRIDGE CONVERGENCE */
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1a1729] p-6 shadow-xl">
          <div className="text-center">
            <span className="text-[11px] font-bold tracking-widest text-indigo-300 uppercase">
              Converge on the exact same word! • Hop #{history.length + 1}
            </span>
            <p className="mt-1 text-xs text-stone-400">
              Type ONE word that bridges these two concepts. Your two answers become the next pair until your minds collide!
            </p>
          </div>

          {/* Current Pair */}
          <div className="flex flex-col items-center justify-center gap-3 py-3 sm:flex-row sm:gap-6">
            <div className="w-full max-w-[220px] rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-4 text-center font-display text-xl font-bold text-rose-200">
              {currentPair[0]}
            </div>
            <div className="text-xs font-extrabold tracking-widest text-stone-400 uppercase">
              ⚡ BRIDGE ⚡
            </div>
            <div className="w-full max-w-[220px] rounded-2xl border border-indigo-400/30 bg-indigo-500/10 px-5 py-4 text-center font-display text-xl font-bold text-indigo-200">
              {currentPair[1]}
            </div>
          </div>

          {!bridgeSolved ? (
            <form onSubmit={lockBridgeWord} className="mx-auto flex max-w-md gap-2">
              <input
                value={myInput}
                disabled={!!myLockedWord}
                onChange={(e) => setMyInput(e.target.value)}
                placeholder="Type 1 connecting word..."
                className="flex-1 rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-center text-sm font-bold text-white uppercase placeholder:text-stone-500 focus:border-indigo-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!myInput.trim() || !!myLockedWord}
                className="rounded-2xl bg-gradient-to-r from-indigo-500 to-purple-500 px-5 py-3 text-xs font-extrabold text-white shadow-lg disabled:opacity-45"
              >
                {myLockedWord ? 'Locked!' : 'Lock Word'}
              </button>
            </form>
          ) : (
            <div className="animate-card-reveal rounded-2xl border border-emerald-400/30 bg-emerald-500/15 p-5 text-center">
              <div className="text-2xl">🧠⚡🧠</div>
              <h3 className="font-display text-xl font-bold text-emerald-200">
                MIND MELD IN {history.length} {history.length === 1 ? 'HOP' : 'HOPS'}!
              </h3>
              <button
                type="button"
                onClick={nextBridgePair}
                className="mt-3 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-extrabold text-stone-950 hover:bg-emerald-400"
              >
                Play Next Word Pair
              </button>
            </div>
          )}

          {/* Live Lock Status */}
          {!bridgeSolved && (
            <div className="flex justify-center gap-4 text-xs">
              <span className={myLockedWord ? 'font-bold text-emerald-300' : 'text-stone-400'}>
                {me.avatar} {myLockedWord ? 'You Locked In ✓' : 'Choosing...'}
              </span>
              <span
                className={partnerLockedWord ? 'font-bold text-emerald-300' : 'text-stone-400'}
              >
                {partner.avatar}{' '}
                {partnerLockedWord ? `${partner.name} Locked In ✓` : `${partner.name} thinking...`}
              </span>
            </div>
          )}

          {/* Chain Timeline */}
          {history.length > 0 && (
            <div className="space-y-2 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-400">Convergence Trail</span>
                {!bridgeSolved && (
                  <button
                    type="button"
                    onClick={honorCountAsMatch}
                    className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-3 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
                  >
                    <Check className="h-3 w-3" /> Same Meaning! Count as Mind-Meld 💕
                  </button>
                )}
              </div>
              {history.map((step, i) => (
                <div
                  key={i}
                  className={`flex items-center justify-between rounded-xl px-4 py-2 text-xs ${
                    step.matched
                      ? 'border border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      : 'bg-white/[0.03] text-stone-300'
                  }`}
                >
                  <span className="font-mono-code text-[11px] text-stone-400">#{i + 1}</span>
                  <span className="font-bold">{step.hostWord}</span>
                  <span className="text-stone-500">{step.matched ? '=== ✨ ===' : '↔'}</span>
                  <span className="font-bold">{step.guestWord}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* MODE 2: CO-OP 4x4 CLUE GRID */
        <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1a1729] p-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-extrabold text-amber-300">
                {isClueGiver
                  ? `🎯 You are CLUE-GIVER — Help ${partner.name} tap all 5 Gold Tiles (avoid ☠️ Trap!)`
                  : `🕵️ You are TILE-TAPPER — Tap matching tiles from ${partner.name}'s 1-word clues!`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-xl bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200">
                Gold Left: {targetsLeft}
              </span>
              <span className="rounded-xl bg-indigo-500/20 px-3 py-1 font-mono-code text-xs font-extrabold text-indigo-200">
                {gridTime}s
              </span>
            </div>
          </div>

          {/* Active Clue Banner or Clue Input */}
          {isClueGiver ? (
            <form onSubmit={sendClue} className="flex flex-wrap gap-2">
              <input
                value={clueInput}
                onChange={(e) => setClueInput(e.target.value)}
                placeholder="Type a 1-word clue (e.g. COZY)..."
                className="min-w-[180px] flex-1 rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-xs font-bold text-white uppercase"
              />
              <select
                value={clueCount}
                onChange={(e) => setClueCount(Number(e.target.value))}
                className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs font-bold text-amber-200"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n} className="bg-stone-900">
                    Matches {n}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-stone-950 hover:bg-amber-400"
              >
                <Send className="h-3.5 w-3.5" /> Beam Clue
              </button>
            </form>
          ) : (
            <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/10 px-4 py-3 text-center">
              {activeClue ? (
                <div className="flex items-center justify-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  <span className="text-xs text-stone-300">Live Clue:</span>
                  <span className="font-display text-lg font-extrabold text-white">
                    {activeClue.word}
                  </span>
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-xs font-extrabold text-stone-950">
                    × {activeClue.count}
                  </span>
                </div>
              ) : (
                <span className="text-xs text-stone-400">
                  Waiting for {partner.name} to transmit a 1-word clue...
                </span>
              )}
            </div>
          )}

          {/* 4x4 Word Tiles */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {tiles.map((t, idx) => {
              let style = 'border-white/10 bg-white/[0.04] text-white hover:border-white/30';
              if (t.revealed) {
                if (t.kind === 'target') {
                  style = 'border-amber-400 bg-amber-400/25 text-amber-100';
                } else if (t.kind === 'trap') {
                  style = 'border-rose-500 bg-rose-600/30 text-rose-200';
                } else {
                  style = 'border-white/5 bg-black/40 text-stone-500';
                }
              } else if (isClueGiver) {
                if (t.kind === 'target') {
                  style = 'border-amber-400/60 bg-amber-500/15 text-amber-200';
                } else if (t.kind === 'trap') {
                  style = 'border-purple-500/60 bg-purple-600/20 text-purple-200';
                }
              }

              return (
                <button
                  key={t.word}
                  type="button"
                  disabled={isClueGiver || t.revealed || gridStatus !== 'playing'}
                  onClick={() => tapGridTile(idx)}
                  className={`flex h-16 flex-col items-center justify-center rounded-2xl border-2 px-2 font-mono-code text-xs font-extrabold tracking-wide transition ${style}`}
                >
                  <span>{t.word}</span>
                  {(t.revealed || isClueGiver) && (
                    <span className="mt-0.5 text-[10px] opacity-80">
                      {t.kind === 'target' ? '⭐ GOLD' : t.kind === 'trap' ? '☠️ -15s' : '•'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {gridStatus !== 'playing' && (
            <div className="rounded-2xl border border-white/15 bg-black/40 p-4 text-center">
              <h4 className="font-display text-lg font-bold text-white">
                {gridStatus === 'won'
                  ? 'All 5 Gold Words Found! 🎉'
                  : 'Out of Time! Swap Roles & Run Again!'}
              </h4>
              <button
                type="button"
                onClick={() => startNewClueGrid(true)}
                className="mt-2 rounded-xl bg-indigo-500 px-5 py-2 text-xs font-extrabold text-white hover:bg-indigo-400"
              >
                Swap Roles & Deal Fresh Board
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
