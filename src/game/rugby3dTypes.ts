export type RugbyPhase =
  | 'KICKOFF'
  | 'OPEN_PLAY'
  | 'RUCK_CONTEST'
  | 'SCRUM'
  | 'LINEOUT'
  | 'PENALTY_CHOICE'
  | 'HALFTIME'
  | 'CONVERSION';

export type KickType = 'punt' | 'cross_field' | 'grubber' | 'box' | 'touch' | 'penalty_goal';

export type AttackPlay = 'pod_crash' | 'flat_spread' | 'deep_pocket' | 'kick_exit';

export type DefenseSystem = 'drift_wall' | 'blitz_rush' | 'ruck_contest';

export type CameraPreset = 'action_chase' | 'broadcast' | 'endzone';

export type TimeOfDay = 'day' | 'night';

export type RefereeSignal = 'NONE' | 'ADVANTAGE' | 'PENALTY' | 'TRY' | 'SCRUM';

export type TackleMode = 'wrap' | 'big_hit';

export interface MatchStats {
  homeScore: number;
  awayScore: number;
  homeTries: number;
  awayTries: number;
  homeConversions: number;
  awayConversions: number;
  homePenalties: number;
  awayPenalties: number;
  tacklesWon: number;
  bigHits: number;
  passesCompleted: number;
  stealsWon: number;
}

export type LineoutStage = 'SELECT' | 'THROW' | 'JUMP';

export interface HudSnapshot {
  homeScore: number;
  awayScore: number;
  clockText: string;
  half: 1 | 2;
  phase: RugbyPhase;
  phaseCount: number;
  possessionPct: number;
  advantageText: string | null;
  attackPlay: AttackPlay;
  defenseSystem: DefenseSystem;
  fieldZoneLabel: string;
  offsideWarning: boolean;
  statusText: string;
  refereeCall: string | null;
  controlledLabel: string;
  userPossession: 'ATTACK' | 'DEFENSE' | 'LOOSE';
  attackDirection: 'RIGHT' | 'LEFT';
  actionHint: string;
  conversionActive: boolean;
  conversionTeam: 0 | 1;
  conversionSweetWidth: number;
  conversionMeter: number;
  setPiecePrompt: string | null;
  setPieceProgress: number; // 0..100 for scrum/lineout meter
  competeAvailable: boolean;
  canScoreTry: boolean;
  inGoalArea: boolean;
  penaltyTeam: 0 | 1 | null;
  penaltyInGoalRange: boolean;
  kickoffTeam: 0 | 1;
  kickoffIsDropOut: boolean;
  lineoutTeam: 0 | 1;
  lineoutStage: LineoutStage | null;
  lineoutTarget: 1 | 2 | 3 | 4 | null;
  ruckControlPct: number;
  ruckAttackingTeam: 0 | 1;
  tackleMode: TackleMode;
}

export type ActionCommand =
  | 'pass'
  | 'pass_left'
  | 'pass_right'
  | 'kick'
  | 'cross_kick'
  | 'grubber'
  | 'box_kick'
  | 'touch_kick'
  | 'score_try'
  | 'tackle'
  | 'toggle_tackle_mode'
  | 'sidestep'
  | 'fend'
  | 'compete'
  | 'switch'
  | 'kickoff_deep_left'
  | 'kickoff_deep_right'
  | 'kickoff_short'
  | 'kickoff_drive'
  | 'lineout_1'
  | 'lineout_2'
  | 'lineout_3'
  | 'lineout_4'
  | 'counter_ruck'
  | 'quick_ruck'
  | 'penalty_touch'
  | 'penalty_tap'
  | 'penalty_goal';

export interface InputState {
  held: {
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    sprint: boolean;
  };
  analogX: number; // -1..1 screen horizontal (positive = right)
  analogY: number; // -1..1 screen vertical (positive = down, negative = up)
  analogActive: boolean;
  bufferedAction: ActionCommand | null;
  bufferTimer: number;
}
