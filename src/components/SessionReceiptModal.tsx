import React, { useMemo, useState } from 'react';
import { Download, Receipt, Sparkles, X } from 'lucide-react';
import { PlayerProfile, SessionStats } from '../types';
import { sound } from '../utils/sound';

interface SessionReceiptModalProps {
  open: boolean;
  onClose: () => void;
  host: PlayerProfile;
  guest: PlayerProfile;
  roomCode: string;
  stats: SessionStats;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(' ');
  let line = '';
  let curY = y;
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + ' ';
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText(line.trim(), x, curY);
      line = words[n] + ' ';
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, curY);
  return curY + lineHeight;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export const SessionReceiptModal: React.FC<SessionReceiptModalProps> = ({
  open,
  onClose,
  host,
  guest,
  roomCode,
  stats,
}) => {
  const [exporting, setExporting] = useState(false);

  const summary = useMemo(() => {
    const samples = stats.syncSamples;
    const avgSync =
      samples.length > 0
        ? Math.round(samples.reduce((a, b) => a + b.score, 0) / samples.length)
        : 88;

    const sortedAsc = [...samples].sort((a, b) => a.score - b.score);
    const sortedDesc = [...samples].sort((a, b) => b.score - a.score);

    const biggestDisagreement =
      sortedAsc.find((s) => s.score < 75) || sortedAsc[0] || null;
    const bestMindMeld = sortedDesc[0] || null;

    const minsTogether = Math.max(
      1,
      Math.round((Date.now() - stats.startedAt) / 60000)
    );

    const vibeTier =
      avgSync >= 90
        ? 'TELEPATHIC SOULMATES ✨'
        : avgSync >= 78
          ? 'COZY WAVELENGTH DUO 💖'
          : avgSync >= 62
            ? 'ADORABLE CHAOS PARTNERS 🍿'
            : 'OPPOSITES ATTRACT ENERGY 🔥';

    return {
      avgSync,
      vibeTier,
      biggestDisagreement,
      bestMindMeld,
      minsTogether,
    };
  }, [stats]);

  if (!open) return null;

  const handleDownloadPng = async () => {
    setExporting(true);
    sound.playSparkle();
    try {
      const drawingsToEmbed = stats.stitchedDrawings.slice(-2);
      const loadedImgs: HTMLImageElement[] = [];
      for (const d of drawingsToEmbed) {
        try {
          loadedImgs.push(await loadImage(d.dataUrl));
        } catch {
          // skip failed image
        }
      }

      const W = 760;
      const drawingBlockH = loadedImgs.length * 290;
      const H = 880 + drawingBlockH;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d')!;

      // Outer dark night frame
      ctx.fillStyle = '#151221';
      ctx.fillRect(0, 0, W, H);

      // Warm cream receipt paper
      const pad = 40;
      const paperW = W - pad * 2;
      const paperH = H - pad * 2;
      ctx.fillStyle = '#faf7f2';
      ctx.beginPath();
      ctx.roundRect(pad, pad, paperW, paperH, 20);
      ctx.fill();

      const cx = W / 2;
      let y = pad + 54;

      ctx.fillStyle = '#1c1917';
      ctx.textAlign = 'center';
      ctx.font = '800 28px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('TWO OF US • HANGOUT RECEIPT', cx, y);

      y += 28;
      ctx.fillStyle = '#57534e';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      const dateStr = new Date().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      ctx.fillText(
        `ROOM #${roomCode}  •  ${dateStr}  •  ${summary.minsTogether} MIN SESSION`,
        cx,
        y
      );

      y += 26;
      ctx.fillStyle = '#e11d48';
      ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `${host.avatar} ${host.name}   ♥   ${guest.avatar} ${guest.name}`,
        cx,
        y
      );

      // Dashed divider
      const drawDivider = (py: number) => {
        ctx.save();
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = 2;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(pad + 32, py);
        ctx.lineTo(W - pad - 32, py);
        ctx.stroke();
        ctx.restore();
      };

      y += 26;
      drawDivider(y);

      // Big Sync Score Highlight
      y += 58;
      ctx.fillStyle = '#e11d48';
      ctx.font = '800 64px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${summary.avgSync}% SYNC`, cx, y);

      y += 28;
      ctx.fillStyle = '#44403c';
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(summary.vibeTier, cx, y);

      y += 28;
      drawDivider(y);

      // Itemized Lines
      y += 36;
      ctx.font = '600 15px "JetBrains Mono", monospace';
      const drawRow = (left: string, right: string) => {
        ctx.fillStyle = '#44403c';
        ctx.textAlign = 'left';
        ctx.fillText(left, pad + 38, y);
        ctx.fillStyle = '#1c1917';
        ctx.textAlign = 'right';
        ctx.fillText(right, W - pad - 38, y);
        y += 30;
      };

      drawRow('ROUNDS PLAYED TOGETHER', `${Math.max(stats.roundsPlayed, stats.syncSamples.length)}`);
      drawRow('SPLIT-CANVAS ARTWORKS', `${stats.stitchedDrawings.length}`);
      drawRow('ESCAPE VAULT STAGES CLEARED', `${stats.escapeStagesCleared}`);
      drawRow('MIND-BRIDGE CHAINS SOLVED', `${stats.wordChainsSolved}`);
      if (stats.bracketWinners.length > 0) {
        const lastWin = stats.bracketWinners[stats.bracketWinners.length - 1];
        drawRow('TOURNAMENT CHAMPION', lastWin.champion.slice(0, 24));
      }

      y += 6;
      drawDivider(y);

      // Biggest Disagreement Section
      y += 36;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#be123c';
      ctx.font = '800 14px "JetBrains Mono", monospace';
      ctx.fillText('⚡ BIGGEST DISAGREEMENT OF THE NIGHT', pad + 38, y);
      y += 24;

      if (summary.biggestDisagreement) {
        ctx.fillStyle = '#1c1917';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        y = wrapText(
          ctx,
          `"${summary.biggestDisagreement.prompt}"`,
          pad + 38,
          y,
          paperW - 76,
          22
        );
        ctx.fillStyle = '#57534e';
        ctx.font = '600 14px "JetBrains Mono", monospace';
        ctx.fillText(
          `${host.name}: ${summary.biggestDisagreement.hostAnswer}  vs  ${guest.name}: ${summary.biggestDisagreement.guestAnswer}`,
          pad + 38,
          y + 4
        );
        y += 32;
      } else {
        ctx.fillStyle = '#57534e';
        ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('Zero disagreements recorded — pure harmony tonight!', pad + 38, y);
        y += 28;
      }

      // Best Mind-Meld Section
      if (summary.bestMindMeld) {
        y += 10;
        ctx.fillStyle = '#047857';
        ctx.font = '800 14px "JetBrains Mono", monospace';
        ctx.fillText('✨ SWEETEST MIND-MELD MOMENT', pad + 38, y);
        y += 24;
        ctx.fillStyle = '#1c1917';
        ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
        y = wrapText(
          ctx,
          `"${summary.bestMindMeld.prompt}" → ${summary.bestMindMeld.hostAnswer}`,
          pad + 38,
          y,
          paperW - 76,
          22
        );
      }

      // Embedded Stitched Drawings
      if (loadedImgs.length > 0) {
        y += 12;
        drawDivider(y);
        y += 32;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#1c1917';
        ctx.font = '800 14px "JetBrains Mono", monospace';
        ctx.fillText('🎨 TONIGHT’S STITCHED SPLIT-CANVAS GALLERY', cx, y);
        y += 18;

        for (const img of loadedImgs) {
          const targetW = paperW - 84;
          const targetH = Math.round((img.height / img.width) * targetW);
          const drawH = Math.min(255, targetH);
          ctx.drawImage(img, pad + 42, y, targetW, drawH);
          y += drawH + 22;
        }
      }

      // Footer Barcode
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a8a29e';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText('||| || |||| ||| || ||||| || |||| ||| || ||||', cx, H - pad - 38);
      ctx.fillStyle = '#78716c';
      ctx.fillText('THANK YOU FOR PLAYING • KEEP THIS RECEIPT ♥', cx, H - pad - 16);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `two-of-us-receipt-${roomCode}.png`;
      a.click();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#191627] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2 text-rose-300">
            <Receipt className="h-5 w-5" />
            <span className="font-display text-base font-bold text-white">
              Tonight’s Keepsake Receipt
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-stone-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Cream Paper Preview */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mx-auto rounded-2xl bg-[#faf7f2] p-6 text-stone-900 shadow-xl">
            <div className="text-center">
              <div className="font-mono-code text-xs font-bold tracking-widest text-stone-500">
                TWO OF US • ROOM #{roomCode}
              </div>
              <h3 className="mt-1 font-display text-2xl font-extrabold text-stone-900">
                {host.avatar} {host.name} <span className="text-rose-500">♥</span>{' '}
                {guest.avatar} {guest.name}
              </h3>
              <p className="font-mono-code text-[11px] text-stone-500">
                {new Date().toLocaleDateString()} • {summary.minsTogether} min hangout
              </p>
            </div>

            <div className="my-4 border-y-2 border-dashed border-stone-300 py-4 text-center">
              <div className="font-display text-5xl font-extrabold text-rose-600">
                {summary.avgSync}%
              </div>
              <div className="mt-1 font-mono-code text-xs font-bold text-stone-700">
                {summary.vibeTier}
              </div>
            </div>

            {/* Itemized Counts */}
            <div className="space-y-1.5 font-mono-code text-xs">
              <div className="flex justify-between">
                <span className="text-stone-600">ROUNDS COMPLETED</span>
                <span className="font-bold">
                  {Math.max(stats.roundsPlayed, stats.syncSamples.length)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">STITCHED DRAWINGS</span>
                <span className="font-bold">{stats.stitchedDrawings.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">ESCAPE VAULT STAGES</span>
                <span className="font-bold">{stats.escapeStagesCleared}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stone-600">WORD CHAINS SOLVED</span>
                <span className="font-bold">{stats.wordChainsSolved}</span>
              </div>
              {stats.bracketWinners.map((bw, i) => (
                <div key={i} className="flex justify-between">
                  <span className="text-stone-600">🏆 {bw.tournament.toUpperCase()}</span>
                  <span className="font-bold">{bw.champion}</span>
                </div>
              ))}
            </div>

            {/* Biggest Disagreement */}
            <div className="mt-4 rounded-xl bg-rose-500/10 p-3 text-xs">
              <div className="font-mono-code font-bold text-rose-700">
                ⚡ BIGGEST DISAGREEMENT
              </div>
              {summary.biggestDisagreement ? (
                <>
                  <p className="mt-1 font-bold text-stone-800">
                    “{summary.biggestDisagreement.prompt}”
                  </p>
                  <p className="mt-0.5 font-mono-code text-[11px] text-stone-600">
                    {host.name}: {summary.biggestDisagreement.hostAnswer} • {guest.name}:{' '}
                    {summary.biggestDisagreement.guestAnswer}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-stone-600">
                  Play a Blind Sync, 2D Vibe, or Bracket round to track disagreements!
                </p>
              )}
            </div>

            {/* Sweetest Mind-Meld */}
            {summary.bestMindMeld && (
              <div className="mt-2.5 rounded-xl bg-emerald-500/10 p-3 text-xs">
                <div className="font-mono-code font-bold text-emerald-800">
                  ✨ TOP MIND-MELD ({summary.bestMindMeld.score}%)
                </div>
                <p className="mt-1 font-bold text-stone-800">
                  “{summary.bestMindMeld.prompt}”
                </p>
                <p className="font-mono-code text-[11px] text-stone-600">
                  {summary.bestMindMeld.hostAnswer} ↔ {summary.bestMindMeld.guestAnswer}
                </p>
              </div>
            )}

            {/* Stitched Drawings Gallery */}
            {stats.stitchedDrawings.length > 0 && (
              <div className="mt-4 space-y-2 border-t-2 border-dashed border-stone-300 pt-3">
                <div className="text-center font-mono-code text-xs font-bold text-stone-700">
                  🎨 STITCHED SPLIT-CANVAS DRAWINGS
                </div>
                {stats.stitchedDrawings.map((art) => (
                  <img
                    key={art.id}
                    src={art.dataUrl}
                    alt={art.prompt}
                    className="w-full rounded-xl border border-stone-300 shadow-sm"
                  />
                ))}
              </div>
            )}

            <div className="mt-5 text-center font-mono-code text-[11px] text-stone-400">
              ||| || |||| ||| || ||||| || |||| |||
              <div className="mt-0.5 text-stone-500">KEEP THIS RECEIPT ♥</div>
            </div>
          </div>
        </div>

        {/* Download Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-black/30 px-5 py-3.5">
          <span className="inline-flex items-center gap-1 text-xs text-stone-300">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" /> High-res PNG card
          </span>
          <button
            type="button"
            disabled={exporting}
            onClick={handleDownloadPng}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 px-5 py-2.5 text-xs font-extrabold text-white shadow-lg hover:opacity-95"
          >
            <Download className="h-4 w-4" />
            {exporting ? 'Rendering PNG...' : 'Download Receipt PNG'}
          </button>
        </div>
      </div>
    </div>
  );
};
