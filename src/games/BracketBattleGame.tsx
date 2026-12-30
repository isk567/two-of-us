import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Flame, ShieldAlert, Swords, Trophy } from 'lucide-react';
import { BracketItem, BracketTournament, PlayerProfile } from '../types';
import { sound } from '../utils/sound';

interface BracketBattleGameProps {
  me: PlayerProfile;
  partner: PlayerProfile;
  tournaments: BracketTournament[];
  onBack: () => void;
  onSendEvent: (action: string, data: any) => void;
  incomingEvent: { id: string; action: string; data: any } | null;
  onRecordSync: (prompt: string, score: number, hostAns: string, guestAns: string) => void;
  onRecordChampion: (tournament: string, champion: string) => void;
}

type MatchPhase = 'voting' | 'defend' | 'revote' | 'resolved' | 'champion';

export const BracketBattleGame: React.FC<BracketBattleGameProps> = ({
  me,
  partner,
  tournaments,
  onBack,
  onSendEvent,
  incomingEvent,
  onRecordSync,
  onRecordChampion,
}) => {
  const [selectedTourneyId, setSelectedTourneyId] = useState<string>(tournaments[0].id);
  const activeTourney =
    tournaments.find((t) => t.id === selectedTourneyId) || tournaments[0];

  const [roundPool, setRoundPool] = useState<BracketItem[]>(() =>
    activeTourney.items.slice(0, 16)
  );
  const [nextRoundPool, setNextRoundPool] = useState<BracketItem[]>([]);
  const [pairCursor, setPairCursor] = useState<number>(0);

  const [phase, setPhase] = useState<MatchPhase>('voting');
  const [defendTimer, setDefendTimer] = useState<number>(15);
  const [myPick, setMyPick] = useState<string | null>(null);
  const [partnerPick, setPartnerPick] = useState<string | null>(null);
  const [winnerItem, setWinnerItem] = useState<BracketItem | null>(null);
  const [winnerReason, setWinnerReason] = useState<string>('');
  const [debatePing, setDebatePing] = useState<string | null>(null);

  const resolvedMatchKeyRef = useRef<string>('');

  const itemA = roundPool[pairCursor * 2];
  const itemB = roundPool[pairCursor * 2 + 1];
  const totalMatchesInRound = Math.floor(roundPool.length / 2);

  const roundName =
    roundPool.length === 16
      ? 'Round of 16'
      : roundPool.length === 8
        ? 'Quarterfinals'
        : roundPool.length === 4
          ? 'Semifinals'
          : 'Grand Final 🏆';

  const loadTournament = (tourney: BracketTournament, broadcast = true) => {
    setSelectedTourneyId(tourney.id);
    setRoundPool(tourney.items.slice(0, 16));
    setNextRoundPool([]);
    setPairCursor(0);
    setPhase('voting');
    setMyPick(null);
    setPartnerPick(null);
    setWinnerItem(null);
    setDebatePing(null);
    resolvedMatchKeyRef.current = '';
    if (broadcast) {
      onSendEvent('BR_LOAD', { tourneyId: tourney.id });
    }
  };

  // 15-second Defend Your Pick countdown
  useEffect(() => {
    if (phase !== 'defend') return;
    const id = window.setInterval(() => {
      setDefendTimer((t) => {
        if (t <= 1) {
          clearInterval(id);
          setMyPick(null);
          setPartnerPick(null);
          setPhase('revote');
          sound.playReveal();
          return 0;
        }
        if (t <= 5) sound.playTick(true);
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase]);

  // Evaluate simultaneous picks when both vote
  useEffect(() => {
    if (!myPick || !partnerPick || !itemA || !itemB) return;
    if (phase !== 'voting' && phase !== 'revote') return;

    const matchKey = `${activeTourney.id}_${roundPool.length}_${pairCursor}_${phase}`;
    if (resolvedMatchKeyRef.current === matchKey) return;
    resolvedMatchKeyRef.current = matchKey;

    const hostChoice = me.role === 'host' ? myPick : partnerPick;
    const guestChoice = me.role === 'guest' ? myPick : partnerPick;
    const hostObj = hostChoice === itemA.id ? itemA : itemB;
    const guestObj = guestChoice === itemA.id ? itemA : itemB;

    if (myPick === partnerPick) {
      // Unanimous agreement!
      const chosen = myPick === itemA.id ? itemA : itemB;
      sound.playSuccess();
      setWinnerItem(chosen);
      setWinnerReason(
        phase === 'voting'
          ? 'Instant Unanimous Agreement! ✨'
          : 'Persuaded in Tiebreaker! 🤝'
      );
      setPhase('resolved');
      onRecordSync(
        `${activeTourney.title}: ${itemA.name} vs ${itemB.name}`,
        phase === 'voting' ? 100 : 75,
        `${hostObj.emoji} ${hostObj.name}`,
        `${guestObj.emoji} ${guestObj.name}`
      );
    } else if (phase === 'voting') {
      // Disagreement! Trigger 15-second DEFEND YOUR PICK lock!
      sound.playBuzz();
      setDefendTimer(15);
      setPhase('defend');
    } else {
      // Still deadlocked after 15s debate + tiebreaker revote!
      // Deterministic coin flip based on item IDs + pairCursor so BOTH screens pick exact same fate winner!
      const deterministicCoin = (itemA.name.length + itemB.name.length + pairCursor) % 2;
      const fateWinner = deterministicCoin === 0 ? itemA : itemB;
      sound.playReveal();
      setWinnerItem(fateWinner);
      setWinnerReason(`Stubborn Deadlock! Fate Coin Flip chose ${fateWinner.name} 🪙`);
      setPhase('resolved');
      onRecordSync(
        `Bracket Deadlock: ${itemA.name} vs ${itemB.name}`,
        0,
        `${hostObj.emoji} ${hostObj.name}`,
        `${guestObj.emoji} ${guestObj.name}`
      );
    }
  }, [
    myPick,
    partnerPick,
    phase,
    itemA,
    itemB,
    activeTourney,
    roundPool.length,
    pairCursor,
    me.role,
    onRecordSync,
  ]);

  useEffect(() => {
    if (!incomingEvent) return;
    const { action, data } = incomingEvent;
    if (action === 'BR_LOAD') {
      const found = tournaments.find((t) => t.id === data.tourneyId);
      if (found) loadTournament(found, false);
    } else if (action === 'BR_VOTE') {
      if (data.pairCursor === pairCursor && data.roundLen === roundPool.length) {
        setPartnerPick(data.itemId);
        sound.playLockIn();
      }
    } else if (action === 'BR_ADVANCE') {
      advanceLocalBracket(data.winnerId);
    } else if (action === 'BR_DEBATE_PING') {
      setDebatePing(`${partner.name}: "${data.text}"`);
      sound.playPop(640);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingEvent, pairCursor, roundPool.length]);

  const castVote = (itemId: string) => {
    if (myPick || (phase !== 'voting' && phase !== 'revote')) return;
    setMyPick(itemId);
    sound.playLockIn();
    onSendEvent('BR_VOTE', {
      itemId,
      pairCursor,
      roundLen: roundPool.length,
      phase,
    });
  };

  const advanceLocalBracket = (winId: string) => {
    const winObj = itemA?.id === winId ? itemA : itemB;
    if (!winObj) return;
    const updatedNext = [...nextRoundPool, winObj];
    setMyPick(null);
    setPartnerPick(null);
    setWinnerItem(null);
    setDebatePing(null);

    if (pairCursor + 1 < totalMatchesInRound) {
      setNextRoundPool(updatedNext);
      setPairCursor(pairCursor + 1);
      setPhase('voting');
    } else if (updatedNext.length === 1) {
      // Tournament Champion Crowned!
      setWinnerItem(updatedNext[0]);
      setPhase('champion');
      sound.playSuccess();
      confetti({ particleCount: 110, spread: 80, origin: { y: 0.58 } });
      onRecordChampion(
        activeTourney.title,
        `${updatedNext[0].emoji} ${updatedNext[0].name}`
      );
    } else {
      setRoundPool(updatedNext);
      setNextRoundPool([]);
      setPairCursor(0);
      setPhase('voting');
    }
    sound.playPop();
  };

  const handleNextMatchClick = () => {
    if (!winnerItem) return;
    onSendEvent('BR_ADVANCE', { winnerId: winnerItem.id });
    advanceLocalBracket(winnerItem.id);
  };

  const sendDebateLine = (text: string) => {
    setDebatePing(`You: "${text}"`);
    sound.playPop(580);
    onSendEvent('BR_DEBATE_PING', { text });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-20" data-sync-zone="bracket-stage">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-stone-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-4 w-4" /> Lobby
        </button>

        {/* Deck Selector */}
        <select
          value={selectedTourneyId}
          onChange={(e) => {
            const found = tournaments.find((t) => t.id === e.target.value);
            if (found) loadTournament(found, true);
          }}
          className="rounded-xl border border-white/15 bg-[#1b182b] px-3 py-1.5 text-xs font-bold text-amber-200"
        >
          {tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.emoji} {t.title} (16)
            </option>
          ))}
        </select>

        <div className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-extrabold text-amber-200">
          {phase === 'champion'
            ? 'CHAMPION CROWNED'
            : `${roundName} • ${pairCursor + 1}/${totalMatchesInRound}`}
        </div>
      </div>

      {phase === 'champion' && winnerItem ? (
        <div className="animate-card-reveal space-y-4 rounded-3xl border-2 border-amber-400/40 bg-gradient-to-b from-amber-500/15 to-[#1a1729] p-8 text-center shadow-2xl">
          <Trophy className="mx-auto h-14 w-14 text-amber-300" />
          <span className="text-xs font-extrabold tracking-widest text-amber-300 uppercase">
            {activeTourney.title} Official Winner
          </span>
          <div className="text-6xl">{winnerItem.emoji}</div>
          <h3 className="font-display text-3xl font-extrabold text-white">
            {winnerItem.name}
          </h3>
          <p className="text-xs text-stone-300">
            Saved to Tonight’s Hangout Receipt! Ready for another bracket?
          </p>
          <button
            type="button"
            onClick={() => loadTournament(activeTourney, true)}
            className="rounded-2xl bg-amber-500 px-6 py-3 text-xs font-extrabold text-stone-950 hover:bg-amber-400"
          >
            Replay or Pick Another Deck
          </button>
        </div>
      ) : (
        itemA &&
        itemB && (
          <div className="space-y-4 rounded-3xl border border-white/10 bg-[#1a1729] p-6 shadow-2xl">
            {/* 15s DEFEND YOUR PICK BANNER */}
            {phase === 'defend' && (
              <div className="animate-pulse space-y-3 rounded-2xl border-2 border-rose-500 bg-rose-500/15 p-4 text-center">
                <div className="inline-flex items-center gap-2 text-sm font-extrabold text-rose-200">
                  <ShieldAlert className="h-5 w-5 text-rose-400" />
                  DISAGREEMENT! DEFEND YOUR PICK — {defendTimer}s
                </div>
                <p className="text-xs text-stone-200">
                  Make your case out loud before the tiebreaker re-vote unlocks!
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'Hear me out!! 🗣️',
                    'Trust me on this 😤',
                    'Okay you might be right 🥺',
                    'Never backing down 🔥',
                  ].map((line) => (
                    <button
                      key={line}
                      type="button"
                      onClick={() => sendDebateLine(line)}
                      className="rounded-full bg-black/40 px-3 py-1 text-xs font-bold text-rose-200 hover:bg-black/60"
                    >
                      {line}
                    </button>
                  ))}
                </div>
                {debatePing && (
                  <div className="text-xs font-bold text-amber-200">{debatePing}</div>
                )}
              </div>
            )}

            {phase === 'revote' && (
              <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 p-3 text-center text-xs font-extrabold text-amber-200">
                ⚡ TIEBREAKER RE-VOTE! Did anyone switch sides, or do we flip the Fate Coin?
              </div>
            )}

            {/* Head-to-Head Cards */}
            <div className="grid items-stretch gap-4 md:grid-cols-[1fr_auto_1fr]">
              {[itemA, itemB].map((contender, idx) => {
                const iPicked = myPick === contender.id;
                const partnerPicked =
                  (phase === 'defend' || phase === 'resolved') &&
                  partnerPick === contender.id;
                const isWinner = phase === 'resolved' && winnerItem?.id === contender.id;

                return (
                  <React.Fragment key={contender.id}>
                    <button
                      type="button"
                      disabled={
                        !!myPick || (phase !== 'voting' && phase !== 'revote')
                      }
                      onClick={() => castVote(contender.id)}
                      className={`flex flex-col items-center justify-center rounded-3xl border-2 p-7 text-center transition ${
                        isWinner
                          ? 'scale-103 border-emerald-400 bg-emerald-500/20 shadow-xl shadow-emerald-500/20'
                          : iPicked
                            ? 'border-amber-400 bg-amber-500/20'
                            : 'border-white/10 bg-white/[0.03] hover:scale-102 hover:border-white/30'
                      }`}
                    >
                      <div className="text-5xl">{contender.emoji}</div>
                      <div className="mt-3 font-display text-xl font-bold text-white">
                        {contender.name}
                      </div>

                      <div className="mt-3 flex flex-wrap justify-center gap-1.5 text-xs">
                        {iPicked && (
                          <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-bold text-white">
                            {me.avatar} {me.name}
                          </span>
                        )}
                        {partnerPicked && (
                          <span className="rounded-full bg-rose-500/30 px-2.5 py-0.5 font-bold text-rose-100">
                            {partner.avatar} {partner.name}
                          </span>
                        )}
                      </div>
                    </button>

                    {idx === 0 && (
                      <div className="flex items-center justify-center py-1">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/50 text-amber-300">
                          <Swords className="h-5 w-5" />
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Bottom Status or Advance Button */}
            {phase === 'resolved' && winnerItem ? (
              <div className="animate-card-reveal flex flex-col items-center gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-center">
                <div className="text-xs font-extrabold text-emerald-200">
                  {winnerReason}
                </div>
                <button
                  type="button"
                  onClick={handleNextMatchClick}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-2.5 text-xs font-extrabold text-stone-950 hover:bg-emerald-400"
                >
                  <Flame className="h-4 w-4" /> Next Matchup →
                </button>
              </div>
            ) : (
              phase !== 'defend' && (
                <div className="flex justify-center gap-6 text-xs text-stone-400">
                  <span className={myPick ? 'font-bold text-emerald-300' : ''}>
                    {me.avatar} {myPick ? 'Voted ✓' : 'Pick a contender'}
                  </span>
                  <span className={partnerPick ? 'font-bold text-emerald-300' : ''}>
                    {partner.avatar}{' '}
                    {partnerPick ? `${partner.name} Voted ✓` : `${partner.name} deciding...`}
                  </span>
                </div>
              )
            )}
          </div>
        )
      )}
    </div>
  );
};
