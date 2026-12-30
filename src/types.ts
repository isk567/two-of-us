export type PlayerRole = 'host' | 'guest';

export type GameId =
  | 'lobby'
  | 'split-canvas'
  | 'escape-room'
  | 'word-chain'
  | 'arcade'
  | 'blind-sync'
  | 'vibe-chart'
  | 'bracket-battle'
  | 'memory-check';

export interface PlayerProfile {
  role: PlayerRole;
  name: string;
  avatar: string;
  color: string;
  connected: boolean;
}

export interface CursorPosition {
  x: number; // 0..1 normalized viewport/stage X
  y: number; // 0..1 normalized viewport/stage Y
  zoneId?: string;
  zx?: number; // 0..1 inside specific data-sync-zone element
  zy?: number;
  pressing?: boolean;
  updatedAt: number;
}

export interface FloatingReaction {
  id: string;
  sender: PlayerRole;
  content: string;
  isImage?: boolean;
  label?: string;
  x: number; // 0..1 starting X
  y: number; // 0..1 starting Y
  createdAt: number;
}

export interface TapRipple {
  id: string;
  x: number; // 0..1 viewport X
  y: number; // 0..1 viewport Y
  color: string;
  avatar?: string;
}

export interface BlindSyncPrompt {
  id: string;
  type: 'slider' | 'choice';
  prompt: string;
  category: string;
  minLabel?: string;
  maxLabel?: string;
  options?: { label: string; emoji: string }[];
  imageUrl?: string;
}

export interface VibeScenario {
  id: string;
  title: string;
  emoji: string;
  xLeft: string;
  xRight: string;
  yBottom: string;
  yTop: string;
  imageUrl?: string;
}

export interface BracketItem {
  id: string;
  name: string;
  emoji: string;
}

export interface BracketTournament {
  id: string;
  title: string;
  subtitle: string;
  emoji: string;
  items: BracketItem[]; // 16 items
}

export interface CustomSticker {
  id: string;
  label: string;
  imageUrl: string;
}

export interface CustomDeck {
  drawingPrompts: string[];
  blindSyncItems: BlindSyncPrompt[];
  vibeScenarios: VibeScenario[];
  brackets: BracketTournament[];
  memoryPrompts: string[];
  wordPairs: [string, string][];
  customStickers: CustomSticker[];
}

export interface SyncSample {
  id: string;
  game: string;
  prompt: string;
  score: number; // 0..100
  hostAnswer: string;
  guestAnswer: string;
  timestamp: number;
}

export interface StitchedDrawing {
  id: string;
  prompt: string;
  dataUrl: string;
  hostName: string;
  guestName: string;
  createdAt: number;
}

export interface SessionStats {
  startedAt: number;
  roundsPlayed: number;
  syncSamples: SyncSample[];
  stitchedDrawings: StitchedDrawing[];
  bracketWinners: { tournament: string; champion: string }[];
  escapeStagesCleared: number;
  wordChainsSolved: number;
  arcadeWins: { host: number; guest: number; coopHighScore: number };
}

export interface NetPacket {
  id: string;
  sender: PlayerRole;
  type:
    | 'HELLO'
    | 'PROFILE_UPDATE'
    | 'CURSOR'
    | 'TAP_RIPPLE'
    | 'REACTION'
    | 'NAVIGATE_GAME'
    | 'CUSTOM_DECK_SYNC'
    | 'GAME_EVENT'
    | 'SESSION_STAT_SYNC'
    | 'PING'
    | 'PONG';
  payload: any;
  ts: number;
}
