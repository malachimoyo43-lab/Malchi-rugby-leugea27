import React from 'react';
import { ArrowLeft, Coins, Play, RotateCcw, ShoppingBag, Sparkles, Trophy, Users } from 'lucide-react';
import { CLUB_TIER_INFO, getNationById } from '../data/nations';
import {
  TournamentMatch,
  TournamentState,
  getNextPromotedClubTier,
  getNextUserMatch,
  getPrevRelegatedClubTier,
  sortStandings
} from '../data/tournament';
import { formatCurrency } from '../data/economy';
import { soundEngine } from '../audio/soundEngine';
import { TeamCrest } from './TeamCrest';

interface TournamentHubProps {
  tournament: TournamentState;
  treasury?: number;
  onPlayMatch: (match: TournamentMatch) => void;
  onManageSquad: () => void;
  onOpenTransferMarket?: () => void;
  onReplayCeremony?: () => void;
  onNewTournament: () => void;
  onBack: () => void;
}

export const TournamentHub: React.FC<TournamentHubProps> = ({
  tournament,
  treasury = 0,
  onPlayMatch,
  onManageSquad,
  onOpenTransferMarket,
  onReplayCeremony,
  onNewTournament,
  onBack
}) => {
  const userNation = getNationById(tournament.userNationId);
  const nextMatch = getNextUserMatch(tournament);
  const sortedTable = sortStandings(tournament.standings);
  const userRow = sortedTable.find(r => r.nationId === tournament.userNationId);
  const champion = tournament.championId ? getNationById(tournament.championId) : null;

  const roundLabel =
    tournament.mode === 'league'
      ? `Round ${tournament.currentRound} of ${tournament.totalRounds}`
      : tournament.currentRound === 1
      ? 'Quarter-Finals'
      : tournament.currentRound === 2
      ? 'Semi-Finals'
      : 'Championship Final';

  const currentRoundMatches = tournament.matches.filter(
    m => m.round === tournament.currentRound
  );

  const renderCupMatchCard = (m: TournamentMatch | undefined, placeholder: string) => {
    if (!m) {
      return (
        <div className="bg-[#091a10] border border-[#1a3c27] rounded-lg px-3.5 py-3 text-xs text-[#6e947b]">
          {placeholder}
        </div>
      );
    }
    const home = getNationById(m.homeId);
    const away = getNationById(m.awayId);
    const involvesUser =
      m.homeId === tournament.userNationId || m.awayId === tournament.userNationId;

    return (
      <div
        className={`rounded-lg border px-3.5 py-2.5 ${
          involvesUser
            ? 'bg-[#123320] border-[#45c470]'
            : 'bg-[#0b2013] border-[#214a31]'
        }`}
      >
        <div className="flex items-center justify-between gap-3 py-1">
          <span
            className={`text-sm font-medium truncate inline-flex items-center gap-1.5 ${
              m.winnerId === home.id ? 'text-[#f6d66a] font-bold' : 'text-white'
            }`}
          >
            <TeamCrest nation={home} size="xs" />
            <span className="truncate">{home.name}</span>
          </span>
          <span className="font-mono-tabular text-sm font-bold text-white">
            {m.played ? m.homeScore : '-'}
          </span>
        </div>
        <div className="h-px bg-[#1b3f29] my-0.5" />
        <div className="flex items-center justify-between gap-3 py-1">
          <span
            className={`text-sm font-medium truncate inline-flex items-center gap-1.5 ${
              m.winnerId === away.id ? 'text-[#f6d66a] font-bold' : 'text-white'
            }`}
          >
            <TeamCrest nation={away} size="xs" />
            <span className="truncate">{away.name}</span>
          </span>
          <span className="font-mono-tabular text-sm font-bold text-white">
            {m.played ? m.awayScore : '-'}
          </span>
        </div>
      </div>
    );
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
            Menu
          </button>

          <div>
            <h1 className="font-display text-2xl font-bold tracking-wide text-white leading-none">
              {tournament.title ||
                (tournament.mode === 'league'
                  ? 'African League Season'
                  : 'African Championship Cup')}
            </h1>
            <p className="text-xs text-[#9bc2a7] mt-1 font-mono-tabular inline-flex items-center gap-1.5 flex-wrap">
              <TeamCrest nation={userNation} size="xs" />
              <span>
                {userNation.name} ·{' '}
                {tournament.completed ? 'Tournament Complete' : roundLabel}
                {userRow ? ` · Record ${userRow.won}W-${userRow.drawn}D-${userRow.lost}L` : ''}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-[#f6d66a]/45 bg-[#0e2718] text-xs font-mono-tabular font-bold text-[#f6d66a] whitespace-nowrap">
            <Coins className="w-4 h-4" />
            {formatCurrency(treasury)}
          </div>

          {onOpenTransferMarket && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenTransferMarket();
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#f6d66a]/50 bg-[#143320] hover:bg-[#1b462c] text-xs sm:text-sm font-semibold text-[#f6d66a] transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              Buy / Sell Players
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onManageSquad();
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg border border-[#2a5c3d] bg-[#0e2718] hover:bg-[#153823] text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="w-4 h-4 text-[#65e58b]" />
            Manage Squad
          </button>

          {nextMatch && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onPlayMatch(nextMatch);
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] text-sm font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              Play Next Match
            </button>
          )}

          {tournament.completed && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNewTournament();
              }}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#f6d66a] hover:bg-[#f9df84] text-[#08170e] text-sm font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Start New Tournament
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-[1260px] w-full mx-auto px-5 py-6 space-y-6">
        {/* Champion Banner if finished */}
        {tournament.completed && champion && (() => {
          const isClubLeague =
            tournament.division === 'club' &&
            tournament.mode === 'league' &&
            tournament.clubTier &&
            tournament.clubTier !== 'none' &&
            tournament.clubTier !== 'club_world_cup';
          const upTier = isClubLeague && tournament.clubTier && tournament.clubTier !== 'none'
            ? getNextPromotedClubTier(tournament.clubTier)
            : null;
          const downTier = isClubLeague && tournament.clubTier && tournament.clubTier !== 'none'
            ? getPrevRelegatedClubTier(tournament.clubTier)
            : null;
          const lastPlaceId = isClubLeague && sortedTable.length > 1
            ? sortedTable[sortedTable.length - 1].nationId
            : null;
          const lastPlaceClub = lastPlaceId ? getNationById(lastPlaceId) : null;
          const userWasRelegated = Boolean(downTier && lastPlaceId === tournament.userNationId);

          return (
            <div className="bg-[#11331e] border border-[#f6d66a]/70 rounded-xl px-6 py-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-[#f6d66a]/15 border border-[#f6d66a]/50 flex items-center justify-center text-[#f6d66a]">
                    <Trophy className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs text-[#f6d66a] font-semibold">
                      {tournament.mode === 'league'
                        ? 'League Champions'
                        : 'Championship Winners'}
                    </div>
                    <h2 className="font-display text-3xl font-bold text-white mt-0.5 flex items-center gap-2">
                      <TeamCrest nation={champion} size="md" />
                      <span>{champion.name}</span>
                    </h2>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-[#cce5d3]">
                  <span>
                    {champion.id === tournament.userNationId
                      ? 'You lifted the trophy!'
                      : `${champion.name} claimed the title this campaign.`}
                  </span>
                  {champion.id === tournament.userNationId && onReplayCeremony && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onReplayCeremony();
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#f6d66a] hover:bg-[#fae187] text-[#08170e] text-xs font-extrabold whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Trophy Ceremony
                    </button>
                  )}
                </div>
              </div>

              {isClubLeague && (
                <div className="pt-2.5 border-t border-[#1e4a2f] flex flex-wrap items-center gap-3 text-xs">
                  {upTier && (
                    <span className="px-2.5 py-1 rounded-md bg-[#144427] border border-[#55d480]/55 text-[#a7f3d0] font-semibold">
                      {upTier === 'club_world_cup'
                        ? `★ Club World Cup Qualifier: ${champion.name}`
                        : `↑ Promoted to ${CLUB_TIER_INFO[upTier].name}: ${champion.name}`}
                    </span>
                  )}
                  {downTier && lastPlaceClub && (
                    <span className="px-2.5 py-1 rounded-md bg-[#3a1518] border border-[#ef4444]/60 text-[#fecaca] font-semibold">
                      ↓ Relegated to {CLUB_TIER_INFO[downTier].name}: {lastPlaceClub.name}
                      {userWasRelegated ? ' (Your Club)' : ''}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Next Match Callout */}
        {nextMatch && (
          <div className="bg-[#0b2013] border border-[#285c3b] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#65e58b] font-semibold">
                Up Next · {roundLabel}
              </div>
              <div className="font-display text-2xl font-bold text-white mt-0.5 flex flex-wrap items-center gap-2">
                <TeamCrest nation={getNationById(nextMatch.homeId)} size="sm" />
                <span>{getNationById(nextMatch.homeId).name}</span>
                <span className="text-[#8cb398] text-lg">vs</span>
                <TeamCrest nation={getNationById(nextMatch.awayId)} size="sm" />
                <span>{getNationById(nextMatch.awayId).name}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onPlayMatch(nextMatch);
              }}
              className="inline-flex items-center gap-2 min-h-[44px] px-6 py-2.5 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] text-sm font-bold transition-colors whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              Kick Off Match
            </button>
          </div>
        )}

        {tournament.mode === 'league' ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* League Standings Table */}
            <section className="sm:col-span-8 bg-[#0b2013] border border-[#214a31] rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-xl font-bold text-white">
                  League Standings
                </h2>
                <span className="text-xs text-[#8cb398]">
                  Win 4 pts · Draw 2 pts · Bonus 1 pt (4+ tries / ≤7 pt loss)
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-[11px] text-[#83aa8f] border-b border-[#193824]">
                      <th className="py-2 pr-2 font-medium">#</th>
                      <th className="py-2 pr-4 font-medium">Nation</th>
                      <th className="py-2 px-2 font-medium text-right">P</th>
                      <th className="py-2 px-2 font-medium text-right">W</th>
                      <th className="py-2 px-2 font-medium text-right">D</th>
                      <th className="py-2 px-2 font-medium text-right">L</th>
                      <th className="py-2 px-2 font-medium text-right">PF</th>
                      <th className="py-2 px-2 font-medium text-right">PA</th>
                      <th className="py-2 px-2 font-medium text-right">PD</th>
                      <th className="py-2 px-2 font-medium text-right">BP</th>
                      <th className="py-2 pl-2 font-medium text-right">PTS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#15301f] text-sm font-mono-tabular">
                    {sortedTable.map((row, idx) => {
                      const n = getNationById(row.nationId);
                      const isUser = row.nationId === tournament.userNationId;
                      const pd = row.pointsFor - row.pointsAgainst;
                      const isClubLeague =
                        tournament.division === 'club' &&
                        tournament.clubTier &&
                        tournament.clubTier !== 'none' &&
                        tournament.clubTier !== 'club_world_cup';
                      const isPromoteZone = isClubLeague && idx === 0;
                      const isRelegateZone =
                        isClubLeague &&
                        tournament.clubTier !== 'club_d3' &&
                        idx === sortedTable.length - 1;
                      return (
                        <tr
                          key={row.nationId}
                          className={
                            isUser
                              ? 'bg-[#143d24] text-white'
                              : isRelegateZone
                              ? 'bg-[#281114]/70 text-[#f5d0d0]'
                              : 'text-[#d5e8da]'
                          }
                        >
                          <td className="py-3 pr-2 font-bold text-[#9bc2a7]">{idx + 1}</td>
                          <td className="py-3 pr-4 font-sans font-semibold whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <TeamCrest nation={n} size="xs" />
                              <span>{n.name}</span>
                              {isPromoteZone && (
                                <span className="px-1.5 py-0.5 rounded bg-[#144427] border border-[#55d480]/50 text-[#65e58b] text-[9px] font-bold">
                                  {tournament.clubTier === 'club_premier' ? '★ CWC' : '↑ PROM'}
                                </span>
                              )}
                              {isRelegateZone && (
                                <span className="px-1.5 py-0.5 rounded bg-[#3f1418] border border-[#ef4444]/60 text-[#fca5a5] text-[9px] font-bold">
                                  ↓ REL
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="py-3 px-2 text-right">{row.played}</td>
                          <td className="py-3 px-2 text-right">{row.won}</td>
                          <td className="py-3 px-2 text-right">{row.drawn}</td>
                          <td className="py-3 px-2 text-right">{row.lost}</td>
                          <td className="py-3 px-2 text-right">{row.pointsFor}</td>
                          <td className="py-3 px-2 text-right">{row.pointsAgainst}</td>
                          <td className="py-3 px-2 text-right">
                            {pd > 0 ? `+${pd}` : pd}
                          </td>
                          <td className="py-3 px-2 text-right text-[#9bc2a7]">
                            {row.bonusPoints}
                          </td>
                          <td className="py-3 pl-2 text-right font-bold text-[#f6d66a]">
                            {row.tablePoints}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Current Round Fixtures & Results */}
            <section className="sm:col-span-4 bg-[#0b2013] border border-[#214a31] rounded-xl p-4 sm:p-5 space-y-4">
              <h2 className="font-display text-xl font-bold text-white">
                {roundLabel} Fixtures
              </h2>
              <div className="space-y-2.5">
                {currentRoundMatches.map(m => {
                  const h = getNationById(m.homeId);
                  const a = getNationById(m.awayId);
                  const isUser =
                    m.homeId === tournament.userNationId ||
                    m.awayId === tournament.userNationId;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-lg border px-3.5 py-2.5 ${
                        isUser
                          ? 'bg-[#133822] border-[#45c470]'
                          : 'bg-[#08170e] border-[#1b3d28]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-white truncate inline-flex items-center gap-1.5">
                          <TeamCrest nation={h} size="xs" />
                          <span>{h.code} vs</span>
                          <TeamCrest nation={a} size="xs" />
                          <span>{a.code}</span>
                        </span>
                        <span className="font-mono-tabular font-bold text-[#f6d66a]">
                          {m.played ? `${m.homeScore} - ${m.awayScore}` : 'Upcoming'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {tournament.matches.some(m => m.played) && (
                <div className="pt-2 border-t border-[#193824]">
                  <h3 className="text-xs font-semibold text-[#8cb398] mb-2">
                    Recent Results
                  </h3>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {tournament.matches
                      .filter(m => m.played)
                      .slice(-6)
                      .reverse()
                      .map(m => {
                        const h = getNationById(m.homeId);
                        const a = getNationById(m.awayId);
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between text-xs text-[#b9d6c2] py-1"
                          >
                            <span className="inline-flex items-center gap-1">
                              <span>R{m.round} ·</span>
                              <TeamCrest nation={h} size="xs" />
                              <span>{h.code} vs</span>
                              <TeamCrest nation={a} size="xs" />
                              <span>{a.code}</span>
                            </span>
                            <span className="font-mono-tabular font-semibold text-white">
                              {m.homeScore} - {m.awayScore}
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Knockout Cup Bracket View */
          <section className="bg-[#0b2013] border border-[#214a31] rounded-xl p-5">
            <h2 className="font-display text-xl font-bold text-white mb-5">
              Knockout Bracket
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 items-center">
              {/* Quarter-Finals */}
              <div className="space-y-3">
                <div className="text-xs font-semibold text-[#8cb398] mb-2">
                  Quarter-Finals
                </div>
                {[0, 1, 2, 3].map(idx => (
                  <div key={idx}>
                    {renderCupMatchCard(
                      tournament.matches.filter(m => m.round === 1)[idx],
                      'Quarter-Final TBD'
                    )}
                  </div>
                ))}
              </div>

              {/* Semi-Finals */}
              <div className="space-y-10">
                <div className="text-xs font-semibold text-[#8cb398] mb-2">
                  Semi-Finals
                </div>
                {[0, 1].map(idx => (
                  <div key={idx}>
                    {renderCupMatchCard(
                      tournament.matches.filter(m => m.round === 2)[idx],
                      'Winner QF'
                    )}
                  </div>
                ))}
              </div>

              {/* Championship Final */}
              <div className="space-y-3">
                <div className="text-xs font-semibold text-[#f6d66a] mb-2">
                  Championship Final
                </div>
                {renderCupMatchCard(
                  tournament.matches.filter(m => m.round === 3)[0],
                  'Championship Finalists TBD'
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
