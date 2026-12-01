import React, { useEffect, useState } from 'react';
import { ArrowLeft, Coins, Edit3, Globe, Lock, Play, PlusCircle, Shield, ShoppingBag, Trophy, Users } from 'lucide-react';
import {
  CLUB_TIER_INFO,
  CLUB_TIER_ORDER,
  ClubTier,
  Nation,
  TeamSetupConfig,
  WORLD_CUP_CLUBS,
  ZIM_CLUB_TEAMS,
  ZIM_SCHOOLBOY_TEAMS,
  getClubsForTier,
  getNationById,
  getTeamOverallRating
} from '../data/nations';
import { TournamentMode } from '../data/tournament';
import { formatCurrency } from '../data/economy';
import { soundEngine } from '../audio/soundEngine';
import { TeamCrest } from './TeamCrest';

interface ZimbabweRugbyHubProps {
  matchLength: number;
  treasury?: number;
  clubTier: ClubTier;
  highestUnlockedClubTier: ClubTier;
  clubDivisionOverrides: Record<string, ClubTier>;
  customClubs: Nation[];
  preferredClubId?: string | null;
  onChangeClubTier: (tier: ClubTier) => void;
  getTeamSetup: (teamId: string) => TeamSetupConfig;
  onChangeMatchLength: (seconds: number) => void;
  onPlayMatch: (homeTeamId: string, awayTeamId: string) => void;
  onManageSquad: (teamId: string) => void;
  onOpenTransferMarket?: (teamId: string) => void;
  onOpenCreateClub: () => void;
  onEditCustomClub: (club: Nation) => void;
  onStartDivisionTournament: (
    mode: TournamentMode,
    teamId: string,
    division: 'schoolboy' | 'club',
    clubTier?: ClubTier
  ) => void;
  onBack: () => void;
}

export const ZimbabweRugbyHub: React.FC<ZimbabweRugbyHubProps> = ({
  matchLength,
  treasury = 0,
  clubTier,
  highestUnlockedClubTier,
  clubDivisionOverrides,
  customClubs,
  preferredClubId = null,
  onChangeClubTier,
  getTeamSetup,
  onChangeMatchLength,
  onPlayMatch,
  onManageSquad,
  onOpenTransferMarket,
  onOpenCreateClub,
  onEditCustomClub,
  onStartDivisionTournament,
  onBack
}) => {
  const [activeTab, setActiveTab] = useState<'schoolboy' | 'club'>('club');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(ZIM_SCHOOLBOY_TEAMS[0].id);
  const [opponentSchoolId, setOpponentSchoolId] = useState<string>(ZIM_SCHOOLBOY_TEAMS[1].id);
  const initialClubPool =
    clubTier === 'club_world_cup'
      ? getClubsForTier('club_premier', clubDivisionOverrides, customClubs)
      : getClubsForTier(clubTier, clubDivisionOverrides, customClubs);
  const initialOppPool =
    clubTier === 'club_world_cup' ? WORLD_CUP_CLUBS : initialClubPool;
  const [selectedClubId, setSelectedClubId] = useState<string>(
    preferredClubId || initialClubPool[0]?.id || ZIM_CLUB_TEAMS[0].id
  );
  const [opponentClubId, setOpponentClubId] = useState<string>(
    initialOppPool.find(t => t.id !== (preferredClubId || initialClubPool[0]?.id))?.id ||
      initialOppPool[0]?.id ||
      ZIM_CLUB_TEAMS[1].id
  );

  useEffect(() => {
    if (preferredClubId) {
      setActiveTab('club');
      setSelectedClubId(preferredClubId);
    }
  }, [preferredClubId]);

  const sables = getNationById('zim');
  const premierPool = getClubsForTier('club_premier', clubDivisionOverrides, customClubs);
  const clubTeamsForTier =
    clubTier === 'club_world_cup'
      ? premierPool
      : getClubsForTier(clubTier, clubDivisionOverrides, customClubs);
  const teams = activeTab === 'schoolboy' ? ZIM_SCHOOLBOY_TEAMS : clubTeamsForTier;
  const opponentPool =
    activeTab === 'schoolboy'
      ? ZIM_SCHOOLBOY_TEAMS
      : clubTier === 'club_world_cup'
      ? WORLD_CUP_CLUBS
      : clubTeamsForTier;
  const selectedTeamId = activeTab === 'schoolboy' ? selectedSchoolId : selectedClubId;
  const opponentTeamId = activeTab === 'schoolboy' ? opponentSchoolId : opponentClubId;

  const selectedTeam = teams.find(t => t.id === selectedTeamId) || teams[0];
  const opponentTeam =
    opponentPool.find(t => t.id === opponentTeamId && t.id !== selectedTeam.id) ||
    opponentPool.find(t => t.id !== selectedTeam.id) ||
    opponentPool[0];
  const activeTierInfo = CLUB_TIER_INFO[clubTier];
  const highestUnlockedIdx = CLUB_TIER_ORDER.indexOf(highestUnlockedClubTier);

  const selectedSetup = getTeamSetup(selectedTeam.id);
  const selectedOverall = getTeamOverallRating(selectedSetup);

  const handleSelectTeam = (id: string) => {
    soundEngine.playClick();
    if (activeTab === 'schoolboy') {
      setSelectedSchoolId(id);
      if (id === opponentSchoolId) {
        const alt = ZIM_SCHOOLBOY_TEAMS.find(t => t.id !== id)?.id || ZIM_SCHOOLBOY_TEAMS[0].id;
        setOpponentSchoolId(alt);
      }
    } else {
      setSelectedClubId(id);
      if (id === opponentClubId) {
        const alt = opponentPool.find(t => t.id !== id)?.id || opponentPool[0].id;
        setOpponentClubId(alt);
      }
    }
  };

  const handleTierSwitch = (tierId: ClubTier) => {
    soundEngine.playClick();
    onChangeClubTier(tierId);
    const nextTeams =
      tierId === 'club_world_cup'
        ? getClubsForTier('club_premier', clubDivisionOverrides, customClubs)
        : getClubsForTier(tierId, clubDivisionOverrides, customClubs);
    const nextOpps = tierId === 'club_world_cup' ? WORLD_CUP_CLUBS : nextTeams;
    const nextSelected = nextTeams.some(t => t.id === selectedClubId)
      ? selectedClubId
      : nextTeams[0]?.id || ZIM_CLUB_TEAMS[0].id;
    setSelectedClubId(nextSelected);
    const nextOpp = nextOpps.find(t => t.id !== nextSelected)?.id || nextOpps[0]?.id || ZIM_CLUB_TEAMS[1].id;
    setOpponentClubId(nextOpp);
  };

  const handleSelectOpponent = (id: string) => {
    if (activeTab === 'schoolboy') {
      setOpponentSchoolId(id);
    } else {
      setOpponentClubId(id);
    }
  };

  return (
    <div className="h-dvh w-screen overflow-y-auto bg-[#06130b] text-[#f2f7f3] flex flex-col">
      {/* Header */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-[#1d452c] bg-[#08190f]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onBack();
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#2a5c3d] bg-[#0e2718] text-sm font-medium text-[#d5e8da] hover:bg-[#153823] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Main Menu
          </button>

          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden="true">🇿🇼</span>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-wide text-white leading-none">
                Zimbabwe Domestic Rugby
              </h1>
              <p className="text-xs text-[#9bc2a7] mt-1 font-mono-tabular">
                Zimbabwe Sables National Rating {sables.rating} · Schoolboy 1st XV &amp; National Club Rugby
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#f6d66a]/45 bg-[#0e2718] text-xs font-mono-tabular font-bold text-[#f6d66a] whitespace-nowrap">
            <Coins className="w-4 h-4" />
            {formatCurrency(treasury)}
          </div>

          {/* Division Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#091b10] border border-[#224b32]">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('schoolboy');
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'schoolboy'
                  ? 'bg-[#1a4e2f] text-white'
                  : 'text-[#9bc2a7] hover:text-white'
              }`}
            >
              Schoolboy Rugby ({ZIM_SCHOOLBOY_TEAMS.length} Schools)
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('club');
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'club'
                  ? 'bg-[#1a4e2f] text-white'
                  : 'text-[#9bc2a7] hover:text-white'
              }`}
            >
              Club Rugby ({ZIM_CLUB_TEAMS.length + customClubs.length} Clubs)
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 py-4 grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left: Club Pyramid & Team Grid for Selected Zimbabwe Division */}
        <section className="sm:col-span-7 space-y-3.5">
          {activeTab === 'club' && (
            <div className="rounded-xl border border-[#245236] bg-[#091c11] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#f6d66a]" />
                  <span className="font-display text-lg font-bold text-white tracking-wide">
                    Club Rugby Pyramid
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono-tabular text-[#65e58b]">
                    {activeTierInfo.name} · {Math.round(activeTierInfo.rewardMult * 100)}% Purse
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onOpenCreateClub();
                    }}
                    className="inline-flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded-lg bg-[#f6d66a] hover:bg-[#fae187] text-[#08170e] text-[11px] font-extrabold transition-colors whitespace-nowrap"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Create Club
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {CLUB_TIER_ORDER.map((tierId, tierIdx) => {
                  const info = CLUB_TIER_INFO[tierId];
                  const isLocked = tierIdx > highestUnlockedIdx;
                  const isActive = clubTier === tierId;
                  const prevTier = tierIdx > 0 ? CLUB_TIER_INFO[CLUB_TIER_ORDER[tierIdx - 1]] : null;
                  return (
                    <button
                      key={tierId}
                      type="button"
                      disabled={isLocked}
                      onClick={() => handleTierSwitch(tierId)}
                      title={
                        isLocked && prevTier
                          ? `Win ${prevTier.name} League to unlock ${info.name}`
                          : info.subtitle
                      }
                      className={`min-h-[42px] px-2 py-1.5 rounded-lg border text-center transition-colors flex flex-col items-center justify-center ${
                        isActive
                          ? 'bg-[#3dc46c] border-white text-[#041209]'
                          : isLocked
                          ? 'bg-[#07140c] border-[#193322] text-[#5e806a] cursor-not-allowed'
                          : 'bg-[#0e2718] border-[#295c3c] text-[#d5e8da] hover:bg-[#174128]'
                      }`}
                    >
                      <span className="text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap">
                        {isLocked && <Lock className="w-3 h-3" />}
                        {info.shortName}
                      </span>
                      <span className="text-[9px] opacity-85 truncate max-w-full">
                        {info.name}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#9bc2a7]">
                {activeTierInfo.subtitle} ·{' '}
                <span className="text-[#f6d66a] font-semibold">
                  Win League to unlock &amp; promote ↑ · Last place relegates ↓
                </span>
              </p>
            </div>
          )}

          <div>
            <h2 className="font-display text-xl font-bold text-white">
              {activeTab === 'schoolboy'
                ? `Schoolboy Rugby in Zimbabwe (${teams.length} Schools)`
                : clubTier === 'club_world_cup'
                ? `Club World Cup — Zimbabwe Premier Representatives (${teams.length} Clubs)`
                : `${activeTierInfo.name} Clubs (${teams.length} Clubs)`}
            </h2>
            <p className="text-xs text-[#9bc2a7] mt-1">
              {activeTab === 'schoolboy'
                ? 'Compact schoolboy fields with traditional First XV powerhouses across Zimbabwe.'
                : activeTierInfo.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {teams.map((team: Nation) => {
              const isSelected = team.id === selectedTeam.id;
              return (
                <div
                  key={team.id}
                  className={`relative rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-[#133822] border-[#55d480]'
                      : 'bg-[#0b2013] border-[#214a31] hover:border-[#397550]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectTeam(team.id)}
                    className="w-full text-left p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <TeamCrest nation={team} size="md" />
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-white truncate flex items-center gap-1.5">
                            <span className="truncate">{team.name}</span>
                            {team.isCustom && (
                              <span className="px-1.5 py-0.5 rounded bg-[#f6d66a]/20 border border-[#f6d66a]/50 text-[#f6d66a] text-[9px] font-bold shrink-0">
                                YOURS
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[#9bc2a7] truncate">
                            {team.nickname} · {team.city}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono-tabular text-base font-bold text-[#f6d66a]">
                          {team.rating}
                        </div>
                        <div className="text-[10px] text-[#83aa8f]">RTG</div>
                      </div>
                    </div>
                  </button>
                  {team.isCustom && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onEditCustomClub(team);
                      }}
                      aria-label={`Edit ${team.name}`}
                      title={`Edit ${team.name}`}
                      className="absolute bottom-2 right-2 w-7 h-7 rounded-md border border-[#2d6240] bg-[#0d2717] hover:bg-[#19472b] text-[#9bc2a7] hover:text-white flex items-center justify-center"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Team Match & Tournament Controls */}
        <section className="sm:col-span-5 bg-[#0b2013] border border-[#214a31] rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#1b3d28]">
            <div className="flex items-center gap-3">
              <TeamCrest nation={selectedTeam} size="lg" />
              <div>
                <div className="text-xs text-[#65e58b] font-semibold">
                  {activeTab === 'schoolboy' ? 'Schools First XV' : activeTierInfo.name} ·{' '}
                  {selectedTeam.city}
                </div>
                <h3 className="font-display text-2xl font-bold text-white leading-tight">
                  {selectedTeam.name}
                </h3>
                <div className="text-xs text-[#9bc2a7] font-mono-tabular">
                  {selectedTeam.nickname} · Squad Overall {selectedOverall}
                </div>
              </div>
            </div>
          </div>

          {/* Division Prize & Bursary Payouts Info */}
          <div className="rounded-lg border border-[#244e34] bg-[#08170e] px-3.5 py-2.5 text-xs text-[#cde4d4] flex items-center justify-between gap-2">
            <span className="text-[#f6d66a] font-semibold">
              {activeTab === 'schoolboy' ? 'Schools Bursary:' : `${activeTierInfo.shortName} Purse:`}
            </span>
            <span className="font-mono-tabular">
              {activeTab === 'schoolboy'
                ? 'Win $2,500 · Try +$200 · Cup +$8,000'
                : `Win $${Math.round(6000 * activeTierInfo.rewardMult).toLocaleString()} · Cup +$${Math.round(
                    20000 * activeTierInfo.rewardMult
                  ).toLocaleString()}`}
            </span>
          </div>

          {/* Squad Management & Transfer Market Shortcuts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onManageSquad(selectedTeam.id);
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#2b6240] bg-[#102d1c] hover:bg-[#174129] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Users className="w-4 h-4 text-[#65e58b]" />
              Manage {selectedTeam.code} Squad
            </button>

            {onOpenTransferMarket && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onOpenTransferMarket(selectedTeam.id);
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#f6d66a]/55 bg-[#12311f] hover:bg-[#19442b] text-[#f6d66a] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ShoppingBag className="w-4 h-4" />
                Buy / Sell Players
              </button>
            )}
          </div>

          {/* Exhibition Match Launcher */}
          <div className="space-y-3 pt-2 border-t border-[#1b3d28]">
            <div className="text-sm font-semibold text-white">
              Play Domestic Match
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="zim-opp-select"
                  className="block text-xs text-[#9bc2a7] mb-1.5"
                >
                  Opponent ({activeTab === 'schoolboy' ? 'School' : clubTier === 'club_world_cup' ? 'World Club' : 'Club'})
                </label>
                <select
                  id="zim-opp-select"
                  value={opponentTeam.id}
                  onChange={e => handleSelectOpponent(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#102d1c] border border-[#2d6240] text-sm text-white focus:outline-none focus:border-[#65e58b]"
                >
                  {opponentPool
                    .filter(t => t.id !== selectedTeam.id)
                    .map(t => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.rating})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="zim-len-select"
                  className="block text-xs text-[#9bc2a7] mb-1.5"
                >
                  Match Length
                </label>
                <select
                  id="zim-len-select"
                  value={matchLength}
                  onChange={e => onChangeMatchLength(Number(e.target.value))}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg bg-[#102d1c] border border-[#2d6240] text-sm text-white focus:outline-none focus:border-[#65e58b]"
                >
                  <option value={120}>Quick (2 min)</option>
                  <option value={240}>Standard (4 min)</option>
                  <option value={360}>Full Test (6 min)</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onPlayMatch(selectedTeam.id, opponentTeam.id);
              }}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              Kick Off: {selectedTeam.code} vs {opponentTeam.code}
            </button>
          </div>

          {/* Domestic League / Cup Tournaments */}
          <div className="space-y-2.5 pt-2 border-t border-[#1b3d28]">
            <div className="text-sm font-semibold text-white">
              {activeTab === 'schoolboy'
                ? 'Schools Tournaments'
                : `${activeTierInfo.name} Competitions`}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onStartDivisionTournament(
                    'league',
                    selectedTeam.id,
                    activeTab,
                    activeTab === 'club' ? clubTier : undefined
                  );
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#2a5c3d] bg-[#0e2718] hover:bg-[#173d27] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Shield className="w-4 h-4 text-[#65e58b]" />
                {activeTab === 'schoolboy' ? 'Schools League' : `${activeTierInfo.shortName} League`}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onStartDivisionTournament(
                    'cup',
                    selectedTeam.id,
                    activeTab,
                    activeTab === 'club' ? clubTier : undefined
                  );
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#2a5c3d] bg-[#0e2718] hover:bg-[#173d27] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-[#f6d66a]" />
                {activeTab === 'schoolboy' ? 'Schools Cup' : `${activeTierInfo.shortName} Cup`}
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
