import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Cloud,
  Coins,
  Gamepad2,
  LogIn,
  LogOut,
  Maximize2,
  Moon,
  Music,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  SkipForward,
  Smartphone,
  Sparkles,
  Sun,
  Trophy,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  CLUB_TIER_INFO,
  CLUB_TIER_ORDER,
  ClubTier,
  NATIONS,
  Nation,
  RAINBOW_NATION_26,
  SPONSORS,
  SquadPlayer,
  TeamSetupConfig,
  ZIM_CLUB_TEAMS,
  ZIM_SCHOOLBOY_TEAMS,
  createDefaultTeamSetup,
  getMatchLevelConfig,
  getNationById,
  getTeamOverallRating,
  getTeamSponsor,
  resolveMatchKits,
  setRegisteredCustomClubs
} from './data/nations';
import {
  TournamentMatch,
  TournamentMode,
  TournamentState,
  createTournament,
  getNextPromotedClubTier,
  getNextUserMatch,
  recordTournamentMatchResult,
  resolveClubLeaguePromotionAndRelegation
} from './data/tournament';
import {
  INITIAL_TREASURY,
  MarketPlayer,
  MatchRewardBreakdown,
  SCOUT_REFRESH_COST,
  computeMatchMonetaryReward,
  createAcademyReplacement,
  formatCurrency,
  generateTransferMarketPool,
  getChampionPrizeForTournament,
  getPlayerMarketValue,
  getPlayerSellValue
} from './data/economy';
import { HOME_TRACKS, soundEngine } from './audio/soundEngine';
import { Rugby3DEngine } from './game/rugby3dEngine';
import {
  AttackPlay,
  CameraPreset,
  DefenseSystem,
  HudSnapshot,
  MatchStats,
  TimeOfDay
} from './game/rugby3dTypes';
import { PitchCanvas3D } from './components/PitchCanvas3D';
import { RugbyNationsControls } from './components/RugbyNationsControls';
import { SquadManager } from './components/SquadManager';
import { TournamentHub } from './components/TournamentHub';
import { ZimbabweRugbyHub } from './components/ZimbabweRugbyHub';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TrophyCeremonyModal } from './components/TrophyCeremonyModal';
import { TransferMarketModal } from './components/TransferMarketModal';
import { CreateClubModal } from './components/CreateClubModal';
import { TeamCrest } from './components/TeamCrest';
import { auth, signInWithGoogle, signOutFirebase } from './firebase';
import {
  CloudProfilePayload,
  deleteCustomClubFromCloud,
  loadCloudSave,
  syncCustomClubToCloud,
  syncMarketPoolToCloud,
  syncSquadSetupToCloud,
  syncTournamentToCloud,
  syncUserProfileToCloud
} from './services/cloudSave';

type GameScreenState = 'TITLE_MENU' | 'SQUAD_MANAGER' | 'TOURNAMENT_HUB' | 'ZIMBABWE_HUB' | 'PLAYING';
type PlayMode = 'quick' | 'league' | 'cup';

const STORAGE_KEYS = {
  teamSetups: 'mlr_team_setups_v1',
  tournament: 'mlr_active_tournament_v1',
  trophies: 'mlr_trophies_won_v1',
  prefs: 'mlr_prefs_v1',
  career: 'mlr_career_v1',
  treasury: 'mlr_treasury_v1',
  marketPool: 'mlr_market_pool_v1',
  clubTier: 'mlr_club_tier_v1',
  highestUnlockedClubTier: 'mlr_highest_club_tier_v1',
  clubWorldCupUnlocked: 'mlr_cwc_unlocked_v1',
  clubDivisionOverrides: 'mlr_club_div_overrides_v1',
  customClubs: 'mlr_custom_clubs_v1'
};

export interface CareerRecord {
  matchesPlayed: number;
  matchesWon: number;
  matchesDrawn: number;
  matchesLost: number;
  triesScored: number;
  pointsFor: number;
  pointsAgainst: number;
}

interface SavedPrefs {
  homeNationId?: string;
  awayNationId?: string;
  matchLength?: number;
}

const DEFAULT_CAREER: CareerRecord = {
  matchesPlayed: 0,
  matchesWon: 0,
  matchesDrawn: 0,
  matchesLost: 0,
  triesScored: 0,
  pointsFor: 0,
  pointsAgainst: 0
};

const STADIUM_BACKDROP_SRC = '/src/assets/images/stadium_floodlit_backdrop_1795981259561.jpg';

function loadSavedPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.prefs);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function loadSavedCareer(): CareerRecord {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.career);
    if (raw) return { ...DEFAULT_CAREER, ...JSON.parse(raw) };
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_CAREER;
}

function loadSavedSetups(): Record<string, TeamSetupConfig> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.teamSetups);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function loadSavedTournament(): TournamentState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.tournament);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function loadTrophiesCount(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.trophies);
    return raw ? Math.max(0, Number(raw) || 0) : 0;
  } catch {
    return 0;
  }
}

function loadSavedTreasury(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.treasury);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return INITIAL_TREASURY;
}

function loadSavedMarketPool(): MarketPlayer[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.marketPool);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return generateTransferMarketPool(1);
}

function isValidClubTier(val: unknown): val is ClubTier {
  return (
    val === 'club_d3' ||
    val === 'club_d2' ||
    val === 'club_d1' ||
    val === 'club_premier' ||
    val === 'club_world_cup'
  );
}

function loadSavedClubTier(): ClubTier {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.clubTier);
    if (isValidClubTier(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'club_d3';
}

function loadSavedCwcUnlocked(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.clubWorldCupUnlocked) === 'true';
  } catch {
    return false;
  }
}

function loadSavedHighestUnlockedTier(): ClubTier {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.highestUnlockedClubTier);
    if (isValidClubTier(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return loadSavedCwcUnlocked() ? 'club_world_cup' : loadSavedClubTier();
}

function loadSavedClubOverrides(): Record<string, ClubTier> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.clubDivisionOverrides);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, ClubTier> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (isValidClubTier(v)) {
            out[k] = v;
          }
        }
        return out;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function loadSavedCustomClubs(): Nation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.customClubs);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clubs: Nation[] = parsed
          .filter(c => c && typeof c.id === 'string' && typeof c.name === 'string')
          .map(c => ({ ...c, division: 'club' as const, isCustom: true }));
        setRegisteredCustomClubs(clubs);
        return clubs;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

interface CeremonyData {
  tournament: TournamentState;
  championPrize: number;
  promotedToTier?: ClubTier | null;
  qualifiedForCwc?: boolean;
}

export default function App() {
  const initialPrefs = useMemo(() => loadSavedPrefs(), []);
  const [screen, setScreen] = useState<GameScreenState>('TITLE_MENU');
  const [squadReturnScreen, setSquadReturnScreen] = useState<'TITLE_MENU' | 'TOURNAMENT_HUB' | 'ZIMBABWE_HUB'>('TITLE_MENU');
  const [managedCustomTeamId, setManagedCustomTeamId] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<PlayMode>('quick');
  const [homeNationId, setHomeNationId] = useState<string>(initialPrefs.homeNationId || 'zim');
  const [awayNationId, setAwayNationId] = useState<string>(
    initialPrefs.awayNationId && initialPrefs.awayNationId !== (initialPrefs.homeNationId || 'zim')
      ? initialPrefs.awayNationId
      : (initialPrefs.homeNationId || 'zim') === 'rsa'
      ? 'zim'
      : 'rsa'
  );
  const [domesticMatchPair, setDomesticMatchPair] = useState<{ homeId: string; awayId: string } | null>(null);
  const [matchLength, setMatchLength] = useState<number>(initialPrefs.matchLength || 240);

  const [teamSetups, setTeamSetups] = useState<Record<string, TeamSetupConfig>>(loadSavedSetups);
  const [tournament, setTournament] = useState<TournamentState | null>(loadSavedTournament);
  const [activeTournamentMatch, setActiveTournamentMatch] = useState<TournamentMatch | null>(null);
  const [trophiesWon, setTrophiesWon] = useState<number>(loadTrophiesCount);
  const [career, setCareer] = useState<CareerRecord>(loadSavedCareer);
  const [treasury, setTreasury] = useState<number>(loadSavedTreasury);
  const [clubTier, setClubTier] = useState<ClubTier>(loadSavedClubTier);
  const [highestUnlockedClubTier, setHighestUnlockedClubTier] = useState<ClubTier>(
    loadSavedHighestUnlockedTier
  );
  const [clubWorldCupUnlocked, setClubWorldCupUnlocked] = useState<boolean>(loadSavedCwcUnlocked);
  const [clubDivisionOverrides, setClubDivisionOverrides] = useState<Record<string, ClubTier>>(
    loadSavedClubOverrides
  );
  const [customClubs, setCustomClubs] = useState<Nation[]>(loadSavedCustomClubs);
  const [createClubModalOpen, setCreateClubModalOpen] = useState<boolean>(false);
  const [editingCustomClub, setEditingCustomClub] = useState<Nation | null>(null);
  const [preferredHubClubId, setPreferredHubClubId] = useState<string | null>(null);
  const [seasonMovementNotice, setSeasonMovementNotice] = useState<string | null>(null);
  const [marketPool, setMarketPool] = useState<MarketPlayer[]>(loadSavedMarketPool);
  const [transferTargetNationId, setTransferTargetNationId] = useState<string | null>(null);
  const [lastMatchReward, setLastMatchReward] = useState<MatchRewardBreakdown | null>(null);
  const [pendingCeremony, setPendingCeremony] = useState<CeremonyData | null>(null);
  const [ceremonyModal, setCeremonyModal] = useState<CeremonyData | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const cloudHydratedRef = useRef<boolean>(false);

  const [muted, setMuted] = useState<boolean>(false);
  const [backdropError, setBackdropError] = useState<boolean>(false);
  const [homeMusicPlaying, setHomeMusicPlaying] = useState<boolean>(false);
  const [homeTrackIdx, setHomeTrackIdx] = useState<number>(0);
  const [aiChantText, setAiChantText] = useState<string | null>(null);
  const [aiChantError, setAiChantError] = useState<string | null>(null);
  const [aiChantLoading, setAiChantLoading] = useState<boolean>(false);

  // Match state
  const [matchSeed, setMatchSeed] = useState<number>(1);
  const [paused, setPaused] = useState<boolean>(false);
  const [fullTimeStats, setFullTimeStats] = useState<MatchStats | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('action_chase');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(() => {
    try {
      const saved = localStorage.getItem('mlr_time_of_day_v1');
      return saved === 'day' ? 'day' : 'night';
    } catch {
      return 'night';
    }
  });
  const [showTouchControls, setShowTouchControls] = useState<boolean>(true);
  const [isPortraitMobile, setIsPortraitMobile] = useState<boolean>(false);

  const toggleTimeOfDay = useCallback((next?: TimeOfDay) => {
    soundEngine.playClick();
    setTimeOfDay(prev => {
      const target = next || (prev === 'day' ? 'night' : 'day');
      try {
        localStorage.setItem('mlr_time_of_day_v1', target);
      } catch {
        // Ignore storage errors
      }
      return target;
    });
  }, []);

  const [hud, setHud] = useState<HudSnapshot>({
    homeScore: 0,
    awayScore: 0,
    clockText: '00:00',
    half: 1,
    phase: 'OPEN_PLAY',
    phaseCount: 1,
    possessionPct: 50,
    advantageText: null,
    attackPlay: 'pod_crash',
    defenseSystem: 'drift_wall',
    tackleMode: 'wrap',
    fieldZoneLabel: 'OWN HALF',
    offsideWarning: false,
    statusText: 'KICK OFF! DRIVE TOWARD THE TRY LINE!',
    refereeCall: null,
    controlledLabel: '#10 · Fly-Half',
    userPossession: 'ATTACK',
    attackDirection: 'RIGHT',
    actionHint: '',
    conversionActive: false,
    conversionTeam: 0,
    conversionSweetWidth: 30,
    conversionMeter: 15,
    setPiecePrompt: null,
    setPieceProgress: 50,
    competeAvailable: false,
    penaltyTeam: null,
    penaltyInGoalRange: false,
    kickoffTeam: 0,
    kickoffIsDropOut: false,
    lineoutTeam: 0,
    lineoutStage: null,
    lineoutTarget: null,
    ruckControlPct: 58,
    ruckAttackingTeam: 0,
    canScoreTry: false,
    inGoalArea: false
  });

  const engineRef = useRef<Rugby3DEngine | null>(null);
  const staminaBarRef = useRef<HTMLDivElement | null>(null);
  const staminaTextRef = useRef<HTMLSpanElement | null>(null);

  const currentCloudProfile = useMemo<CloudProfilePayload>(
    () => ({
      treasury,
      trophiesWon,
      clubTier,
      highestUnlockedClubTier,
      clubWorldCupUnlocked,
      clubDivisionOverrides,
      career,
      prefs: {
        homeNationId,
        awayNationId,
        matchLength,
        timeOfDay
      }
    }),
    [
      treasury,
      trophiesWon,
      clubTier,
      highestUnlockedClubTier,
      clubWorldCupUnlocked,
      clubDivisionOverrides,
      career,
      homeNationId,
      awayNationId,
      matchLength,
      timeOfDay
    ]
  );

  const cloudProfileRef = useRef<CloudProfilePayload>(currentCloudProfile);
  cloudProfileRef.current = currentCloudProfile;

  // Firebase Auth listener & cloud save hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async user => {
      setFirebaseUser(user);
      if (!user || !user.emailVerified) {
        cloudHydratedRef.current = false;
        return;
      }
      try {
        const saved = await loadCloudSave(user);
        if (saved?.profile) {
          setTreasury(saved.profile.treasury);
          setTrophiesWon(saved.profile.trophiesWon);
          setClubTier(saved.profile.clubTier);
          setHighestUnlockedClubTier(
            saved.profile.highestUnlockedClubTier ||
              (saved.profile.clubWorldCupUnlocked ? 'club_world_cup' : saved.profile.clubTier)
          );
          setClubWorldCupUnlocked(saved.profile.clubWorldCupUnlocked);
          if (saved.profile.clubDivisionOverrides) {
            setClubDivisionOverrides(saved.profile.clubDivisionOverrides);
          }
          if (saved.profile.career) setCareer(saved.profile.career);
          if (saved.profile.prefs) {
            if (saved.profile.prefs.homeNationId) setHomeNationId(saved.profile.prefs.homeNationId);
            if (saved.profile.prefs.awayNationId) setAwayNationId(saved.profile.prefs.awayNationId);
            if (saved.profile.prefs.matchLength) setMatchLength(saved.profile.prefs.matchLength);
            if (saved.profile.prefs.timeOfDay) setTimeOfDay(saved.profile.prefs.timeOfDay);
          }
        } else {
          await syncUserProfileToCloud(user, cloudProfileRef.current);
        }
        if (saved?.customClubs && saved.customClubs.length > 0) {
          setCustomClubs(prev => {
            const map = new Map<string, Nation>();
            prev.forEach(c => map.set(c.id, c));
            saved.customClubs.forEach(c => map.set(c.id, { ...c, division: 'club', isCustom: true }));
            const merged = Array.from(map.values());
            setRegisteredCustomClubs(merged);
            try {
              localStorage.setItem(STORAGE_KEYS.customClubs, JSON.stringify(merged));
            } catch {
              // Ignore
            }
            return merged;
          });
        }
        if (saved && Object.keys(saved.teamSetups).length > 0) {
          setTeamSetups(prev => {
            const merged = { ...prev, ...saved.teamSetups };
            try {
              localStorage.setItem(STORAGE_KEYS.teamSetups, JSON.stringify(merged));
            } catch {
              // Ignore
            }
            return merged;
          });
        }
        if (saved?.tournament) {
          setTournament(saved.tournament);
          try {
            localStorage.setItem(STORAGE_KEYS.tournament, JSON.stringify(saved.tournament));
          } catch {
            // Ignore
          }
        }
        if (saved?.marketPool && saved.marketPool.length > 0) {
          setMarketPool(saved.marketPool);
        }
        cloudHydratedRef.current = true;
        setCloudNotice('Cloud progress synced');
      } catch {
        setCloudNotice('Saved locally (cloud sync unavailable)');
      }
    });
    return () => unsub();
  }, []);

  // Auto-sync user profile to Firestore when signed in & hydrated
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !cloudHydratedRef.current) return;
    const t = window.setTimeout(() => {
      void syncUserProfileToCloud(firebaseUser, currentCloudProfile).catch(() => {});
    }, 650);
    return () => window.clearTimeout(t);
  }, [firebaseUser, currentCloudProfile]);

  const handleCloudAuthClick = useCallback(async () => {
    soundEngine.playClick();
    setAuthBusy(true);
    try {
      if (firebaseUser) {
        await signOutFirebase();
        setCloudNotice('Signed out');
      } else {
        await signInWithGoogle();
      }
    } catch {
      setCloudNotice('Sign-in cancelled');
    } finally {
      setAuthBusy(false);
    }
  }, [firebaseUser]);

  const getTeamSetup = useCallback(
    (nationId: string): TeamSetupConfig => {
      return teamSetups[nationId] || createDefaultTeamSetup(nationId);
    },
    [teamSetups]
  );

  const updateTeamSetup = useCallback(
    (next: TeamSetupConfig) => {
      setTeamSetups(prev => {
        const updated = { ...prev, [next.nationId]: next };
        try {
          localStorage.setItem(STORAGE_KEYS.teamSetups, JSON.stringify(updated));
        } catch {
          // Ignore storage errors
        }
        return updated;
      });
      if (firebaseUser && firebaseUser.emailVerified) {
        void syncSquadSetupToCloud(firebaseUser, next, cloudProfileRef.current).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const persistTournament = useCallback(
    (next: TournamentState | null) => {
      setTournament(next);
      try {
        if (next) {
          localStorage.setItem(STORAGE_KEYS.tournament, JSON.stringify(next));
        } else {
          localStorage.removeItem(STORAGE_KEYS.tournament);
        }
      } catch {
        // Ignore storage errors
      }
      if (next && firebaseUser && firebaseUser.emailVerified) {
        void syncTournamentToCloud(firebaseUser, next, cloudProfileRef.current).catch(() => {});
      }
    },
    [firebaseUser]
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.prefs,
        JSON.stringify({ homeNationId, awayNationId, matchLength })
      );
    } catch {
      // Ignore storage errors
    }
  }, [homeNationId, awayNationId, matchLength]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.treasury, String(treasury));
    } catch {
      // Ignore storage errors
    }
  }, [treasury]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.clubTier, clubTier);
    } catch {
      // Ignore storage errors
    }
  }, [clubTier]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.highestUnlockedClubTier, highestUnlockedClubTier);
    } catch {
      // Ignore storage errors
    }
  }, [highestUnlockedClubTier]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.clubWorldCupUnlocked, String(clubWorldCupUnlocked));
    } catch {
      // Ignore storage errors
    }
  }, [clubWorldCupUnlocked]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.clubDivisionOverrides, JSON.stringify(clubDivisionOverrides));
    } catch {
      // Ignore storage errors
    }
  }, [clubDivisionOverrides]);

  useEffect(() => {
    setRegisteredCustomClubs(customClubs);
    try {
      localStorage.setItem(STORAGE_KEYS.customClubs, JSON.stringify(customClubs));
    } catch {
      // Ignore storage errors
    }
  }, [customClubs]);

  const handleSaveCustomClub = useCallback(
    (club: Nation, isEdit: boolean) => {
      const normalized: Nation = { ...club, division: 'club', isCustom: true };
      setCustomClubs(prev => {
        const exists = prev.some(c => c.id === normalized.id);
        const next = exists
          ? prev.map(c => (c.id === normalized.id ? normalized : c))
          : [normalized, ...prev];
        setRegisteredCustomClubs(next);
        try {
          localStorage.setItem(STORAGE_KEYS.customClubs, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });

      const existingSetup = teamSetups[normalized.id];
      const nextSetup = existingSetup
        ? { ...existingSetup, sponsorId: normalized.sponsorId || existingSetup.sponsorId }
        : createDefaultTeamSetup(normalized.id);
      updateTeamSetup(nextSetup);

      if (isEdit && normalized.clubTier && normalized.clubTier !== 'club_world_cup') {
        setClubDivisionOverrides(prev => {
          if (!prev[normalized.id]) return prev;
          const updated = { ...prev };
          delete updated[normalized.id];
          return updated;
        });
      }

      if (normalized.clubTier) {
        setClubTier(normalized.clubTier);
      }
      setPreferredHubClubId(normalized.id);
      setCreateClubModalOpen(false);
      setEditingCustomClub(null);
      setScreen('ZIMBABWE_HUB');

      if (firebaseUser && firebaseUser.emailVerified) {
        void syncCustomClubToCloud(firebaseUser, normalized, cloudProfileRef.current).catch(() => {});
      }
    },
    [teamSetups, updateTeamSetup, firebaseUser]
  );

  const handleDeleteCustomClub = useCallback(
    (clubId: string) => {
      setCustomClubs(prev => {
        const next = prev.filter(c => c.id !== clubId);
        setRegisteredCustomClubs(next);
        try {
          localStorage.setItem(STORAGE_KEYS.customClubs, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      setClubDivisionOverrides(prev => {
        if (!prev[clubId]) return prev;
        const next = { ...prev };
        delete next[clubId];
        return next;
      });
      if (preferredHubClubId === clubId) {
        setPreferredHubClubId(null);
      }
      setCreateClubModalOpen(false);
      setEditingCustomClub(null);

      if (firebaseUser && firebaseUser.emailVerified) {
        void deleteCustomClubFromCloud(firebaseUser, clubId).catch(() => {});
      }
    },
    [preferredHubClubId, firebaseUser]
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.marketPool, JSON.stringify(marketPool));
    } catch {
      // Ignore storage errors
    }
    if (firebaseUser && firebaseUser.emailVerified && cloudHydratedRef.current) {
      const t = window.setTimeout(() => {
        void syncMarketPoolToCloud(firebaseUser, marketPool, cloudProfileRef.current).catch(() => {});
      }, 700);
      return () => window.clearTimeout(t);
    }
  }, [marketPool, firebaseUser]);

  const handleBuyMarketPlayer = useCallback(
    (mp: MarketPlayer, replaceIndex: number) => {
      if (!transferTargetNationId) return;
      if (treasury < mp.askingPrice) return;
      const targetNation = getNationById(transferTargetNationId);
      const targetSetup = getTeamSetup(transferTargetNationId);
      const displaced = targetSetup.squad[replaceIndex];
      if (!displaced) return;

      const signedPlayer: SquadPlayer = {
        ...displaced,
        id: mp.id,
        name: mp.name,
        baseAttributes: { ...mp.baseAttributes },
        bonusAttributes: { pace: 0, power: 0, handling: 0 }
      };

      const nextSquad = targetSetup.squad.map((p, i) => (i === replaceIndex ? signedPlayer : p));
      updateTeamSetup({ ...targetSetup, squad: nextSquad });
      setTreasury(prev => Math.max(0, prev - mp.askingPrice));
      setMarketPool(prev => {
        const remaining = prev.filter(item => item.id !== mp.id);
        if (!displaced.id.startsWith('acad_')) {
          const displacedTier = targetNation.division || 'international';
          const relisted: MarketPlayer = {
            id: `rel_${displaced.id}_${Date.now()}`,
            name: displaced.name,
            position: displaced.position,
            unit: displaced.unit,
            preferredSlot: displaced.slotNumber <= 15 ? displaced.slotNumber : 10,
            tier: displacedTier,
            nationalityFlag: targetNation.flag,
            originLabel: `Released by ${targetNation.name}`,
            baseAttributes: { ...displaced.baseAttributes },
            askingPrice: getPlayerMarketValue(displaced, displacedTier)
          };
          return [relisted, ...remaining];
        }
        return remaining;
      });
    },
    [transferTargetNationId, treasury, getTeamSetup, updateTeamSetup]
  );

  const handleSellSquadPlayer = useCallback(
    (squadIndex: number) => {
      if (!transferTargetNationId) return;
      const targetNation = getNationById(transferTargetNationId);
      const targetSetup = getTeamSetup(transferTargetNationId);
      const player = targetSetup.squad[squadIndex];
      if (!player || player.id.startsWith('acad_')) return;

      const division = targetNation.division || 'international';
      const salePrice = getPlayerSellValue(player, division);
      const cover = createAcademyReplacement(player, squadIndex);
      const nextSquad = targetSetup.squad.map((p, i) => (i === squadIndex ? cover : p));

      updateTeamSetup({ ...targetSetup, squad: nextSquad });
      setTreasury(prev => prev + salePrice);
      setMarketPool(prev => [
        {
          id: `sold_${player.id}_${Date.now()}`,
          name: player.name,
          position: player.position,
          unit: player.unit,
          preferredSlot: player.slotNumber <= 15 ? player.slotNumber : 12,
          tier: division,
          nationalityFlag: targetNation.flag,
          originLabel: `Transferred from ${targetNation.name}`,
          baseAttributes: { ...player.baseAttributes },
          askingPrice: getPlayerMarketValue(player, division)
        },
        ...prev
      ]);
    },
    [transferTargetNationId, getTeamSetup, updateTeamSetup]
  );

  const handleScoutMarket = useCallback(() => {
    if (treasury < SCOUT_REFRESH_COST) return;
    setTreasury(prev => Math.max(0, prev - SCOUT_REFRESH_COST));
    setMarketPool(generateTransferMarketPool(Math.floor(Date.now() / 100) % 9999));
  }, [treasury]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
    if (next) {
      setHomeMusicPlaying(false);
    } else {
      soundEngine.playClick();
    }
  };

  useEffect(() => {
    if (screen === 'PLAYING') {
      soundEngine.stopHomeMusic();
      setHomeMusicPlaying(false);
    }
  }, [screen]);

  useEffect(() => {
    return () => {
      soundEngine.stopHomeMusic();
    };
  }, []);

  const handleToggleHomeMusic = () => {
    if (muted) {
      setMuted(false);
      soundEngine.setMuted(false);
    }
    if (homeMusicPlaying) {
      soundEngine.stopHomeMusic();
      setHomeMusicPlaying(false);
    } else {
      const started = soundEngine.startHomeMusic(homeTrackIdx);
      setHomeMusicPlaying(started);
    }
  };

  const handleNextHomeTrack = () => {
    if (muted) {
      setMuted(false);
      soundEngine.setMuted(false);
    }
    const nextIdx = soundEngine.cycleHomeMusicTrack();
    setHomeTrackIdx(nextIdx);
    if (!homeMusicPlaying) {
      const started = soundEngine.startHomeMusic(nextIdx);
      setHomeMusicPlaying(started);
    }
  };

  const activeHomeId = activeTournamentMatch
    ? tournament?.userNationId || homeNationId
    : domesticMatchPair
    ? domesticMatchPair.homeId
    : homeNationId;

  const activeAwayId = activeTournamentMatch
    ? activeTournamentMatch.homeId === (tournament?.userNationId || homeNationId)
      ? activeTournamentMatch.awayId
      : activeTournamentMatch.homeId
    : domesticMatchPair
    ? domesticMatchPair.awayId
    : awayNationId;

  const activeHomeNation = useMemo(() => getNationById(activeHomeId), [activeHomeId]);
  const activeAwayNation = useMemo(() => getNationById(activeAwayId), [activeAwayId]);
  const activeHomeSetup = useMemo(
    () => teamSetups[activeHomeNation.id] || createDefaultTeamSetup(activeHomeNation.id),
    [teamSetups, activeHomeNation.id]
  );
  const activeAwaySetup = useMemo(
    () => teamSetups[activeAwayNation.id] || createDefaultTeamSetup(activeAwayNation.id),
    [teamSetups, activeAwayNation.id]
  );
  const activeHomeSponsor = useMemo(
    () => getTeamSponsor(activeHomeNation, activeHomeSetup),
    [activeHomeNation, activeHomeSetup]
  );
  const activeAwaySponsor = useMemo(
    () => getTeamSponsor(activeAwayNation, activeAwaySetup),
    [activeAwayNation, activeAwaySetup]
  );

  const activeMatchDuration = activeTournamentMatch
    ? tournament?.matchLengthSeconds || matchLength
    : matchLength;

  const activeLevelConfig = useMemo(
    () =>
      getMatchLevelConfig(
        activeHomeNation,
        activeAwayNation,
        activeTournamentMatch && tournament?.clubTier && tournament.clubTier !== 'none'
          ? tournament.clubTier
          : clubTier,
        activeTournamentMatch ? tournament?.division : undefined
      ),
    [activeHomeNation, activeAwayNation, clubTier, activeTournamentMatch, tournament]
  );

  const resolvedKits = useMemo(
    () => resolveMatchKits(activeHomeNation, activeAwayNation),
    [activeHomeNation, activeAwayNation]
  );

  const handleFetchAiChant = async () => {
    if (aiChantLoading) return;
    soundEngine.playClick();
    setAiChantLoading(true);
    setAiChantError(null);
    try {
      const nation = getNationById(homeNationId);
      const sponsor = getTeamSponsor(nation, teamSetups[nation.id]);
      const res = await fetch('/api/anthem-chant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nation: nation.name, sponsor: sponsor.name })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'AI chant unavailable');
      }
      setAiChantText(data.chant || null);
    } catch (err: unknown) {
      setAiChantError(err instanceof Error ? err.message : 'Unable to fetch AI anthem chant');
    } finally {
      setAiChantLoading(false);
    }
  };

  // Monitor orientation for strict always-landscape gameplay enforcement
  useEffect(() => {
    const checkOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 900;
      setIsPortraitMobile(portrait);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    return () => window.removeEventListener('resize', checkOrientation);
  }, []);

  const requestLandscapeFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked outside user gesture or iframe policy
    }
    try {
      const orientation = window.screen.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock unsupported on desktop browsers
    }
  }, []);

  const startQuickMatch = useCallback(() => {
    soundEngine.playClick();
    setDomesticMatchPair(null);
    setActiveTournamentMatch(null);
    setFullTimeStats(null);
    setSeasonMovementNotice(null);
    setPaused(false);
    setMatchSeed(s => s + 1);
    setScreen('PLAYING');
  }, []);

  const startOrOpenTournament = useCallback(
    (mode: TournamentMode) => {
      soundEngine.playClick();
      const isInternationalTournament =
        tournament && (!tournament.division || tournament.division === 'international');
      if (isInternationalTournament && tournament.mode === mode && !tournament.completed) {
        setScreen('TOURNAMENT_HUB');
        return;
      }
      const created = createTournament(mode, homeNationId, matchLength, 'international');
      persistTournament(created);
      setScreen('TOURNAMENT_HUB');
    },
    [tournament, homeNationId, matchLength, persistTournament]
  );

  const handlePrimaryTitleAction = useCallback(() => {
    if (playMode === 'quick') {
      startQuickMatch();
    } else {
      startOrOpenTournament(playMode);
    }
  }, [playMode, startQuickMatch, startOrOpenTournament]);

  // Enter / Space on Title Menu launches primary CTA when not inside a select
  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'SELECT' || tag === 'BUTTON') return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlePrimaryTitleAction();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, handlePrimaryTitleAction]);

  const handleMatchEnd = useCallback(
    (stats: MatchStats) => {
      setFullTimeStats(stats);
      setPaused(false);
      setSeasonMovementNotice(null);

      setCareer(prev => {
        const won = stats.homeScore > stats.awayScore ? 1 : 0;
        const drawn = stats.homeScore === stats.awayScore ? 1 : 0;
        const lost = stats.homeScore < stats.awayScore ? 1 : 0;
        const next: CareerRecord = {
          matchesPlayed: prev.matchesPlayed + 1,
          matchesWon: prev.matchesWon + won,
          matchesDrawn: prev.matchesDrawn + drawn,
          matchesLost: prev.matchesLost + lost,
          triesScored: prev.triesScored + stats.homeTries,
          pointsFor: prev.pointsFor + stats.homeScore,
          pointsAgainst: prev.pointsAgainst + stats.awayScore
        };
        try {
          localStorage.setItem(STORAGE_KEYS.career, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      let wonTournamentNow = false;
      let finishedTournament: TournamentState | null = null;
      let promotedToTier: ClubTier | null = null;
      let qualifiedForCwc = false;
      const effectiveTier: ClubTier =
        activeTournamentMatch && tournament?.clubTier && tournament.clubTier !== 'none'
          ? tournament.clubTier
          : clubTier;

      if (activeTournamentMatch && tournament) {
        const userIsHomeInMatch = activeTournamentMatch.homeId === tournament.userNationId;
        const matchHomeScore = userIsHomeInMatch ? stats.homeScore : stats.awayScore;
        const matchAwayScore = userIsHomeInMatch ? stats.awayScore : stats.homeScore;
        const matchHomeTries = userIsHomeInMatch ? stats.homeTries : stats.awayTries;
        const matchAwayTries = userIsHomeInMatch ? stats.awayTries : stats.homeTries;

        const nextTournament = recordTournamentMatchResult(
          tournament,
          activeTournamentMatch.id,
          matchHomeScore,
          matchAwayScore,
          matchHomeTries,
          matchAwayTries
        );
        persistTournament(nextTournament);

        if (
          nextTournament.completed &&
          nextTournament.championId === nextTournament.userNationId
        ) {
          wonTournamentNow = true;
          finishedTournament = nextTournament;
          setTrophiesWon(prev => {
            const nextCount = prev + 1;
            try {
              localStorage.setItem(STORAGE_KEYS.trophies, String(nextCount));
            } catch {
              // Ignore
            }
            return nextCount;
          });
        }

        // Division unlocking & promotion/relegation on Club League completion
        if (
          nextTournament.completed &&
          nextTournament.division === 'club' &&
          nextTournament.mode === 'league'
        ) {
          const movement = resolveClubLeaguePromotionAndRelegation(
            nextTournament,
            clubDivisionOverrides,
            customClubs
          );
          setClubDivisionOverrides(movement.nextOverrides);

          if (movement.userPromotedToTier) {
            const unlockedTarget = movement.userPromotedToTier;
            promotedToTier = unlockedTarget;
            setClubTier(unlockedTarget);
            setHighestUnlockedClubTier(prev =>
              CLUB_TIER_ORDER.indexOf(unlockedTarget) > CLUB_TIER_ORDER.indexOf(prev)
                ? unlockedTarget
                : prev
            );
            if (movement.qualifiedForCwc) {
              qualifiedForCwc = true;
              setClubWorldCupUnlocked(true);
              setSeasonMovementNotice('Premier League Champions! Club World Cup unlocked!');
            } else {
              setSeasonMovementNotice(
                `League Champions! Unlocked & promoted to ${CLUB_TIER_INFO[unlockedTarget].name}!`
              );
            }
          } else if (movement.userRelegatedToTier) {
            const dropTier = movement.userRelegatedToTier;
            setClubTier(dropTier);
            setSeasonMovementNotice(
              `Finished last in the league — relegated to ${CLUB_TIER_INFO[dropTier].name}.`
            );
          } else {
            const notes: string[] = [];
            if (movement.promotedClubId && movement.promotedToTier) {
              notes.push(
                `${getNationById(movement.promotedClubId).name} promoted to ${CLUB_TIER_INFO[movement.promotedToTier].name}`
              );
            }
            if (movement.relegatedClubId && movement.relegatedToTier) {
              notes.push(
                `${getNationById(movement.relegatedClubId).name} relegated to ${CLUB_TIER_INFO[movement.relegatedToTier].name}`
              );
            }
            if (notes.length > 0) {
              setSeasonMovementNotice(notes.join(' · '));
            }
          }
        }
      }

      const reward = computeMatchMonetaryReward(stats, activeHomeNation, wonTournamentNow, effectiveTier);
      setLastMatchReward(reward);
      setTreasury(prev => prev + reward.totalEarned);
      if (wonTournamentNow && finishedTournament) {
        setPendingCeremony({
          tournament: finishedTournament,
          championPrize: reward.tournamentBonus,
          promotedToTier,
          qualifiedForCwc
        });
      }
    },
    [
      activeTournamentMatch,
      tournament,
      persistTournament,
      activeHomeNation,
      clubTier,
      clubDivisionOverrides,
      customClubs
    ]
  );

  const handlePlayTournamentMatch = (match: TournamentMatch) => {
    setDomesticMatchPair(null);
    setActiveTournamentMatch(match);
    setFullTimeStats(null);
    setSeasonMovementNotice(null);
    setPaused(false);
    setMatchSeed(s => s + 1);
    setScreen('PLAYING');
  };

  const handleTogglePause = useCallback(() => {
    if (fullTimeStats) return;
    setPaused(p => {
      soundEngine.playClick();
      return !p;
    });
  }, [fullTimeStats]);

  const handleHomeNationChange = (nextId: string) => {
    setHomeNationId(nextId);
    if (nextId === awayNationId) {
      const alt = NATIONS.find(n => n.id !== nextId)?.id || 'rsa';
      setAwayNationId(alt);
    }
  };

  const handleAwayNationChange = (nextId: string) => {
    setAwayNationId(nextId);
    if (nextId === homeNationId) {
      const alt = NATIONS.find(n => n.id !== nextId)?.id || 'zim';
      setHomeNationId(alt);
    }
  };

  const currentSetup = getTeamSetup(
    screen === 'TOURNAMENT_HUB' && tournament ? tournament.userNationId : homeNationId
  );

  const transferMarketOverlay = transferTargetNationId ? (
    <TransferMarketModal
      nation={getNationById(transferTargetNationId)}
      setup={getTeamSetup(transferTargetNationId)}
      treasury={treasury}
      marketPool={marketPool}
      onBuyPlayer={handleBuyMarketPlayer}
      onSellPlayer={handleSellSquadPlayer}
      onScoutMarket={handleScoutMarket}
      onClose={() => setTransferTargetNationId(null)}
    />
  ) : null;

  const trophyCeremonyOverlay = ceremonyModal ? (
    <TrophyCeremonyModal
      tournament={ceremonyModal.tournament}
      champion={getNationById(ceremonyModal.tournament.championId || ceremonyModal.tournament.userNationId)}
      sponsor={getTeamSponsor(
        getNationById(ceremonyModal.tournament.userNationId),
        getTeamSetup(ceremonyModal.tournament.userNationId)
      )}
      captainName={
        getTeamSetup(ceremonyModal.tournament.userNationId).squad[7]?.name ||
        getTeamSetup(ceremonyModal.tournament.userNationId).squad[9]?.name ||
        'Captain'
      }
      championPrize={ceremonyModal.championPrize}
      totalTrophies={trophiesWon}
      promotedToTier={ceremonyModal.promotedToTier}
      qualifiedForCwc={ceremonyModal.qualifiedForCwc}
      onClose={() => setCeremonyModal(null)}
    />
  ) : null;

  const portraitLandscapeOverlay = isPortraitMobile ? (
    <div className="fixed inset-0 bg-[#051009]/96 flex items-center justify-center p-6 z-50">
      <div className="w-full max-w-xs bg-[#0b2013] border-2 border-[#65e58b] rounded-xl p-5 text-center space-y-3 shadow-2xl">
        <Smartphone className="w-9 h-9 text-[#f6d66a] mx-auto rotate-90" />
        <h3 className="font-display text-2xl font-bold text-white">
          Landscape Mode Required
        </h3>
        <p className="text-xs text-[#b9d6c2]">
          Malachi Rugby plays strictly in Landscape from the main menu onward. Rotate sideways or tap below to lock Landscape.
        </p>
        <button
          type="button"
          onClick={requestLandscapeFullscreen}
          className="w-full min-h-[44px] rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-xs"
        >
          Lock Landscape &amp; Fullscreen
        </button>
      </div>
    </div>
  ) : null;

  const createClubModalOverlay = createClubModalOpen ? (
    <CreateClubModal
      highestUnlockedClubTier={highestUnlockedClubTier}
      initialClub={editingCustomClub}
      onSaveClub={handleSaveCustomClub}
      onDeleteClub={handleDeleteCustomClub}
      onClose={() => {
        setCreateClubModalOpen(false);
        setEditingCustomClub(null);
      }}
    />
  ) : null;

  if (screen === 'SQUAD_MANAGER') {
    const managedNationId =
      managedCustomTeamId
        ? managedCustomTeamId
        : squadReturnScreen === 'TOURNAMENT_HUB' && tournament
        ? tournament.userNationId
        : homeNationId;
    const managedNation = getNationById(managedNationId);
    const managedSetup = getTeamSetup(managedNationId);

    return (
      <>
        <SquadManager
          nation={managedNation}
          setup={managedSetup}
          treasury={treasury}
          primaryActionLabel={
            squadReturnScreen === 'TOURNAMENT_HUB'
              ? 'Back to Tournament'
              : squadReturnScreen === 'ZIMBABWE_HUB'
              ? 'Back to Zimbabwe Rugby'
              : playMode === 'quick'
              ? 'Kick Off Match'
              : 'Continue to Tournament'
          }
          onUpdateSetup={updateTeamSetup}
          onOpenTransferMarket={() => setTransferTargetNationId(managedNationId)}
          onBack={() => {
            setManagedCustomTeamId(null);
            setScreen(squadReturnScreen);
          }}
          onProceed={() => {
            setManagedCustomTeamId(null);
            if (squadReturnScreen === 'TOURNAMENT_HUB' || squadReturnScreen === 'ZIMBABWE_HUB') {
              setScreen(squadReturnScreen);
            } else {
              handlePrimaryTitleAction();
            }
          }}
        />
        {transferMarketOverlay}
        {createClubModalOverlay}
        {portraitLandscapeOverlay}
      </>
    );
  }

  if (screen === 'ZIMBABWE_HUB') {
    return (
      <>
        <ZimbabweRugbyHub
          matchLength={matchLength}
          treasury={treasury}
          clubTier={clubTier}
          highestUnlockedClubTier={highestUnlockedClubTier}
          clubDivisionOverrides={clubDivisionOverrides}
          customClubs={customClubs}
          preferredClubId={preferredHubClubId}
          onChangeClubTier={setClubTier}
          getTeamSetup={getTeamSetup}
          onChangeMatchLength={setMatchLength}
          onPlayMatch={(homeId, awayId) => {
            setDomesticMatchPair({ homeId, awayId });
            setActiveTournamentMatch(null);
            setFullTimeStats(null);
            setLastMatchReward(null);
            setSeasonMovementNotice(null);
            setPaused(false);
            setMatchSeed(s => s + 1);
            setScreen('PLAYING');
          }}
          onManageSquad={teamId => {
            setManagedCustomTeamId(teamId);
            setSquadReturnScreen('ZIMBABWE_HUB');
            setScreen('SQUAD_MANAGER');
          }}
          onOpenTransferMarket={teamId => setTransferTargetNationId(teamId)}
          onOpenCreateClub={() => {
            setEditingCustomClub(null);
            setCreateClubModalOpen(true);
          }}
          onEditCustomClub={club => {
            setEditingCustomClub(club);
            setCreateClubModalOpen(true);
          }}
          onStartDivisionTournament={(mode, teamId, division, tier) => {
            const created = createTournament(
              mode,
              teamId,
              matchLength,
              division,
              tier,
              clubDivisionOverrides,
              customClubs
            );
            persistTournament(created);
            setSeasonMovementNotice(null);
            setScreen('TOURNAMENT_HUB');
          }}
          onBack={() => setScreen('TITLE_MENU')}
        />
        {transferMarketOverlay}
        {createClubModalOverlay}
        {portraitLandscapeOverlay}
      </>
    );
  }

  if (screen === 'TOURNAMENT_HUB' && tournament) {
    const replayDiv = tournament.division || 'international';
    const replayChampPrize = getChampionPrizeForTournament(
      replayDiv,
      tournament.clubTier || (replayDiv === 'club' ? clubTier : 'none')
    );
    const replayPromotedTier =
      replayDiv === 'club' &&
      tournament.mode === 'league' &&
      tournament.clubTier &&
      tournament.clubTier !== 'none'
        ? getNextPromotedClubTier(tournament.clubTier)
        : null;
    return (
      <>
        <TournamentHub
          tournament={tournament}
          treasury={treasury}
          onPlayMatch={handlePlayTournamentMatch}
          onManageSquad={() => {
            setManagedCustomTeamId(null);
            setSquadReturnScreen('TOURNAMENT_HUB');
            setScreen('SQUAD_MANAGER');
          }}
          onOpenTransferMarket={() => setTransferTargetNationId(tournament.userNationId)}
          onReplayCeremony={() =>
            setCeremonyModal({
              tournament,
              championPrize: replayChampPrize,
              promotedToTier: replayPromotedTier,
              qualifiedForCwc: replayPromotedTier === 'club_world_cup'
            })
          }
          onNewTournament={() => {
            const div = tournament.division || 'international';
            const fresh = createTournament(
              tournament.mode,
              div !== 'international' ? tournament.userNationId : homeNationId,
              matchLength,
              div,
              div === 'club' ? clubTier : 'none',
              clubDivisionOverrides,
              customClubs
            );
            setSeasonMovementNotice(null);
            persistTournament(fresh);
          }}
          onBack={() => setScreen('TITLE_MENU')}
        />
        {transferMarketOverlay}
        {trophyCeremonyOverlay}
        {createClubModalOverlay}
        {portraitLandscapeOverlay}
      </>
    );
  }

  if (screen === 'PLAYING') {
    const cycleCamera = () => {
      soundEngine.playClick();
      setCameraPreset(prev =>
        prev === 'action_chase' ? 'broadcast' : prev === 'broadcast' ? 'endzone' : 'action_chase'
      );
    };

    const cameraLabel =
      cameraPreset === 'action_chase'
        ? '4D Chase'
        : cameraPreset === 'broadcast'
        ? 'Broadcast'
        : 'Endzone';

    return (
      <div className="relative h-dvh w-screen overflow-hidden bg-[#06130b] text-white select-none">
        {/* 100% Full-Bleed Landscape 3D Stadium Viewport */}
        <div className="absolute inset-0 w-full h-full">
          <PitchCanvas3D
            key={matchSeed}
            homeNation={activeHomeNation}
            awayNation={activeAwayNation}
            homeSetup={activeHomeSetup}
            matchLengthSeconds={activeMatchDuration}
            levelConfig={activeLevelConfig}
            paused={paused || fullTimeStats !== null || isPortraitMobile}
            cameraPreset={cameraPreset}
            timeOfDay={timeOfDay}
            engineRef={engineRef}
            staminaBarRef={staminaBarRef}
            staminaTextRef={staminaTextRef}
            onHudUpdate={setHud}
            onMatchEnd={handleMatchEnd}
            onTogglePause={handleTogglePause}
          />
        </div>

        {/* Minimalist Top Perimeter Broadcast HUD (unobstructed pitch view) */}
        <header className="relative z-10 px-2.5 sm:px-4 pt-1.5 flex items-start justify-between gap-2 pointer-events-none">
          {/* Top-Left: Compact Controlled Player & Stamina */}
          <div className="hidden md:flex flex-col gap-0.5 px-2 py-1 rounded-lg bg-[#07180e]/75 border border-[#255739]/65 min-w-[150px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-white truncate max-w-[110px]">
                {hud.controlledLabel}
              </span>
              <span className="font-mono-tabular text-[9px] font-bold text-[#65e58b] whitespace-nowrap">
                PH {hud.phaseCount}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-16 h-1 bg-[#163622] rounded-full overflow-hidden">
                <div
                  ref={staminaBarRef}
                  className="h-full bg-[#65e58b] transition-[width] duration-75"
                  style={{ width: '100%' }}
                />
              </div>
              <span
                ref={staminaTextRef}
                className="font-mono-tabular text-[9px] text-[#9bc2a7] whitespace-nowrap"
              >
                100%
              </span>
            </div>
          </div>

          {/* Top-Center: Slim Scoreboard + Micro Ref Alerts */}
          <div className="flex flex-col items-center gap-0.5 mx-auto md:mx-0">
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3.5 px-2.5 py-0.5 rounded-lg bg-[#07180e]/85 border border-[#2d6240] shadow-lg">
              <div className="flex items-center gap-1.5">
                <TeamCrest nation={activeHomeNation} size="xs" />
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-white/50 shrink-0"
                  style={{ backgroundColor: resolvedKits.home.color }}
                  title={`${activeHomeNation.code} Jersey`}
                />
                <span className="font-display text-xs sm:text-sm font-bold tracking-wide">
                  {activeHomeNation.code}
                </span>
                <span className="font-mono-tabular text-base sm:text-lg font-bold text-[#f6d66a] min-w-[2ch] text-right">
                  {hud.homeScore}
                </span>
              </div>

              <div className="flex flex-col items-center px-2 border-x border-[#1e462d]">
                <span className="font-mono-tabular text-[11px] font-bold leading-none text-white">
                  {hud.clockText}
                </span>
                <span className="text-[8px] text-[#9bc2a7] mt-0.5 whitespace-nowrap leading-none">
                  {hud.half === 1 ? '1ST' : '2ND'} · {activeLevelConfig.levelLabel}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular text-base sm:text-lg font-bold text-[#f6d66a] min-w-[2ch] text-left">
                  {hud.awayScore}
                </span>
                <span className="font-display text-xs sm:text-sm font-bold tracking-wide">
                  {activeAwayNation.code}
                </span>
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-white/50 shrink-0"
                  style={{ backgroundColor: resolvedKits.away.color }}
                  title={`${activeAwayNation.code}${resolvedKits.awayChanged ? ' Alternate' : ''} Jersey`}
                />
                <TeamCrest nation={activeAwayNation} size="xs" />
              </div>
            </div>

            {(hud.offsideWarning || hud.refereeCall || hud.advantageText) && (
              <div className="flex flex-wrap items-center justify-center gap-1">
                {hud.offsideWarning && (
                  <span className="px-1.5 py-0.5 rounded bg-[#ef4444] text-white font-mono-tabular text-[9px] font-extrabold tracking-wide whitespace-nowrap shadow">
                    OFFSIDE!
                  </span>
                )}
                {hud.refereeCall && (
                  <span className="px-1.5 py-0.5 rounded bg-[#eaff29] text-[#0b130d] font-mono-tabular text-[9px] font-extrabold tracking-wide whitespace-nowrap shadow">
                    {hud.refereeCall}
                  </span>
                )}
                {hud.advantageText && (
                  <span className="px-1.5 py-0.5 rounded bg-[#f6d66a] text-[#0b130d] font-mono-tabular text-[9px] font-extrabold tracking-wide whitespace-nowrap shadow">
                    {hud.advantageText}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Top-Right Compact Utility Buttons */}
          <div className="pointer-events-auto flex items-center gap-1 justify-end">
            <button
              type="button"
              onClick={cycleCamera}
              title="Switch Camera Angle"
              className="min-h-[30px] px-2 rounded-lg border border-[#255739] bg-[#07180e]/85 hover:bg-[#133220] text-[11px] font-medium inline-flex items-center gap-1 text-[#cde4d4] whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 text-[#65e58b]" />
              <span className="hidden lg:inline">{cameraLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleTimeOfDay()}
              title={timeOfDay === 'day' ? 'Switch to Night Floodlights' : 'Switch to Daytime Sun'}
              aria-label="Toggle Day and Night lighting"
              className="w-7 h-[30px] rounded-lg border border-[#255739] bg-[#07180e]/85 hover:bg-[#133220] flex items-center justify-center text-[#f6d66a]"
            >
              {timeOfDay === 'day' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={requestLandscapeFullscreen}
              title="Fullscreen Landscape"
              aria-label="Fullscreen Landscape"
              className="w-7 h-[30px] rounded-lg border border-[#255739] bg-[#07180e]/85 hover:bg-[#133220] flex items-center justify-center text-[#cde4d4]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setShowTouchControls(v => !v);
              }}
              aria-label="Toggle Rugby Nations controls"
              title="Toggle On-Screen Stick & Buttons"
              className={`w-7 h-[30px] rounded-lg border flex items-center justify-center transition-colors ${
                showTouchControls
                  ? 'bg-[#1a4c2e] border-[#55d480] text-white'
                  : 'bg-[#07180e]/85 border-[#255739] text-[#b4d1bd] hover:bg-[#133220]'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="w-7 h-[30px] rounded-lg border border-[#255739] bg-[#07180e]/85 hover:bg-[#133220] flex items-center justify-center text-[#cde4d4]"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleTogglePause}
              className="min-h-[30px] px-2 rounded-lg border border-[#255739] bg-[#07180e]/85 hover:bg-[#133220] text-[11px] font-semibold inline-flex items-center gap-1 text-white whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Pause</span>
            </button>
          </div>
        </header>

        {/* Compact In-Goal Put Try Pill */}
        {hud.canScoreTry && !paused && !fullTimeStats && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 pointer-events-auto z-20">
            <button
              type="button"
              onClick={() => engineRef.current?.triggerAction('score_try')}
              className="px-3.5 py-1 rounded-full bg-[#f6d66a] hover:bg-[#fae088] border border-white text-[#08170e] shadow-xl font-display text-xs font-extrabold tracking-wide whitespace-nowrap active:scale-95"
            >
              {hud.inGoalArea ? 'PUT TRY (Y)' : 'DIVE TRY (Y)'}
            </button>
          </div>
        )}

        {/* Slim Top-Edge Goal Kick Meter */}
        {hud.conversionActive && !paused && !fullTimeStats && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 w-56 px-2 pointer-events-auto z-20">
            <div className="bg-[#07180e]/85 border border-[#65e58b] rounded-lg px-2.5 py-1.5 text-center space-y-1.5 shadow-xl">
              <div className="flex items-center justify-between text-[10px] font-bold text-[#f6d66a]">
                <span>{hud.conversionTeam === 0 ? 'GOAL KICK' : `${activeAwayNation.code} KICK`}</span>
                {hud.conversionTeam === 0 && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.triggerAction('kick')}
                    className="px-2 py-0.5 rounded bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-extrabold text-[10px]"
                  >
                    KICK (K)
                  </button>
                )}
              </div>
              {hud.conversionTeam === 0 && (
                <div className="relative h-3 bg-[#173523] rounded overflow-hidden border border-[#2b5e40]">
                  <div
                    className="absolute top-0 bottom-0 bg-[#3dc46c]"
                    style={{
                      left: `${50 - hud.conversionSweetWidth / 2}%`,
                      width: `${hud.conversionSweetWidth}%`
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-[#ffe16a]"
                    style={{ left: `calc(${hud.conversionMeter}% - 2px)` }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Slim Bottom-Edge Penalty Choice Strip */}
        {hud.phase === 'PENALTY_CHOICE' && hud.penaltyTeam === 0 && !paused && !fullTimeStats && (
          <div className="absolute bottom-11 left-1/2 -translate-x-1/2 px-2 pointer-events-auto z-20">
            <div className="bg-[#07180e]/88 border border-[#f6d66a]/80 rounded-lg px-2 py-1 flex items-center gap-1.5 shadow-xl">
              <span className="text-[10px] font-bold text-[#f6d66a] px-1 whitespace-nowrap">PEN:</span>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerAction('penalty_touch')}
                className="min-h-[28px] px-2 py-0.5 rounded bg-[#144327] hover:bg-[#1e5c37] border border-[#45a96b] text-[10px] font-bold text-white whitespace-nowrap"
              >
                1 Touch
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerAction('penalty_tap')}
                className="min-h-[28px] px-2 py-0.5 rounded bg-[#3dc46c] hover:bg-[#4bd47a] text-[10px] font-bold text-[#041209] whitespace-nowrap"
              >
                2 Tap &amp; Go
              </button>
              <button
                type="button"
                disabled={!hud.penaltyInGoalRange}
                onClick={() => engineRef.current?.triggerAction('penalty_goal')}
                className="min-h-[28px] px-2 py-0.5 rounded bg-[#144327] hover:bg-[#1e5c37] disabled:opacity-40 border border-[#f6d66a]/70 text-[10px] font-bold text-[#f6d66a] whitespace-nowrap"
              >
                3 Goal (+3)
              </button>
            </div>
          </div>
        )}

        {/* Slim Top-Edge Lineout Throw Selector */}
        {hud.phase === 'LINEOUT' &&
          hud.lineoutTeam === 0 &&
          hud.lineoutStage === 'SELECT' &&
          !paused &&
          !fullTimeStats && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 px-2 pointer-events-auto z-20">
              <div className="bg-[#07180e]/88 border border-[#65e58b] rounded-lg px-2 py-1 flex items-center gap-1.5 shadow-xl">
                <span className="text-[10px] font-bold text-[#f6d66a] px-1 whitespace-nowrap">
                  LINEOUT:
                </span>
                {(
                  [
                    { num: 1, cmd: 'lineout_1', label: '1 Front' },
                    { num: 2, cmd: 'lineout_2', label: '2 Mid' },
                    { num: 3, cmd: 'lineout_3', label: '3 Back' },
                    { num: 4, cmd: 'lineout_4', label: '4 Tail' }
                  ] as const
                ).map(opt => (
                  <button
                    key={opt.num}
                    type="button"
                    onClick={() => engineRef.current?.triggerAction(opt.cmd)}
                    className="min-h-[26px] px-2 py-0.5 rounded bg-[#3dc46c] hover:bg-[#4bd47a] text-[10px] font-extrabold text-[#041209] whitespace-nowrap"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

        {/* Slim Top-Edge Kick-Off Selector */}
        {hud.phase === 'KICKOFF' && hud.kickoffTeam === 0 && !paused && !fullTimeStats && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 px-2 pointer-events-auto z-20">
            <div className="bg-[#07180e]/88 border border-[#65e58b] rounded-lg px-2 py-1 flex items-center gap-1.5 shadow-xl">
              <span className="text-[10px] font-bold text-[#f6d66a] px-1 whitespace-nowrap">
                {hud.kickoffIsDropOut ? '22M:' : 'KICK:'}
              </span>
              {(
                [
                  { cmd: 'kickoff_deep_left', label: '1 Deep L' },
                  { cmd: 'kickoff_deep_right', label: '2 Deep R' },
                  { cmd: 'kickoff_short', label: '3 Short' },
                  { cmd: 'kickoff_drive', label: '4 Drive' }
                ] as const
              ).map((opt, idx) => (
                <button
                  key={opt.cmd}
                  type="button"
                  onClick={() => engineRef.current?.triggerAction(opt.cmd)}
                  className={`min-h-[26px] px-2 py-0.5 rounded text-[10px] font-extrabold whitespace-nowrap transition-colors ${
                    idx === 1
                      ? 'bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209]'
                      : idx === 2
                      ? 'bg-[#144327] hover:bg-[#1e5c37] border border-[#f6d66a] text-[#f6d66a]'
                      : 'bg-[#144327] hover:bg-[#1e5c37] border border-[#55bb79]/70 text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Ultra-Compact Scrum / Lineout Jump / Breakdown Meter Bar */}
        {(hud.setPiecePrompt || hud.competeAvailable) &&
          !(hud.phase === 'LINEOUT' && hud.lineoutTeam === 0 && hud.lineoutStage === 'SELECT') &&
          hud.phase !== 'KICKOFF' &&
          hud.phase !== 'HALFTIME' &&
          hud.phase !== 'PENALTY_CHOICE' &&
          !hud.conversionActive &&
          !paused &&
          !fullTimeStats && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 w-56 sm:w-64 px-2 pointer-events-auto z-10">
              <div className="bg-[#07180e]/82 border border-[#55d480]/80 rounded-lg px-2.5 py-1 flex flex-col gap-1 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-[#f6d66a] truncate">
                    {hud.setPiecePrompt || 'LEAP (E)'}
                  </span>
                  {hud.phase === 'RUCK_CONTEST' && (
                    <span className="font-mono-tabular text-[10px] font-bold text-[#65e58b] whitespace-nowrap">
                      {hud.ruckControlPct}%
                    </span>
                  )}
                </div>

                {(hud.phase === 'SCRUM' || hud.phase === 'LINEOUT') && (
                  <div className="relative h-1.5 bg-[#173523] rounded-full overflow-hidden">
                    {hud.phase === 'LINEOUT' && (
                      <div
                        className="absolute top-0 bottom-0 bg-[#3dc46c]/60"
                        style={{ left: '36%', width: '30%' }}
                      />
                    )}
                    <div
                      className="h-full bg-[#f6d66a] transition-all duration-75"
                      style={{ width: `${hud.setPieceProgress}%` }}
                    />
                  </div>
                )}

                {hud.phase === 'RUCK_CONTEST' && (
                  <div className="flex items-center gap-1.5">
                    <div className="flex-1 relative h-1.5 bg-[#3b1515] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#3dc46c] transition-all duration-75"
                        style={{ width: `${hud.ruckControlPct}%` }}
                      />
                    </div>
                    {hud.ruckAttackingTeam === 0 ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => engineRef.current?.triggerAction('quick_ruck')}
                          className="px-1.5 py-0.5 rounded bg-[#3dc46c] hover:bg-[#4bd47a] text-[9px] font-extrabold text-[#041209] whitespace-nowrap"
                        >
                          Quick·P
                        </button>
                        <button
                          type="button"
                          onClick={() => engineRef.current?.triggerAction('compete')}
                          className="px-1.5 py-0.5 rounded bg-[#144327] hover:bg-[#1e5c37] border border-[#65e58b] text-[9px] font-bold text-white whitespace-nowrap"
                        >
                          Sec·E
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => engineRef.current?.triggerAction('compete')}
                          className="px-1.5 py-0.5 rounded bg-[#f6d66a] hover:bg-[#fae088] text-[9px] font-extrabold text-[#08170e] whitespace-nowrap"
                        >
                          Jackal·E
                        </button>
                        <button
                          type="button"
                          onClick={() => engineRef.current?.triggerAction('counter_ruck')}
                          className="px-1.5 py-0.5 rounded bg-[#991b1b] hover:bg-[#b91c1c] border border-[#fca5a5] text-[9px] font-extrabold text-white whitespace-nowrap"
                        >
                          Ctr·M
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

        {/* Live Bottom-Center Tactical Structure Call Strip */}
        {!paused &&
          !fullTimeStats &&
          hud.phase !== 'KICKOFF' &&
          hud.phase !== 'HALFTIME' &&
          hud.phase !== 'PENALTY_CHOICE' &&
          !hud.conversionActive && (
            <>
              <button
                type="button"
                onClick={() => engineRef.current?.cycleStructure()}
                className="sm:hidden absolute bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-auto px-2.5 py-1 rounded-full bg-[#07180e]/85 border border-[#55d480] text-[9px] font-bold tracking-wide text-[#f6d66a] shadow-lg whitespace-nowrap"
              >
                {hud.userPossession === 'DEFENSE'
                  ? `DEF: ${hud.defenseSystem.replace('_', ' ').toUpperCase()}`
                  : `PLAY: ${hud.attackPlay.replace('_', ' ').toUpperCase()}`}
              </button>

              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-auto hidden sm:flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#07180e]/85 border border-[#2d6240] shadow-lg">
                {hud.userPossession === 'DEFENSE' ? (
                  (
                    [
                      { id: 'drift_wall', label: '4·DRIFT' },
                      { id: 'blitz_rush', label: '5·BLITZ' },
                      { id: 'ruck_contest', label: '6·JACKAL' }
                    ] as { id: DefenseSystem; label: string }[]
                  ).map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => engineRef.current?.setDefenseSystem(item.id)}
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wide transition-colors whitespace-nowrap ${
                        hud.defenseSystem === item.id
                          ? 'bg-[#ef4444] text-white'
                          : 'text-[#b9d6c2] hover:bg-[#133220]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))
                ) : (
                  (
                    [
                      { id: 'pod_crash', label: '4·POD' },
                      { id: 'flat_spread', label: '5·SPREAD' },
                      { id: 'deep_pocket', label: '6·POCKET' },
                      { id: 'kick_exit', label: '7·EXIT' }
                    ] as { id: AttackPlay; label: string }[]
                  ).map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => engineRef.current?.setAttackPlay(item.id)}
                      className={`px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wide transition-colors whitespace-nowrap ${
                        hud.attackPlay === item.id
                          ? 'bg-[#3dc46c] text-[#041209]'
                          : 'text-[#b9d6c2] hover:bg-[#133220]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))
                )}
              </div>
            </>
          )}

        {/* Rugby Nations Floating Analog Stick + Contextual Curved Action Buttons */}
        {showTouchControls &&
          !paused &&
          !fullTimeStats &&
          !isPortraitMobile &&
          hud.phase !== 'HALFTIME' && (
            <RugbyNationsControls
              phase={hud.phase}
              userPossession={hud.userPossession}
              tackleMode={hud.tackleMode}
              kickoffTeam={hud.kickoffTeam}
              conversionTeam={hud.conversionTeam}
              lineoutTeam={hud.lineoutTeam}
              lineoutStage={hud.lineoutStage}
              ruckAttackingTeam={hud.ruckAttackingTeam}
              canScoreTry={hud.canScoreTry}
              inGoalArea={hud.inGoalArea}
              onAnalogChange={(x, y, active) => engineRef.current?.setAnalogInput(x, y, active)}
              onAction={act => engineRef.current?.triggerAction(act)}
              onToggleTackleMode={() => engineRef.current?.triggerAction('toggle_tackle_mode')}
            />
          )}

        {/* Global Always-Landscape Enforcement on Portrait Mobile */}
        {!fullTimeStats && portraitLandscapeOverlay}

        {/* Half-Time Pause Overlay */}
        {hud.phase === 'HALFTIME' && !paused && !fullTimeStats && (
          <div className="absolute inset-0 bg-[#051009]/85 flex items-center justify-center p-4 z-30">
            <div className="w-full max-w-md bg-[#0b2013] border-2 border-[#f6d66a] rounded-xl p-6 text-center space-y-4 shadow-2xl">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#65e58b]">
                  Half Time · 40:00
                </div>
                <h2 className="font-display text-3xl font-extrabold tracking-wide text-white mt-1">
                  Interval &amp; Teams Switch Ends
                </h2>
              </div>

              <div className="flex items-center justify-center gap-6 py-3 border-y border-[#1d452c]">
                <div className="text-center flex flex-col items-center">
                  <TeamCrest nation={activeHomeNation} size="md" />
                  <div className="text-xs font-semibold text-[#b9d6c2] mt-1">
                    {activeHomeNation.code}
                  </div>
                </div>
                <div className="font-mono-tabular text-4xl font-bold text-[#f6d66a]">
                  {hud.homeScore} - {hud.awayScore}
                </div>
                <div className="text-center flex flex-col items-center">
                  <TeamCrest nation={activeAwayNation} size="md" />
                  <div className="text-xs font-semibold text-[#b9d6c2] mt-1">
                    {activeAwayNation.code}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs font-mono-tabular text-[#cde4d4] px-2">
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Tries</span>
                  <span>
                    {engineRef.current?.stats.homeTries ?? 0} -{' '}
                    {engineRef.current?.stats.awayTries ?? 0}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Possession</span>
                  <span>
                    {hud.possessionPct}% - {100 - hud.possessionPct}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Tackles</span>
                  <span>{engineRef.current?.stats.tacklesWon ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Passes</span>
                  <span>{engineRef.current?.stats.passesCompleted ?? 0}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => engineRef.current?.startSecondHalf()}
                  className="w-full min-h-[44px] rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-extrabold text-sm transition-colors whitespace-nowrap"
                >
                  Start 2nd Half Kick-Off
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="w-full min-h-[42px] rounded-lg border border-[#2b6240] bg-[#102b1b] hover:bg-[#173d27] text-white font-semibold text-xs transition-colors whitespace-nowrap"
                  >
                    Open Pause Menu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      const hadTournamentMatch = Boolean(activeTournamentMatch);
                      setActiveTournamentMatch(null);
                      setPaused(false);
                      setScreen(hadTournamentMatch ? 'TOURNAMENT_HUB' : 'TITLE_MENU');
                    }}
                    className="w-full min-h-[42px] rounded-lg border border-[#2b6240] bg-[#0a1c11] hover:bg-[#133220] text-[#b9d6c2] font-medium text-xs transition-colors whitespace-nowrap"
                  >
                    {activeTournamentMatch ? 'Return to Tournament' : 'Quit to Menu'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Pause Modal */}
        {paused && !fullTimeStats && (
          <div className="absolute inset-0 bg-[#051009]/85 flex items-center justify-center p-4 z-30">
            <div className="w-full max-w-sm bg-[#0b2013] border border-[#2d6240] rounded-xl p-6 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl overflow-hidden border border-[#f6d66a]/60 shadow-lg">
                <img src="/pwa-192x192.png" alt="Malachi Rugby MRL" className="w-full h-full object-cover" />
              </div>
              <h2 className="font-display text-3xl font-bold tracking-wide text-white">
                Match Paused
              </h2>
              <p className="text-xs text-[#9bc2a7] inline-flex items-center justify-center gap-1.5 flex-wrap">
                <TeamCrest nation={activeHomeNation} size="xs" />
                <span>
                  {activeHomeNation.name} {hud.homeScore} - {hud.awayScore} {activeAwayNation.name}
                </span>
                <TeamCrest nation={activeAwayNation} size="xs" />
              </p>

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="w-full min-h-[44px] rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-sm transition-colors"
                >
                  Resume Match
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    engineRef.current?.restartPlay();
                    setPaused(false);
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-[#2b6240] bg-[#102b1b] hover:bg-[#173d27] text-white font-semibold text-sm transition-colors"
                >
                  Reset Formation
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    const hadTournamentMatch = Boolean(activeTournamentMatch);
                    setActiveTournamentMatch(null);
                    setPaused(false);
                    setScreen(hadTournamentMatch ? 'TOURNAMENT_HUB' : 'TITLE_MENU');
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-[#2b6240] bg-[#0a1c11] hover:bg-[#133220] text-[#b9d6c2] font-medium text-sm transition-colors"
                >
                  {activeTournamentMatch ? 'Return to Tournament' : 'Quit to Menu'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Full Time Result Modal */}
        {fullTimeStats && (
          <div className="absolute inset-0 bg-[#051009]/88 flex items-center justify-center p-4 z-40">
            <div className="w-full max-w-md bg-[#0b2013] border border-[#35744c] rounded-xl p-6 text-center space-y-5">
              <div>
                <div className="text-xs font-semibold text-[#65e58b]">Full Time</div>
                <h2 className="font-display text-4xl font-extrabold text-white mt-1">
                  {fullTimeStats.homeScore > fullTimeStats.awayScore
                    ? `${activeHomeNation.name} Win`
                    : fullTimeStats.awayScore > fullTimeStats.homeScore
                    ? `${activeAwayNation.name} Win`
                    : 'Match Drawn'}
                </h2>
              </div>

              <div className="flex items-center justify-center gap-6 py-3 border-y border-[#1d452c]">
                <div className="text-center flex flex-col items-center">
                  <TeamCrest nation={activeHomeNation} size="md" />
                  <div className="text-xs font-semibold text-[#b9d6c2] mt-1">
                    {activeHomeNation.name}
                  </div>
                </div>
                <div className="font-mono-tabular text-4xl font-bold text-[#f6d66a]">
                  {fullTimeStats.homeScore} - {fullTimeStats.awayScore}
                </div>
                <div className="text-center flex flex-col items-center">
                  <TeamCrest nation={activeAwayNation} size="md" />
                  <div className="text-xs font-semibold text-[#b9d6c2] mt-1">
                    {activeAwayNation.name}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs font-mono-tabular text-[#cde4d4] px-2">
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Tries</span>
                  <span>
                    {fullTimeStats.homeTries} - {fullTimeStats.awayTries}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Conversions</span>
                  <span>
                    {fullTimeStats.homeConversions} - {fullTimeStats.awayConversions}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Penalties</span>
                  <span>
                    {fullTimeStats.homePenalties} - {fullTimeStats.awayPenalties}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Possession</span>
                  <span>
                    {hud.possessionPct}% - {100 - hud.possessionPct}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Big Hits</span>
                  <span>{fullTimeStats.bigHits}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#83aa8f]">Passes</span>
                  <span>{fullTimeStats.passesCompleted}</span>
                </div>
                <div className="flex justify-between col-span-2">
                  <span className="text-[#83aa8f]">Breakdown Steals Won</span>
                  <span>{fullTimeStats.stealsWon}</span>
                </div>
              </div>

              {lastMatchReward && (
                <div className="rounded-xl border border-[#f6d66a]/45 bg-[#08170e] p-3 text-left space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#f6d66a]">
                    <span className="inline-flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5" />
                      {lastMatchReward.division === 'schoolboy'
                        ? 'Schools Bursary Reward'
                        : lastMatchReward.division === 'club'
                        ? 'Club Rugby Match Purse'
                        : 'International Test Purse'}
                    </span>
                    <span className="font-mono-tabular">+{formatCurrency(lastMatchReward.totalEarned)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-[#b9d6c2]">
                    <span>
                      {lastMatchReward.resultLabel === 'WIN'
                        ? 'Win Bonus'
                        : lastMatchReward.resultLabel === 'DRAW'
                        ? 'Draw Purse'
                        : 'Match Fee'}
                      : +{formatCurrency(lastMatchReward.baseReward)}
                    </span>
                    <span>Tries: +{formatCurrency(lastMatchReward.tryBonus)}</span>
                    <span>
                      Kicks &amp; Hits: +{formatCurrency(lastMatchReward.kickBonus + lastMatchReward.impactBonus)}
                    </span>
                    {lastMatchReward.tournamentBonus > 0 ? (
                      <span className="text-[#f6d66a] font-bold">
                        Champion: +{formatCurrency(lastMatchReward.tournamentBonus)}
                      </span>
                    ) : (
                      <span>Balance: {formatCurrency(treasury)}</span>
                    )}
                  </div>
                </div>
              )}

              {seasonMovementNotice && (
                <div
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold ${
                    seasonMovementNotice.toLowerCase().includes('relegated to') &&
                    seasonMovementNotice.toLowerCase().includes('finished last')
                      ? 'border-[#ef4444]/60 bg-[#321216] text-[#fecaca]'
                      : 'border-[#55d480]/60 bg-[#10331e] text-[#a7f3d0]'
                  }`}
                >
                  {seasonMovementNotice}
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                {activeTournamentMatch ? (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setFullTimeStats(null);
                      setLastMatchReward(null);
                      setSeasonMovementNotice(null);
                      setActiveTournamentMatch(null);
                      if (pendingCeremony) {
                        setCeremonyModal(pendingCeremony);
                        setPendingCeremony(null);
                      }
                      setScreen('TOURNAMENT_HUB');
                    }}
                    className="w-full min-h-[44px] rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-sm transition-colors"
                  >
                    {pendingCeremony ? 'Lift Championship Trophy!' : 'Continue Tournament'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setFullTimeStats(null);
                        setLastMatchReward(null);
                        setPaused(false);
                        setMatchSeed(s => s + 1);
                        setScreen('PLAYING');
                      }}
                      className="w-full min-h-[44px] rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-sm transition-colors"
                    >
                      Play Again
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setFullTimeStats(null);
                        if (domesticMatchPair) {
                          setManagedCustomTeamId(domesticMatchPair.homeId);
                          setSquadReturnScreen('ZIMBABWE_HUB');
                        } else {
                          setManagedCustomTeamId(null);
                          setSquadReturnScreen('TITLE_MENU');
                        }
                        setScreen('SQUAD_MANAGER');
                      }}
                      className="w-full min-h-[44px] rounded-lg border border-[#2b6240] bg-[#102b1b] hover:bg-[#173d27] text-white font-semibold text-sm transition-colors"
                    >
                      Manage Squad &amp; Tactics
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setFullTimeStats(null);
                    setActiveTournamentMatch(null);
                    setScreen('TITLE_MENU');
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-[#255236] bg-[#08170e] hover:bg-[#122e1d] text-[#b4d1bd] font-medium text-sm transition-colors"
                >
                  Main Menu
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // TITLE SCREEN SHELL
  const isInternationalSaved =
    tournament && (!tournament.division || tournament.division === 'international');
  const hasResumeLeague = isInternationalSaved && tournament.mode === 'league' && !tournament.completed;
  const hasResumeCup = isInternationalSaved && tournament.mode === 'cup' && !tournament.completed;
  const hasDomesticSaved =
    tournament &&
    (tournament.division === 'schoolboy' || tournament.division === 'club') &&
    !tournament.completed;
  const nextLeagueMatch = hasResumeLeague ? getNextUserMatch(tournament) : null;
  const nextCupMatch = hasResumeCup ? getNextUserMatch(tournament) : null;
  const activeHomeNationTitle = getNationById(homeNationId);
  const activeAwayNationTitle = getNationById(awayNationId);
  const titleKits = resolveMatchKits(activeHomeNationTitle, activeAwayNationTitle);
  const currentTeamSponsor = getTeamSponsor(activeHomeNationTitle, currentSetup);
  const currentTrack = HOME_TRACKS[homeTrackIdx] || HOME_TRACKS[0];

  return (
    <div className="relative h-dvh w-screen overflow-y-auto overflow-x-hidden bg-[#06130b] text-[#f2f7f3] flex flex-col">
      {/* Illustrated Key-Art Backdrop with Measured Scrim */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {!backdropError ? (
          <img
            src={STADIUM_BACKDROP_SRC}
            alt="Floodlit African rugby stadium at dusk"
            referrerPolicy="no-referrer"
            onError={() => setBackdropError(true)}
            className="w-full h-full object-cover object-right scale-105 opacity-90"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#081c10] via-[#0e341d] to-[#06130b]" />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(6,19,11,0.95) 0%, rgba(6,19,11,0.84) 45%, rgba(6,19,11,0.68) 100%)'
          }}
        />
      </div>

      {/* Compact Landscape Top Header Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 pt-3">
        {/* Malachi Rugby League Home Anthem Music Bar */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#2a5c3d] bg-[#0a1f13]/92">
          <button
            type="button"
            onClick={handleToggleHomeMusic}
            className={`inline-flex items-center gap-1.5 min-h-[28px] px-2 py-0.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
              homeMusicPlaying
                ? 'bg-[#3dc46c] text-[#041209]'
                : 'bg-[#133522] text-[#d5e8da] hover:bg-[#1a482e]'
            }`}
          >
            {homeMusicPlaying ? <Pause className="w-3.5 h-3.5" /> : <Music className="w-3.5 h-3.5" />}
            {homeMusicPlaying ? 'Pause Anthem' : 'Anthem'}
          </button>
          <span className="text-[11px] font-medium text-[#b9d6c2] hidden md:inline max-w-[160px] truncate">
            {currentTrack.title}
          </span>
          <button
            type="button"
            onClick={handleNextHomeTrack}
            title="Next Anthem Track"
            aria-label="Next Anthem Track"
            className="w-7 h-7 rounded-md bg-[#112e1d] hover:bg-[#19442b] flex items-center justify-center text-[#9bc2a7] hover:text-white"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFetchAiChant}
            disabled={aiChantLoading}
            title="Generate Malachi Rugby League AI Stadium Chant"
            className="inline-flex items-center gap-1 min-h-[26px] px-2 py-0.5 rounded-md border border-[#35744c] bg-[#0f2b1b] hover:bg-[#174028] text-[11px] font-semibold text-[#f6d66a] disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3" />
            {aiChantLoading ? '...' : 'AI Chant'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f6d66a] font-mono-tabular px-2.5 py-1.5 rounded-lg border border-[#f6d66a]/45 bg-[#0a1f13]/92">
            <Coins className="w-3.5 h-3.5 shrink-0" />
            <span>{formatCurrency(treasury)}</span>
          </div>
          {(trophiesWon > 0 || career.matchesPlayed > 0) && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f6d66a] font-mono-tabular px-2.5 py-1.5 rounded-lg border border-[#2a5c3d] bg-[#0a1f13]/90">
              <Trophy className="w-3.5 h-3.5 shrink-0" />
              <span>
                {career.matchesPlayed > 0 && `${career.matchesWon}W-${career.matchesDrawn}D-${career.matchesLost}L`}
                {career.matchesPlayed > 0 && trophiesWon > 0 ? ' · ' : ''}
                {trophiesWon > 0 && `${trophiesWon} Cup${trophiesWon > 1 ? 's' : ''}`}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={requestLandscapeFullscreen}
            title="Fullscreen Landscape"
            aria-label="Fullscreen Landscape"
            className="inline-flex items-center justify-center min-h-[34px] w-9 rounded-lg border border-[#2a5c3d] bg-[#0a1f13]/90 hover:bg-[#133522] text-[#d5e8da]"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCloudAuthClick}
            disabled={authBusy}
            title={
              firebaseUser
                ? `Cloud Save Active (${firebaseUser.email || 'Google'}) — Click to Sign Out`
                : 'Sign in with Google to save progress in the cloud'
            }
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#2a5c3d] bg-[#0a1f13]/90 hover:bg-[#133522] text-xs font-semibold text-[#d5e8da] transition-colors whitespace-nowrap"
          >
            {firebaseUser ? (
              <>
                <Cloud className="w-3.5 h-3.5 text-[#65e58b]" />
                <span className="hidden sm:inline">Cloud On</span>
                <LogOut className="w-3 h-3 text-[#9bc2a7]" />
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5 text-[#f6d66a]" />
                <span>{authBusy ? 'Signing In...' : 'Cloud Save'}</span>
              </>
            )}
          </button>
          <PWAInstallButton />
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-lg border border-[#2a5c3d] bg-[#0a1f13]/90 hover:bg-[#133522] text-xs font-medium text-[#d5e8da] transition-colors whitespace-nowrap"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {(cloudNotice || aiChantText || aiChantError) && (
        <div className="relative z-10 px-4 sm:px-6 pt-1.5 flex flex-wrap items-center gap-2">
          {cloudNotice && (
            <span className="px-2 py-0.5 rounded border border-[#2a5c3d] bg-[#0a1f13]/90 text-[10px] font-medium text-[#9be4b3]">
              {cloudNotice}
            </span>
          )}
          {(aiChantText || aiChantError) && (
            <div
              className={`max-w-[540px] px-3 py-1.5 rounded-lg border text-[11px] ${
                aiChantError
                  ? 'bg-[#321212]/90 border-[#ef4444]/60 text-[#fca5a5]'
                  : 'bg-[#0a2114]/92 border-[#35744c] text-[#e6f5ea]'
              }`}
            >
              {aiChantError ? (
                <span>{aiChantError}</span>
              ) : (
                <div>
                  <span className="font-bold text-[#f6d66a] mr-1.5">MALACHI RUGBY ANTHEM:</span>
                  <span>{aiChantText}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Full-Landscape Widescreen Title & Main Features Grid */}
      <main className="relative z-10 flex-1 max-w-[1260px] w-full mx-auto px-4 sm:px-8 py-3 sm:py-4 flex items-center">
        <div className="w-full grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-6 items-center">
          {/* Left Landscape Column: Emblem, Mode Tabs & Match Configuration */}
          <div className="sm:col-span-6 lg:col-span-6 space-y-3">
            {/* MRL App Emblem + Title Lockup */}
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-2 border-[#f6d66a]/80 shadow-xl overflow-hidden bg-[#06130b] shrink-0">
                <img
                  src="/pwa-192x192.png"
                  alt="Malachi Rugby MRL Icon"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="leading-none">
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-white leading-[0.95]">
                  MALACHI RUGBY
                </h1>
                <div className="font-display text-sm sm:text-base font-bold tracking-[0.2em] text-[#65e58b] mt-1 flex items-center gap-2">
                  <span>MRL · AFRICAN XV</span>
                  <TeamCrest nation={activeHomeNationTitle} size="xs" />
                </div>
              </div>
            </div>

            {/* Competition Mode Selector */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#091b10] border border-[#224b32]">
              {(
                [
                  { id: 'quick', label: 'Quick Match' },
                  { id: 'league', label: 'African League' },
                  { id: 'cup', label: 'Championship' }
                ] as const
              ).map(tab => {
                const active = playMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      setPlayMode(tab.id);
                    }}
                    className={`min-h-[36px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1a4e2f] text-white'
                        : 'text-[#9bc2a7] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Compact Setup Card */}
            <div className="bg-[#0a1f13]/95 border border-[#235035] rounded-xl p-3.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="home-nation-select"
                    className="block text-[11px] font-medium text-[#9bc2a7] mb-1"
                  >
                    Your Nation (OV {getTeamOverallRating(currentSetup)})
                  </label>
                  <select
                    id="home-nation-select"
                    value={homeNationId}
                    onChange={e => handleHomeNationChange(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs sm:text-sm text-white focus:outline-none focus:border-[#65e58b]"
                  >
                    <optgroup label="Featured XV">
                      <option value={RAINBOW_NATION_26.id}>
                        {RAINBOW_NATION_26.flag} {RAINBOW_NATION_26.name} ({RAINBOW_NATION_26.rating})
                      </option>
                    </optgroup>
                    <optgroup label="African Nations">
                      {NATIONS.map(n => (
                        <option key={n.id} value={n.id}>
                          {n.flag} {n.name} ({n.rating})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {playMode === 'quick' ? (
                  <div>
                    <label
                      htmlFor="away-nation-select"
                      className="block text-[11px] font-medium text-[#9bc2a7] mb-1"
                    >
                      Opponent Nation
                    </label>
                    <select
                      id="away-nation-select"
                      value={awayNationId}
                      onChange={e => handleAwayNationChange(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs sm:text-sm text-white focus:outline-none focus:border-[#65e58b]"
                    >
                      <optgroup label="Featured XV">
                        <option value={RAINBOW_NATION_26.id}>
                          {RAINBOW_NATION_26.flag} {RAINBOW_NATION_26.name} ({RAINBOW_NATION_26.rating})
                        </option>
                      </optgroup>
                      <optgroup label="African Nations">
                        {NATIONS.map(n => (
                          <option key={n.id} value={n.id}>
                            {n.flag} {n.name} ({n.rating})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="match-length-select"
                      className="block text-[11px] font-medium text-[#9bc2a7] mb-1"
                    >
                      Match Length
                    </label>
                    <select
                      id="match-length-select"
                      value={matchLength}
                      onChange={e => setMatchLength(Number(e.target.value))}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs sm:text-sm text-white focus:outline-none focus:border-[#65e58b]"
                    >
                      <option value={120}>Quick (2 min)</option>
                      <option value={240}>Standard (4 min)</option>
                      <option value={360}>Full Test (6 min)</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {playMode === 'quick' ? (
                  <div>
                    <label
                      htmlFor="quick-length-select"
                      className="block text-[11px] font-medium text-[#9bc2a7] mb-1"
                    >
                      Match Length
                    </label>
                    <select
                      id="quick-length-select"
                      value={matchLength}
                      onChange={e => setMatchLength(Number(e.target.value))}
                      className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs sm:text-sm text-white focus:outline-none focus:border-[#65e58b]"
                    >
                      <option value={120}>Quick (2 min)</option>
                      <option value={240}>Standard (4 min)</option>
                      <option value={360}>Full Test (6 min)</option>
                    </select>
                  </div>
                ) : (
                  <div className="flex items-end">
                    {playMode === 'league' && hasResumeLeague && tournament && (
                      <div className="w-full flex items-center justify-between text-[11px] text-[#a8efb9] pb-1">
                        <span className="truncate">
                          Active R{tournament.currentRound}/{tournament.totalRounds}
                          {nextLeagueMatch ? '' : ' ✓'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            persistTournament(createTournament('league', homeNationId, matchLength));
                            setScreen('TOURNAMENT_HUB');
                          }}
                          className="inline-flex items-center gap-1 text-[#f6d66a] hover:underline whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          New
                        </button>
                      </div>
                    )}
                    {playMode === 'cup' && hasResumeCup && tournament && (
                      <div className="w-full flex items-center justify-between text-[11px] text-[#a8efb9] pb-1">
                        <span className="truncate">
                          Cup R{tournament.currentRound}/{tournament.totalRounds}
                          {nextCupMatch ? '' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            persistTournament(createTournament('cup', homeNationId, matchLength));
                            setScreen('TOURNAMENT_HUB');
                          }}
                          className="inline-flex items-center gap-1 text-[#f6d66a] hover:underline whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          New
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Stadium Lighting Toggle */}
                <div>
                  <span className="block text-[11px] font-medium text-[#9bc2a7] mb-1">
                    Stadium Lighting
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#07160d] border border-[#224b32]">
                    <button
                      type="button"
                      onClick={() => toggleTimeOfDay('day')}
                      className={`min-h-[34px] px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                        timeOfDay === 'day'
                          ? 'bg-[#f6d66a] text-[#08170e]'
                          : 'text-[#9bc2a7] hover:text-white'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Day
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleTimeOfDay('night')}
                      className={`min-h-[34px] px-2 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                        timeOfDay === 'night'
                          ? 'bg-[#1a4e2f] text-white border border-[#55d480]/60'
                          : 'text-[#9bc2a7] hover:text-white'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Night
                    </button>
                  </div>
                </div>
              </div>

              {/* Official Team Sponsor Selector */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="team-sponsor-select"
                    className="block text-[11px] font-medium text-[#9bc2a7]"
                  >
                    Official Team Sponsor
                  </label>
                  <span
                    className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wide"
                    style={{
                      backgroundColor: currentTeamSponsor.badgeColor,
                      color: currentTeamSponsor.textColor
                    }}
                  >
                    {currentTeamSponsor.shortName}
                  </span>
                </div>
                <select
                  id="team-sponsor-select"
                  value={currentTeamSponsor.id}
                  onChange={e => {
                    soundEngine.playClick();
                    updateTeamSetup({
                      ...currentSetup,
                      sponsorId: e.target.value
                    });
                  }}
                  className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-[#102d1c] border border-[#2d6240] text-xs text-white focus:outline-none focus:border-[#65e58b]"
                >
                  {SPONSORS.map(sp => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} — {sp.tagline}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Right Landscape Column: Live Matchup Card, Launch CTA & Main Feature Hubs */}
          <div className="sm:col-span-6 lg:col-span-6 space-y-3">
            {/* Horizontal Matchup & Kit Preview Card */}
            <div className="bg-[#0a1f13]/92 border border-[#2a5c3d] rounded-xl p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-[#9bc2a7]">
                <span className="font-semibold text-[#65e58b] uppercase tracking-wider">
                  {playMode === 'quick'
                    ? 'Test Match Fixture'
                    : playMode === 'league'
                    ? 'African League Campaign'
                    : 'Championship Knockout'}
                </span>
                {titleKits.awayChanged && playMode === 'quick' && (
                  <span className="px-2 py-0.5 rounded bg-[#143d24] border border-[#55d480]/50 text-[#f6d66a] font-semibold">
                    Away Alt Kit Active
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 items-center gap-2 py-1">
                <div className="flex flex-col items-center text-center gap-1">
                  <TeamCrest nation={activeHomeNationTitle} size="md" />
                  <div className="font-display text-lg font-bold text-white leading-tight truncate max-w-full">
                    {activeHomeNationTitle.name}
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono-tabular text-[#b9d6c2]">
                    <span
                      className="w-3 h-3 rounded-sm border border-white/60"
                      style={{ backgroundColor: titleKits.home.color }}
                    />
                    <span>OV {getTeamOverallRating(currentSetup)}</span>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <span className="font-display text-2xl font-extrabold text-[#f6d66a] tracking-widest">
                    VS
                  </span>
                  <span className="text-[10px] text-[#8cb398] font-mono-tabular mt-0.5">
                    {Math.round(matchLength / 60)} MIN · {timeOfDay === 'day' ? 'DAY' : 'NIGHT'}
                  </span>
                </div>

                <div className="flex flex-col items-center text-center gap-1">
                  <TeamCrest nation={activeAwayNationTitle} size="md" />
                  <div className="font-display text-lg font-bold text-white leading-tight truncate max-w-full">
                    {playMode === 'quick' ? activeAwayNationTitle.name : '19 Nations'}
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[10px] font-mono-tabular text-[#b9d6c2]">
                    {playMode === 'quick' && (
                      <span
                        className="w-3 h-3 rounded-sm border border-white/60"
                        style={{ backgroundColor: titleKits.away.color }}
                      />
                    )}
                    <span>
                      {playMode === 'quick'
                        ? `RTG ${activeAwayNationTitle.rating}`
                        : 'Cup & League'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Primary Launch CTA */}
              <button
                type="button"
                onClick={handlePrimaryTitleAction}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] font-bold text-base inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shadow-lg"
              >
                <Play className="w-4 h-4 fill-current" />
                {playMode === 'quick'
                  ? 'Kick Off Match'
                  : playMode === 'league'
                  ? hasResumeLeague
                    ? 'Continue League'
                    : 'Start African League'
                  : hasResumeCup
                  ? 'Continue Championship'
                  : 'Start Championship'}
              </button>
            </div>

            {/* Secondary Main Feature Hubs (Side-by-Side Landscape Grid) */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setManagedCustomTeamId(null);
                  setSquadReturnScreen('TITLE_MENU');
                  setScreen('SQUAD_MANAGER');
                }}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#2d6240] bg-[#0b2215]/95 hover:bg-[#143723] text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <Users className="w-4 h-4 text-[#65e58b]" />
                Manage Squad
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setTransferTargetNationId(homeNationId);
                }}
                className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#f6d66a]/55 bg-[#12311f]/95 hover:bg-[#1a472d] text-[#f6d66a] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4" />
                Buy / Sell Players
              </button>
            </div>

            <div className="grid grid-cols-12 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setScreen('ZIMBABWE_HUB');
                }}
                className="col-span-8 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#326e48] bg-[#0a2114]/95 hover:bg-[#133822] text-xs sm:text-sm font-semibold text-[#e6f5ea] flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <span aria-hidden="true">🇿🇼</span>
                  <span className="truncate">Schoolboy &amp; Club Divisions</span>
                </span>
                <span className="text-[11px] font-mono-tabular text-[#f6d66a] shrink-0">
                  {ZIM_SCHOOLBOY_TEAMS.length + ZIM_CLUB_TEAMS.length + customClubs.length} Teams →
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setEditingCustomClub(null);
                  setCreateClubModalOpen(true);
                }}
                className="col-span-4 min-h-[44px] px-3 py-2 rounded-xl border border-[#f6d66a]/65 bg-[#153622]/95 hover:bg-[#1e4d30] text-xs font-extrabold text-[#f6d66a] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Create Club</span>
              </button>
            </div>

            {hasDomesticSaved && tournament && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setScreen('TOURNAMENT_HUB');
                }}
                className="w-full min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#f6d66a]/45 bg-[#112e1d]/90 hover:bg-[#184129] text-xs font-semibold text-[#f6d66a] flex items-center justify-between gap-2 transition-colors"
              >
                <span className="truncate">
                  Resume {tournament.title || 'Domestic Tournament'} (R{tournament.currentRound}/{tournament.totalRounds})
                </span>
                <span className="shrink-0">Continue →</span>
              </button>
            )}

            <p className="text-[10px] text-[#8db499] font-mono-tabular text-center sm:text-left">
              <span className="text-[#f6d66a] font-bold">MRL PARTNERS:</span>{' '}
              Malachi Foundation · Vusani Business · Vusani Holdings · Rise · Work · Build
            </p>
          </div>
        </div>
      </main>
      {transferMarketOverlay}
      {trophyCeremonyOverlay}
      {createClubModalOverlay}
      {portraitLandscapeOverlay}
    </div>
  );
}
