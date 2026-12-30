import React, { useState } from 'react';
import {
  X,
  Gift,
  Upload,
  Download,
  Plus,
  Trash2,
  ImagePlus,
  Sparkles,
  Trophy,
  Check,
} from 'lucide-react';
import {
  BlindSyncPrompt,
  BracketTournament,
  CustomDeck,
  VibeScenario,
} from '../types';
import { EMPTY_CUSTOM_DECK } from '../data/defaultDecks';
import { sound } from '../utils/sound';

interface CustomDecksModalProps {
  open: boolean;
  deck: CustomDeck;
  onClose: () => void;
  onSaveDeck: (updated: CustomDeck) => void;
}

type TabKey = 'prompts' | 'sync' | 'bracket' | 'stickers' | 'json';

async function compressImageFile(file: File, maxDim = 220): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Read failed'));
    reader.readAsDataURL(file);
  });
}

export const CustomDecksModal: React.FC<CustomDecksModalProps> = ({
  open,
  deck,
  onClose,
  onSaveDeck,
}) => {
  const [tab, setTab] = useState<TabKey>('prompts');
  const [newDrawing, setNewDrawing] = useState('');
  const [newMemory, setNewMemory] = useState('');
  const [wordA, setWordA] = useState('');
  const [wordB, setWordB] = useState('');

  // Blind Sync & Vibe Builder
  const [syncPromptText, setSyncPromptText] = useState('');
  const [syncMin, setSyncMin] = useState('1 · No chance');
  const [syncMax, setSyncMax] = useState('10 · 100% us');

  const [vibeTitle, setVibeTitle] = useState('');
  const [vibeXLeft, setVibeXLeft] = useState('Cozy');
  const [vibeXRight, setVibeXRight] = useState('Chaotic');
  const [vibeYBottom, setVibeYBottom] = useState('Never');
  const [vibeYTop, setVibeYTop] = useState('Do Tomorrow');

  // Bracket Builder
  const [bracketTitle, setBracketTitle] = useState('');
  const [bracketLines, setBracketLines] = useState('');

  // Sticker Upload
  const [stickerLabel, setStickerLabel] = useState('');
  const [jsonStatus, setJsonStatus] = useState<string | null>(null);

  if (!open) return null;

  const addDrawingPrompt = () => {
    const clean = newDrawing.trim();
    if (!clean) return;
    onSaveDeck({ ...deck, drawingPrompts: [clean, ...deck.drawingPrompts] });
    setNewDrawing('');
    sound.playPop();
  };

  const addMemoryPrompt = () => {
    const clean = newMemory.trim();
    if (!clean) return;
    onSaveDeck({ ...deck, memoryPrompts: [clean, ...deck.memoryPrompts] });
    setNewMemory('');
    sound.playPop();
  };

  const addWordPair = () => {
    const a = wordA.trim().toUpperCase();
    const b = wordB.trim().toUpperCase();
    if (!a || !b) return;
    onSaveDeck({ ...deck, wordPairs: [[a, b], ...deck.wordPairs] });
    setWordA('');
    setWordB('');
    sound.playPop();
  };

  const addSliderSync = () => {
    const clean = syncPromptText.trim();
    if (!clean) return;
    const item: BlindSyncPrompt = {
      id: 'cust_bs_' + Date.now(),
      type: 'slider',
      category: 'Inside Joke / Custom',
      prompt: clean,
      minLabel: syncMin.trim() || '1',
      maxLabel: syncMax.trim() || '10',
    };
    onSaveDeck({ ...deck, blindSyncItems: [item, ...deck.blindSyncItems] });
    setSyncPromptText('');
    sound.playPop();
  };

  const addVibeScenario = () => {
    const clean = vibeTitle.trim();
    if (!clean) return;
    const item: VibeScenario = {
      id: 'cust_vc_' + Date.now(),
      title: clean,
      emoji: '💌',
      xLeft: vibeXLeft.trim() || 'Cozy',
      xRight: vibeXRight.trim() || 'Chaotic',
      yBottom: vibeYBottom.trim() || 'Never',
      yTop: vibeYTop.trim() || 'Tomorrow',
    };
    onSaveDeck({ ...deck, vibeScenarios: [item, ...deck.vibeScenarios] });
    setVibeTitle('');
    sound.playPop();
  };

  const addCustomBracket = () => {
    const title = bracketTitle.trim() || 'Our Custom Surprise Bracket';
    const rawItems = bracketLines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (rawItems.length < 4) {
      setJsonStatus('Enter at least 4 items (up to 16; we auto-pad to 16 if fewer!).');
      return;
    }
    const padded: string[] = [];
    const fallbackExtras = [
      'Late Night Ice Cream', 'Sunset Drive', 'Cozy Movie Marathon', 'Homemade Pasta',
      'Rainy Café Date', 'Stargazing Walk', 'Photo Booth Strip', 'Breakfast in Bed',
      'Beach Picnic', 'Arcade Showdown', 'Bookstore Browse', 'Karaoke Duet',
    ];
    for (let i = 0; i < 16; i++) {
      padded.push(rawItems[i] || fallbackExtras[i % fallbackExtras.length]);
    }
    const tournament: BracketTournament = {
      id: 'cust_br_' + Date.now(),
      title,
      subtitle: 'Custom 16-item tournament crafted for tonight',
      emoji: '💝',
      items: padded.map((entry, idx) => ({
        id: `cb_${Date.now()}_${idx}`,
        name: entry,
        emoji: '✨',
      })),
    };
    onSaveDeck({ ...deck, brackets: [tournament, ...deck.brackets] });
    setBracketTitle('');
    setBracketLines('');
    sound.playSuccess();
  };

  const handlePhotoStickerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 220);
      const label = stickerLabel.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 16);
      onSaveDeck({
        ...deck,
        customStickers: [
          ...deck.customStickers,
          { id: 'st_' + Date.now(), label, imageUrl: dataUrl },
        ],
      });
      setStickerLabel('');
      sound.playSparkle();
    } catch {
      setJsonStatus('Could not read that image file.');
    }
    e.target.value = '';
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `two-of-us-custom-deck.json`;
    a.click();
    URL.revokeObjectURL(url);
    setJsonStatus('Downloaded custom deck JSON!');
  };

  const importJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result as string);
        const merged: CustomDeck = {
          drawingPrompts: Array.isArray(parsed.drawingPrompts) ? parsed.drawingPrompts : deck.drawingPrompts,
          blindSyncItems: Array.isArray(parsed.blindSyncItems) ? parsed.blindSyncItems : deck.blindSyncItems,
          vibeScenarios: Array.isArray(parsed.vibeScenarios) ? parsed.vibeScenarios : deck.vibeScenarios,
          brackets: Array.isArray(parsed.brackets) ? parsed.brackets : deck.brackets,
          memoryPrompts: Array.isArray(parsed.memoryPrompts) ? parsed.memoryPrompts : deck.memoryPrompts,
          wordPairs: Array.isArray(parsed.wordPairs) ? parsed.wordPairs : deck.wordPairs,
          customStickers: Array.isArray(parsed.customStickers) ? parsed.customStickers : deck.customStickers,
        };
        onSaveDeck(merged);
        setJsonStatus('Imported custom deck & synced to room!');
        sound.playSuccess();
      } catch {
        setJsonStatus('Invalid JSON format. Please check your file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const totalCustomCount =
    deck.drawingPrompts.length +
    deck.memoryPrompts.length +
    deck.wordPairs.length +
    deck.blindSyncItems.length +
    deck.vibeScenarios.length +
    deck.brackets.length +
    deck.customStickers.length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-rose-400/25 bg-[#191627] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-rose-500/15 via-purple-500/10 to-indigo-500/15 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Secret Surprise Deck Studio
              </h2>
              <p className="text-xs text-stone-300">
                Add inside jokes, photos & custom brackets — auto-syncs live to her screen ({totalCustomCount} added)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-stone-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/10 px-5 py-2.5 text-xs font-semibold">
          {(
            [
              ['prompts', 'Prompts & Memories'],
              ['sync', 'Sliders & 2D Vibe'],
              ['bracket', '16-Item Bracket'],
              ['stickers', 'Photo Stickers'],
              ['json', 'JSON Import / Export'],
            ] as [TabKey, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 transition ${
                tab === key
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30'
                  : 'bg-white/5 text-stone-300 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-sm">
          {tab === 'prompts' && (
            <>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <label className="mb-1.5 block text-xs font-bold tracking-wider text-rose-300 uppercase">
                  Split-Canvas Drawing Prompt
                </label>
                <div className="flex gap-2">
                  <input
                    value={newDrawing}
                    onChange={(e) => setNewDrawing(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addDrawingPrompt()}
                    placeholder="e.g. Us trying to cook pasta at 1 AM..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-white placeholder:text-stone-500 focus:border-rose-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addDrawingPrompt}
                    className="flex items-center gap-1 rounded-xl bg-rose-500 px-4 py-2 font-bold text-white hover:bg-rose-400"
                  >
                    <Plus className="h-4 w-4" /> Add
                  </button>
                </div>
                {deck.drawingPrompts.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {deck.drawingPrompts.map((p, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-3 py-1 text-xs text-rose-200"
                      >
                        {p}
                        <button
                          type="button"
                          onClick={() =>
                            onSaveDeck({
                              ...deck,
                              drawingPrompts: deck.drawingPrompts.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-rose-300 hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <label className="mb-1.5 block text-xs font-bold tracking-wider text-amber-300 uppercase">
                  Memory Check Prompt (3-Word Simultaneous Answer)
                </label>
                <div className="flex gap-2">
                  <input
                    value={newMemory}
                    onChange={(e) => setNewMemory(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addMemoryPrompt()}
                    placeholder="e.g. Where did we take our favorite photo together?"
                    className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-white placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addMemoryPrompt}
                    className="flex items-center gap-1 rounded-xl bg-amber-500 px-4 py-2 font-bold text-stone-950 hover:bg-amber-400"
                  >
                    <Plus className="h-4 w-4" /> Add
                  </button>
                </div>
                {deck.memoryPrompts.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {deck.memoryPrompts.map((p, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs text-amber-200"
                      >
                        {p}
                        <button
                          type="button"
                          onClick={() =>
                            onSaveDeck({
                              ...deck,
                              memoryPrompts: deck.memoryPrompts.filter((_, i) => i !== idx),
                            })
                          }
                          className="text-amber-300 hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <label className="mb-1.5 block text-xs font-bold tracking-wider text-indigo-300 uppercase">
                  Mind-Bridge Starting Word Pair
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={wordA}
                    onChange={(e) => setWordA(e.target.value)}
                    placeholder="Word 1 (e.g. DHAKA)"
                    className="min-w-[120px] flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-white placeholder:text-stone-500"
                  />
                  <input
                    value={wordB}
                    onChange={(e) => setWordB(e.target.value)}
                    placeholder="Word 2 (e.g. COFFEE)"
                    className="min-w-[120px] flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-white placeholder:text-stone-500"
                  />
                  <button
                    type="button"
                    onClick={addWordPair}
                    className="rounded-xl bg-indigo-500 px-4 py-2 font-bold text-white hover:bg-indigo-400"
                  >
                    Add Pair
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'sync' && (
            <>
              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <label className="block text-xs font-bold tracking-wider text-rose-300 uppercase">
                  Custom 1–10 Blind Sync Slider Question
                </label>
                <input
                  value={syncPromptText}
                  onChange={(e) => setSyncPromptText(e.target.value)}
                  placeholder="e.g. How dramatic am I when I'm hungry?"
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-white placeholder:text-stone-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={syncMin}
                    onChange={(e) => setSyncMin(e.target.value)}
                    placeholder="1 label (e.g. Totally chill)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    value={syncMax}
                    onChange={(e) => setSyncMax(e.target.value)}
                    placeholder="10 label (e.g. Hangry hurricane)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={addSliderSync}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-400"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Save Slider Question ({deck.blindSyncItems.length} custom)
                </button>
              </div>

              <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <label className="block text-xs font-bold tracking-wider text-emerald-300 uppercase">
                  Custom 2D Vibe Chart Scenario
                </label>
                <input
                  value={vibeTitle}
                  onChange={(e) => setVibeTitle(e.target.value)}
                  placeholder="e.g. Adopting a stray kitten on our next walk"
                  className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-white placeholder:text-stone-500"
                />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    value={vibeXLeft}
                    onChange={(e) => setVibeXLeft(e.target.value)}
                    placeholder="Left X-axis (Cozy)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-white"
                  />
                  <input
                    value={vibeXRight}
                    onChange={(e) => setVibeXRight(e.target.value)}
                    placeholder="Right X-axis (Chaotic)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-white"
                  />
                  <input
                    value={vibeYTop}
                    onChange={(e) => setVibeYTop(e.target.value)}
                    placeholder="Top Y-axis (Do Tomorrow)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-white"
                  />
                  <input
                    value={vibeYBottom}
                    onChange={(e) => setVibeYBottom(e.target.value)}
                    placeholder="Bottom Y-axis (Never)"
                    className="rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={addVibeScenario}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-emerald-400"
                >
                  <Plus className="h-3.5 w-3.5" /> Add 2D Vibe Card ({deck.vibeScenarios.length} custom)
                </button>
              </div>
            </>
          )}

          {tab === 'bracket' && (
            <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 text-amber-300">
                <Trophy className="h-4 w-4" />
                <span className="text-xs font-bold tracking-wider uppercase">
                  Create Custom 16-Item Bracket Battle
                </span>
              </div>
              <input
                value={bracketTitle}
                onChange={(e) => setBracketTitle(e.target.value)}
                placeholder="Tournament Name (e.g. Our Best Memories / Favorite Restaurants)"
                className="w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-white placeholder:text-stone-500"
              />
              <textarea
                rows={7}
                value={bracketLines}
                onChange={(e) => setBracketLines(e.target.value)}
                placeholder={'One contender per line (up to 16 lines):\nRooftop Iced Coffee\nLate-Night Rickshaw Ride\nHomemade Maggi at Midnight\nWatching Ghibli in the Rain...'}
                className="w-full rounded-xl border border-white/15 bg-black/30 p-3 text-xs text-white placeholder:text-stone-500"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-stone-400">
                  Lines entered: {bracketLines.split('\n').filter((l) => l.trim()).length} / 16
                </span>
                <button
                  type="button"
                  onClick={addCustomBracket}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400"
                >
                  Save 16-Item Tournament
                </button>
              </div>
              {deck.brackets.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {deck.brackets.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-amber-200">
                        {b.emoji} {b.title} (16 items)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveDeck({
                            ...deck,
                            brackets: deck.brackets.filter((x) => x.id !== b.id),
                          })
                        }
                        className="text-stone-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'stickers' && (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-xs text-stone-300">
                Upload favorite photos, pet reactions, or inside-joke memes! They compress automatically and appear right in the floating Sticker Toolbar for both of you to launch across the screen.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={stickerLabel}
                  onChange={(e) => setStickerLabel(e.target.value)}
                  placeholder="Optional caption (e.g. Cutie!)"
                  className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3.5 py-2 text-xs text-white placeholder:text-stone-500"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white hover:bg-rose-400">
                  <ImagePlus className="h-4 w-4" />
                  <span>Choose Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoStickerUpload}
                    className="hidden"
                  />
                </label>
              </div>
              {deck.customStickers.length > 0 && (
                <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {deck.customStickers.map((st) => (
                    <div
                      key={st.id}
                      className="group relative flex flex-col items-center rounded-2xl border border-white/10 bg-black/30 p-2"
                    >
                      <img
                        src={st.imageUrl}
                        alt={st.label}
                        className="h-16 w-16 rounded-xl object-cover"
                      />
                      <span className="mt-1 max-w-full truncate text-[11px] text-stone-300">
                        {st.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveDeck({
                            ...deck,
                            customStickers: deck.customStickers.filter((x) => x.id !== st.id),
                          })
                        }
                        className="absolute -top-1.5 -right-1.5 rounded-full bg-rose-600 p-1 text-white shadow"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'json' && (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-xs text-stone-300">
                Save your entire surprise pack as a `.json` file so you can load it anytime before a date night, or edit dozens of prompts at once in a text editor.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={exportJson}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-400"
                >
                  <Download className="h-4 w-4" /> Download Deck JSON
                </button>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/15">
                  <Upload className="h-4 w-4" /> Upload Deck JSON
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={importJsonFile}
                    className="hidden"
                  />
                </label>
                {totalCustomCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveDeck(EMPTY_CUSTOM_DECK);
                      setJsonStatus('Reset custom deck.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Clear Custom Items
                  </button>
                )}
              </div>
              {jsonStatus && (
                <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                  <Check className="h-4 w-4" />
                  <span>{jsonStatus}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
