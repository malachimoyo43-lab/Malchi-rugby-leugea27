import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc
} from 'firebase/firestore';
import { ClubTier, KitPattern, Nation, TeamSetupConfig } from '../data/nations';
import { TournamentState } from '../data/tournament';
import { MarketPlayer } from '../data/economy';
import { TimeOfDay } from '../game/rugby3dTypes';
import { OperationType, db, handleFirestoreError } from '../firebase';

export interface CloudCareerRecord {
  matchesPlayed: number;
  matchesWon: number;
  matchesDrawn: number;
  matchesLost: number;
  triesScored: number;
  pointsFor: number;
  pointsAgainst: number;
}

export interface CloudProfilePayload {
  treasury: number;
  trophiesWon: number;
  clubTier: ClubTier;
  highestUnlockedClubTier: ClubTier;
  clubWorldCupUnlocked: boolean;
  clubDivisionOverrides: Record<string, ClubTier>;
  career: CloudCareerRecord;
  prefs: {
    homeNationId: string;
    awayNationId: string;
    matchLength: number;
    timeOfDay: TimeOfDay;
  };
}

export interface CloudLoadedState {
  profile: CloudProfilePayload | null;
  teamSetups: Record<string, TeamSetupConfig>;
  customClubs: Nation[];
  tournament: TournamentState | null;
  marketPool: MarketPlayer[] | null;
}

function canSyncUser(user: User | null): user is User {
  return Boolean(user && user.uid && user.emailVerified);
}

function sanitizeInt(val: number, min = 0, max = 2000000): number {
  return Math.max(min, Math.min(max, Math.round(Number(val) || 0)));
}

function safeId(id: string): string {
  const cleaned = (id || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || 'default';
}

function normalizeClubOverrides(raw: unknown): Record<string, ClubTier> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const validTiers: ClubTier[] = ['club_d3', 'club_d2', 'club_d1', 'club_premier', 'club_world_cup'];
  const out: Record<string, ClubTier> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 40)) {
    const cleanKey = safeId(k);
    if (typeof v === 'string' && validTiers.includes(v as ClubTier)) {
      out[cleanKey] = v as ClubTier;
    }
  }
  return out;
}

function normalizeHexColor(c: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c.toLowerCase() : fallback;
}

function sanitizeUserProfileDoc(user: User, p: CloudProfilePayload) {
  const clubTier = p.clubTier || 'club_d3';
  const highestUnlockedClubTier =
    p.highestUnlockedClubTier || (p.clubWorldCupUnlocked ? 'club_world_cup' : clubTier);
  return {
    ownerId: user.uid,
    displayName: (user.displayName || 'Rugby Manager').slice(0, 80),
    email: (user.email || 'manager@malachirugby.app').slice(0, 160),
    treasury: Math.max(0, Math.min(100000000, Math.round(p.treasury || 0))),
    trophiesWon: sanitizeInt(p.trophiesWon, 0, 10000),
    clubTier,
    highestUnlockedClubTier,
    clubWorldCupUnlocked: Boolean(p.clubWorldCupUnlocked || highestUnlockedClubTier === 'club_world_cup'),
    clubDivisionOverrides: normalizeClubOverrides(p.clubDivisionOverrides),
    career: {
      matchesPlayed: sanitizeInt(p.career.matchesPlayed, 0, 100000),
      matchesWon: sanitizeInt(p.career.matchesWon, 0, 100000),
      matchesDrawn: sanitizeInt(p.career.matchesDrawn, 0, 100000),
      matchesLost: sanitizeInt(p.career.matchesLost, 0, 100000),
      triesScored: sanitizeInt(p.career.triesScored, 0, 500000),
      pointsFor: sanitizeInt(p.career.pointsFor, 0, 2000000),
      pointsAgainst: sanitizeInt(p.career.pointsAgainst, 0, 2000000)
    },
    prefs: {
      homeNationId: safeId(p.prefs.homeNationId),
      awayNationId: safeId(p.prefs.awayNationId),
      matchLength: sanitizeInt(p.prefs.matchLength || 240, 60, 1200),
      timeOfDay: p.prefs.timeOfDay === 'day' ? ('day' as const) : ('night' as const)
    }
  };
}

export async function ensureUserProfileExists(
  user: User,
  fallbackProfile: CloudProfilePayload
): Promise<void> {
  if (!canSyncUser(user)) return;
  const profilePath = `userProfiles/${user.uid}`;
  const ref = doc(db, 'userProfiles', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...sanitizeUserProfileDoc(user, fallbackProfile),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function loadCloudSave(user: User): Promise<CloudLoadedState | null> {
  if (!canSyncUser(user)) return null;
  const uid = user.uid;
  const profilePath = `userProfiles/${uid}`;
  try {
    const profileSnap = await getDoc(doc(db, 'userProfiles', uid));
    let profile: CloudProfilePayload | null = null;
    if (profileSnap.exists()) {
      const d = profileSnap.data();
      const loadedTier = (d.clubTier as ClubTier) || 'club_d3';
      const loadedCwc = Boolean(d.clubWorldCupUnlocked);
      profile = {
        treasury: Number(d.treasury ?? 12000),
        trophiesWon: Number(d.trophiesWon ?? 0),
        clubTier: loadedTier,
        highestUnlockedClubTier:
          (d.highestUnlockedClubTier as ClubTier) || (loadedCwc ? 'club_world_cup' : loadedTier),
        clubWorldCupUnlocked: loadedCwc,
        clubDivisionOverrides: normalizeClubOverrides(d.clubDivisionOverrides),
        career: d.career,
        prefs: d.prefs
      };
    }

    const teamSetups: Record<string, TeamSetupConfig> = {};
    const squadsSnap = await getDocs(collection(db, 'userProfiles', uid, 'squads'));
    squadsSnap.forEach(sDoc => {
      const sd = sDoc.data();
      if (sd && sd.nationId && Array.isArray(sd.squad) && sd.squad.length === 20) {
        teamSetups[sd.nationId] = {
          nationId: sd.nationId,
          formation: sd.formation,
          sponsorId: sd.sponsorId,
          remainingPoints: Number(sd.remainingPoints ?? 12),
          squad: sd.squad
        };
      }
    });

    const customClubs: Nation[] = [];
    const customClubsSnap = await getDocs(collection(db, 'userProfiles', uid, 'customClubs'));
    customClubsSnap.forEach(cDoc => {
      const cd = cDoc.data();
      if (cd && cd.id && cd.name) {
        customClubs.push({
          id: String(cd.id),
          code: String(cd.code || 'CLB'),
          name: String(cd.name),
          flag: String(cd.flag || '🦁'),
          color: String(cd.color || '#15803d'),
          trimColor: String(cd.trimColor || '#facc15'),
          shortsColor: String(cd.shortsColor || '#14181f'),
          kitPattern: (cd.kitPattern as KitPattern) || 'hoops',
          rating: Number(cd.rating || 68),
          division: 'club',
          clubTier: (cd.clubTier as ClubTier) || 'club_d3',
          city: String(cd.city || 'Harare'),
          nickname: String(cd.nickname || 'XV'),
          sponsorId: String(cd.sponsorId || 'malachi_foundation'),
          isCustom: true
        });
      }
    });

    let latestTournament: TournamentState | null = null;
    let latestTime = 0;
    const tournsSnap = await getDocs(collection(db, 'userProfiles', uid, 'tournaments'));
    tournsSnap.forEach(tDoc => {
      const td = tDoc.data();
      const updatedMs = td.updatedAt?.toMillis?.() ?? 0;
      if (updatedMs >= latestTime) {
        latestTime = updatedMs;
        latestTournament = {
          id: td.id,
          mode: td.mode,
          division: td.division,
          clubTier: td.clubTier,
          title: td.title,
          userNationId: td.userNationId,
          matchLengthSeconds: Number(td.matchLengthSeconds || 240),
          participantIds: td.participantIds || [],
          currentRound: Number(td.currentRound || 1),
          totalRounds: Number(td.totalRounds || 5),
          standings: td.standings || [],
          matches: td.matches || [],
          championId: td.championId ? String(td.championId) : null,
          completed: Boolean(td.completed)
        };
      }
    });

    let marketPool: MarketPlayer[] | null = null;
    const marketSnap = await getDoc(doc(db, 'userProfiles', uid, 'market', 'pool'));
    if (marketSnap.exists()) {
      const md = marketSnap.data();
      if (Array.isArray(md.players) && md.players.length > 0) {
        marketPool = md.players as MarketPlayer[];
      }
    }

    return {
      profile,
      teamSetups,
      customClubs,
      tournament: latestTournament,
      marketPool
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }
}

export async function syncUserProfileToCloud(
  user: User | null,
  profile: CloudProfilePayload
): Promise<void> {
  if (!canSyncUser(user)) return;
  const path = `userProfiles/${user.uid}`;
  const ref = doc(db, 'userProfiles', user.uid);
  const clean = sanitizeUserProfileDoc(user, profile);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(ref, {
        displayName: clean.displayName,
        email: clean.email,
        treasury: clean.treasury,
        trophiesWon: clean.trophiesWon,
        clubTier: clean.clubTier,
        highestUnlockedClubTier: clean.highestUnlockedClubTier,
        clubWorldCupUnlocked: clean.clubWorldCupUnlocked,
        clubDivisionOverrides: clean.clubDivisionOverrides,
        career: clean.career,
        prefs: clean.prefs,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncCustomClubToCloud(
  user: User | null,
  club: Nation,
  fallbackProfile: CloudProfilePayload
): Promise<void> {
  if (!canSyncUser(user)) return;
  const clubId = safeId(club.id).slice(0, 64);
  const path = `userProfiles/${user.uid}/customClubs/${clubId}`;
  try {
    await ensureUserProfileExists(user, fallbackProfile);
    const ref = doc(db, 'userProfiles', user.uid, 'customClubs', clubId);
    const snap = await getDoc(ref);
    const tier =
      club.clubTier === 'club_d2' || club.clubTier === 'club_d1' || club.clubTier === 'club_premier'
        ? club.clubTier
        : 'club_d3';
    const payload = {
      code: String(club.code || 'CLB').toUpperCase().slice(0, 5).padEnd(2, 'X'),
      name: String(club.name || 'Custom Club').slice(0, 40),
      flag: String(club.flag || '🦁').slice(0, 12),
      color: normalizeHexColor(club.color, '#15803d'),
      trimColor: normalizeHexColor(club.trimColor, '#facc15'),
      shortsColor: normalizeHexColor(club.shortsColor, '#14181f'),
      kitPattern: (club.kitPattern || 'hoops') as KitPattern,
      rating: sanitizeInt(club.rating || 68, 55, 95),
      clubTier: tier,
      city: String(club.city || 'Harare').slice(0, 40),
      nickname: String(club.nickname || 'XV').slice(0, 40),
      sponsorId: String(club.sponsorId || 'malachi_foundation').slice(0, 64)
    };

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        id: clubId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCustomClubFromCloud(
  user: User | null,
  clubId: string
): Promise<void> {
  if (!canSyncUser(user)) return;
  const cleanId = safeId(clubId).slice(0, 64);
  const path = `userProfiles/${user.uid}/customClubs/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'userProfiles', user.uid, 'customClubs', cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncSquadSetupToCloud(
  user: User | null,
  setup: TeamSetupConfig,
  fallbackProfile: CloudProfilePayload
): Promise<void> {
  if (!canSyncUser(user)) return;
  const teamId = safeId(setup.nationId);
  const path = `userProfiles/${user.uid}/squads/${teamId}`;
  try {
    await ensureUserProfileExists(user, fallbackProfile);
    const ref = doc(db, 'userProfiles', user.uid, 'squads', teamId);
    const snap = await getDoc(ref);
    const remainingPoints = sanitizeInt(setup.remainingPoints, 0, 24);
    const sponsorId = (setup.sponsorId || 'malachi_foundation').slice(0, 64);
    const sanitizedSquad = setup.squad.slice(0, 20).map(p => ({
      ...p,
      name: String(p.name).slice(0, 60)
    }));

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        nationId: teamId,
        formation: setup.formation,
        sponsorId,
        remainingPoints,
        squad: sanitizedSquad,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(ref, {
        formation: setup.formation,
        sponsorId,
        remainingPoints,
        squad: sanitizedSquad,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncTournamentToCloud(
  user: User | null,
  t: TournamentState,
  fallbackProfile: CloudProfilePayload
): Promise<void> {
  if (!canSyncUser(user)) return;
  const tid = safeId(t.id);
  const path = `userProfiles/${user.uid}/tournaments/${tid}`;
  try {
    await ensureUserProfileExists(user, fallbackProfile);
    const ref = doc(db, 'userProfiles', user.uid, 'tournaments', tid);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        id: tid,
        mode: t.mode,
        division: t.division || 'international',
        clubTier: t.clubTier || 'none',
        title: (t.title || 'Championship').slice(0, 100),
        userNationId: safeId(t.userNationId),
        matchLengthSeconds: sanitizeInt(t.matchLengthSeconds, 60, 1200),
        participantIds: t.participantIds.map(safeId),
        currentRound: sanitizeInt(t.currentRound, 1, 12),
        totalRounds: sanitizeInt(t.totalRounds, 1, 12),
        standings: t.standings,
        matches: t.matches,
        championId: (t.championId || '').slice(0, 64),
        completed: Boolean(t.completed),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else if (!snap.data().completed) {
      await updateDoc(ref, {
        currentRound: sanitizeInt(t.currentRound, 1, 12),
        standings: t.standings,
        matches: t.matches,
        championId: (t.championId || '').slice(0, 64),
        completed: Boolean(t.completed),
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncMarketPoolToCloud(
  user: User | null,
  players: MarketPlayer[],
  fallbackProfile: CloudProfilePayload
): Promise<void> {
  if (!canSyncUser(user)) return;
  const path = `userProfiles/${user.uid}/market/pool`;
  try {
    await ensureUserProfileExists(user, fallbackProfile);
    const ref = doc(db, 'userProfiles', user.uid, 'market', 'pool');
    const snap = await getDoc(ref);
    const trimmed = players.slice(0, 24).map(mp => ({
      ...mp,
      name: String(mp.name).slice(0, 60)
    }));

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        players: trimmed,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(ref, {
        players: trimmed,
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
