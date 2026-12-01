import {
  CLUB_TIER_INFO,
  CLUB_TIER_ORDER,
  ClubTier,
  NATIONS,
  Nation,
  TeamDivision,
  ZIM_SCHOOLBOY_TEAMS,
  getClubsForTier,
  getNationById
} from './nations';

export type TournamentMode = 'league' | 'cup';

export interface LeagueStanding {
  nationId: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  bonusPoints: number;
  tablePoints: number;
}

export interface TournamentMatch {
  id: string;
  round: number; // 1..5 in league; 1=QF, 2=SF, 3=Final in cup
  homeId: string;
  awayId: string;
  homeScore: number | null;
  awayScore: number | null;
  homeTries: number;
  awayTries: number;
  played: boolean;
  winnerId: string | null;
}

export interface TournamentState {
  id: string;
  mode: TournamentMode;
  division?: TeamDivision;
  clubTier?: ClubTier | 'none';
  title?: string;
  userNationId: string;
  matchLengthSeconds: number;
  participantIds: string[];
  currentRound: number;
  totalRounds: number;
  standings: LeagueStanding[]; // Used in league mode
  matches: TournamentMatch[];
  championId: string | null;
  completed: boolean;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getNextPromotedClubTier(current: ClubTier): ClubTier | null {
  const idx = CLUB_TIER_ORDER.indexOf(current);
  if (idx < 0 || idx >= CLUB_TIER_ORDER.length - 1) return null;
  return CLUB_TIER_ORDER[idx + 1];
}

export function getPrevRelegatedClubTier(current: ClubTier): ClubTier | null {
  if (current === 'club_premier') return 'club_d1';
  if (current === 'club_d1') return 'club_d2';
  if (current === 'club_d2') return 'club_d3';
  return null;
}

function pickParticipants(
  userNationId: string,
  count: number,
  division: TeamDivision = 'international',
  clubTier: ClubTier | 'none' = 'none',
  clubDivisionOverrides: Record<string, ClubTier> = {},
  customClubs: Nation[] = []
): string[] {
  const pool =
    division === 'schoolboy'
      ? ZIM_SCHOOLBOY_TEAMS
      : division === 'club'
      ? getClubsForTier(clubTier === 'none' ? 'club_d3' : clubTier, clubDivisionOverrides, customClubs)
      : NATIONS;

  const others = shuffleArray(pool.filter(n => n.id !== userNationId));
  const picked = others.slice(0, count - 1).map(n => n.id);
  // Mix user slot among participants so bracket seeds & round-robin order change every run
  const combined = shuffleArray([userNationId, ...picked]);
  return combined.slice(0, Math.min(count, combined.length));
}

/** Circle-method round-robin schedule with reshuffled team seeding & round order */
function generateRoundRobinMatches(teamIds: string[]): TournamentMatch[] {
  const n = teamIds.length;
  const arr = shuffleArray(teamIds);
  const roundPairs: { homeId: string; awayId: string }[][] = [];
  const rounds = n - 1;

  for (let r = 0; r < rounds; r++) {
    const thisRound: { homeId: string; awayId: string }[] = [];
    for (let i = 0; i < n / 2; i++) {
      const t1 = arr[i];
      const t2 = arr[n - 1 - i];
      const swap = (r + i + Math.floor(Math.random() * 2)) % 2 === 1;
      thisRound.push({
        homeId: swap ? t2 : t1,
        awayId: swap ? t1 : t2
      });
    }
    roundPairs.push(thisRound);
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }

  const shuffledRounds = shuffleArray(roundPairs);
  const matches: TournamentMatch[] = [];
  shuffledRounds.forEach((pairs, rIdx) => {
    pairs.forEach((pair, mIdx) => {
      matches.push({
        id: `lg_r${rIdx + 1}_m${mIdx + 1}`,
        round: rIdx + 1,
        homeId: pair.homeId,
        awayId: pair.awayId,
        homeScore: null,
        awayScore: null,
        homeTries: 0,
        awayTries: 0,
        played: false,
        winnerId: null
      });
    });
  });
  return matches;
}

function generateCupBracketMatches(teamIds: string[]): TournamentMatch[] {
  const shuffled = shuffleArray(teamIds);
  const pairs: [string, string][] = [
    [shuffled[0], shuffled[7]],
    [shuffled[3], shuffled[4]],
    [shuffled[1], shuffled[6]],
    [shuffled[2], shuffled[5]]
  ];
  return pairs.map(([homeId, awayId], i) => ({
    id: `cup_r1_m${i + 1}`,
    round: 1,
    homeId,
    awayId,
    homeScore: null,
    awayScore: null,
    homeTries: 0,
    awayTries: 0,
    played: false,
    winnerId: null
  }));
}

export function createTournament(
  mode: TournamentMode,
  userNationId: string,
  matchLengthSeconds: number,
  division: TeamDivision = 'international',
  clubTier: ClubTier | 'none' = division === 'club' ? 'club_d3' : 'none',
  clubDivisionOverrides: Record<string, ClubTier> = {},
  customClubs: Nation[] = []
): TournamentState {
  const effectiveClubTier: ClubTier | 'none' = division === 'club' ? (clubTier === 'none' ? 'club_d3' : clubTier) : 'none';
  const count = mode === 'league' ? 6 : 8;
  const participantIds = pickParticipants(
    userNationId,
    count,
    division,
    effectiveClubTier,
    clubDivisionOverrides,
    customClubs
  );

  const standings: LeagueStanding[] = participantIds.map(id => ({
    nationId: id,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    bonusPoints: 0,
    tablePoints: 0
  }));

  const matches =
    mode === 'league'
      ? generateRoundRobinMatches(participantIds)
      : generateCupBracketMatches(participantIds);

  let title = '';
  if (division === 'schoolboy') {
    title = mode === 'league' ? 'Zimbabwe Schoolboy League' : 'Zimbabwe Schools Championship Cup';
  } else if (division === 'club') {
    if (effectiveClubTier === 'club_world_cup') {
      title = mode === 'league' ? 'Club World Cup League' : 'Club World Cup Championship';
    } else {
      const tierName = CLUB_TIER_INFO[effectiveClubTier as ClubTier].name;
      title = mode === 'league' ? `Club ${tierName} League` : `Club ${tierName} Cup`;
    }
  } else {
    title = mode === 'league' ? 'African League Season' : 'African Championship Cup';
  }

  return {
    id: `tourn_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    mode,
    division,
    clubTier: effectiveClubTier,
    title,
    userNationId,
    matchLengthSeconds,
    participantIds,
    currentRound: 1,
    totalRounds: mode === 'league' ? Math.max(1, participantIds.length - 1) : 3,
    standings,
    matches,
    championId: null,
    completed: false
  };
}

export interface ClubLeagueMovementResult {
  nextOverrides: Record<string, ClubTier>;
  promotedClubId: string | null;
  promotedToTier: ClubTier | null;
  relegatedClubId: string | null;
  relegatedToTier: ClubTier | null;
  userPromotedToTier: ClubTier | null;
  userRelegatedToTier: ClubTier | null;
  qualifiedForCwc: boolean;
}

export function resolveClubLeaguePromotionAndRelegation(
  completedLeague: TournamentState,
  currentOverrides: Record<string, ClubTier> = {},
  customClubs: Nation[] = []
): ClubLeagueMovementResult {
  const nextOverrides: Record<string, ClubTier> = { ...currentOverrides };
  const empty: ClubLeagueMovementResult = {
    nextOverrides,
    promotedClubId: null,
    promotedToTier: null,
    relegatedClubId: null,
    relegatedToTier: null,
    userPromotedToTier: null,
    userRelegatedToTier: null,
    qualifiedForCwc: false
  };

  if (
    completedLeague.division !== 'club' ||
    completedLeague.mode !== 'league' ||
    !completedLeague.completed ||
    !completedLeague.clubTier ||
    completedLeague.clubTier === 'none' ||
    completedLeague.clubTier === 'club_world_cup'
  ) {
    return empty;
  }

  const tier = completedLeague.clubTier;
  const sorted = sortStandings(completedLeague.standings);
  if (sorted.length < 2) return empty;

  const champId = sorted[0].nationId;
  const lastId = sorted[sorted.length - 1].nationId;
  const userId = completedLeague.userNationId;

  let promotedToTier: ClubTier | null = null;
  let relegatedToTier: ClubTier | null = null;
  let userPromotedToTier: ClubTier | null = null;
  let userRelegatedToTier: ClubTier | null = null;
  let qualifiedForCwc = false;

  // 1. Champion promotion (D3->D2, D2->D1, D1->Premier, Premier->CWC qualification)
  if (tier === 'club_premier') {
    if (champId === userId) {
      qualifiedForCwc = true;
      userPromotedToTier = 'club_world_cup';
    }
    promotedToTier = 'club_world_cup';
  } else {
    const upTier = getNextPromotedClubTier(tier);
    if (upTier && upTier !== 'club_world_cup') {
      nextOverrides[champId] = upTier;
      promotedToTier = upTier;
      if (champId === userId) {
        userPromotedToTier = upTier;
      }

      // Balance lower tiers without disturbing Premier League clubs until Premier plays
      if (upTier !== 'club_premier') {
        const upPool = getClubsForTier(upTier, nextOverrides, customClubs)
          .filter(c => c.id !== champId && c.id !== userId)
          .sort((a, b) => a.rating - b.rating);
        if (upPool[0]) {
          nextOverrides[upPool[0].id] = tier;
        }
      }
    }
  }

  // 2. Last-place relegation (Premier->D1, D1->D2, D2->D3; D3 has no lower tier)
  const downTier = getPrevRelegatedClubTier(tier);
  if (downTier && lastId !== champId) {
    nextOverrides[lastId] = downTier;
    relegatedToTier = downTier;
    if (lastId === userId) {
      userRelegatedToTier = downTier;
    }

    // Bring up top-rated AI club from lower division so current tier maintains >= 8 teams
    const lowerPool = getClubsForTier(downTier, nextOverrides, customClubs)
      .filter(c => c.id !== lastId && c.id !== userId)
      .sort((a, b) => b.rating - a.rating);
    if (lowerPool[0]) {
      nextOverrides[lowerPool[0].id] = tier;
    }
  }

  return {
    nextOverrides,
    promotedClubId: champId,
    promotedToTier,
    relegatedClubId: downTier && lastId !== champId ? lastId : null,
    relegatedToTier,
    userPromotedToTier,
    userRelegatedToTier,
    qualifiedForCwc
  };
}

function simulateAIMatchResult(
  homeId: string,
  awayId: string,
  allowDraw: boolean
): { homeScore: number; awayScore: number; homeTries: number; awayTries: number } {
  const h = getNationById(homeId);
  const a = getNationById(awayId);
  const diff = (h.rating - a.rating) / 14;

  const hTries = Math.max(0, Math.round(1.8 + diff + (Math.random() - 0.4) * 3.2));
  const aTries = Math.max(0, Math.round(1.8 - diff + (Math.random() - 0.4) * 3.2));

  let hConv = 0;
  for (let i = 0; i < hTries; i++) if (Math.random() < h.rating / 115) hConv++;
  let aConv = 0;
  for (let i = 0; i < aTries; i++) if (Math.random() < a.rating / 115) aConv++;

  let homeScore = hTries * 5 + hConv * 2;
  let awayScore = aTries * 5 + aConv * 2;

  if (!allowDraw && homeScore === awayScore) {
    if (h.rating + Math.random() * 8 >= a.rating + Math.random() * 8) {
      homeScore += 5;
    } else {
      awayScore += 5;
    }
  }
  return { homeScore, awayScore, homeTries: hTries, awayTries: aTries };
}

export function sortStandings(standings: LeagueStanding[]): LeagueStanding[] {
  return [...standings].sort((a, b) => {
    if (b.tablePoints !== a.tablePoints) return b.tablePoints - a.tablePoints;
    const pdA = a.pointsFor - a.pointsAgainst;
    const pdB = b.pointsFor - b.pointsAgainst;
    if (pdB !== pdA) return pdB - pdA;
    return b.pointsFor - a.pointsFor;
  });
}

function applyMatchToStandings(
  standings: LeagueStanding[],
  match: TournamentMatch
): LeagueStanding[] {
  if (match.homeScore === null || match.awayScore === null) return standings;
  const hs = match.homeScore;
  const as = match.awayScore;

  return standings.map(row => {
    if (row.nationId !== match.homeId && row.nationId !== match.awayId) return row;
    const isHome = row.nationId === match.homeId;
    const myScore = isHome ? hs : as;
    const oppScore = isHome ? as : hs;
    const myTries = isHome ? match.homeTries : match.awayTries;

    const won = myScore > oppScore ? 1 : 0;
    const drawn = myScore === oppScore ? 1 : 0;
    const lost = myScore < oppScore ? 1 : 0;

    // Rugby Union bonus points: 4+ tries (1 BP) + losing by <= 7 points (1 BP)
    let bp = 0;
    if (myTries >= 4) bp += 1;
    if (lost === 1 && oppScore - myScore <= 7) bp += 1;

    const pts = won * 4 + drawn * 2 + bp;

    return {
      ...row,
      played: row.played + 1,
      won: row.won + won,
      drawn: row.drawn + drawn,
      lost: row.lost + lost,
      pointsFor: row.pointsFor + myScore,
      pointsAgainst: row.pointsAgainst + oppScore,
      bonusPoints: row.bonusPoints + bp,
      tablePoints: row.tablePoints + pts
    };
  });
}

export function getNextUserMatch(t: TournamentState): TournamentMatch | null {
  if (t.completed) return null;
  return (
    t.matches.find(
      m =>
        m.round === t.currentRound &&
        !m.played &&
        (m.homeId === t.userNationId || m.awayId === t.userNationId)
    ) || null
  );
}

export function recordTournamentMatchResult(
  t: TournamentState,
  matchId: string,
  homeScore: number,
  awayScore: number,
  homeTries: number,
  awayTries: number
): TournamentState {
  let updatedMatches = t.matches.map(m => {
    if (m.id !== matchId) return m;
    let finalHome = homeScore;
    let finalAway = awayScore;
    // In Knockout Cup, resolve ties with extra-time golden try if somehow tied
    if (t.mode === 'cup' && finalHome === finalAway) {
      const userIsHome = m.homeId === t.userNationId;
      if (userIsHome) finalHome += 5;
      else finalAway += 5;
    }
    const winnerId =
      finalHome > finalAway ? m.homeId : finalAway > finalHome ? m.awayId : null;
    return {
      ...m,
      homeScore: finalHome,
      awayScore: finalAway,
      homeTries,
      awayTries,
      played: true,
      winnerId
    };
  });

  // Simulate any remaining AI matches in currentRound
  updatedMatches = updatedMatches.map(m => {
    if (m.round !== t.currentRound || m.played) return m;
    const sim = simulateAIMatchResult(m.homeId, m.awayId, t.mode === 'league');
    const winnerId =
      sim.homeScore > sim.awayScore
        ? m.homeId
        : sim.awayScore > sim.homeScore
        ? m.awayId
        : null;
    return {
      ...m,
      ...sim,
      played: true,
      winnerId
    };
  });

  // Recompute standings cleanly for league mode
  let updatedStandings = t.standings.map(s => ({
    ...s,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    bonusPoints: 0,
    tablePoints: 0
  }));

  updatedMatches
    .filter(m => m.played)
    .forEach(m => {
      updatedStandings = applyMatchToStandings(updatedStandings, m);
    });

  if (t.mode === 'league') {
    const allDone = t.currentRound >= t.totalRounds;
    const sorted = sortStandings(updatedStandings);
    return {
      ...t,
      matches: updatedMatches,
      standings: sorted,
      currentRound: allDone ? t.currentRound : t.currentRound + 1,
      completed: allDone,
      championId: allDone ? sorted[0]?.nationId ?? null : null
    };
  }

  // Cup mode: check if user was knocked out or if round advances
  const roundMatches = updatedMatches.filter(m => m.round === t.currentRound);
  const userMatch = roundMatches.find(
    m => m.homeId === t.userNationId || m.awayId === t.userNationId
  );
  const userEliminated = userMatch ? userMatch.winnerId !== t.userNationId : false;

  if (t.currentRound >= t.totalRounds) {
    const finalMatch = roundMatches[0];
    return {
      ...t,
      matches: updatedMatches,
      standings: updatedStandings,
      completed: true,
      championId: finalMatch?.winnerId ?? null
    };
  }

  // Generate next knockout round pairings
  const nextRound = t.currentRound + 1;
  const nextMatches: TournamentMatch[] = [];
  for (let i = 0; i < roundMatches.length; i += 2) {
    const m1 = roundMatches[i];
    const m2 = roundMatches[i + 1];
    if (m1?.winnerId && m2?.winnerId) {
      nextMatches.push({
        id: `cup_r${nextRound}_m${i / 2 + 1}`,
        round: nextRound,
        homeId: m1.winnerId,
        awayId: m2.winnerId,
        homeScore: null,
        awayScore: null,
        homeTries: 0,
        awayTries: 0,
        played: false,
        winnerId: null
      });
    }
  }

  let allMatches = [...updatedMatches, ...nextMatches];
  let completed = false;
  let championId: string | null = null;
  let currentRound = nextRound;

  // If user was eliminated, fast-forward remaining cup rounds so bracket completes cleanly!
  if (userEliminated) {
    let simRound = nextRound;
    while (simRound <= t.totalRounds) {
      allMatches = allMatches.map(m => {
        if (m.round !== simRound || m.played) return m;
        const sim = simulateAIMatchResult(m.homeId, m.awayId, false);
        const winnerId = sim.homeScore > sim.awayScore ? m.homeId : m.awayId;
        return { ...m, ...sim, played: true, winnerId };
      });
      const doneInRound = allMatches.filter(m => m.round === simRound);
      if (simRound < t.totalRounds) {
        const nr = simRound + 1;
        for (let i = 0; i < doneInRound.length; i += 2) {
          const m1 = doneInRound[i];
          const m2 = doneInRound[i + 1];
          if (m1?.winnerId && m2?.winnerId) {
            allMatches.push({
              id: `cup_r${nr}_m${i / 2 + 1}`,
              round: nr,
              homeId: m1.winnerId,
              awayId: m2.winnerId,
              homeScore: null,
              awayScore: null,
              homeTries: 0,
              awayTries: 0,
              played: false,
              winnerId: null
            });
          }
        }
      } else {
        championId = doneInRound[0]?.winnerId ?? null;
      }
      simRound++;
    }
    currentRound = t.totalRounds;
    completed = true;
  }

  return {
    ...t,
    matches: allMatches,
    standings: updatedStandings,
    currentRound,
    completed,
    championId
  };
}
