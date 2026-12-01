import {
  CLUB_TIER_INFO,
  ClubTier,
  Nation,
  PlayerAttributes,
  SquadPlayer,
  TeamDivision,
  getEffectiveAttr
} from './nations';
import { MatchStats } from '../game/rugby3dTypes';

export interface MarketPlayer {
  id: string;
  name: string;
  position: string;
  unit: 'Forward' | 'Back';
  preferredSlot: number; // 1..15
  tier: TeamDivision;
  nationalityFlag: string;
  originLabel: string;
  baseAttributes: PlayerAttributes;
  askingPrice: number;
}

export interface MatchRewardBreakdown {
  division: TeamDivision;
  clubTier?: ClubTier;
  resultLabel: 'WIN' | 'DRAW' | 'LOSS';
  baseReward: number;
  tryBonus: number;
  kickBonus: number;
  impactBonus: number;
  tournamentBonus: number;
  totalEarned: number;
}

export interface MoneyTransaction {
  id: string;
  timestamp: number;
  label: string;
  amount: number; // positive = income, negative = spend
}

export const INITIAL_TREASURY = 12000;
export const SCOUT_REFRESH_COST = 500;

export function formatCurrency(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-US');
  return amount < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function getPlayerOverall(player: {
  baseAttributes: PlayerAttributes;
  bonusAttributes?: PlayerAttributes;
}): number {
  const bonus = player.bonusAttributes || { pace: 0, power: 0, handling: 0 };
  const pace = Math.min(99, player.baseAttributes.pace + bonus.pace);
  const power = Math.min(99, player.baseAttributes.power + bonus.power);
  const handling = Math.min(99, player.baseAttributes.handling + bonus.handling);
  return Math.round((pace + power + handling) / 3);
}

export function getPlayerMarketValue(
  player: { baseAttributes: PlayerAttributes; bonusAttributes?: PlayerAttributes },
  division: TeamDivision = 'international'
): number {
  const ovr = getPlayerOverall(player);
  const divMult = division === 'schoolboy' ? 0.45 : division === 'club' ? 0.72 : 1.0;
  const raw = Math.pow(Math.max(1, ovr - 48), 1.75) * 14 * divMult;
  return Math.max(800, Math.round(raw / 100) * 100);
}

export function getPlayerSellValue(
  player: { baseAttributes: PlayerAttributes; bonusAttributes?: PlayerAttributes },
  division: TeamDivision = 'international'
): number {
  const mv = getPlayerMarketValue(player, division);
  return Math.max(600, Math.round((mv * 0.8) / 100) * 100);
}

export function getChampionPrizeForTournament(
  division: TeamDivision = 'international',
  clubTier: ClubTier | 'none' = 'none'
): number {
  if (division === 'schoolboy') return 8000;
  if (division === 'club') {
    const mult = clubTier !== 'none' ? CLUB_TIER_INFO[clubTier].rewardMult : 1.0;
    return Math.round(20000 * mult);
  }
  return 45000;
}

export function computeMatchMonetaryReward(
  stats: MatchStats,
  homeNation: Nation,
  isTournamentChampion: boolean,
  clubTier: ClubTier = 'club_d3'
): MatchRewardBreakdown {
  const division: TeamDivision = homeNation.division || 'international';
  const resultLabel: 'WIN' | 'DRAW' | 'LOSS' =
    stats.homeScore > stats.awayScore
      ? 'WIN'
      : stats.homeScore === stats.awayScore
      ? 'DRAW'
      : 'LOSS';

  const clubMult = division === 'club' ? CLUB_TIER_INFO[clubTier].rewardMult : 1.0;
  const rates =
    division === 'schoolboy'
      ? {
          win: 2500,
          draw: 1200,
          loss: 600,
          tryRate: 200,
          kickRate: 80,
          impactRate: 50,
          champ: 8000
        }
      : division === 'club'
      ? {
          win: Math.round(6000 * clubMult),
          draw: Math.round(2500 * clubMult),
          loss: Math.round(1200 * clubMult),
          tryRate: Math.round(400 * clubMult),
          kickRate: Math.round(150 * clubMult),
          impactRate: Math.round(100 * clubMult),
          champ: Math.round(20000 * clubMult)
        }
      : {
          win: 12000,
          draw: 5000,
          loss: 2500,
          tryRate: 750,
          kickRate: 250,
          impactRate: 150,
          champ: 45000
        };

  const baseReward =
    resultLabel === 'WIN' ? rates.win : resultLabel === 'DRAW' ? rates.draw : rates.loss;
  const tryBonus = stats.homeTries * rates.tryRate;
  const kickBonus = (stats.homeConversions + stats.homePenalties) * rates.kickRate;
  const impactBonus = (stats.bigHits + stats.stealsWon) * rates.impactRate;
  const tournamentBonus = isTournamentChampion ? rates.champ : 0;

  return {
    division,
    clubTier: division === 'club' ? clubTier : undefined,
    resultLabel,
    baseReward,
    tryBonus,
    kickBonus,
    impactBonus,
    tournamentBonus,
    totalEarned: baseReward + tryBonus + kickBonus + impactBonus + tournamentBonus
  };
}

export function createAcademyReplacement(slotPlayer: SquadPlayer, seed: number): SquadPlayer {
  return {
    ...slotPlayer,
    id: `acad_${slotPlayer.slotNumber}_${Date.now()}_${seed % 997}`,
    name: `A. Academy #${slotPlayer.slotNumber}`,
    baseAttributes: {
      pace: slotPlayer.unit === 'Back' ? 68 : 60,
      power: slotPlayer.unit === 'Forward' ? 68 : 60,
      handling: 63
    },
    bonusAttributes: { pace: 0, power: 0, handling: 0 }
  };
}

const MARKET_POSITION_SLOTS: {
  slot: number;
  position: string;
  unit: 'Forward' | 'Back';
  paceBase: number;
  powerBase: number;
  handBase: number;
}[] = [
  { slot: 1, position: 'Loosehead Prop', unit: 'Forward', paceBase: 66, powerBase: 88, handBase: 70 },
  { slot: 2, position: 'Hooker', unit: 'Forward', paceBase: 71, powerBase: 86, handBase: 80 },
  { slot: 3, position: 'Tighthead Prop', unit: 'Forward', paceBase: 64, powerBase: 90, handBase: 69 },
  { slot: 4, position: 'Lock', unit: 'Forward', paceBase: 72, powerBase: 88, handBase: 74 },
  { slot: 6, position: 'Blindside Flanker', unit: 'Forward', paceBase: 80, powerBase: 86, handBase: 77 },
  { slot: 7, position: 'Openside Flanker', unit: 'Forward', paceBase: 83, powerBase: 84, handBase: 80 },
  { slot: 8, position: 'Number Eight', unit: 'Forward', paceBase: 82, powerBase: 89, handBase: 81 },
  { slot: 9, position: 'Scrum-Half', unit: 'Back', paceBase: 88, powerBase: 72, handBase: 91 },
  { slot: 10, position: 'Fly-Half', unit: 'Back', paceBase: 86, powerBase: 74, handBase: 92 },
  { slot: 11, position: 'Left Wing', unit: 'Back', paceBase: 93, powerBase: 75, handBase: 82 },
  { slot: 12, position: 'Inside Centre', unit: 'Back', paceBase: 85, powerBase: 84, handBase: 85 },
  { slot: 13, position: 'Outside Centre', unit: 'Back', paceBase: 88, powerBase: 80, handBase: 86 },
  { slot: 14, position: 'Right Wing', unit: 'Back', paceBase: 94, powerBase: 74, handBase: 81 },
  { slot: 15, position: 'Fullback', unit: 'Back', paceBase: 90, powerBase: 76, handBase: 88 }
];

const MARKET_NAMES: { name: string; flag: string; origin: string; tier: TeamDivision }[] = [
  { name: 'T. Muzarabani', flag: '🇿🇼', origin: 'Harare Free Agent', tier: 'club' },
  { name: 'K. Ndlovu', flag: '🇿🇼', origin: 'Bulawayo Academy', tier: 'schoolboy' },
  { name: 'S. Mkhize', flag: '🇿🇦', origin: 'Durban Sharks Academy', tier: 'international' },
  { name: 'B. Odhiambo', flag: '🇰🇪', origin: 'Nairobi Sevens', tier: 'international' },
  { name: 'C. Shikongo', flag: '🇳🇦', origin: 'Windhoek Rovers', tier: 'international' },
  { name: 'M. Chikwanda', flag: '🇿🇼', origin: 'Mashonaland Select', tier: 'club' },
  { name: 'D. Okello', flag: '🇺🇬', origin: 'Kampala Heathens', tier: 'international' },
  { name: 'L. du Plessis', flag: '🇿🇦', origin: 'Cape Town Storm', tier: 'international' },
  { name: 'P. Takawira', flag: '🇿🇼', origin: 'Schools All-Stars', tier: 'schoolboy' },
  { name: 'N. Gumede', flag: '🇿🇼', origin: 'Mutare Premier XV', tier: 'club' },
  { name: 'J. Mensah', flag: '🇬🇭', origin: 'Accra Eagles', tier: 'international' },
  { name: 'A. Diallo', flag: '🇸🇳', origin: 'Dakar Lions', tier: 'international' },
  { name: 'R. Nyoni', flag: '🇿🇼', origin: 'Highveld Schools XV', tier: 'schoolboy' },
  { name: 'E. Adeyemi', flag: '🇳🇬', origin: 'Lagos Black Stallions', tier: 'international' },
  { name: 'F. Benali', flag: '🇲🇦', origin: 'Casablanca Atlas', tier: 'international' },
  { name: 'G. Mapfumo', flag: '🇿🇼', origin: 'Zimbabwe Club Select', tier: 'club' }
];

export function generateTransferMarketPool(seed = 1): MarketPlayer[] {
  return MARKET_NAMES.map((entry, idx) => {
    const posTemplate = MARKET_POSITION_SLOTS[(idx + seed * 3) % MARKET_POSITION_SLOTS.length];
    const tierOffset = entry.tier === 'schoolboy' ? -9 : entry.tier === 'club' ? -3 : 3;
    const jitter = ((seed * 11 + idx * 7) % 7) - 3;
    const pace = Math.max(58, Math.min(97, posTemplate.paceBase + tierOffset + jitter));
    const power = Math.max(58, Math.min(97, posTemplate.powerBase + tierOffset - jitter));
    const handling = Math.max(58, Math.min(97, posTemplate.handBase + tierOffset + ((idx % 3) - 1) * 2));
    const baseAttributes = { pace, power, handling };
    const askingPrice = getPlayerMarketValue({ baseAttributes }, entry.tier);

    return {
      id: `mkt_${seed}_${idx}_${posTemplate.slot}`,
      name: entry.name,
      position: posTemplate.position,
      unit: posTemplate.unit,
      preferredSlot: posTemplate.slot,
      tier: entry.tier,
      nationalityFlag: entry.flag,
      originLabel: entry.origin,
      baseAttributes,
      askingPrice
    };
  });
}

export function getSquadPlayerEffectiveRating(p: SquadPlayer): number {
  return Math.round(
    (getEffectiveAttr(p, 'pace') +
      getEffectiveAttr(p, 'power') +
      getEffectiveAttr(p, 'handling')) /
      3
  );
}
