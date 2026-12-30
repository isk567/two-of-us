import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Gift,
  Heart,
  Lock,
  LogOut,
  Receipt,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  AVATAR_OPTIONS,
  DEFAULT_BLIND_SYNC,
  DEFAULT_BRACKETS,
  DEFAULT_DRAWING_PROMPTS,
  DEFAULT_MEMORY_PROMPTS,
  DEFAULT_VIBE_SCENARIOS,
  DEFAULT_WORD_PAIRS,
  EMPTY_CUSTOM_DECK,
  PLAYER_COLORS,
} from './data/defaultDecks';
import { RoomNetwork, TransportDiagnostics } from './network/multiplayer';
import {
  CursorPosition,
  CustomDeck,
  FloatingReaction,
  GameId,
  NetPacket,
  PlayerProfile,
  PlayerRole,
  SessionStats,
  StitchedDrawing,
  TapRipple,
} from './types';
import { sound } from './utils/sound';
import { LiveOverlay } from './components/LiveOverlay';
import { CustomDecksModal } from './components/CustomDecksModal';
import { SessionReceiptModal } from './components/SessionReceiptModal';
import { SplitCanvasGame } from './games/SplitCanvasGame';
import { EscapeRoomGame } from './games/EscapeRoomGame';
import { WordChainGame } from './games/WordChainGame';
import { ArcadeGame } from './games/ArcadeGame';
import { BlindSyncGame } from './games/BlindSyncGame';
import { VibeChartGame } from './games/VibeChartGame';
import { BracketBattleGame } from './games/BracketBattleGame';
import { MemoryCheckGame } from './games/MemoryCheckGame';

const COZY_PREFIXES = ['MOON', 'COZY', 'STAR', 'ROSE', 'BOBA', 'KISS', 'LUNA', 'MINT'];

function generateRoomCode(): string {
  const word = COZY_PREFIXES[Math.floor(Math.random() * COZY_PREFIXES.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${word}${num}`;
}

interface GameCatalogCard {
  id: Exclude<GameId, 'lobby'>;
  title: string;
  badge: string;
  emoji: string;
  desc: string;
  accent: string;
  group: 'action' | 'lockin';
}

const GAME_CARDS: GameCatalogCard[] = [
  {
    id: 'split-canvas',
    title: 'Blind Split-Canvas',
    badge: '45s Co-Op Art',
    emoji: '🎨',
    desc: 'Same prompt, hidden halves, 3 tiny center seam guide dots — stitches together at 0:00!',
    accent: 'from-rose-500/20 to-pink-500/10 border-rose-400/30 hover:border-rose-400/70',
    group: 'action',
  },
  {
    id: 'escape-room',
    title: 'Starlight Escape Vault',
    badge: 'Asymmetric 2-Screen',
    emoji: '🔐',
    desc: 'One has switches, wires, radio dial & blind bot; the other has the cipher manual & laser map!',
    accent: 'from-cyan-500/20 to-indigo-500/10 border-cyan-400/30 hover:border-cyan-400/70',
    group: 'action',
  },
  {
    id: 'word-chain',
    title: 'Mind-Bridge & Clue Grid',
    badge: 'Co-Op Wordplay',
    emoji: '💬',
    desc: 'Bridge two unrelated concepts until you type the exact same word, or race a 4×4 clue board.',
    accent: 'from-indigo-500/20 to-purple-500/10 border-indigo-400/30 hover:border-indigo-400/70',
    group: 'action',
  },
  {
    id: 'arcade',
    title: 'Quick-Fire 60s Arcade',
    badge: '3-in-1 Cabinet',
    emoji: '🕹️',
    desc: 'Paint-the-Floor turf race, 2-handle Co-Op Starlight Catch, and mathematical Emoji Speed-Match!',
    accent: 'from-amber-500/20 to-orange-500/10 border-amber-400/30 hover:border-amber-400/70',
    group: 'action',
  },
  {
    id: 'blind-sync',
    title: 'Blind Sync Sliders',
    badge: 'Simultaneous Flip',
    emoji: '🔮',
    desc: '1–10 hot-take sliders & midnight craving picks — lock in blindly and flip cards together!',
    accent: 'from-pink-500/20 to-rose-500/10 border-pink-400/30 hover:border-pink-400/70',
    group: 'lockin',
  },
  {
    id: 'vibe-chart',
    title: '2D Vibe Chart',
    badge: 'Coordinate Pins',
    emoji: '📍',
    desc: 'Cozy ↔ Chaotic × Do Tomorrow ↔ Never. Drag your avatar pins simultaneously & reveal the gap!',
    accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-400/30 hover:border-emerald-400/70',
    group: 'lockin',
  },
  {
    id: 'bracket-battle',
    title: 'Live Bracket Battle',
    badge: '16-Item + 15s Debate',
    emoji: '🏆',
    desc: 'Vote through a 16-item tournament. Disagree? Triggers a 15-second "Defend Your Pick!" timer!',
    accent: 'from-yellow-500/20 to-amber-500/10 border-yellow-400/30 hover:border-yellow-400/70',
    group: 'lockin',
  },
  {
    id: 'memory-check',
    title: '3-Word Memory Check',
    badge: 'Shared Habits',
    emoji: '📝',
    desc: 'Short prompt about a shared moment or habit — both type a 3-word answer at the exact same time!',
    accent: 'from-purple-500/20 to-fuchsia-500/10 border-purple-400/30 hover:border-purple-400/70',
    group: 'lockin',
  },
];

export function App() {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlRoom = (urlParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const isPreviewGuest = urlParams.get('previewGuest') === '1';
  const urlAdmin = urlParams.get('admin') === '1';

  // Profile Setup State
  const [myName, setMyName] = useState<string>(() => {
    if (isPreviewGuest) return 'My Girlfriend';
    return localStorage.getItem('ustwo_name') || '';
  });
  const [myAvatar, setMyAvatar] = useState<string>(() => {
    if (isPreviewGuest) return '🐰';
    return localStorage.getItem('ustwo_avatar') || '🐱';
  });
  const [myColor, setMyColor] = useState<string>(() => {
    if (isPreviewGuest) return '#6366f1';
    return localStorage.getItem('ustwo_color') || '#f43f5e';
  });

  const [joinCodeInput, setJoinCodeInput] = useState<string>(urlRoom);
  const [roomCode, setRoomCode] = useState<string | null>(
    isPreviewGuest && urlRoom ? urlRoom : null
  );
  const [role, setRole] = useState<PlayerRole>(isPreviewGuest ? 'guest' : 'host');

  // Connected Partner & Diagnostics
  const [partner, setPartner] = useState<PlayerProfile>({
    role: isPreviewGuest ? 'host' : 'guest',
    name: 'Partner',
    avatar: isPreviewGuest ? '🐱' : '🐰',
    color: isPreviewGuest ? '#f43f5e' : '#6366f1',
    connected: false,
  });
  const [diag, setDiag] = useState<TransportDiagnostics>({
    partnerConnected: false,
    mode: 'Waiting...',
    rttMs: null,
  });

  // Active Game & Incoming Game Events
  const [activeGame, setActiveGame] = useState<GameId>('lobby');
  const [incomingGameEvent, setIncomingGameEvent] = useState<{
    id: string;
    action: string;
    data: any;
  } | null>(null);

  // Live Cursors, Tap Ripples & Floating Stickers
  const [partnerCursor, setPartnerCursor] = useState<CursorPosition | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [ripples, setRipples] = useState<TapRipple[]>([]);

  // Custom Surprise Deck
  const [customDeck, setCustomDeck] = useState<CustomDeck>(() => {
    try {
      const saved = localStorage.getItem('ustwo_custom_deck_v1');
      if (saved) return { ...EMPTY_CUSTOM_DECK, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return EMPTY_CUSTOM_DECK;
  });
  const [showCustomModal, setShowCustomModal] = useState<boolean>(urlAdmin);
  const [showReceiptModal, setShowReceiptModal] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => sound.isMuted());
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);

  // Secret triple-tap logo counter
  const logoClicksRef = useRef<{ count: number; last: number }>({ count: 0, last: 0 });

  // Session Receipt Tracker
  const [stats, setStats] = useState<SessionStats>(() => ({
    startedAt: Date.now(),
    roundsPlayed: 0,
    syncSamples: [],
    stitchedDrawings: [],
    bracketWinners: [],
    escapeStagesCleared: 0,
    wordChainsSolved: 0,
    arcadeWins: { host: 0, guest: 0, coopHighScore: 0 },
  }));

  const netRef = useRef<RoomNetwork | null>(null);
  const myProfileRef = useRef<PlayerProfile>({
    role,
    name: myName || 'Player 1',
    avatar: myAvatar,
    color: myColor,
    connected: true,
  });

  const me: PlayerProfile = useMemo(
    () => ({
      role,
      name: myName.trim() || (role === 'host' ? 'Player 1' : 'Player 2'),
      avatar: myAvatar,
      color: myColor,
      connected: true,
    }),
    [role, myName, myAvatar, myColor]
  );
  myProfileRef.current = me;

  const customDeckRef = useRef(customDeck);
  customDeckRef.current = customDeck;

  const activeGameRef = useRef(activeGame);
  activeGameRef.current = activeGame;

  // Keyboard shortcut Ctrl+Shift+K for Secret Custom Decks Studio
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCustomModal((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const spawnFloatingReaction = useCallback((rx: FloatingReaction) => {
    setReactions((prev) => [...prev.slice(-28), rx]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((item) => item.id !== rx.id));
    }, 2500);
  }, []);

  const spawnRipple = useCallback((rip: TapRipple) => {
    setRipples((prev) => [...prev.slice(-16), rip]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item.id !== rip.id));
    }, 800);
  }, []);

  // Initialize RoomNetwork when roomCode is active
  useEffect(() => {
    if (!roomCode) return;

    const net = new RoomNetwork(
      roomCode,
      role,
      (pkt: NetPacket) => {
        if (pkt.type === 'HELLO' || pkt.type === 'PROFILE_UPDATE') {
          setPartner({
            role: pkt.sender,
            name: pkt.payload.name || 'Partner',
            avatar: pkt.payload.avatar || '🐰',
            color: pkt.payload.color || '#6366f1',
            connected: true,
          });
          if (pkt.type === 'HELLO') {
            net.send('PROFILE_UPDATE', myProfileRef.current);
            // Host pushes active game & custom surprise deck immediately on handshake!
            if (myProfileRef.current.role === 'host') {
              net.send('CUSTOM_DECK_SYNC', customDeckRef.current);
              if (activeGameRef.current !== 'lobby') {
                net.send('NAVIGATE_GAME', { game: activeGameRef.current });
              }
            }
          }
        } else if (pkt.type === 'CURSOR') {
          setPartnerCursor(pkt.payload as CursorPosition);
        } else if (pkt.type === 'TAP_RIPPLE') {
          spawnRipple({
            id: pkt.id,
            x: pkt.payload.x,
            y: pkt.payload.y,
            color: pkt.payload.color,
            avatar: pkt.payload.avatar,
          });
        } else if (pkt.type === 'REACTION') {
          sound.playSparkle();
          spawnFloatingReaction({
            id: pkt.id,
            sender: pkt.sender,
            content: pkt.payload.content,
            isImage: pkt.payload.isImage,
            label: pkt.payload.label,
            x: pkt.payload.x,
            y: pkt.payload.y,
            createdAt: Date.now(),
          });
        } else if (pkt.type === 'NAVIGATE_GAME') {
          setActiveGame(pkt.payload.game as GameId);
          sound.playPop(580);
        } else if (pkt.type === 'CUSTOM_DECK_SYNC') {
          setCustomDeck({ ...EMPTY_CUSTOM_DECK, ...pkt.payload });
        } else if (pkt.type === 'GAME_EVENT') {
          setIncomingGameEvent({
            id: pkt.id,
            action: pkt.payload.action,
            data: pkt.payload.data,
          });
        }
      },
      (d) => {
        setDiag(d);
        setPartner((prev) =>
          prev.connected === d.partnerConnected
            ? prev
            : { ...prev, connected: d.partnerConnected }
        );
      }
    );

    netRef.current = net;
    // Send initial HELLO immediately and once more after 900ms when WSS/P2P finishes opening
    net.send('HELLO', myProfileRef.current);
    const helloRetry = window.setTimeout(() => {
      net.send('HELLO', myProfileRef.current);
    }, 950);

    return () => {
      clearTimeout(helloRetry);
      net.destroy();
      netRef.current = null;
    };
  }, [roomCode, role, spawnFloatingReaction, spawnRipple]);

  const persistProfile = (nameVal: string, av: string, col: string) => {
    if (isPreviewGuest) return;
    try {
      localStorage.setItem('ustwo_name', nameVal);
      localStorage.setItem('ustwo_avatar', av);
      localStorage.setItem('ustwo_color', col);
    } catch {
      // ignore
    }
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = myName.trim() || 'Player 1';
    setMyName(finalName);
    persistProfile(finalName, myAvatar, myColor);
    const code = generateRoomCode();
    setRole('host');
    setRoomCode(code);
    const nextUrl = `${window.location.pathname}?room=${code}`;
    window.history.replaceState({}, '', nextUrl);
    sound.playSuccess();
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = joinCodeInput.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanCode) return;
    const finalName = myName.trim() || 'Player 2';
    setMyName(finalName);
    persistProfile(finalName, myAvatar, myColor);
    setRole('guest');
    setRoomCode(cleanCode);
    const nextUrl = `${window.location.pathname}?room=${cleanCode}`;
    window.history.replaceState({}, '', nextUrl);
    sound.playSuccess();
  };

  const leaveRoom = () => {
    setRoomCode(null);
    setActiveGame('lobby');
    window.history.replaceState({}, '', window.location.pathname);
  };

  const navigateBothToGame = (game: GameId) => {
    setActiveGame(game);
    sound.playPop(560);
    netRef.current?.send('NAVIGATE_GAME', { game });
  };

  const sendGameEvent = useCallback(
    (action: string, data: any, highFreq = false) => {
      netRef.current?.send('GAME_EVENT', { action, data }, { highFrequency: highFreq });
    },
    []
  );

  const handleSendCursor = useCallback((pos: CursorPosition) => {
    netRef.current?.send('CURSOR', pos, { highFrequency: true });
  }, []);

  const handleSendRipple = useCallback(
    (x: number, y: number) => {
      const id = 'rip_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      spawnRipple({ id, x, y, color: me.color, avatar: me.avatar });
      netRef.current?.send(
        'TAP_RIPPLE',
        { x, y, color: me.color, avatar: me.avatar },
        { highFrequency: true }
      );
    },
    [me.color, me.avatar, spawnRipple]
  );

  const handleSendReaction = useCallback(
    (content: string, isImage?: boolean, label?: string) => {
      // Launch a cute mini burst of 2 floating stickers
      for (let i = 0; i < 2; i++) {
        const x = 0.25 + Math.random() * 0.5;
        const y = 0.72 + Math.random() * 0.14;
        const rx: FloatingReaction = {
          id: `rx_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          sender: me.role,
          content,
          isImage,
          label,
          x,
          y,
          createdAt: Date.now(),
        };
        window.setTimeout(() => {
          spawnFloatingReaction(rx);
          netRef.current?.send('REACTION', {
            content,
            isImage,
            label,
            x,
            y,
          });
        }, i * 130);
      }
    },
    [me.role, spawnFloatingReaction]
  );

  const handleSaveCustomDeck = (updated: CustomDeck) => {
    setCustomDeck(updated);
    try {
      localStorage.setItem('ustwo_custom_deck_v1', JSON.stringify(updated));
    } catch {
      // ignore
    }
    netRef.current?.send('CUSTOM_DECK_SYNC', updated);
  };

  // Session Stats Recorders
  const recordSyncSample = useCallback(
    (game: string, prompt: string, score: number, hostAnswer: string, guestAnswer: string) => {
      setStats((prev) => ({
        ...prev,
        roundsPlayed: prev.roundsPlayed + 1,
        syncSamples: [
          ...prev.syncSamples,
          {
            id: 'ss_' + Date.now(),
            game,
            prompt,
            score,
            hostAnswer,
            guestAnswer,
            timestamp: Date.now(),
          },
        ],
      }));
    },
    []
  );

  const recordStitchedDrawing = useCallback(
    (drawing: StitchedDrawing, ratingScore?: number) => {
      setStats((prev) => {
        const exists = prev.stitchedDrawings.some((d) => d.id === drawing.id);
        const nextDrawings = exists
          ? prev.stitchedDrawings
          : [...prev.stitchedDrawings, drawing];
        const nextSamples =
          typeof ratingScore === 'number'
            ? [
                ...prev.syncSamples,
                {
                  id: 'sc_rate_' + Date.now(),
                  game: 'Split-Canvas',
                  prompt: `Drawing: ${drawing.prompt}`,
                  score: ratingScore,
                  hostAnswer: 'Left Half',
                  guestAnswer: 'Right Half',
                  timestamp: Date.now(),
                },
              ]
            : prev.syncSamples;
        return {
          ...prev,
          roundsPlayed: exists ? prev.roundsPlayed : prev.roundsPlayed + 1,
          stitchedDrawings: nextDrawings,
          syncSamples: nextSamples,
        };
      });
    },
    []
  );

  // Merged Decks (Custom items appear FIRST!)
  const mergedDrawingPrompts = useMemo(
    () => [...customDeck.drawingPrompts, ...DEFAULT_DRAWING_PROMPTS],
    [customDeck.drawingPrompts]
  );
  const mergedBlindSync = useMemo(
    () => [...customDeck.blindSyncItems, ...DEFAULT_BLIND_SYNC],
    [customDeck.blindSyncItems]
  );
  const mergedVibeScenarios = useMemo(
    () => [...customDeck.vibeScenarios, ...DEFAULT_VIBE_SCENARIOS],
    [customDeck.vibeScenarios]
  );
  const mergedBrackets = useMemo(
    () => [...customDeck.brackets, ...DEFAULT_BRACKETS],
    [customDeck.brackets]
  );
  const mergedMemoryPrompts = useMemo(
    () => [...customDeck.memoryPrompts, ...DEFAULT_MEMORY_PROMPTS],
    [customDeck.memoryPrompts]
  );
  const mergedWordPairs = useMemo(
    () => [...customDeck.wordPairs, ...DEFAULT_WORD_PAIRS],
    [customDeck.wordPairs]
  );

  const overallSyncPct = useMemo(() => {
    if (stats.syncSamples.length === 0) return null;
    return Math.round(
      stats.syncSamples.reduce((acc, s) => acc + s.score, 0) / stats.syncSamples.length
    );
  }, [stats.syncSamples]);

  const inviteUrl = roomCode
    ? `${window.location.origin}${window.location.pathname}?room=${roomCode}`
    : '';

  const copyInviteLink = () => {
    if (!inviteUrl) return;
    navigator.clipboard.writeText(inviteUrl).catch(() => {});
    setCopiedInvite(true);
    sound.playPop(680);
    setTimeout(() => setCopiedInvite(false), 2400);
  };

  const openSecondPlayerPreview = () => {
    if (!inviteUrl) return;
    window.open(`${inviteUrl}&previewGuest=1`, '_blank');
  };

  const handleLogoClick = () => {
    const now = Date.now();
    if (now - logoClicksRef.current.last < 600) {
      logoClicksRef.current.count += 1;
    } else {
      logoClicksRef.current.count = 1;
    }
    logoClicksRef.current.last = now;
    if (logoClicksRef.current.count >= 3) {
      logoClicksRef.current.count = 0;
      setShowCustomModal(true);
      sound.playSparkle();
    }
  };

  const hostProfile = role === 'host' ? me : partner;
  const guestProfile = role === 'guest' ? me : partner;

  // ==========================================
  // VIEW 1: COZY LANDING / ROOM JOIN SCREEN
  // ==========================================
  if (!roomCode) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg rounded-[2rem] border border-white/15 bg-[#191628]/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
          <div className="text-center">
            <button
              type="button"
              onClick={handleLogoClick}
              className="mx-auto inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/15 px-4 py-1.5 text-xs font-extrabold text-rose-200"
            >
              <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
              REAL-TIME 2-PLAYER LOUNGE
            </button>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Two of Us
            </h1>
            <p className="mt-1.5 text-sm text-stone-300">
              Cozy mini-games, blind split-canvas art, asymmetric escape puzzles & simultaneous mind-melds.
            </p>
          </div>

          {/* Profile Customization */}
          <div className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-black/30 p-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-stone-300">
                Your Nickname
              </label>
              <input
                value={myName}
                onChange={(e) => setMyName(e.target.value)}
                placeholder={urlRoom ? 'Enter your cute name...' : 'Enter your name...'}
                maxLength={18}
                className="w-full rounded-xl border border-white/15 bg-[#141122] px-3.5 py-2.5 text-sm font-bold text-white placeholder:text-stone-500 focus:border-rose-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-300">
                Pick Your Avatar
              </label>
              <div className="grid grid-cols-8 gap-1.5">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => {
                      setMyAvatar(av);
                      sound.playPop(540);
                    }}
                    className={`flex h-9 items-center justify-center rounded-xl text-lg transition ${
                      myAvatar === av
                        ? 'scale-110 bg-rose-500/30 ring-2 ring-rose-400'
                        : 'bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-stone-300">
                Cursor & Paint Color
              </label>
              <div className="flex flex-wrap gap-2">
                {PLAYER_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => {
                      setMyColor(c.hex);
                      sound.playPop(600);
                    }}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      myColor === c.hex
                        ? 'scale-115 border-white ring-2 ring-white/50'
                        : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Create or Join Actions */}
          <div className="mt-6 space-y-4">
            {urlRoom ? (
              <form onSubmit={handleJoinRoom} className="space-y-3">
                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-center text-xs text-emerald-200">
                  💌 You were invited to Room <strong className="font-mono-code">{urlRoom}</strong>!
                </div>
                <button
                  type="submit"
                  className="w-full rounded-2xl bg-gradient-to-r from-rose-500 via-pink-500 to-indigo-500 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-rose-500/25 transition hover:scale-[1.01]"
                >
                  Join Room #{urlRoom} Together 💕
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJoinCodeInput('');
                    window.history.replaceState({}, '', window.location.pathname);
                    window.location.reload();
                  }}
                  className="w-full text-center text-xs text-stone-400 hover:text-white"
                >
                  Or create a brand-new room instead
                </button>
              </form>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCreateRoom}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-500 via-pink-500 to-indigo-500 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-rose-500/25 transition hover:scale-[1.01]"
                >
                  <Sparkles className="h-4 w-4" /> Create Private Room for Two
                </button>

                <div className="flex items-center gap-3 text-xs text-stone-500">
                  <div className="h-px flex-1 bg-white/10" />
                  <span>OR JOIN WITH ROOM CODE</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                <form onSubmit={handleJoinRoom} className="flex gap-2">
                  <input
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="CODE (e.g. MOON42)"
                    maxLength={10}
                    className="flex-1 rounded-xl border border-white/15 bg-black/35 px-4 py-2.5 text-center font-mono-code text-sm font-bold tracking-widest text-white uppercase placeholder:text-stone-500 focus:border-indigo-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!joinCodeInput.trim()}
                    className="rounded-xl bg-white/10 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-white/20 disabled:opacity-40"
                  >
                    Join 💕
                  </button>
                </form>
              </>
            )}
          </div>

          {/* Subtle Secret Surprise Studio Trigger */}
          <div className="mt-6 flex items-center justify-center border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={() => setShowCustomModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-400 transition hover:text-rose-300"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Surprise Custom Decks & Photo Stickers</span>
            </button>
          </div>
        </div>

        <CustomDecksModal
          open={showCustomModal}
          deck={customDeck}
          onClose={() => setShowCustomModal(false)}
          onSaveDeck={handleSaveCustomDeck}
        />
      </div>
    );
  }

  // ==========================================
  // VIEW 2: ACTIVE MULTIPLAYER LOUNGE & GAMES
  // ==========================================
  return (
    <div className="min-h-dvh px-3 pt-3 pb-16 sm:px-6 sm:pt-4">
      {/* Persistent Top Lounge Navbar */}
      <header className="mx-auto mb-4 flex max-w-6xl flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-[#191628]/85 px-4 py-2.5 shadow-lg backdrop-blur-xl">
        {/* Brand + Room Code */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleLogoClick}
            title="Triple-tap for Secret Surprise Studio (Ctrl+Shift+K)"
            className="flex items-center gap-1.5 text-left"
          >
            <span className="text-xl">💞</span>
            <span className="font-display text-base font-bold text-white sm:text-lg">
              Two of Us
            </span>
          </button>

          <button
            type="button"
            onClick={copyInviteLink}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono-code text-xs font-bold text-rose-200 hover:bg-white/10"
            title="Copy direct invite link"
          >
            <span>#{roomCode}</span>
            {copiedInvite ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-stone-400" />
            )}
          </button>
        </div>

        {/* Live Players & Connection Badge */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-3 py-1 text-xs">
            <span>{me.avatar}</span>
            <span className="max-w-[75px] truncate font-bold text-white">{me.name}</span>
            <span className="text-rose-400">♥</span>
            <span>{partner.avatar}</span>
            <span
              className={`max-w-[85px] truncate font-bold ${
                diag.partnerConnected ? 'text-white' : 'text-stone-500'
              }`}
            >
              {diag.partnerConnected ? partner.name : 'Waiting...'}
            </span>
            <span
              className={`ml-1 h-2 w-2 rounded-full ${
                diag.partnerConnected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'animate-pulse bg-amber-400'
              }`}
            />
          </div>

          {diag.partnerConnected && (
            <span className="hidden items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 font-mono-code text-[10px] font-bold text-emerald-300 md:inline-flex">
              <Wifi className="h-3 w-3" />
              {diag.mode}
              {diag.rttMs !== null ? ` · ${diag.rttMs}ms` : ''}
            </span>
          )}
        </div>

        {/* Sync %, Receipt, Surprise Studio & Sound Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowReceiptModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 text-xs font-extrabold text-rose-200 transition hover:bg-rose-500/25"
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>
              Receipt{overallSyncPct !== null ? ` · ${overallSyncPct}%` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowCustomModal(true)}
            title="Custom Surprise Decks & Stickers"
            className="rounded-xl bg-white/5 p-2 text-stone-300 hover:bg-white/10 hover:text-rose-300"
          >
            <Gift className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setMuted(sound.toggleMute())}
            title={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="rounded-xl bg-white/5 p-2 text-stone-300 hover:bg-white/10 hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={leaveRoom}
            title="Leave room"
            className="rounded-xl bg-white/5 p-2 text-stone-400 hover:bg-rose-500/20 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Invite Banner when waiting for Partner */}
      {!diag.partnerConnected && (
        <div className="mx-auto mb-5 flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-indigo-500/15 px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-stone-200">
            <Users className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Send her Room Code <strong className="font-mono-code text-amber-200">{roomCode}</strong> or share the 1-tap invite link so her live cursor & games sync!
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyInviteLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-stone-950 shadow hover:bg-amber-300"
            >
              {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedInvite ? 'Invite Link Copied!' : 'Copy Invite Link'}
            </button>
            <button
              type="button"
              onClick={openSecondPlayerPreview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open 2nd Player Tab
            </button>
          </div>
        </div>
      )}

      {/* MAIN STAGE: LOBBY OR SELECTED GAME */}
      <main className="mx-auto max-w-6xl">
        {activeGame === 'lobby' && (
          <div className="space-y-7 pb-16" data-sync-zone="lobby-grid">
            {/* Section 1: Real-Time Co-Op & Quick-Fire Action */}
            <div>
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
                    Real-Time Co-Op & Quick Arcade
                  </h2>
                  <p className="text-xs text-stone-400">
                    Tap any card to launch both screens together — move your cursor or send floating stickers anytime!
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {GAME_CARDS.filter((g) => g.group === 'action').map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => navigateBothToGame(card.id)}
                    className={`group flex flex-col justify-between rounded-3xl border bg-gradient-to-br p-5 text-left shadow-lg transition duration-200 hover:-translate-y-1 hover:shadow-2xl ${card.accent}`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-4xl transition-transform duration-200 group-hover:scale-110">
                          {card.emoji}
                        </span>
                        <span className="rounded-full bg-black/35 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-stone-200 uppercase">
                          {card.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-lg font-bold text-white">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-stone-300">
                        {card.desc}
                      </p>
                    </div>
                    <div className="mt-4 text-xs font-extrabold text-white/90 group-hover:translate-x-1 transition-transform">
                      Play Together →
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Section 2: Simultaneous Lock-Ins & Mind-Melds */}
            <div>
              <div className="mb-3">
                <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
                  Simultaneous Lock-In & Vibe Games
                </h2>
                <p className="text-xs text-stone-400">
                  Both lock in blindly — answers flip at the exact same moment and build tonight’s Sync Score & Receipt.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {GAME_CARDS.filter((g) => g.group === 'lockin').map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => navigateBothToGame(card.id)}
                    className={`group flex flex-col justify-between rounded-3xl border bg-gradient-to-br p-5 text-left shadow-lg transition duration-200 hover:-translate-y-1 hover:shadow-2xl ${card.accent}`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-4xl transition-transform duration-200 group-hover:scale-110">
                          {card.emoji}
                        </span>
                        <span className="rounded-full bg-black/35 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-stone-200 uppercase">
                          {card.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 font-display text-lg font-bold text-white">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-stone-300">
                        {card.desc}
                      </p>
                    </div>
                    <div className="mt-4 text-xs font-extrabold text-white/90 group-hover:translate-x-1 transition-transform">
                      Launch Round →
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeGame === 'split-canvas' && (
          <SplitCanvasGame
            me={me}
            partner={partner}
            prompts={mergedDrawingPrompts}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onSaveStitched={recordStitchedDrawing}
          />
        )}

        {activeGame === 'escape-room' && (
          <EscapeRoomGame
            me={me}
            partner={partner}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onMissionComplete={(cleared, won) => {
              setStats((prev) => ({
                ...prev,
                roundsPlayed: prev.roundsPlayed + 1,
                escapeStagesCleared: prev.escapeStagesCleared + cleared,
              }));
              if (won) {
                recordSyncSample(
                  'Escape Vault',
                  'Starlight Escape Co-Op Protocol',
                  100,
                  'Cleared!',
                  'Cleared!'
                );
              }
            }}
          />
        )}

        {activeGame === 'word-chain' && (
          <WordChainGame
            me={me}
            partner={partner}
            wordPairs={mergedWordPairs}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onRecordWin={(label, a, b) => {
              setStats((prev) => ({
                ...prev,
                wordChainsSolved: prev.wordChainsSolved + 1,
              }));
              recordSyncSample('Word Chain', label, 100, a, b);
            }}
          />
        )}

        {activeGame === 'arcade' && (
          <ArcadeGame
            me={me}
            partner={partner}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onRecordResult={(modeName, winner, summaryText) => {
              setStats((prev) => ({
                ...prev,
                roundsPlayed: prev.roundsPlayed + 1,
                arcadeWins: {
                  host: prev.arcadeWins.host + (winner === 'host' ? 1 : 0),
                  guest: prev.arcadeWins.guest + (winner === 'guest' ? 1 : 0),
                  coopHighScore: prev.arcadeWins.coopHighScore,
                },
              }));
              if (winner === 'coop') {
                recordSyncSample('Arcade Co-Op', modeName, 95, summaryText, summaryText);
              }
            }}
          />
        )}

        {activeGame === 'blind-sync' && (
          <BlindSyncGame
            me={me}
            partner={partner}
            items={mergedBlindSync}
            overallSync={overallSyncPct}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onRecordSync={(p, sc, h, g) => recordSyncSample('Blind Sync', p, sc, h, g)}
          />
        )}

        {activeGame === 'vibe-chart' && (
          <VibeChartGame
            me={me}
            partner={partner}
            scenarios={mergedVibeScenarios}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onRecordSync={(p, sc, h, g) => recordSyncSample('2D Vibe Chart', p, sc, h, g)}
          />
        )}

        {activeGame === 'bracket-battle' && (
          <BracketBattleGame
            me={me}
            partner={partner}
            tournaments={mergedBrackets}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onRecordSync={(p, sc, h, g) => recordSyncSample('Bracket Battle', p, sc, h, g)}
            onRecordChampion={(tournament, champion) => {
              setStats((prev) => ({
                ...prev,
                bracketWinners: [...prev.bracketWinners, { tournament, champion }],
              }));
            }}
          />
        )}

        {activeGame === 'memory-check' && (
          <MemoryCheckGame
            me={me}
            partner={partner}
            prompts={mergedMemoryPrompts}
            onBack={() => navigateBothToGame('lobby')}
            onSendEvent={sendGameEvent}
            incomingEvent={incomingGameEvent}
            onRecordSync={(p, sc, h, g) => recordSyncSample('Memory Check', p, sc, h, g)}
          />
        )}
      </main>

      {/* Global Live Cursors, Tap Ripples & Floating Sticker Toolbar */}
      <LiveOverlay
        me={me}
        partner={partner}
        partnerCursor={partnerCursor}
        reactions={reactions}
        ripples={ripples}
        customStickers={customDeck.customStickers}
        onSendCursor={handleSendCursor}
        onSendRipple={handleSendRipple}
        onSendReaction={handleSendReaction}
      />

      {/* Modals */}
      <CustomDecksModal
        open={showCustomModal}
        deck={customDeck}
        onClose={() => setShowCustomModal(false)}
        onSaveDeck={handleSaveCustomDeck}
      />

      <SessionReceiptModal
        open={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        host={hostProfile}
        guest={guestProfile}
        roomCode={roomCode}
        stats={stats}
      />
    </div>
  );
}

export default App;
