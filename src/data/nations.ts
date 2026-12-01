export interface PlayerAttributes {
  pace: number;     // 50..99 - affects sprint & run speed
  power: number;    // 50..99 - affects tackle win rate & stamina retention
  handling: number; // 50..99 - affects pass speed & conversion sweet spot
}

export interface SquadPlayer {
  id: string;
  slotNumber: number; // 1..15 starters, 16..20 bench
  name: string;
  position: string;
  unit: 'Forward' | 'Back';
  baseAttributes: PlayerAttributes;
  bonusAttributes: PlayerAttributes;
}

export type FormationId = 'balanced' | 'forward_pod' | 'spread_wide';

export interface FormationConfig {
  id: FormationId;
  name: string;
  summary: string;
  /** [forwardOffsetFromHalfway, lateralYFromCenter] for numbers 1..15 */
  offsets: [number, number][];
}

export type TeamDivision = 'international' | 'schoolboy' | 'club';

export type ClubTier =
  | 'club_d3'
  | 'club_d2'
  | 'club_d1'
  | 'club_premier'
  | 'club_world_cup';

export const CLUB_TIER_ORDER: ClubTier[] = [
  'club_d3',
  'club_d2',
  'club_d1',
  'club_premier',
  'club_world_cup'
];

export interface ClubTierInfo {
  id: ClubTier;
  name: string;
  shortName: string;
  subtitle: string;
  rewardMult: number;
  opponentBoost: number;
}

export const CLUB_TIER_INFO: Record<ClubTier, ClubTierInfo> = {
  club_d3: {
    id: 'club_d3',
    name: 'Division 3',
    shortName: 'D3',
    subtitle: 'Grassroots provincial grounds · Compact pitch & steady pace',
    rewardMult: 0.75,
    opponentBoost: -6
  },
  club_d2: {
    id: 'club_d2',
    name: 'Division 2',
    shortName: 'D2',
    subtitle: 'Regional club tier · Expanding pitch & sharper breakdowns',
    rewardMult: 0.95,
    opponentBoost: -2
  },
  club_d1: {
    id: 'club_d1',
    name: 'Division 1',
    shortName: 'D1',
    subtitle: 'National championship qualifier · Floodlit club arena',
    rewardMult: 1.25,
    opponentBoost: 2
  },
  club_premier: {
    id: 'club_premier',
    name: 'Premier League',
    shortName: 'PREM',
    subtitle: 'Top-flight domestic rugby · Win to qualify for the Club World Cup',
    rewardMult: 1.75,
    opponentBoost: 6
  },
  club_world_cup: {
    id: 'club_world_cup',
    name: 'Club World Cup',
    shortName: 'CWC',
    subtitle: 'Global champions tournament · Full-size stadium & elite speed',
    rewardMult: 2.5,
    opponentBoost: 10
  }
};

export type StadiumTier = 'schoolboy' | 'club_low' | 'club_premier' | 'international';

export interface FieldDimensions {
  halfLength: number; // distance from halfway to try line (40..50m)
  leftTry: number;    // -halfLength
  rightTry: number;   // +halfLength
  deadBall: number;   // halfLength + in-goal depth
  touchZ: number;     // half-width (25..31m)
  line22X: number;    // distance from halfway to 22m line
  line10X: number;    // distance from halfway to 10m line
  line5X: number;     // distance from halfway to 5m line
}

export interface MatchLevelConfig {
  levelLabel: string;
  stadiumTier: StadiumTier;
  dims: FieldDimensions;
  speedMult: number;
  aiSkillMult: number;
}

export function buildFieldDimensions(halfLength: number, touchZ: number): FieldDimensions {
  const inGoal = halfLength >= 48 ? 10 : halfLength >= 44 ? 8.5 : 7.5;
  return {
    halfLength,
    leftTry: -halfLength,
    rightTry: halfLength,
    deadBall: halfLength + inGoal,
    touchZ,
    line22X: Math.round(halfLength * 0.56),
    line10X: Math.round(halfLength * 0.2),
    line5X: halfLength - 4.5
  };
}

export function getMatchLevelConfig(
  homeNation: Nation,
  awayNation: Nation,
  clubTier: ClubTier = 'club_d3',
  divisionOverride?: TeamDivision
): MatchLevelConfig {
  const division = divisionOverride || homeNation.division || awayNation.division || 'international';

  if (division === 'schoolboy') {
    return {
      levelLabel: 'SCHOOLS 1ST XV',
      stadiumTier: 'schoolboy',
      dims: buildFieldDimensions(40, 25),
      speedMult: 0.90,
      aiSkillMult: 0.84
    };
  }

  if (division === 'club') {
    const isCwcOpponent = awayNation.id.startsWith('cwc_') || homeNation.id.startsWith('cwc_');
    const effectiveTier: ClubTier = isCwcOpponent ? 'club_world_cup' : clubTier;
    if (effectiveTier === 'club_world_cup') {
      return {
        levelLabel: 'CLUB WORLD CUP',
        stadiumTier: 'international',
        dims: buildFieldDimensions(50, 31),
        speedMult: 1.12,
        aiSkillMult: 1.14
      };
    }
    if (effectiveTier === 'club_premier') {
      return {
        levelLabel: 'PREMIER LEAGUE',
        stadiumTier: 'club_premier',
        dims: buildFieldDimensions(48, 29.5),
        speedMult: 1.06,
        aiSkillMult: 1.05
      };
    }
    if (effectiveTier === 'club_d1') {
      return {
        levelLabel: 'CLUB DIVISION 1',
        stadiumTier: 'club_premier',
        dims: buildFieldDimensions(45.5, 28),
        speedMult: 1.0,
        aiSkillMult: 0.96
      };
    }
    if (effectiveTier === 'club_d2') {
      return {
        levelLabel: 'CLUB DIVISION 2',
        stadiumTier: 'club_low',
        dims: buildFieldDimensions(43, 26.5),
        speedMult: 0.95,
        aiSkillMult: 0.90
      };
    }
    return {
      levelLabel: 'CLUB DIVISION 3',
      stadiumTier: 'club_low',
      dims: buildFieldDimensions(40.5, 25.5),
      speedMult: 0.91,
      aiSkillMult: 0.85
    };
  }

  return {
    levelLabel: 'INTERNATIONAL TEST',
    stadiumTier: 'international',
    dims: buildFieldDimensions(50, 31),
    speedMult: 1.06,
    aiSkillMult: 1.04
  };
}

export interface SponsorInfo {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  badgeColor: string;
  textColor: string;
}

export const SPONSORS: SponsorInfo[] = [
  {
    id: 'malachi_foundation',
    name: 'Malachi Foundation',
    shortName: 'MALACHI FDN',
    tagline: 'Empowering African Rugby',
    badgeColor: '#155c34',
    textColor: '#65e58b'
  },
  {
    id: 'vusani_holdings',
    name: 'Vusani Holdings',
    shortName: 'VUSANI HOLD.',
    tagline: 'Strength Across Africa',
    badgeColor: '#1e293b',
    textColor: '#f6d66a'
  },
  {
    id: 'vusani_business',
    name: 'Vusani Business',
    shortName: 'VUSANI BIZ',
    tagline: 'Enterprise & Growth',
    badgeColor: '#0f2942',
    textColor: '#38bdf8'
  },
  {
    id: 'rise',
    name: 'Rise',
    shortName: 'RISE',
    tagline: 'Rise Above The Gain Line',
    badgeColor: '#7c2d12',
    textColor: '#fde047'
  },
  {
    id: 'work',
    name: 'Work',
    shortName: 'WORK',
    tagline: 'Hard Work Wins Test Matches',
    badgeColor: '#27272a',
    textColor: '#f8fafc'
  },
  {
    id: 'build',
    name: 'Build',
    shortName: 'BUILD',
    tagline: 'Build The Future XV',
    badgeColor: '#14532d',
    textColor: '#a7f3d0'
  }
];

export type KitPattern = 'hoops' | 'sash' | 'chevron' | 'stripes' | 'yoke';

export interface Nation {
  id: string;
  code: string;
  name: string;
  flag: string;
  color: string;
  trimColor: string;
  shortsColor: string;
  kitPattern?: KitPattern;
  altColor?: string;
  altTrimColor?: string;
  altShortsColor?: string;
  rating: number;
  division?: TeamDivision;
  clubTier?: ClubTier;
  city?: string;
  nickname?: string;
  sponsorId?: string;
  isCustom?: boolean;
}

export interface TeamSetupConfig {
  nationId: string;
  formation: FormationId;
  sponsorId?: string;
  squad: SquadPlayer[];
  remainingPoints: number;
}

export const TRAINING_POINTS_BUDGET = 12;

export const FORMATIONS: Record<FormationId, FormationConfig> = {
  balanced: {
    id: 'balanced',
    name: 'Balanced XV',
    summary: 'Classic 8-forward platform with #9 behind the pack, staggered midfield, and wide wings.',
    offsets: [
      [68, -44], [68, 0], [68, 44], [94, -26],
      [94, 26], [102, -88], [102, 88], [120, 0],
      [148, 0], [180, 42], [212, -172], [204, 86],
      [226, 128], [234, 172], [312, 0]
    ]
  },
  forward_pod: {
    id: 'forward_pod',
    name: 'Forward Pod',
    summary: 'Tighter pack close to the gain line for dominant ruck power and defense.',
    offsets: [
      [58, -36], [58, 0], [58, 36], [82, -22],
      [82, 22], [90, -72], [90, 72], [108, 0],
      [136, 0], [168, 34], [198, -154], [192, 72],
      [214, 112], [222, 154], [298, 0]
    ]
  },
  spread_wide: {
    id: 'spread_wide',
    name: 'Spread Wide',
    summary: 'Wide-aligned backline stretched toward touchlines to exploit wing space.',
    offsets: [
      [74, -48], [74, 0], [74, 48], [98, -30],
      [98, 30], [106, -98], [106, 98], [124, 0],
      [150, 0], [178, 48], [210, -188], [202, 96],
      [224, 144], [232, 188], [318, 0]
    ]
  }
};

export const NATIONS: Nation[] = [
  { id: 'zim', code: 'ZIM', name: 'Zimbabwe', flag: '🇿🇼', color: '#e4c342', trimColor: '#155c34', shortsColor: '#111814', kitPattern: 'hoops', altColor: '#155c34', altTrimColor: '#e4c342', altShortsColor: '#f4f6f4', rating: 85, division: 'international', city: 'Harare', nickname: 'The Sables' },
  { id: 'rsa', code: 'RSA', name: 'South Africa', flag: '🇿🇦', color: '#168f4e', trimColor: '#f0c946', shortsColor: '#f4f6f4', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#168f4e', altShortsColor: '#168f4e', rating: 94, division: 'international' },
  { id: 'nam', code: 'NAM', name: 'Namibia', flag: '🇳🇦', color: '#2b78b8', trimColor: '#d9363e', shortsColor: '#14243b', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#2b78b8', altShortsColor: '#14243b', rating: 78, division: 'international' },
  { id: 'ken', code: 'KEN', name: 'Kenya', flag: '🇰🇪', color: '#d52e37', trimColor: '#171717', shortsColor: '#171717', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#d52e37', altShortsColor: '#171717', rating: 78, division: 'international' },
  { id: 'uga', code: 'UGA', name: 'Uganda', flag: '🇺🇬', color: '#e8c431', trimColor: '#181818', shortsColor: '#181818', kitPattern: 'chevron', altColor: '#181818', altTrimColor: '#e8c431', altShortsColor: '#f4f6f4', rating: 73, division: 'international' },
  { id: 'gha', code: 'GHA', name: 'Ghana', flag: '🇬🇭', color: '#e5b92f', trimColor: '#cf2e2e', shortsColor: '#151515', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#cf2e2e', altShortsColor: '#151515', rating: 70, division: 'international' },
  { id: 'nga', code: 'NGA', name: 'Nigeria', flag: '🇳🇬', color: '#23a459', trimColor: '#ffffff', shortsColor: '#ffffff', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#1a7a42', altShortsColor: '#143b24', rating: 72, division: 'international' },
  { id: 'mar', code: 'MAR', name: 'Morocco', flag: '🇲🇦', color: '#c92d3a', trimColor: '#1a7a42', shortsColor: '#f4f4f4', kitPattern: 'chevron', altColor: '#f4f6f4', altTrimColor: '#c92d3a', altShortsColor: '#1a7a42', rating: 75, division: 'international' },
  { id: 'tun', code: 'TUN', name: 'Tunisia', flag: '🇹🇳', color: '#d93333', trimColor: '#ffffff', shortsColor: '#ffffff', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#d93333', altShortsColor: '#d93333', rating: 73, division: 'international' },
  { id: 'sen', code: 'SEN', name: 'Senegal', flag: '🇸🇳', color: '#e7ca36', trimColor: '#1c8c49', shortsColor: '#1c8c49', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#1c8c49', altShortsColor: '#14181f', rating: 71, division: 'international' },
  { id: 'mad', code: 'MAD', name: 'Madagascar', flag: '🇲🇬', color: '#ececec', trimColor: '#d43636', shortsColor: '#1d7e42', kitPattern: 'sash', altColor: '#d43636', altTrimColor: '#ffffff', altShortsColor: '#1d7e42', rating: 74, division: 'international' },
  { id: 'zam', code: 'ZAM', name: 'Zambia', flag: '🇿🇲', color: '#25a85a', trimColor: '#eb7a23', shortsColor: '#141a16', kitPattern: 'hoops', altColor: '#eb7a23', altTrimColor: '#141a16', altShortsColor: '#141a16', rating: 69, division: 'international' },
  { id: 'bot', code: 'BOT', name: 'Botswana', flag: '🇧🇼', color: '#4c99d4', trimColor: '#141414', shortsColor: '#141414', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#4c99d4', altShortsColor: '#141414', rating: 68, division: 'international' },
  { id: 'civ', code: 'CIV', name: "Côte d'Ivoire", flag: '🇨🇮', color: '#e68d34', trimColor: '#1b8f4c', shortsColor: '#f4f4f4', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#e68d34', altShortsColor: '#1b8f4c', rating: 72, division: 'international' },
  { id: 'rwa', code: 'RWA', name: 'Rwanda', flag: '🇷🇼', color: '#3988cc', trimColor: '#efc837', shortsColor: '#193654', kitPattern: 'chevron', altColor: '#efc837', altTrimColor: '#193654', altShortsColor: '#193654', rating: 69, division: 'international' },
  { id: 'cmr', code: 'CMR', name: 'Cameroon', flag: '🇨🇲', color: '#d7443c', trimColor: '#1e8a49', shortsColor: '#1e8a49', kitPattern: 'stripes', altColor: '#f5c542', altTrimColor: '#1e8a49', altShortsColor: '#1e8a49', rating: 74, division: 'international' },
  { id: 'alg', code: 'ALG', name: 'Algeria', flag: '🇩🇿', color: '#279e5e', trimColor: '#ffffff', shortsColor: '#ffffff', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#279e5e', altShortsColor: '#143b24', rating: 72, division: 'international' },
  { id: 'mli', code: 'MLI', name: 'Mali', flag: '🇲🇱', color: '#e1bb35', trimColor: '#259e4c', shortsColor: '#19221c', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#259e4c', altShortsColor: '#19221c', rating: 68, division: 'international' },
  { id: 'bfa', code: 'BFA', name: 'Burkina Faso', flag: '🇧🇫', color: '#d83c38', trimColor: '#25944d', shortsColor: '#25944d', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#d83c38', altShortsColor: '#14181f', rating: 68, division: 'international' },
  { id: 'tan', code: 'TAN', name: 'Tanzania', flag: '🇹🇿', color: '#349c64', trimColor: '#3aa0d8', shortsColor: '#161b18', kitPattern: 'sash', altColor: '#3aa0d8', altTrimColor: '#f6d66a', altShortsColor: '#161b18', rating: 69, division: 'international' }
];

export const ZIM_SCHOOLBOY_TEAMS: Nation[] = [
  { id: 'sch_stgeorges', code: 'SGC', name: "St. George's College", flag: '🇿🇼', color: '#c82832', trimColor: '#ffffff', shortsColor: '#ffffff', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#c82832', altShortsColor: '#1c1c1c', rating: 84, division: 'schoolboy', city: 'Harare', nickname: 'Saints 1st XV' },
  { id: 'sch_falcon', code: 'FLC', name: 'Falcon College', flag: '🇿🇼', color: '#d9b532', trimColor: '#1a2f5c', shortsColor: '#1a2f5c', kitPattern: 'hoops', altColor: '#1a2f5c', altTrimColor: '#d9b532', altShortsColor: '#f4f6f4', rating: 83, division: 'schoolboy', city: 'Esigodini', nickname: 'Mad Dogs 1st XV' },
  { id: 'sch_pe', code: 'PES', name: 'Prince Edward School', flag: '🇿🇼', color: '#1b6e39', trimColor: '#e4c342', shortsColor: '#132118', kitPattern: 'hoops', altColor: '#e4c342', altTrimColor: '#1b6e39', altShortsColor: '#132118', rating: 82, division: 'schoolboy', city: 'Harare', nickname: 'Tigers 1st XV' },
  { id: 'sch_peterhouse', code: 'PHS', name: 'Peterhouse Boys', flag: '🇿🇼', color: '#7a1f32', trimColor: '#e4c342', shortsColor: '#f2f2f2', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#7a1f32', altShortsColor: '#7a1f32', rating: 81, division: 'schoolboy', city: 'Marondera', nickname: 'Petreans 1st XV' },
  { id: 'sch_stjohns', code: 'SJC', name: "St. John's College", flag: '🇿🇼', color: '#1b7a43', trimColor: '#ffffff', shortsColor: '#15241b', kitPattern: 'chevron', altColor: '#f4f6f4', altTrimColor: '#1b7a43', altShortsColor: '#15241b', rating: 81, division: 'schoolboy', city: 'Harare', nickname: 'Rams 1st XV' },
  { id: 'sch_churchill', code: 'CHS', name: 'Churchill School', flag: '🇿🇼', color: '#8f222d', trimColor: '#ffffff', shortsColor: '#1c1c1c', kitPattern: 'yoke', altColor: '#1c1c1c', altTrimColor: '#d9363e', altShortsColor: '#f4f6f4', rating: 80, division: 'schoolboy', city: 'Harare', nickname: 'Bulldogs 1st XV' },
  { id: 'sch_cbc', code: 'CBC', name: 'CBC Bulawayo', flag: '🇿🇼', color: '#245aa8', trimColor: '#e4c342', shortsColor: '#12223a', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#245aa8', altShortsColor: '#12223a', rating: 79, division: 'schoolboy', city: 'Bulawayo', nickname: 'Hornets 1st XV' },
  { id: 'sch_kyle', code: 'KYL', name: 'Kyle College', flag: '🇿🇼', color: '#1c3b73', trimColor: '#e4c342', shortsColor: '#141e33', kitPattern: 'sash', altColor: '#e4c342', altTrimColor: '#1c3b73', altShortsColor: '#141e33', rating: 78, division: 'schoolboy', city: 'Masvingo', nickname: 'Lions 1st XV' }
];

export const RAINBOW_NATION_26: Nation = {
  id: 'rainbow_nation_26',
  code: 'RN26',
  name: 'Rainbow Nation 26',
  flag: '✦',
  color: '#0f766e',
  trimColor: '#f6d66a',
  shortsColor: '#14181f',
  kitPattern: 'chevron',
  altColor: '#f4f6f4',
  altTrimColor: '#0f766e',
  altShortsColor: '#14181f',
  rating: 87,
  division: 'club',
  clubTier: 'club_premier',
  city: 'Harare',
  nickname: 'Rainbow XV',
  sponsorId: 'malachi_foundation'
};

export const ZIM_CLUB_PREMIER_TEAMS: Nation[] = [
  RAINBOW_NATION_26,
  { id: 'clb_ogs', code: 'OGS', name: 'Old Georgians', flag: '🇿🇼', color: '#2466b0', trimColor: '#ffffff', shortsColor: '#142338', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#2466b0', altShortsColor: '#142338', rating: 86, division: 'club', clubTier: 'club_premier', city: 'Harare', nickname: 'Dragons' },
  { id: 'clb_hsc', code: 'HSC', name: 'Harare Sports Club', flag: '🇿🇼', color: '#cf2d35', trimColor: '#151515', shortsColor: '#151515', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#cf2d35', altShortsColor: '#151515', rating: 85, division: 'club', clubTier: 'club_premier', city: 'Harare', nickname: 'Red Lions' },
  { id: 'clb_ohs', code: 'OHS', name: 'Old Hararians', flag: '🇿🇼', color: '#1b8248', trimColor: '#ffffff', shortsColor: '#ffffff', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#1b8248', altShortsColor: '#13241a', rating: 84, division: 'club', clubTier: 'club_premier', city: 'Harare', nickname: 'Old Boys' },
  { id: 'clb_warriors', code: 'MAT', name: 'Matabeleland Warriors', flag: '🇿🇼', color: '#e4c342', trimColor: '#171717', shortsColor: '#171717', kitPattern: 'stripes', altColor: '#1c1f24', altTrimColor: '#e4c342', altShortsColor: '#e4c342', rating: 82, division: 'club', clubTier: 'club_premier', city: 'Bulawayo', nickname: 'Warriors' },
  { id: 'clb_oms', code: 'OMS', name: 'Old Miltonians', flag: '🇿🇼', color: '#7c2130', trimColor: '#ffffff', shortsColor: '#1f1618', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#7c2130', altShortsColor: '#1f1618', rating: 81, division: 'club', clubTier: 'club_premier', city: 'Bulawayo', nickname: 'OMs' },
  { id: 'clb_pitbulls', code: 'PIT', name: 'Pitbulls Rugby', flag: '🇿🇼', color: '#232724', trimColor: '#d9363e', shortsColor: '#121413', kitPattern: 'chevron', altColor: '#d9363e', altTrimColor: '#121413', altShortsColor: '#f4f6f4', rating: 80, division: 'club', clubTier: 'club_premier', city: 'Harare', nickname: 'Pitbulls' },
  { id: 'clb_mutare', code: 'MSC', name: 'Mutare Sports Club', flag: '🇿🇼', color: '#218c4e', trimColor: '#e4c342', shortsColor: '#13241a', kitPattern: 'sash', altColor: '#e4c342', altTrimColor: '#218c4e', altShortsColor: '#13241a', rating: 78, division: 'club', clubTier: 'club_premier', city: 'Mutare', nickname: 'Sharks' },
  { id: 'clb_gweru', code: 'GSC', name: 'Gweru Sports Club', flag: '🇿🇼', color: '#2872b8', trimColor: '#e4c342', shortsColor: '#132033', kitPattern: 'chevron', altColor: '#e4c342', altTrimColor: '#132033', altShortsColor: '#132033', rating: 77, division: 'club', clubTier: 'club_premier', city: 'Gweru', nickname: 'Midlands XV' }
];

export const ZIM_CLUB_D1_TEAMS: Nation[] = [
  { id: 'clb_d1_busters', code: 'BUS', name: 'Busters RFC', flag: '🇿🇼', color: '#1d4ed8', trimColor: '#facc15', shortsColor: '#111827', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#1d4ed8', altShortsColor: '#111827', rating: 81, division: 'club', clubTier: 'club_d1', city: 'Bulawayo', nickname: 'Busters XV' },
  { id: 'clb_d1_police', code: 'POL', name: 'Police Defenders', flag: '🇿🇼', color: '#1f2937', trimColor: '#38bdf8', shortsColor: '#0f172a', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#1f2937', altShortsColor: '#0f172a', rating: 80, division: 'club', clubTier: 'club_d1', city: 'Harare', nickname: 'Black Mambas' },
  { id: 'clb_d1_airforce', code: 'AIR', name: 'Air Force Falcons', flag: '🇿🇼', color: '#0369a1', trimColor: '#f8fafc', shortsColor: '#0c233a', kitPattern: 'chevron', altColor: '#f8fafc', altTrimColor: '#0369a1', altShortsColor: '#0c233a', rating: 79, division: 'club', clubTier: 'club_d1', city: 'Gweru', nickname: 'Thornhill Falcons' },
  { id: 'clb_d1_redcliff', code: 'RED', name: 'Redcliff Steelers', flag: '🇿🇼', color: '#b91c1c', trimColor: '#e5e7eb', shortsColor: '#18181b', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#b91c1c', altShortsColor: '#18181b', rating: 79, division: 'club', clubTier: 'club_d1', city: 'Kwekwe', nickname: 'Steelers' },
  { id: 'clb_d1_victoria', code: 'VIC', name: 'Victoria Falls Thunder', flag: '🇿🇼', color: '#047857', trimColor: '#facc15', shortsColor: '#0f2419', kitPattern: 'stripes', altColor: '#facc15', altTrimColor: '#047857', altShortsColor: '#0f2419', rating: 78, division: 'club', clubTier: 'club_d1', city: 'Victoria Falls', nickname: 'Mosi XV' },
  { id: 'clb_d1_masvingo', code: 'MAS', name: 'Masvingo Great XV', flag: '🇿🇼', color: '#92400e', trimColor: '#fde047', shortsColor: '#1c1917', kitPattern: 'hoops', altColor: '#fde047', altTrimColor: '#92400e', altShortsColor: '#1c1917', rating: 77, division: 'club', clubTier: 'club_d1', city: 'Masvingo', nickname: 'Monoliths' },
  { id: 'clb_d1_chegutu', code: 'CHG', name: 'Chegutu Pirates', flag: '🇿🇼', color: '#18181b', trimColor: '#ef4444', shortsColor: '#f4f6f4', kitPattern: 'sash', altColor: '#ef4444', altTrimColor: '#18181b', altShortsColor: '#18181b', rating: 76, division: 'club', clubTier: 'club_d1', city: 'Chegutu', nickname: 'Pirates' },
  { id: 'clb_d1_marondera', code: 'MRD', name: 'Marondera Pines', flag: '🇿🇼', color: '#166534', trimColor: '#f8fafc', shortsColor: '#112218', kitPattern: 'chevron', altColor: '#f4f6f4', altTrimColor: '#166534', altShortsColor: '#112218', rating: 76, division: 'club', clubTier: 'club_d1', city: 'Marondera', nickname: 'Highland Pines' }
];

export const ZIM_CLUB_D2_TEAMS: Nation[] = [
  { id: 'clb_d2_chitungwiza', code: 'CHI', name: 'Chitungwiza Cobras', flag: '🇿🇼', color: '#0f766e', trimColor: '#facc15', shortsColor: '#111815', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#0f766e', altShortsColor: '#111815', rating: 75, division: 'club', clubTier: 'club_d2', city: 'Chitungwiza', nickname: 'Cobras' },
  { id: 'clb_d2_kwekwe', code: 'KWE', name: 'Kwekwe Buffaloes', flag: '🇿🇼', color: '#7c2d12', trimColor: '#f4f6f4', shortsColor: '#1c1917', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#7c2d12', altShortsColor: '#1c1917', rating: 74, division: 'club', clubTier: 'club_d2', city: 'Kwekwe', nickname: 'Buffaloes' },
  { id: 'clb_d2_kadoma', code: 'KAD', name: 'Kadoma Miners', flag: '🇿🇼', color: '#ca8a04', trimColor: '#18181b', shortsColor: '#18181b', kitPattern: 'hoops', altColor: '#18181b', altTrimColor: '#ca8a04', altShortsColor: '#f4f6f4', rating: 74, division: 'club', clubTier: 'club_d2', city: 'Kadoma', nickname: 'Gold Miners' },
  { id: 'clb_d2_chinhoyi', code: 'CHN', name: 'Chinhoyi Caves XV', flag: '🇿🇼', color: '#0284c7', trimColor: '#1e293b', shortsColor: '#0f172a', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#0284c7', altShortsColor: '#0f172a', rating: 73, division: 'club', clubTier: 'club_d2', city: 'Chinhoyi', nickname: 'Blue Pools' },
  { id: 'clb_d2_bindura', code: 'BIN', name: 'Bindura Nickelbacks', flag: '🇿🇼', color: '#4338ca', trimColor: '#facc15', shortsColor: '#1e1b4b', kitPattern: 'chevron', altColor: '#facc15', altTrimColor: '#4338ca', altShortsColor: '#1e1b4b', rating: 72, division: 'club', clubTier: 'club_d2', city: 'Bindura', nickname: 'Valley XV' },
  { id: 'clb_d2_rusape', code: 'RUS', name: 'Rusape Rovers', flag: '🇿🇼', color: '#be123c', trimColor: '#f8fafc', shortsColor: '#1f1218', kitPattern: 'hoops', altColor: '#f8fafc', altTrimColor: '#be123c', altShortsColor: '#1f1218', rating: 71, division: 'club', clubTier: 'club_d2', city: 'Rusape', nickname: 'Eastern Rovers' },
  { id: 'clb_d2_zvishavane', code: 'ZVI', name: 'Zvishavane Platinum', flag: '🇿🇼', color: '#334155', trimColor: '#65e58b', shortsColor: '#0f172a', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#334155', altShortsColor: '#0f172a', rating: 71, division: 'club', clubTier: 'club_d2', city: 'Zvishavane', nickname: 'Miners XV' },
  { id: 'clb_d2_hwange', code: 'HWA', name: 'Hwange Colliery', flag: '🇿🇼', color: '#1c1917', trimColor: '#f97316', shortsColor: '#1c1917', kitPattern: 'stripes', altColor: '#f97316', altTrimColor: '#1c1917', altShortsColor: '#f4f6f4', rating: 70, division: 'club', clubTier: 'club_d2', city: 'Hwange', nickname: 'Colliery XV' }
];

export const ZIM_CLUB_D3_TEAMS: Nation[] = [
  { id: 'clb_d3_mbare', code: 'MBR', name: 'Mbare Academy XV', flag: '🇿🇼', color: '#dc2626', trimColor: '#facc15', shortsColor: '#141414', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#dc2626', altShortsColor: '#141414', rating: 69, division: 'club', clubTier: 'club_d3', city: 'Harare', nickname: 'Mbare Lions' },
  { id: 'clb_d3_norton', code: 'NOR', name: 'Norton Lakesiders', flag: '🇿🇼', color: '#2563eb', trimColor: '#f8fafc', shortsColor: '#172554', kitPattern: 'sash', altColor: '#f8fafc', altTrimColor: '#2563eb', altShortsColor: '#172554', rating: 68, division: 'club', clubTier: 'club_d3', city: 'Norton', nickname: 'Lakesiders' },
  { id: 'clb_d3_kariba', code: 'KAR', name: 'Kariba Tigers', flag: '🇿🇼', color: '#ea580c', trimColor: '#18181b', shortsColor: '#18181b', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#ea580c', altShortsColor: '#18181b', rating: 68, division: 'club', clubTier: 'club_d3', city: 'Kariba', nickname: 'Zambezi Tigers' },
  { id: 'clb_d3_karoi', code: 'KRO', name: 'Karoi Farmers', flag: '🇿🇼', color: '#15803d', trimColor: '#fde047', shortsColor: '#14261a', kitPattern: 'yoke', altColor: '#fde047', altTrimColor: '#15803d', altShortsColor: '#14261a', rating: 67, division: 'club', clubTier: 'club_d3', city: 'Karoi', nickname: 'Hurungwe XV' },
  { id: 'clb_d3_beitbridge', code: 'BBG', name: 'Beitbridge Limpopo', flag: '🇿🇼', color: '#991b1b', trimColor: '#f8fafc', shortsColor: '#1c1917', kitPattern: 'chevron', altColor: '#f8fafc', altTrimColor: '#991b1b', altShortsColor: '#1c1917', rating: 66, division: 'club', clubTier: 'club_d3', city: 'Beitbridge', nickname: 'Border XV' },
  { id: 'clb_d3_plumtree', code: 'PLM', name: 'Plumtree Borderers', flag: '🇿🇼', color: '#475569', trimColor: '#38bdf8', shortsColor: '#0f172a', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#475569', altShortsColor: '#0f172a', rating: 65, division: 'club', clubTier: 'club_d3', city: 'Plumtree', nickname: 'Borderers' },
  { id: 'clb_d3_gwanda', code: 'GWA', name: 'Gwanda Wildcats', flag: '🇿🇼', color: '#a16207', trimColor: '#14181f', shortsColor: '#14181f', kitPattern: 'sash', altColor: '#14181f', altTrimColor: '#a16207', altShortsColor: '#f4f6f4', rating: 65, division: 'club', clubTier: 'club_d3', city: 'Gwanda', nickname: 'Wildcats' },
  { id: 'clb_d3_chipinge', code: 'CHP', name: 'Chipinge Highlanders', flag: '🇿🇼', color: '#059669', trimColor: '#f8fafc', shortsColor: '#064e3b', kitPattern: 'chevron', altColor: '#f8fafc', altTrimColor: '#059669', altShortsColor: '#064e3b', rating: 64, division: 'club', clubTier: 'club_d3', city: 'Chipinge', nickname: 'Highlanders' }
];

export const ZIM_CLUB_TEAMS: Nation[] = [
  ...ZIM_CLUB_PREMIER_TEAMS,
  ...ZIM_CLUB_D1_TEAMS,
  ...ZIM_CLUB_D2_TEAMS,
  ...ZIM_CLUB_D3_TEAMS
];

export const WORLD_CUP_CLUBS: Nation[] = [
  { id: 'cwc_crusaders', code: 'CRU', name: 'Canterbury Crusaders', flag: '🇳🇿', color: '#cf2027', trimColor: '#141414', shortsColor: '#141414', kitPattern: 'sash', altColor: '#f4f6f4', altTrimColor: '#cf2027', altShortsColor: '#141414', rating: 95, division: 'club', clubTier: 'club_world_cup', city: 'Christchurch', nickname: 'Crusaders' },
  { id: 'cwc_toulouse', code: 'TLS', name: 'Stade Toulousain', flag: '🇫🇷', color: '#b91c1c', trimColor: '#141414', shortsColor: '#141414', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#b91c1c', altShortsColor: '#141414', rating: 95, division: 'club', clubTier: 'club_world_cup', city: 'Toulouse', nickname: 'Les Rouge et Noir' },
  { id: 'cwc_leinster', code: 'LEI', name: 'Leinster Rugby', flag: '🇮🇪', color: '#1d4ed8', trimColor: '#f6d66a', shortsColor: '#0f172a', kitPattern: 'yoke', altColor: '#f4f6f4', altTrimColor: '#1d4ed8', altShortsColor: '#0f172a', rating: 94, division: 'club', clubTier: 'club_world_cup', city: 'Dublin', nickname: 'Leinster XV' },
  { id: 'cwc_bulls', code: 'BUL', name: 'Vodacom Bulls', flag: '🇿🇦', color: '#2563eb', trimColor: '#ffffff', shortsColor: '#111827', kitPattern: 'hoops', altColor: '#f4f6f4', altTrimColor: '#2563eb', altShortsColor: '#111827', rating: 92, division: 'club', clubTier: 'club_world_cup', city: 'Pretoria', nickname: 'Blue Bulls' },
  { id: 'cwc_stormers', code: 'STO', name: 'DHL Stormers', flag: '🇿🇦', color: '#1e3a8a', trimColor: '#f8fafc', shortsColor: '#0f172a', kitPattern: 'chevron', altColor: '#38bdf8', altTrimColor: '#0f172a', altShortsColor: '#0f172a', rating: 91, division: 'club', clubTier: 'club_world_cup', city: 'Cape Town', nickname: 'Stormers' },
  { id: 'cwc_saracens', code: 'SAR', name: 'Saracens FC', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', color: '#1c1917', trimColor: '#dc2626', shortsColor: '#141414', kitPattern: 'sash', altColor: '#dc2626', altTrimColor: '#141414', altShortsColor: '#f4f6f4', rating: 91, division: 'club', clubTier: 'club_world_cup', city: 'London', nickname: 'Sarries' },
  { id: 'cwc_larochelle', code: 'LAR', name: 'Stade Rochelais', flag: '🇫🇷', color: '#eab308', trimColor: '#141414', shortsColor: '#141414', kitPattern: 'hoops', altColor: '#141414', altTrimColor: '#eab308', altShortsColor: '#f4f6f4', rating: 92, division: 'club', clubTier: 'club_world_cup', city: 'La Rochelle', nickname: 'Maritimes' },
  { id: 'cwc_panasonic', code: 'WKJ', name: 'Saitama Wild Knights', flag: '🇯🇵', color: '#1d4ed8', trimColor: '#38bdf8', shortsColor: '#172554', kitPattern: 'stripes', altColor: '#f4f6f4', altTrimColor: '#1d4ed8', altShortsColor: '#172554', rating: 90, division: 'club', clubTier: 'club_world_cup', city: 'Kumagaya', nickname: 'Wild Knights' }
];

export const DEFAULT_CLUB_TIER_BY_ID: Record<string, ClubTier> = Object.fromEntries([
  ...ZIM_CLUB_PREMIER_TEAMS.map(c => [c.id, 'club_premier' as ClubTier]),
  ...ZIM_CLUB_D1_TEAMS.map(c => [c.id, 'club_d1' as ClubTier]),
  ...ZIM_CLUB_D2_TEAMS.map(c => [c.id, 'club_d2' as ClubTier]),
  ...ZIM_CLUB_D3_TEAMS.map(c => [c.id, 'club_d3' as ClubTier]),
  ...WORLD_CUP_CLUBS.map(c => [c.id, 'club_world_cup' as ClubTier])
]);

let customClubRegistry: Nation[] = [];

export function setRegisteredCustomClubs(clubs: Nation[]): void {
  customClubRegistry = clubs.map(c => ({ ...c, division: 'club', isCustom: true }));
}

export function getRegisteredCustomClubs(): Nation[] {
  return customClubRegistry;
}

export function getEffectiveClubTierForClub(
  clubId: string,
  overrides: Record<string, ClubTier> = {},
  customClubs: Nation[] = customClubRegistry
): ClubTier {
  const override = overrides[clubId];
  if (override && CLUB_TIER_ORDER.includes(override)) return override;
  const custom = customClubs.find(c => c.id === clubId);
  if (custom?.clubTier && CLUB_TIER_ORDER.includes(custom.clubTier)) return custom.clubTier;
  return DEFAULT_CLUB_TIER_BY_ID[clubId] || 'club_d3';
}

export function getClubsForTier(
  tier: ClubTier,
  overrides: Record<string, ClubTier> = {},
  customClubs: Nation[] = customClubRegistry
): Nation[] {
  if (tier === 'club_world_cup') {
    return WORLD_CUP_CLUBS;
  }
  const combined = [...customClubs, ...ZIM_CLUB_TEAMS];
  const seen = new Set<string>();
  const result: Nation[] = [];
  for (const club of combined) {
    if (seen.has(club.id)) continue;
    seen.add(club.id);
    if (getEffectiveClubTierForClub(club.id, overrides, customClubs) === tier) {
      result.push(club);
    }
  }
  return result;
}

export const ALL_TEAMS: Nation[] = [
  ...NATIONS,
  ...ZIM_SCHOOLBOY_TEAMS,
  ...ZIM_CLUB_TEAMS,
  ...WORLD_CUP_CLUBS
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map(ch => ch + ch)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function perceptualColorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

export interface ResolvedMatchKits {
  home: Nation;
  away: Nation;
  awayChanged: boolean;
}

const FALLBACK_AWAY_STRIPS: { color: string; shorts: string; pattern: KitPattern }[] = [
  { color: '#f4f6f4', shorts: '#14181f', pattern: 'sash' },
  { color: '#161b22', shorts: '#f4f6f4', pattern: 'chevron' },
  { color: '#f5c542', shorts: '#14181f', pattern: 'hoops' },
  { color: '#dc2626', shorts: '#f4f6f4', pattern: 'stripes' },
  { color: '#2563eb', shorts: '#f4f6f4', pattern: 'yoke' }
];

export function resolveMatchKits(homeNation: Nation, awayNation: Nation): ResolvedMatchKits {
  const primaryDist = perceptualColorDistance(homeNation.color, awayNation.color);
  // Also catch teal vs emerald/green or dark vs dark that look similar under stadium lighting
  const trimDist = perceptualColorDistance(homeNation.trimColor, awayNation.trimColor);
  const isSimilar = primaryDist < 148 || (primaryDist < 195 && trimDist < 110);

  if (!isSimilar) {
    // Still separate shorts if both teams wear identical dark/white shorts so rucks read cleanly
    const shortsDist = perceptualColorDistance(homeNation.shortsColor, awayNation.shortsColor);
    if (shortsDist < 65) {
      const altShorts =
        perceptualColorDistance(homeNation.shortsColor, '#f4f6f4') > 160 ? '#f4f6f4' : '#14181f';
      return {
        home: homeNation,
        away: { ...awayNation, shortsColor: altShorts },
        awayChanged: false
      };
    }
    return { home: homeNation, away: awayNation, awayChanged: false };
  }

  // Try curated alt kit first if it separates strongly from home kit
  if (
    awayNation.altColor &&
    perceptualColorDistance(homeNation.color, awayNation.altColor) >= 165
  ) {
    const candidateShorts = awayNation.altShortsColor || awayNation.shortsColor;
    const finalShorts =
      perceptualColorDistance(homeNation.shortsColor, candidateShorts) < 70
        ? perceptualColorDistance(homeNation.shortsColor, '#f4f6f4') > 160
          ? '#f4f6f4'
          : '#14181f'
        : candidateShorts;
    return {
      home: homeNation,
      away: {
        ...awayNation,
        color: awayNation.altColor,
        trimColor: awayNation.altTrimColor || awayNation.color,
        shortsColor: finalShorts,
        kitPattern: awayNation.kitPattern === 'hoops' ? 'sash' : 'hoops'
      },
      awayChanged: true
    };
  }

  // Otherwise pick the highest-contrast fallback away strip
  let best = FALLBACK_AWAY_STRIPS[0];
  let bestDist = -1;
  for (const strip of FALLBACK_AWAY_STRIPS) {
    const d = perceptualColorDistance(homeNation.color, strip.color);
    if (d > bestDist) {
      bestDist = d;
      best = strip;
    }
  }
  const trimChoice =
    perceptualColorDistance(best.color, awayNation.color) >= 120
      ? awayNation.color
      : perceptualColorDistance(best.color, '#14181f') >= 120
      ? '#14181f'
      : '#f4f6f4';

  return {
    home: homeNation,
    away: {
      ...awayNation,
      color: best.color,
      trimColor: trimChoice,
      shortsColor: best.shorts,
      kitPattern: best.pattern
    },
    awayChanged: true
  };
}

const POSITION_ROLES: { pos: string; unit: 'Forward' | 'Back'; paceMod: number; powerMod: number; handMod: number }[] = [
  { pos: 'Loosehead Prop', unit: 'Forward', paceMod: -14, powerMod: 15, handMod: -6 },
  { pos: 'Hooker', unit: 'Forward', paceMod: -10, powerMod: 12, handMod: 2 },
  { pos: 'Tighthead Prop', unit: 'Forward', paceMod: -15, powerMod: 16, handMod: -7 },
  { pos: 'Lock', unit: 'Forward', paceMod: -9, powerMod: 13, handMod: -3 },
  { pos: 'Lock', unit: 'Forward', paceMod: -8, powerMod: 13, handMod: -2 },
  { pos: 'Blindside Flanker', unit: 'Forward', paceMod: 0, powerMod: 11, handMod: 1 },
  { pos: 'Openside Flanker', unit: 'Forward', paceMod: 2, powerMod: 10, handMod: 3 },
  { pos: 'Number Eight', unit: 'Forward', paceMod: 1, powerMod: 14, handMod: 3 },
  { pos: 'Scrum-Half', unit: 'Back', paceMod: 10, powerMod: -8, handMod: 14 },
  { pos: 'Fly-Half', unit: 'Back', paceMod: 9, powerMod: -5, handMod: 15 },
  { pos: 'Left Wing', unit: 'Back', paceMod: 16, powerMod: -4, handMod: 5 },
  { pos: 'Inside Centre', unit: 'Back', paceMod: 8, powerMod: 6, handMod: 8 },
  { pos: 'Outside Centre', unit: 'Back', paceMod: 11, powerMod: 3, handMod: 9 },
  { pos: 'Right Wing', unit: 'Back', paceMod: 17, powerMod: -4, handMod: 5 },
  { pos: 'Fullback', unit: 'Back', paceMod: 14, powerMod: 0, handMod: 11 },
  // Reserves
  { pos: 'Front Row Res.', unit: 'Forward', paceMod: -11, powerMod: 12, handMod: -4 },
  { pos: 'Second Row Res.', unit: 'Forward', paceMod: -8, powerMod: 11, handMod: -2 },
  { pos: 'Back Row Res.', unit: 'Forward', paceMod: 2, powerMod: 10, handMod: 2 },
  { pos: 'Halfback Res.', unit: 'Back', paceMod: 10, powerMod: -6, handMod: 11 },
  { pos: 'Utility Back Res.', unit: 'Back', paceMod: 13, powerMod: -1, handMod: 8 }
];

const FIRST_INITIALS = ['T', 'K', 'M', 'S', 'D', 'L', 'B', 'J', 'N', 'C', 'A', 'E', 'F', 'R', 'P', 'O', 'W', 'Z', 'G', 'H'];

const SURNAMES_BY_REGION: string[][] = [
  ['Moyo', 'Ndlovu', 'Sibanda', 'Chikwanda', 'Mupfumi', 'Takawira', 'Ncube', 'Gumede', 'Mhlanga', 'Mutasa', 'Dube', 'Chibanda', 'Katsande', 'Banda', 'Nyoni', 'Zhou', 'Mpofu', 'Mapfumo', 'Shumba', 'Makoni'],
  ['Kolisi', 'Etzebeth', 'Pollard', 'Mapimpi', 'Am', 'Kriel', 'de Allende', 'Du Toit', 'Marx', 'Nche', 'Willemse', 'Arendse', 'Reinach', 'Smith', 'Kitshoff', 'Vermeulen', 'Mostert', 'Williams', 'Libbok', 'Moodie'],
  ['Deysel', 'Burger', 'Loubser', 'van Lill', 'Kisting', 'Conradie', 'Katjijeko', 'Venter', 'Tjiueza', 'Mouton', 'Retief', 'du Plessis', 'Rossouw', 'Swanepoel', 'Botha', 'Stevens', 'Coetzee', 'Meyer', 'Damens', 'Plaatjies'],
  ['Odhiambo', 'Injera', 'Ambaka', 'Oluoch', 'Otieno', 'Wekesa', 'Kiptoo', 'Mutua', 'Kamau', 'Njoroge', 'Mwangi', 'Ayodele', 'Ochieng', 'Barasa', 'Karanja', 'Kimani', 'Omondi', 'Kibet', 'Simiyu', 'Tana'],
  ['Okello', 'Wokorach', 'Odongo', 'Mugisha', 'Kasito', 'Kato', 'Ssemogerere', 'Byaruhanga', 'Kiggundu', 'Ouma', 'Opio', 'Lubega', 'Otim', 'Musinguzi', 'Tumusiime', 'Kizza', 'Atuhaire', 'Kagame', 'Mukasa', 'Ssali'],
  ['Mensah', 'Appiah', 'Boateng', 'Osei', 'Owusu', 'Tetteh', 'Asante', 'Agyemang', 'Amoah', 'Quaye', 'Baffour', 'Kumi', 'Antwi', 'Adjei', 'Badu', 'Frimpong', 'Sarpong', 'Yeboah', 'Danso', 'Gyamfi'],
  ['Adeyemi', 'Okafor', 'Balogun', 'Eze', 'Adebayo', 'Chukwu', 'Ibrahim', 'Olatunji', 'Nwosu', 'Okoro', 'Bakare', 'Akinola', 'Uche', 'Ojo', 'Danladi', 'Oni', 'Suleiman', 'Fashola', 'Obi', 'Lawal'],
  ['Benali', 'El Idrissi', 'Berrada', 'Tazi', 'Amrani', 'Chakir', 'Ziani', 'Kabbaj', 'Mansouri', 'Fassi', 'Alaoui', 'Bennani', 'Kadiri', 'Lahlou', 'Ouazzani', 'Sefrioui', 'Zniber', 'Rami', 'Bouchta', 'Filali'],
  ['Trabelsi', 'Ben Amor', 'Jaziri', 'Gharbi', 'Mellouli', 'Ayari', 'Khelifi', 'Sassi', 'Haddad', 'Msakni', 'Chebbi', 'Masmoudi', 'Dridi', 'Bouazizi', 'Zouari', 'Belaid', 'Maaloul', 'Abdennour', 'Khenissi', 'Mejri'],
  ['Diallo', 'Ndiaye', 'Fall', 'Sow', 'Diop', 'Ba', 'Faye', 'Gueye', 'Cisse', 'Mendy', 'Sarr', 'Toure', 'Kouyate', 'Camara', 'Mane', 'Sy', 'Niang', 'Thiam', 'Kane', 'Mbaye']
];

function clampAttr(n: number): number {
  return Math.max(52, Math.min(98, Math.round(n)));
}

export function getNationById(id: string): Nation {
  return customClubRegistry.find(n => n.id === id) || ALL_TEAMS.find(n => n.id === id) || NATIONS[0];
}

function hashIdToIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % 100;
}

const CUSTOM_ROSTERS: Record<string, string[]> = {
  rainbow_nation_26: [
    'P. Chimeto',
    'T. Nyafesa',
    'I. Machabe',
    'A. Shonhiwa',
    'S. Kanhukanhwe',
    'A. Chinhanzvavana',
    'D. Mavhuwani',
    'K. Mungoza',
    'A. Chapata',
    'M. Moyo',
    'C. Sabawu',
    'M. Mombe',
    'R. Mudzingenyama',
    'U. Zimbiri',
    'B. Mumba'
  ]
};

export function generateSquadForNation(nationId: string): SquadPlayer[] {
  const team = getNationById(nationId);
  const foundIdx = ALL_TEAMS.findIndex(n => n.id === nationId);
  const allIdx = foundIdx >= 0 ? foundIdx : hashIdToIndex(nationId);
  // Zimbabwe schoolboy & club sides draw from Zimbabwe surname pool (index 0)
  const isZimDomestic = team.division === 'schoolboy' || team.division === 'club';
  const surnamePool = isZimDomestic
    ? SURNAMES_BY_REGION[0]
    : SURNAMES_BY_REGION[allIdx % SURNAMES_BY_REGION.length];
  const customRoster = CUSTOM_ROSTERS[nationId];

  return POSITION_ROLES.map((role, idx) => {
    const variance = ((allIdx * 7 + idx * 13) % 7) - 3;
    const basePace = clampAttr(team.rating + role.paceMod + variance);
    const basePower = clampAttr(team.rating + role.powerMod - variance);
    const baseHand = clampAttr(team.rating + role.handMod + ((idx % 3) - 1) * 2);

    const initial = FIRST_INITIALS[(allIdx * 3 + idx) % FIRST_INITIALS.length];
    const surname = surnamePool[(idx + (allIdx % 5) * 3) % surnamePool.length];
    const playerName = customRoster?.[idx] ?? `${initial}. ${surname}`;

    return {
      id: `${nationId}_p${idx + 1}`,
      slotNumber: idx + 1,
      name: playerName,
      position: role.pos,
      unit: role.unit,
      baseAttributes: {
        pace: basePace,
        power: basePower,
        handling: baseHand
      },
      bonusAttributes: { pace: 0, power: 0, handling: 0 }
    };
  });
}

export function getDefaultSponsorId(nationId: string): string {
  const team = getNationById(nationId);
  if (team.sponsorId) return team.sponsorId;
  const foundIdx = ALL_TEAMS.findIndex(n => n.id === nationId);
  const idx = foundIdx >= 0 ? foundIdx : hashIdToIndex(nationId);
  if (idx <= 0) return 'malachi_foundation';
  // Weight heavily toward Malachi Foundation, Vusani Holdings, Vusani Business, Rise, Work, Build
  const weightedIds = [
    'malachi_foundation',
    'vusani_holdings',
    'vusani_business',
    'malachi_foundation',
    'rise',
    'work',
    'build',
    'vusani_holdings',
    'vusani_business'
  ];
  return weightedIds[idx % weightedIds.length];
}

export function getSponsorById(sponsorId?: string): SponsorInfo {
  return SPONSORS.find(s => s.id === sponsorId) || SPONSORS[0];
}

export function getTeamSponsor(nation: Nation, setup?: TeamSetupConfig): SponsorInfo {
  const id = setup?.sponsorId || nation.sponsorId || getDefaultSponsorId(nation.id);
  return getSponsorById(id);
}

export function createDefaultTeamSetup(nationId: string): TeamSetupConfig {
  return {
    nationId,
    formation: 'balanced',
    sponsorId: getDefaultSponsorId(nationId),
    squad: generateSquadForNation(nationId),
    remainingPoints: TRAINING_POINTS_BUDGET
  };
}

export function getEffectiveAttr(player: SquadPlayer, attr: keyof PlayerAttributes): number {
  return Math.min(99, player.baseAttributes[attr] + player.bonusAttributes[attr]);
}

export function getTeamOverallRating(setup: TeamSetupConfig): number {
  const starters = setup.squad.slice(0, 15);
  const sum = starters.reduce((acc, p) => {
    const avg =
      (getEffectiveAttr(p, 'pace') +
        getEffectiveAttr(p, 'power') +
        getEffectiveAttr(p, 'handling')) /
      3;
    return acc + avg;
  }, 0);
  return Math.round(sum / 15);
}
