import React, { useEffect } from 'react';
import { Award, Coins, Sparkles, Trophy, X } from 'lucide-react';
import { CLUB_TIER_INFO, ClubTier, Nation, SponsorInfo } from '../data/nations';
import { TournamentState } from '../data/tournament';
import { formatCurrency } from '../data/economy';
import { soundEngine } from '../audio/soundEngine';
import { TeamCrest } from './TeamCrest';

interface TrophyCeremonyModalProps {
  tournament: TournamentState;
  champion: Nation;
  sponsor: SponsorInfo;
  captainName: string;
  championPrize: number;
  totalTrophies: number;
  promotedToTier?: ClubTier | null;
  qualifiedForCwc?: boolean;
  onClose: () => void;
}

const CONFETTI_SPECS = Array.from({ length: 24 }, (_, idx) => ({
  id: idx,
  left: `${4 + ((idx * 19) % 92)}%`,
  delay: `${(idx % 8) * 0.14}s`,
  duration: `${2.4 + (idx % 5) * 0.35}s`,
  color: idx % 3 === 0 ? '#f6d66a' : idx % 3 === 1 ? '#65e58b' : '#ffffff',
  size: idx % 2 === 0 ? 'w-2.5 h-4' : 'w-2 h-2.5'
}));

export const TrophyCeremonyModal: React.FC<TrophyCeremonyModalProps> = ({
  tournament,
  champion,
  sponsor,
  captainName,
  championPrize,
  totalTrophies,
  promotedToTier = null,
  qualifiedForCwc = false,
  onClose
}) => {
  useEffect(() => {
    soundEngine.playTrophyCeremonyFanfare();
  }, []);

  const titleLabel =
    tournament.title ||
    (tournament.mode === 'league' ? 'African League Season' : 'African Championship Cup');

  const divisionBadge =
    tournament.division === 'schoolboy'
      ? 'Zimbabwe Schools Champion'
      : tournament.division === 'club'
      ? 'Zimbabwe Club Champion'
      : 'Continental Champion';

  return (
    <div className="fixed inset-0 z-50 bg-[#030b06]/92 flex items-center justify-center p-4 overflow-y-auto">
      <style>{`
        @keyframes mrlConfettiFall {
          0% { transform: translateY(-24px) rotate(0deg); opacity: 0; }
          15% { opacity: 1; }
          100% { transform: translateY(420px) rotate(320deg); opacity: 0; }
        }
        @keyframes mrlTrophyFloat {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-8px) scale(1.03); }
        }
      `}</style>

      <div className="relative w-full max-w-lg rounded-2xl border-2 border-[#f6d66a] bg-gradient-to-b from-[#113620] via-[#0a2114] to-[#06130b] p-6 sm:p-7 text-center shadow-[0_0_60px_rgba(246,214,106,0.28)] overflow-hidden">
        {/* Confetti Particles */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          {CONFETTI_SPECS.map(c => (
            <span
              key={c.id}
              className={`absolute top-0 rounded-sm ${c.size}`}
              style={{
                left: c.left,
                backgroundColor: c.color,
                animation: `mrlConfettiFall ${c.duration} linear ${c.delay} infinite`
              }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onClose();
          }}
          aria-label="Close Trophy Ceremony"
          className="absolute top-4 right-4 z-10 w-8 h-8 rounded-lg bg-[#0c2717] border border-[#2d6240] text-[#9bc2a7] hover:text-white flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative z-10 space-y-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#f6d66a]/15 border border-[#f6d66a]/50 text-[#f6d66a] text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            {divisionBadge} · Trophy Presentation
          </div>

          {/* Animated Gold Championship Cup */}
          <div
            className="mx-auto w-28 h-28 flex items-center justify-center"
            style={{ animation: 'mrlTrophyFloat 2.4s ease-in-out infinite' }}
          >
            <svg viewBox="0 0 120 120" className="w-28 h-28 drop-shadow-[0_10px_22px_rgba(246,214,106,0.45)]">
              <defs>
                <linearGradient id="cupGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fff4b8" />
                  <stop offset="45%" stopColor="#f6d66a" />
                  <stop offset="100%" stopColor="#b57d18" />
                </linearGradient>
              </defs>
              <circle cx="60" cy="52" r="46" fill="rgba(246,214,106,0.12)" />
              {/* Cup Handles */}
              <path
                d="M32 28 C16 28 16 54 34 58 M88 28 C104 28 104 54 86 58"
                fill="none"
                stroke="url(#cupGold)"
                strokeWidth="5.5"
                strokeLinecap="round"
              />
              {/* Cup Bowl */}
              <path
                d="M32 22 L88 22 L82 58 C79 73 70 80 60 80 C50 80 41 73 38 58 Z"
                fill="url(#cupGold)"
                stroke="#fff4c4"
                strokeWidth="2"
              />
              {/* Stem & Base */}
              <rect x="54" y="79" width="12" height="16" fill="url(#cupGold)" />
              <path d="M36 95 L84 95 L88 106 L32 106 Z" fill="#173d27" stroke="url(#cupGold)" strokeWidth="2.5" />
              {/* MRL Monogram on Cup */}
              <text
                x="60"
                y="54"
                textAnchor="middle"
                fontFamily="'Barlow Condensed', sans-serif"
                fontWeight="800"
                fontSize="18"
                fill="#0b2013"
              >
                MRL
              </text>
            </svg>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[#65e58b]">
              {titleLabel} Champions
            </div>
            <h2 className="font-display text-4xl font-extrabold text-white mt-1 flex items-center justify-center gap-3">
              <TeamCrest nation={champion} size="lg" />
              <span>{champion.name}</span>
            </h2>
            <p className="text-xs text-[#cce5d3] mt-1.5">
              Captain <span className="font-bold text-white">{captainName}</span> lifts the silver-gilt{' '}
              {titleLabel} Trophy with {sponsor.name}!
            </p>
          </div>

          {(promotedToTier || qualifiedForCwc) && (
            <div className="rounded-xl border border-[#65e58b]/60 bg-[#123822] px-4 py-2.5 text-xs font-bold text-[#a8efb9]">
              {qualifiedForCwc
                ? 'CLUB WORLD CUP UNLOCKED! You are invited to face the world’s top clubs!'
                : promotedToTier
                ? `DIVISION UNLOCKED & PROMOTED! Advanced to ${CLUB_TIER_INFO[promotedToTier].name} — bigger stadiums & higher speed await!`
                : null}
            </div>
          )}

          {/* Ceremony Rewards Strip */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl border border-[#f6d66a]/40 bg-[#0d2718] px-3.5 py-3">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#f6d66a]">
                <Coins className="w-3.5 h-3.5" />
                Champion Prize Purse
              </div>
              <div className="font-mono-tabular text-xl font-extrabold text-white mt-1">
                +{formatCurrency(championPrize)}
              </div>
            </div>
            <div className="rounded-xl border border-[#35744c] bg-[#0d2718] px-3.5 py-3">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#65e58b]">
                <Award className="w-3.5 h-3.5" />
                Cabinet Trophies
              </div>
              <div className="font-mono-tabular text-xl font-extrabold text-white mt-1">
                {totalTrophies} Title{totalTrophies === 1 ? '' : 's'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="w-full min-h-[46px] rounded-xl bg-[#f6d66a] hover:bg-[#fae187] text-[#08170e] font-extrabold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Trophy className="w-4 h-4" />
            Lift Trophy &amp; Continue
          </button>
        </div>
      </div>
    </div>
  );
};
