import * as THREE from 'three';
import {
  FORMATIONS,
  FieldDimensions,
  FormationId,
  MatchLevelConfig,
  Nation,
  SponsorInfo,
  SquadPlayer,
  TeamSetupConfig,
  buildFieldDimensions,
  generateSquadForNation,
  getEffectiveAttr,
  getTeamSponsor,
  resolveMatchKits
} from '../data/nations';
import { soundEngine } from '../audio/soundEngine';
import {
  ActionCommand,
  AttackPlay,
  CameraPreset,
  DefenseSystem,
  HudSnapshot,
  InputState,
  KickType,
  LineoutStage,
  MatchStats,
  RefereeSignal,
  RugbyPhase,
  TackleMode
} from './rugby3dTypes';
import {
  PlayerRig,
  RefereeRig,
  SharedPlayerGeometries,
  StadiumAssets,
  buildStadiumScene,
  createPlayerRig,
  createRefereeRig,
  createTeamJerseyTexture
} from './stadiumBuilder';

export type TackleRole =
  | 'NONE'
  | 'TACKLER_WRAP'
  | 'TACKLER_CHOP'
  | 'CARRIER_GOING_DOWN'
  | 'CARRIER_STUMBLE';

export interface SimPlayer3D {
  id: number;
  team: 0 | 1;
  number: number;
  unit: 'Forward' | 'Back';
  name: string;
  position: string;
  x: number;
  y: number; // jump/fall height
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  pace: number;
  power: number;
  handling: number;
  baseSpeed: number;
  stamina: number;
  stridePhase: number;
  facingYaw: number;
  hitFlashTimer: number;
  knockdownTimer: number;
  sidestepTimer: number;
  sidestepVx: number;
  sidestepVz: number;
  fendTimer: number;
  jumpTimer: number;
  tackleWindup: number;
  diveTimer: number;
  kickAnimTimer: number;
  tackleAnimTimer: number;
  tackleRole: TackleRole;
  tacklePushVx: number;
  tacklePushVz: number;
  isPressing: boolean;
  rig: PlayerRig;
}

interface Particle3D {
  active: boolean;
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface Engine3DCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onStaminaUpdate: (pct: number, label: string) => void;
  onMatchEnd: (stats: MatchStats) => void;
}

// Reusable scratch vectors (zero GC in loop)
const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1, 0);
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

export class Rugby3DEngine {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public stadium: StadiumAssets;

  public homeNation: Nation;
  public awayNation: Nation;
  public homeKit: Nation;
  public awayKit: Nation;
  public kitsClashed: boolean;
  public homeSponsor: SponsorInfo;
  public awaySponsor: SponsorInfo;
  public homeFormation: FormationId;
  public awayFormation: FormationId;
  public cameraPreset: CameraPreset = 'action_chase';
  public levelConfig: MatchLevelConfig;
  public fieldDims: FieldDimensions;
  public speedMult: number;
  public aiSkillMult: number;
  public tackleMode: TackleMode = 'wrap';

  public players: SimPlayer3D[] = [];
  public carrier: SimPlayer3D | null = null;
  public controlled: SimPlayer3D | null = null;
  public possession: 0 | 1 = 0;

  public ball = {
    x: 0,
    y: 0.35,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spinX: 0,
    spinZ: 0,
    spiralAngle: 0,
    tumbleAngle: 0,
    isGrubber: false,
    isKickForTouch: false,
    kickedByTeam: 0 as 0 | 1,
    kickChaseTeam: null as 0 | 1 | null,
    kickOriginX: 0,
    kickTargetX: 0,
    kickTargetZ: 0,
    passPickupCooldown: 0,
    lastTouchPlayerId: -1
  };
  private ballTrailHistory: { x: number; y: number; z: number }[] = Array.from({ length: 14 }, () => ({
    x: 0,
    y: -10,
    z: 0
  }));
  private ballTrailTimer = 0;

  public phase: RugbyPhase = 'KICKOFF';
  public phaseTimer = 0;
  public setPieceTeam: 0 | 1 = 0;
  public setPieceX = 0;
  public setPieceZ = 0;
  public setPieceProgress = 50;
  public setPieceDir = 1;
  public competeBonus = 0;
  public penaltyGoalAttempt = false;
  public kickoffIsDropOut = false;
  public lineoutStage: LineoutStage = 'SELECT';
  public lineoutTarget: 1 | 2 | 3 | 4 = 2;
  private lineoutThrowFlight = 0;
  private lineoutThrowDuration = 0.72;
  private lineoutThrowOriginZ = 31.1;
  private lineoutThrowTargetZ = 21.5;
  public ruckControlPct = 58;
  private ruckCarrierId: number | null = null;
  private ruckTacklerId: number | null = null;
  private ruckBoundIds = new Set<number>();
  private quickRuckRequested = false;
  private scrumStage: 'CROUCH_BIND' | 'ENGAGE' | 'PUSH' = 'CROUCH_BIND';
  private scrumStageTimer = 0;
  private scrumLiveX = 0;

  public stats: MatchStats = {
    homeScore: 0,
    awayScore: 0,
    homeTries: 0,
    awayTries: 0,
    homeConversions: 0,
    awayConversions: 0,
    homePenalties: 0,
    awayPenalties: 0,
    tacklesWon: 0,
    bigHits: 0,
    passesCompleted: 0,
    stealsWon: 0
  };

  public gameSeconds = 0;
  public clockStepSeconds = 20;
  public half: 1 | 2 = 1;
  public running = false;
  public paused = false;

  public conversionTeam: 0 | 1 = 0;
  public convMeter = 15;
  public convDir = 1;
  public convSweetWidth = 30;
  private convDelayTimer = 0;
  private convPostKickTimer = 0;
  private convKickInFlight = false;
  private lastTryX = 50;
  private lastTryZ = 0;

  public phaseCount = 1;
  private homePossessionSec = 0;
  private totalOpenPlaySec = 0;
  public offsideLineX: number | null = null;
  public gainLineX: number | null = 0;
  public attackPlay: AttackPlay = 'pod_crash';
  public defenseSystem: DefenseSystem = 'drift_wall';
  private offsideWarning = false;
  private advantageState: {
    team: 0 | 1;
    reason: 'KNOCK-ON' | 'OFFSIDE' | 'HIGH TACKLE';
    spotX: number;
    spotZ: number;
    timer: number;
    penalty: boolean;
  } | null = null;

  public tackleCooldown = 0;
  public hitstopTimer = 0;
  public shakeTime = 0;
  public shakeIntensity = 0;
  public elapsedTime = 0;
  private currentTimeScale = 1.0;
  private passChainCount = 0;
  private linebreakCooldown = 0;

  public statusText = 'KICK OFF! DRIVE TOWARD THE TRY LINE!';
  private hudDirty = true;
  private lastHudClock = '';
  private lastHudStatus = '';
  private lastHudPhase: RugbyPhase = 'OPEN_PLAY';
  private lastControlledId = -1;
  private lastPossessionState: 'ATTACK' | 'DEFENSE' | 'LOOSE' = 'ATTACK';
  private lastAttackPlay: AttackPlay = 'pod_crash';
  private lastDefenseSystem: DefenseSystem = 'drift_wall';
  private lastTackleMode: TackleMode = 'wrap';
  private lastCanScoreTry = false;
  private lastInGoalArea = false;

  public referee!: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    stridePhase: number;
    facingYaw: number;
    signal: RefereeSignal;
    signalTimer: number;
    callText: string | null;
    rig: RefereeRig;
  };

  public input: InputState = {
    held: { up: false, down: false, left: false, right: false, sprint: false },
    analogX: 0,
    analogY: 0,
    analogActive: false,
    bufferedAction: null,
    bufferTimer: 0
  };

  private particles: Particle3D[] = [];
  private particleGeo: THREE.BoxGeometry;
  private disposables: { dispose: () => void }[] = [];
  private callbacks: Engine3DCallbacks;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    homeNation: Nation,
    awayNation: Nation,
    homeSetup: TeamSetupConfig,
    matchDurationSeconds: number,
    callbacks: Engine3DCallbacks,
    levelConfig?: MatchLevelConfig
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.homeNation = homeNation;
    this.awayNation = awayNation;
    const resolvedKits = resolveMatchKits(homeNation, awayNation);
    this.homeKit = resolvedKits.home;
    this.awayKit = resolvedKits.away;
    this.kitsClashed = resolvedKits.awayChanged;
    this.homeSponsor = getTeamSponsor(homeNation, homeSetup);
    this.awaySponsor = getTeamSponsor(awayNation);
    this.homeFormation = homeSetup.formation;
    this.awayFormation =
      awayNation.rating >= 82 ? 'spread_wide' : awayNation.rating >= 74 ? 'balanced' : 'forward_pod';
    this.clockStepSeconds = 4800 / matchDurationSeconds;
    this.callbacks = callbacks;
    this.levelConfig = levelConfig || {
      levelLabel: 'INTERNATIONAL TEST',
      stadiumTier: 'international',
      dims: buildFieldDimensions(50, 31),
      speedMult: 1.0,
      aiSkillMult: 1.0
    };
    this.fieldDims = this.levelConfig.dims;
    this.speedMult = this.levelConfig.speedMult;
    this.aiSkillMult = this.levelConfig.aiSkillMult;

    this.stadium = buildStadiumScene(
      scene,
      renderer,
      this.homeKit,
      this.awayKit,
      this.levelConfig.stadiumTier,
      this.fieldDims
    );

    // Shared sculpted athletic geometries for all 30 players & referee
    const sharedGeos: SharedPlayerGeometries = {
      torsoGeo: new THREE.CylinderGeometry(0.41, 0.33, 0.86, 14),
      trimGeo: new THREE.CylinderGeometry(0.43, 0.4, 0.2, 14),
      shortsGeo: new THREE.CylinderGeometry(0.35, 0.36, 0.28, 12),
      thighGeo: new THREE.CapsuleGeometry(0.115, 0.2, 6, 10),
      sockGeo: new THREE.CylinderGeometry(0.095, 0.078, 0.32, 10),
      bootGeo: new THREE.BoxGeometry(0.18, 0.11, 0.29),
      sleeveGeo: new THREE.CapsuleGeometry(0.105, 0.14, 6, 8),
      forearmGeo: new THREE.CapsuleGeometry(0.082, 0.34, 6, 8),
      neckGeo: new THREE.CylinderGeometry(0.11, 0.13, 0.16, 10),
      headGeo: new THREE.SphereGeometry(0.25, 14, 12),
      numberPlaneGeo: new THREE.PlaneGeometry(0.38, 0.38),
      chestPlaneGeo: new THREE.PlaneGeometry(0.42, 0.17),
      ringGeo: new THREE.RingGeometry(0.7, 0.95, 24),
      shadowGeo: new THREE.CircleGeometry(0.7, 16),
      markerGeo: new THREE.ConeGeometry(0.24, 0.45, 6)
    };
    Object.values(sharedGeos).forEach(g => this.disposables.push(g));

    const homeSquad = homeSetup.squad.slice(0, 15);
    const awaySquad = generateSquadForNation(awayNation.id).slice(0, 15);

    this.players = [
      ...this.buildTeam(homeSquad, 0, this.homeFormation, sharedGeos),
      ...this.buildTeam(awaySquad, 1, this.awayFormation, sharedGeos)
    ];

    // On-pitch 3D Match Referee
    const refRig = createRefereeRig(sharedGeos, this.disposables);
    refRig.root.position.set(-8, 0, 10);
    scene.add(refRig.root);
    this.referee = {
      x: -8,
      z: 10,
      vx: 0,
      vz: 0,
      stridePhase: 0,
      facingYaw: Math.PI / 2,
      signal: 'NONE',
      signalTimer: 0,
      callText: null,
      rig: refRig
    };

    // Pre-allocate 60 3D particles
    this.particleGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    this.disposables.push(this.particleGeo);
    for (let i = 0; i < 60; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.disposables.push(mat);
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.particles.push({
        active: false,
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1
      });
    }

    this.running = true;
    this.restartPlay(0);
    _camCurrentLook.set(this.ball.x, 1, this.ball.z);
    soundEngine.playWhistle('kickoff');
    this.emitHud(true);
  }

  public dispose(): void {
    this.running = false;
    this.stadium.disposables.forEach(d => d.dispose());
    this.disposables.forEach(d => d.dispose());
  }

  private attackDir(team: 0 | 1): number {
    return this.half === 1 ? (team === 0 ? 1 : -1) : team === 0 ? -1 : 1;
  }

  private mapFormationOffset(offset: [number, number], side: 0 | 1): { x: number; z: number } {
    const dir = this.attackDir(side);
    const xScale = this.fieldDims.halfLength / 50;
    const zScale = this.fieldDims.touchZ / 31;
    const x = -dir * (offset[0] * 0.115 * xScale);
    const z = dir * (offset[1] * 0.145 * zScale);
    return { x, z };
  }

  private buildTeam(
    squad: SquadPlayer[],
    side: 0 | 1,
    formation: FormationId,
    sharedGeos: Parameters<typeof createPlayerRig>[1]
  ): SimPlayer3D[] {
    const kit = side === 0 ? this.homeKit : this.awayKit;
    const sponsor = side === 0 ? this.homeSponsor : this.awaySponsor;
    const offsets = FORMATIONS[formation].offsets;
    const teamJerseyTex = createTeamJerseyTexture(
      kit,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.disposables.push(teamJerseyTex);

    return squad.map((sq, i) => {
      const mapped = this.mapFormationOffset(offsets[i] || [100, 0], side);
      const pace = getEffectiveAttr(sq, 'pace');
      const power = getEffectiveAttr(sq, 'power');
      const handling = getEffectiveAttr(sq, 'handling');

      const seed = side * 19 + i * 5 + kit.name.length;
      const rig = createPlayerRig(
        kit,
        sharedGeos,
        this.disposables,
        seed,
        sponsor,
        i + 1,
        teamJerseyTex
      );
      rig.root.position.set(mapped.x, 0, mapped.z);
      this.scene.add(rig.root);

      const unit: 'Forward' | 'Back' = sq.unit || (i < 8 ? 'Forward' : 'Back');
      const baseSpeed =
        (unit === 'Forward'
          ? 5.8 + (pace / 100) * 2.4
          : 7.6 + (pace / 100) * 3.6) * this.speedMult;

      return {
        id: side * 15 + i,
        team: side,
        number: i + 1,
        unit,
        name: sq.name,
        position: sq.position,
        x: mapped.x,
        y: 0,
        z: mapped.z,
        vx: 0,
        vz: 0,
        homeX: mapped.x,
        homeZ: mapped.z,
        pace,
        power,
        handling,
        baseSpeed, // Clear speed gap: agile backs (~11.2) vs heavy forwards (~8.2)
        stamina: 100,
        stridePhase: (i * 0.7) % (Math.PI * 2),
        facingYaw: this.attackDir(side) === 1 ? Math.PI / 2 : -Math.PI / 2,
        hitFlashTimer: 0,
        knockdownTimer: 0,
        sidestepTimer: 0,
        sidestepVx: 0,
        sidestepVz: 0,
        fendTimer: 0,
        jumpTimer: 0,
        tackleWindup: 0,
        diveTimer: 0,
        kickAnimTimer: 0,
        tackleAnimTimer: 0,
        tackleRole: 'NONE',
        tacklePushVx: 0,
        tacklePushVz: 0,
        isPressing: false,
        rig
      };
    });
  }

  private updateHomePositions(): void {
    this.players.forEach(p => {
      const formation = p.team === 0 ? this.homeFormation : this.awayFormation;
      const offset = FORMATIONS[formation].offsets[p.number - 1] || [100, 0];
      const mapped = this.mapFormationOffset(offset, p.team);
      p.homeX = mapped.x;
      p.homeZ = mapped.z;
    });
  }

  public restartPlay(startTeam: 0 | 1 = this.possession, isDropOut = false): void {
    this.updateHomePositions();
    this.players.forEach(p => {
      p.x = p.homeX;
      p.y = 0;
      p.z = p.homeZ;
      p.vx = 0;
      p.vz = 0;
      p.stamina = 100;
      p.hitFlashTimer = 0;
      p.knockdownTimer = 0;
      p.sidestepTimer = 0;
      p.sidestepVx = 0;
      p.sidestepVz = 0;
      p.fendTimer = 0;
      p.jumpTimer = 0;
      p.tackleWindup = 0;
      p.diveTimer = 0;
      p.kickAnimTimer = 0;
      p.tackleAnimTimer = 0;
      p.tackleRole = 'NONE';
      p.tacklePushVx = 0;
      p.tacklePushVz = 0;
      p.isPressing = false;
      p.facingYaw = this.attackDir(p.team) === 1 ? Math.PI / 2 : -Math.PI / 2;
    });

    // Real Rugby Kickoff / 22m Drop-Out Alignment scaled to dynamic pitch!
    const kickTeam = startTeam;
    const receiveTeam: 0 | 1 = kickTeam === 0 ? 1 : 0;
    const dir = this.attackDir(kickTeam);
    const xScale = this.fieldDims.halfLength / 50;
    const kickOriginX = isDropOut ? -dir * this.fieldDims.line22X : 0;
    const kicker =
      this.players.find(p => p.team === kickTeam && p.number === 10) || this.players[0];
    kicker.x = kickOriginX - dir * 2.2;
    kicker.z = 0.7;
    kicker.vx = 0;
    kicker.vz = 0;
    kicker.facingYaw = Math.atan2(dir * 2.2, -0.7);

    // Position kicking chase line strictly behind kickOriginX in clean positional channels
    this.players
      .filter(p => p.team === kickTeam && p !== kicker)
      .forEach(p => {
        p.x = THREE.MathUtils.clamp(
          kickOriginX - dir * (2.2 + (p.number % 3) * 1.1),
          this.fieldDims.leftTry + 1.5,
          this.fieldDims.rightTry - 1.5
        );
        p.z = THREE.MathUtils.clamp(p.homeZ, -this.fieldDims.touchZ + 1.5, this.fieldDims.touchZ - 1.5);
        p.vx = 0;
        p.vz = 0;
      });

    // Position receiving team in structured depth waves
    this.players
      .filter(p => p.team === receiveTeam)
      .forEach(p => {
        const waveDepth =
          (p.number <= 8
            ? 14 + (p.number >= 6 ? 3 : 0)
            : p.number === 9 || p.number === 10 || p.number === 12 || p.number === 13
            ? 24
            : 34) * xScale;
        p.x = THREE.MathUtils.clamp(
          kickOriginX + dir * waveDepth,
          this.fieldDims.leftTry + 2.5,
          this.fieldDims.rightTry - 2.5
        );
        p.z = THREE.MathUtils.clamp(p.homeZ, -this.fieldDims.touchZ + 1.5, this.fieldDims.touchZ - 1.5);
        p.vx = 0;
        p.vz = 0;
      });

    this.possession = receiveTeam;
    this.carrier = null;
    this.passChainCount = 0;
    this.ruckCarrierId = null;
    this.ruckTacklerId = null;
    this.quickRuckRequested = false;
    this.controlled =
      kickTeam === 0
        ? kicker
        : this.players.find(p => p.team === 0 && p.number === 15) || this.players[0];

    this.ball = {
      x: kickOriginX,
      y: 0.34,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinZ: 0,
      spiralAngle: 0,
      tumbleAngle: 0,
      isGrubber: false,
      isKickForTouch: false,
      kickedByTeam: kickTeam,
      kickChaseTeam: null,
      kickOriginX,
      kickTargetX: kickOriginX,
      kickTargetZ: 0,
      passPickupCooldown: 0,
      lastTouchPlayerId: kicker.id
    };
    this.resetBallTrail();

    this.phase = 'KICKOFF';
    this.setPieceTeam = kickTeam;
    this.setPieceX = kickOriginX;
    this.setPieceZ = 0;
    this.kickoffIsDropOut = isDropOut;
    this.phaseTimer = kickTeam === 0 ? 15.0 : 1.15;
    this.phaseCount = 1;
    this.offsideLineX = null;
    this.gainLineX = kickOriginX;
    this.offsideWarning = false;
    this.advantageState = null;
    this.penaltyGoalAttempt = false;
    this.convKickInFlight = false;
    this.conversionTeam = 0;
    this.convDelayTimer = 0;
    this.convPostKickTimer = 0;
    this.tackleCooldown = 0.8;
    if (this.referee) {
      this.referee.x = kickOriginX - dir * 5;
      this.referee.z = 8;
      this.referee.signal = 'ADVANTAGE';
      this.referee.signalTimer = 1.2;
      this.referee.callText = isDropOut ? 'REF: 22M DROP-OUT' : 'REF: READY FOR KICK-OFF';
    }
    this.setStatus(
      kickTeam === 0
        ? isDropOut
          ? '22M DROP-OUT'
          : 'KICK-OFF'
        : isDropOut
        ? `${this.awayNation.code} 22M DROP-OUT`
        : `${this.awayNation.code} KICK-OFF`
    );
    this.hudDirty = true;
  }

  public startSecondHalf(): void {
    if (this.phase !== 'HALFTIME') return;
    soundEngine.playClick();
    this.restartPlay(1, false);
  }

  private executeKickoff(option: 'deep_left' | 'deep_right' | 'short' | 'drive'): void {
    if (this.phase !== 'KICKOFF') return;
    const kickTeam = this.setPieceTeam;
    const receiveTeam: 0 | 1 = kickTeam === 0 ? 1 : 0;
    const dir = this.attackDir(kickTeam);
    const xScale = this.fieldDims.halfLength / 50;
    const zScale = this.fieldDims.touchZ / 31;
    const kickOriginX = this.setPieceX;
    const kicker =
      this.players.find(p => p.team === kickTeam && p.number === 10) || this.players[0];

    let dist = (this.kickoffIsDropOut ? 34 : 30) * xScale;
    let targetZ = 15 * zScale;
    let flightTime = 2.05;
    let vy = 13.0;
    let isGrubber = false;
    let label = 'DEEP RIGHT KICK-OFF';

    if (option === 'deep_left') {
      targetZ = -17.5 * zScale;
      label = 'DEEP LEFT KICK-OFF';
    } else if (option === 'deep_right') {
      targetZ = 17.5 * zScale;
      label = 'DEEP RIGHT KICK-OFF';
    } else if (option === 'short') {
      dist = Math.max(this.fieldDims.line10X + 2.5, 13.5 * xScale);
      targetZ = (Math.random() > 0.5 ? 11.5 : -11.5) * zScale;
      flightTime = 2.1;
      vy = 13.6;
      label = 'SHORT CONTESTABLE KICK-OFF';
    } else {
      dist = 24 * xScale;
      targetZ = (Math.random() > 0.5 ? 1 : -1) * 9 * zScale;
      flightTime = 1.2;
      vy = 4.5;
      isGrubber = true;
      label = 'FLAT LOW DRIVE KICK-OFF';
    }

    const targetX = THREE.MathUtils.clamp(
      kickOriginX + dir * dist,
      this.fieldDims.leftTry + 4,
      this.fieldDims.rightTry - 4
    );

    kicker.x = kickOriginX - dir * 0.4;
    kicker.z = 0;
    kicker.vx = 0;
    kicker.vz = 0;
    kicker.kickAnimTimer = 0.44;
    kicker.facingYaw = Math.atan2(targetX - kicker.x, targetZ - kicker.z);

    // Ensure no kicking team chasers start past kickOriginX
    this.players
      .filter(p => p.team === kickTeam && p !== kicker)
      .forEach(p => {
        if ((p.x - kickOriginX) * dir > -0.8) {
          p.x = kickOriginX - dir * 1.4;
        }
        p.vx = 0;
        p.vz = 0;
      });

    this.possession = receiveTeam;
    this.carrier = null;
    this.ball = {
      x: kickOriginX,
      y: 0.85,
      z: 0,
      vx: (targetX - kickOriginX) / flightTime,
      vy,
      vz: targetZ / flightTime,
      spinX: isGrubber ? 6 : 18,
      spinZ: isGrubber ? 18 : 0,
      spiralAngle: 0,
      tumbleAngle: 0,
      isGrubber,
      isKickForTouch: false,
      kickedByTeam: kickTeam,
      kickChaseTeam: kickTeam,
      kickOriginX,
      kickTargetX: targetX,
      kickTargetZ: targetZ,
      passPickupCooldown: 0.55,
      lastTouchPlayerId: kicker.id
    };
    this.resetBallTrail();

    if (kickTeam === 0) {
      this.controlled =
        option === 'short'
          ? this.players.find(p => p.team === 0 && p.number === 7) || kicker
          : this.players.find(p => p.team === 0 && p.number === 8) || kicker;
    } else {
      this.controlled =
        this.players.find(p => p.team === 0 && p.number === 15) || this.players[0];
    }

    this.phase = 'OPEN_PLAY';
    this.tackleCooldown = 0.7;
    this.addShake(0.28, 0.14);
    this.spawnParticles(kickOriginX, 0.2, 0, 10, 0xf6d66a, 4.5);
    soundEngine.playKick();
    soundEngine.playWhistle('kickoff');
    this.setRefSignal('NONE', 0.8, 'REF: PLAY ON');
    this.setStatus(`${kickTeam === 0 ? this.homeNation.code : this.awayNation.code}: ${label}`);
    this.hudDirty = true;
  }

  private resetBallTrail(): void {
    for (let i = 0; i < this.ballTrailHistory.length; i++) {
      this.ballTrailHistory[i].x = this.ball.x;
      this.ballTrailHistory[i].y = this.ball.y;
      this.ballTrailHistory[i].z = this.ball.z;
    }
    for (let i = 0; i < this.stadium.ballTrail.length; i++) {
      this.stadium.ballTrail[i].visible = false;
    }
  }

  public clearHeldKeys(): void {
    this.input.held.up = false;
    this.input.held.down = false;
    this.input.held.left = false;
    this.input.held.right = false;
    this.input.held.sprint = false;
    this.input.analogX = 0;
    this.input.analogY = 0;
    this.input.analogActive = false;
  }

  public setAnalogInput(x: number, y: number, active: boolean): void {
    this.input.analogX = THREE.MathUtils.clamp(x, -1, 1);
    this.input.analogY = THREE.MathUtils.clamp(y, -1, 1);
    this.input.analogActive = active;
  }

  public triggerAction(action: ActionCommand): void {
    if (!this.running || this.paused) return;
    this.input.bufferedAction = action;
    this.input.bufferTimer = 0.16;
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  public setTackleMode(mode: TackleMode): void {
    if (this.tackleMode === mode) return;
    this.tackleMode = mode;
    soundEngine.playClick();
    this.hudDirty = true;
  }

  public toggleTackleMode(): void {
    this.setTackleMode(this.tackleMode === 'wrap' ? 'big_hit' : 'wrap');
  }

  public setAttackPlay(play: AttackPlay): void {
    if (this.attackPlay === play) return;
    this.attackPlay = play;
    soundEngine.playClick();
    const labelMap: Record<AttackPlay, string> = {
      pod_crash: '1-3-3-1 PODS',
      flat_spread: 'FLAT SPREAD',
      deep_pocket: '10/15 POCKET',
      kick_exit: 'KICK EXIT'
    };
    this.setStatus(labelMap[play]);
    this.hudDirty = true;
  }

  public setDefenseSystem(sys: DefenseSystem): void {
    if (this.defenseSystem === sys) return;
    this.defenseSystem = sys;
    soundEngine.playClick();
    const labelMap: Record<DefenseSystem, string> = {
      drift_wall: 'DRIFT WALL',
      blitz_rush: 'BLITZ RUSH',
      ruck_contest: 'JACKAL PRESS'
    };
    this.setStatus(labelMap[sys]);
    this.hudDirty = true;
  }

  public cycleStructure(): void {
    if (this.possession === 0 || !this.carrier) {
      const order: AttackPlay[] = ['pod_crash', 'flat_spread', 'deep_pocket', 'kick_exit'];
      const next = order[(order.indexOf(this.attackPlay) + 1) % order.length];
      this.setAttackPlay(next);
    } else {
      const order: DefenseSystem[] = ['drift_wall', 'blitz_rush', 'ruck_contest'];
      const next = order[(order.indexOf(this.defenseSystem) + 1) % order.length];
      this.setDefenseSystem(next);
    }
  }

  private spawnParticles(x: number, y: number, z: number, count: number, colorHex: number, speed = 5.5): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        pt.active = true;
        pt.mesh.visible = true;
        pt.mesh.position.set(x, y, z);
        (pt.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        const ang = Math.random() * Math.PI * 2;
        const mag = (0.4 + Math.random() * 0.8) * speed;
        pt.vx = Math.cos(ang) * mag;
        pt.vy = 2.5 + Math.random() * speed * 0.9;
        pt.vz = Math.sin(ang) * mag;
        pt.life = 0.4 + Math.random() * 0.35;
        pt.maxLife = pt.life;
        spawned++;
      }
    }
  }

  private addShake(intensity: number, duration = 0.25): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private distXZ(a: { x: number; z: number }, b: { x: number; z: number }): number {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  private nearestPlayer(
    x: number,
    z: number,
    team: 0 | 1,
    exclude: SimPlayer3D | null = null
  ): SimPlayer3D {
    const candidates = this.players.filter(p => p.team === team && p !== exclude);
    let best = candidates[0];
    let bestD = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private findPassTarget(team: 0 | 1, side?: 'left' | 'right'): SimPlayer3D | null {
    if (!this.carrier || this.carrier.team !== team) return null;
    const dir = this.attackDir(team);
    const candidates = this.players.filter(
      p => p.team === team && p !== this.carrier && p.knockdownTimer <= 0
    );
    if (candidates.length === 0) return null;

    if (side) {
      // Rugby carrier's Left = -dir in Z, Right = +dir in Z (matches chase & endzone screen sides)
      const wantZSign = side === 'left' ? -dir : dir;
      const onside = candidates.filter(c => (c.x - this.carrier!.x) * dir <= 0.75 && this.distXZ(c, this.carrier!) <= 34);
      const pool = onside.length > 0 ? onside : candidates;
      const sidePool = pool.filter(c => (c.z - this.carrier!.z) * wantZSign > 0.45);
      if (sidePool.length > 0) {
        let bestSide: SimPlayer3D | null = null;
        let bestScore = Infinity;
        for (const c of sidePool) {
          const d = this.distXZ(c, this.carrier);
          const lat = Math.abs(c.z - this.carrier.z);
          const forwardDist = (c.x - this.carrier.x) * dir;
          const score = d + Math.max(0, -forwardDist * 0.2) - Math.min(4.5, lat * 0.25);
          if (score < bestScore) {
            bestScore = score;
            bestSide = c;
          }
        }
        return bestSide;
      }
      // Fallback: pick player furthest toward requested side if carrier is already near touchline
      return [...pool].sort(
        (a, b) => (b.z - this.carrier!.z) * wantZSign - (a.z - this.carrier!.z) * wantZSign
      )[0];
    }

    let best: SimPlayer3D | null = null;
    let bestScore = Infinity;

    // Respect structured play chain (Pod Crash vs Backline Spread vs Dual-Playmaker Pocket)
    const activePlay: AttackPlay = team === 0 ? this.attackPlay : 'flat_spread';
    const chainMap: Record<number, number[]> =
      activePlay === 'pod_crash'
        ? {
            9: [8, 5, 4, 6, 10],
            8: [5, 6, 9, 10],
            10: [12, 8, 5, 13],
            12: [13, 11, 14, 15],
            13: [11, 14, 15]
          }
        : activePlay === 'deep_pocket'
        ? {
            9: [10, 15, 12],
            10: [15, 13, 12, 11, 14],
            15: [11, 14, 13],
            12: [15, 13, 11, 14],
            13: [11, 14, 15]
          }
        : {
            9: [10, 12, 8],
            10: [12, 13, 11, 14],
            12: [13, 11, 14, 15],
            13: [11, 14, 15],
            11: [15, 13, 12],
            14: [15, 13, 12]
          };
    const preferredNums = chainMap[this.carrier.number] || [10, 12, 13];

    for (const c of candidates) {
      // Rugby passing law: must be lateral or behind the ball carrier
      const forwardDist = (c.x - this.carrier.x) * dir;
      if (forwardDist > 0.6) continue;
      const d = this.distXZ(c, this.carrier);
      if (d > 29) continue;
      const chainBonus = preferredNums.includes(c.number) ? -5.0 : 0;
      const score = d + Math.max(0, -forwardDist * 0.25) + chainBonus;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }

    // Fallback if everyone pushed slightly ahead
    if (!best) {
      for (const c of candidates) {
        const d = this.distXZ(c, this.carrier);
        if (d < bestScore) {
          bestScore = d;
          best = c;
        }
      }
    }
    return best;
  }

  private setStatus(msg: string): void {
    if (this.statusText !== msg) {
      this.statusText = msg;
      this.hudDirty = true;
    }
  }

  private formatClock(): string {
    const total = Math.floor(this.gameSeconds);
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  private getSetPiecePrompt(): string | null {
    if (this.phase === 'KICKOFF') {
      if (this.setPieceTeam === 0) {
        return this.kickoffIsDropOut ? '22M DROP-OUT' : 'KICK-OFF';
      }
      return `${this.awayNation.code} KICK-OFF`;
    }
    if (this.phase === 'HALFTIME') return 'HALF TIME';
    if (this.phase === 'SCRUM') {
      if (this.scrumStage === 'CROUCH_BIND') return 'CROUCH · BIND';
      if (this.scrumStage === 'ENGAGE') return 'SET · ENGAGE';
      return 'PUSH (E)';
    }
    if (this.phase === 'LINEOUT') {
      if (this.lineoutStage === 'SELECT' && this.setPieceTeam === 0) {
        return 'LINEOUT CALL';
      }
      if (this.lineoutStage === 'SELECT') {
        return `${this.awayNation.code} LINEOUT`;
      }
      return `POD ${this.lineoutTarget} · JUMP (E)`;
    }
    if (this.phase === 'RUCK_CONTEST') {
      return this.setPieceTeam === 0 ? 'RUCK' : 'RUCK CONTEST';
    }
    if (this.phase === 'PENALTY_CHOICE' && this.setPieceTeam === 0) {
      return 'PENALTY';
    }
    return null;
  }

  private setRefSignal(signal: RefereeSignal, duration: number, callText: string): void {
    if (!this.referee) return;
    this.referee.signal = signal;
    this.referee.signalTimer = duration;
    this.referee.callText = callText;
    this.hudDirty = true;
  }

  public canUserScoreTry(): { canScore: boolean; inGoal: boolean } {
    if (this.phase !== 'OPEN_PLAY' || !this.carrier || this.carrier.team !== 0) {
      return { canScore: false, inGoal: false };
    }
    const dir = this.attackDir(0);
    const inGoal =
      (dir === 1 && this.carrier.x >= this.fieldDims.rightTry - 0.15) ||
      (dir === -1 && this.carrier.x <= this.fieldDims.leftTry + 0.15);
    const distToTry =
      dir === 1 ? this.fieldDims.rightTry - this.carrier.x : this.carrier.x - this.fieldDims.leftTry;
    const canScore = inGoal || (distToTry >= 0 && distToTry <= 3.8);
    return { canScore, inGoal };
  }

  private getFieldZoneLabel(): string {
    const dir0 = this.attackDir(0);
    const relX = this.ball.x * dir0;
    if (relX <= -this.fieldDims.line22X) return 'OWN 22';
    if (relX < 0) return 'OWN HALF';
    if (relX < this.fieldDims.line22X) return 'OPP HALF';
    return 'OPP 22';
  }

  private emitHud(force = false): void {
    const clockText = this.formatClock();
    const ctrlId = this.controlled ? this.controlled.id : -1;
    const userPossession: 'ATTACK' | 'DEFENSE' | 'LOOSE' = !this.carrier
      ? 'LOOSE'
      : this.carrier.team === 0
      ? 'ATTACK'
      : 'DEFENSE';

    const tryState = this.canUserScoreTry();

    if (
      !force &&
      !this.hudDirty &&
      clockText === this.lastHudClock &&
      ctrlId === this.lastControlledId &&
      this.statusText === this.lastHudStatus &&
      this.phase === this.lastHudPhase &&
      userPossession === this.lastPossessionState &&
      this.attackPlay === this.lastAttackPlay &&
      this.defenseSystem === this.lastDefenseSystem &&
      this.tackleMode === this.lastTackleMode &&
      tryState.canScore === this.lastCanScoreTry &&
      tryState.inGoal === this.lastInGoalArea &&
      this.phase !== 'CONVERSION' &&
      this.phase !== 'SCRUM' &&
      this.phase !== 'LINEOUT' &&
      this.phase !== 'RUCK_CONTEST' &&
      this.phase !== 'KICKOFF' &&
      this.phase !== 'HALFTIME'
    ) {
      return;
    }

    this.lastHudClock = clockText;
    this.lastControlledId = ctrlId;
    this.lastHudStatus = this.statusText;
    this.lastHudPhase = this.phase;
    this.lastPossessionState = userPossession;
    this.lastAttackPlay = this.attackPlay;
    this.lastDefenseSystem = this.defenseSystem;
    this.lastTackleMode = this.tackleMode;
    this.lastCanScoreTry = tryState.canScore;
    this.lastInGoalArea = tryState.inGoal;
    this.hudDirty = false;

    const controlledLabel = this.controlled
      ? `#${this.controlled.number} ${this.controlled.name}`
      : 'No Player Selected';

    const dir = this.attackDir(0);
    const distToPosts = dir === 1 ? this.fieldDims.rightTry - this.setPieceX : this.setPieceX - this.fieldDims.leftTry;
    const possessionPct =
      this.totalOpenPlaySec > 1
        ? Math.round((this.homePossessionSec / this.totalOpenPlaySec) * 100)
        : 50;
    const advantageText = this.advantageState
      ? `${this.advantageState.team === 0 ? this.homeNation.code : this.awayNation.code} ADVANTAGE`
      : null;

    const attackDirection: 'RIGHT' | 'LEFT' = dir === 1 ? 'RIGHT' : 'LEFT';

    this.callbacks.onHudUpdate({
      homeScore: this.stats.homeScore,
      awayScore: this.stats.awayScore,
      clockText,
      half: this.half,
      phase: this.phase,
      phaseCount: this.phaseCount,
      possessionPct,
      advantageText,
      attackPlay: this.attackPlay,
      defenseSystem: this.defenseSystem,
      fieldZoneLabel: this.getFieldZoneLabel(),
      offsideWarning: this.offsideWarning,
      statusText: this.statusText,
      refereeCall: this.referee?.signalTimer > 0 ? this.referee.callText : null,
      controlledLabel,
      userPossession,
      attackDirection,
      actionHint: '',
      conversionActive: this.phase === 'CONVERSION',
      conversionTeam: this.conversionTeam,
      conversionSweetWidth: this.convSweetWidth,
      conversionMeter: this.convMeter,
      setPiecePrompt: this.getSetPiecePrompt(),
      setPieceProgress: this.setPieceProgress,
      competeAvailable:
        this.phase === 'RUCK_CONTEST' ||
        (!this.carrier && this.phase === 'OPEN_PLAY' && this.ball.y > 0.6 && this.ball.y < 5.5),
      canScoreTry: tryState.canScore,
      inGoalArea: tryState.inGoal,
      penaltyTeam: this.phase === 'PENALTY_CHOICE' ? this.setPieceTeam : null,
      penaltyInGoalRange: distToPosts <= this.fieldDims.halfLength + 2,
      kickoffTeam: this.setPieceTeam,
      kickoffIsDropOut: this.kickoffIsDropOut,
      lineoutTeam: this.setPieceTeam,
      lineoutStage: this.phase === 'LINEOUT' ? this.lineoutStage : null,
      lineoutTarget: this.phase === 'LINEOUT' ? this.lineoutTarget : null,
      ruckControlPct: Math.round(this.ruckControlPct),
      ruckAttackingTeam: this.setPieceTeam,
      tackleMode: this.tackleMode
    });
  }

  // ==================== PLAYS & KICKS ====================

  private executePass(team: 0 | 1, side?: 'left' | 'right'): void {
    if (!this.carrier || this.carrier.team !== team) return;
    const passer = this.carrier;
    const teammate = this.findPassTarget(team, side);
    if (!teammate) return;

    const rawDx = teammate.x - passer.x;
    const rawDz = teammate.z - passer.z;
    const rawDist = Math.hypot(rawDx, rawDz) || 1;
    const handBonus = 0.94 + (passer.handling / 100) * 0.25;
    const unitPassMult =
      passer.number === 9 || passer.number === 10
        ? 1.22
        : passer.unit === 'Back'
        ? 1.12
        : passer.number <= 5
        ? 0.92
        : 1.0;
    const speed = Math.min(27.5, Math.max(15.0, rawDist * 2.25)) * handBonus * unitPassMult;
    const flightT = THREE.MathUtils.clamp(rawDist / speed, 0.14, 0.5);
    const aimX = THREE.MathUtils.clamp(
      teammate.x + teammate.vx * flightT * 0.58,
      -this.fieldDims.deadBall + 1.5,
      this.fieldDims.deadBall - 1.5
    );
    const aimZ = THREE.MathUtils.clamp(
      teammate.z + teammate.vz * flightT * 0.58,
      -this.fieldDims.touchZ + 1.2,
      this.fieldDims.touchZ - 1.2
    );
    const dx = aimX - passer.x;
    const dz = aimZ - passer.z;
    const d = Math.hypot(dx, dz) || 1;

    this.ball.x = passer.x + (dx / d) * 0.65;
    this.ball.y = 1.22;
    this.ball.z = passer.z + (dz / d) * 0.65;
    this.ball.vx = (dx / d) * speed;
    this.ball.vz = (dz / d) * speed;
    this.ball.vy = 1.45;
    this.ball.spinX = 18;
    this.ball.spinZ = 0;
    this.ball.spiralAngle = 0;
    this.ball.tumbleAngle = 0;
    this.ball.isGrubber = false;
    this.ball.isKickForTouch = false;
    this.ball.kickedByTeam = team;
    this.ball.kickChaseTeam = null;
    this.ball.passPickupCooldown = 0.15;
    this.ball.lastTouchPlayerId = passer.id;
    this.resetBallTrail();

    this.carrier = null;
    if (team === 0) {
      // Immediately hand control to the pass receiver so controls feel crisp!
      this.controlled = teammate;
      this.passChainCount += 1;
    } else {
      this.passChainCount = 0;
    }
    this.tackleCooldown = 0.24;
    soundEngine.playPass();
    if (team === 0) {
      this.stats.passesCompleted += 1;
      const sideLabel = side === 'left' ? 'LEFT ' : side === 'right' ? 'RIGHT ' : '';
      this.setStatus(`PASS ${sideLabel}TO #${teammate.number} ${teammate.name.toUpperCase()}!`);
    }
  }

  private executeKick(team: 0 | 1, type: KickType): void {
    if (!this.carrier || this.carrier.team !== team) return;
    const kicker = this.carrier;
    const dir = this.attackDir(team);
    const kickSpecialist = kicker.number === 10 || kicker.number === 12 || kicker.number === 15 ? 1.15 : kicker.unit === 'Back' ? 1.06 : 0.86;
    const handFactor = (0.9 + (kicker.handling / 100) * 0.22) * kickSpecialist;

    this.ball.x = kicker.x + dir * 0.65;
    this.ball.y = 1.15;
    this.ball.z = kicker.z;
    this.ball.spinZ = 0;
    this.ball.spiralAngle = 0;
    this.ball.tumbleAngle = 0;
    this.ball.isGrubber = false;
    this.ball.isKickForTouch = false;
    this.ball.kickedByTeam = team;
    this.ball.kickChaseTeam = team;
    this.ball.kickOriginX = kicker.x;
    this.ball.passPickupCooldown = 0.42;
    this.ball.lastTouchPlayerId = kicker.id;

    const inputVert =
      this.input.held.up ? -1 : this.input.held.down ? 1 : Math.abs(this.input.analogY) > 0.2 ? Math.sign(this.input.analogY) : 0;

    const xScale = this.fieldDims.halfLength / 50;
    const zScale = this.fieldDims.touchZ / 31;

    if (type === 'cross_field') {
      const targetZ = kicker.z >= 0 ? -(this.fieldDims.touchZ - 5.5) : this.fieldDims.touchZ - 5.5;
      const targetX = THREE.MathUtils.clamp(kicker.x + dir * 16 * xScale, this.fieldDims.leftTry + 4, this.fieldDims.rightTry - 4);
      const flightTime = 1.75;
      this.ball.vx = (targetX - kicker.x) / flightTime;
      this.ball.vz = (targetZ - kicker.z) / flightTime;
      this.ball.vy = 11.4;
      this.ball.spinX = 18;
      this.ball.kickTargetX = targetX;
      this.ball.kickTargetZ = targetZ;
      if (team === 0) {
        const wingNum = targetZ < 0 ? 11 : 14;
        const winger = this.players.find(p => p.team === 0 && p.number === wingNum && p.knockdownTimer <= 0);
        if (winger) this.controlled = winger;
      }
      this.setStatus('CROSS-FIELD KICK');
    } else if (type === 'grubber') {
      const aimZ =
        team === 0
          ? inputVert !== 0
            ? inputVert * 7.2
            : kicker.z >= 0
            ? -4.0
            : 4.0
          : (Math.random() - 0.5) * 10 * zScale;
      this.ball.y = 0.42;
      this.ball.vx = dir * 19.0 * handFactor;
      this.ball.vz = aimZ;
      this.ball.vy = 1.45;
      this.ball.spinX = 4;
      this.ball.spinZ = 22;
      this.ball.isGrubber = true;
      this.ball.kickTargetX = THREE.MathUtils.clamp(kicker.x + dir * 21 * xScale, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
      this.ball.kickTargetZ = THREE.MathUtils.clamp(kicker.z + aimZ * 0.75, -this.fieldDims.touchZ + 4, this.fieldDims.touchZ - 4);
      this.setStatus('GRUBBER KICK');
    } else if (type === 'box') {
      const touchSide = kicker.z >= 0 ? this.fieldDims.touchZ - 6.5 : -(this.fieldDims.touchZ - 6.5);
      const targetX = THREE.MathUtils.clamp(kicker.x + dir * 17 * xScale, this.fieldDims.leftTry + 4, this.fieldDims.rightTry - 4);
      const flightTime = 1.9;
      this.ball.vx = (targetX - kicker.x) / flightTime;
      this.ball.vz = (touchSide - kicker.z) / flightTime;
      this.ball.vy = 13.0;
      this.ball.spinX = 14;
      this.ball.kickTargetX = targetX;
      this.ball.kickTargetZ = touchSide;
      this.setStatus('BOX KICK HIGH');
    } else if (type === 'touch') {
      const touchZ = kicker.z >= 0 ? this.fieldDims.touchZ + 3 : -(this.fieldDims.touchZ + 3);
      const targetX = THREE.MathUtils.clamp(kicker.x + dir * 23 * xScale, this.fieldDims.leftTry + 3, this.fieldDims.rightTry - 3);
      const t = 1.5;
      this.ball.vx = (targetX - kicker.x) / t;
      this.ball.vz = (touchZ - kicker.z) / t;
      this.ball.vy = 9.8;
      this.ball.spinX = 16;
      this.ball.isKickForTouch = true;
      this.ball.kickTargetX = targetX;
      this.ball.kickTargetZ = touchZ;
      this.setStatus('KICK FOR TOUCH');
    } else {
      const sideBias = team === 0 ? inputVert * 9 : 0;
      this.ball.vx = dir * 22.5 * handFactor;
      this.ball.vz = sideBias;
      this.ball.vy = 10.6;
      this.ball.spinX = 18;
      this.ball.kickTargetX = THREE.MathUtils.clamp(kicker.x + dir * 28 * xScale, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
      this.ball.kickTargetZ = THREE.MathUtils.clamp(kicker.z + sideBias * 0.8, -this.fieldDims.touchZ + 3, this.fieldDims.touchZ - 3);
      this.setStatus('SPIRAL PUNT');
    }

    kicker.kickAnimTimer = 0.36;
    kicker.facingYaw = Math.atan2(this.ball.vx, this.ball.vz);
    this.passChainCount = 0;
    this.resetBallTrail();
    this.carrier = null;
    this.tackleCooldown = 0.45;
    this.addShake(0.28, 0.14);
    this.spawnParticles(this.ball.x, 0.2, this.ball.z, 8, 0xa7e8b2, 4.0);
    soundEngine.playKick();
  }

  // ==================== SET PIECES ====================

  private clearBreakdownPoses(): void {
    this.ruckCarrierId = null;
    this.ruckTacklerId = null;
    this.ruckBoundIds.clear();
    this.quickRuckRequested = false;
    for (const p of this.players) {
      p.y = 0;
      p.vx = 0;
      p.vz = 0;
      p.knockdownTimer = 0;
      p.tackleAnimTimer = 0;
      p.tackleRole = 'NONE';
      p.tacklePushVx = 0;
      p.tacklePushVz = 0;
      p.diveTimer = 0;
      p.jumpTimer = 0;
      p.sidestepTimer = 0;
      p.sidestepVx = 0;
      p.sidestepVz = 0;
      p.fendTimer = 0;
      p.kickAnimTimer = 0;
    }
  }

  private startRuckContest(x: number, z: number, attackingTeam: 0 | 1, startControl = 58): void {
    const attDir = this.attackDir(attackingTeam);
    this.phase = 'RUCK_CONTEST';
    this.phaseTimer = 1.35;
    this.phaseCount += 1;
    this.setPieceTeam = attackingTeam;
    this.setPieceX = THREE.MathUtils.clamp(x, this.fieldDims.leftTry + 2.5, this.fieldDims.rightTry - 2.5);
    this.setPieceZ = THREE.MathUtils.clamp(z, -this.fieldDims.touchZ + 2.4, this.fieldDims.touchZ - 2.4);
    this.gainLineX = this.setPieceX;
    this.offsideLineX = this.setPieceX + attDir * 1.35;
    this.offsideWarning = false;
    this.competeBonus = 0;
    this.quickRuckRequested = false;
    this.ruckBoundIds.clear();
    this.ruckControlPct = startControl;
    this.carrier = null;

    for (const p of this.players) {
      p.y = 0;
      p.vx = 0;
      p.vz = 0;
      p.jumpTimer = 0;
      p.sidestepTimer = 0;
      p.fendTimer = 0;
      p.diveTimer = 0;
      p.tacklePushVx = 0;
      p.tacklePushVz = 0;
      if (p.id === this.ruckCarrierId) {
        // Tackled carrier lies just ahead of the ball, turned back to place ball cleanly at setPieceX
        p.x = THREE.MathUtils.clamp(this.setPieceX + attDir * 0.55, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
        p.z = this.setPieceZ;
        p.facingYaw = Math.atan2(-attDir, 0);
        p.tackleRole = 'CARRIER_GOING_DOWN';
        p.knockdownTimer = 0.35;
        p.tackleAnimTimer = 0.35;
      } else if (p.id === this.ruckTacklerId) {
        // Tackler rolls cleanly away laterally out of the ruck gate
        const rollSide = p.z >= this.setPieceZ ? 1 : -1;
        p.x = THREE.MathUtils.clamp(this.setPieceX + attDir * 1.45, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
        p.z = THREE.MathUtils.clamp(this.setPieceZ + rollSide * 2.15, -this.fieldDims.touchZ + 1.2, this.fieldDims.touchZ - 1.2);
        p.knockdownTimer = 0.38;
        p.tackleAnimTimer = 0.38;
        p.tackleRole = 'NONE';
      }
    }

    this.ball.x = this.setPieceX;
    this.ball.y = 0.28;
    this.ball.z = this.setPieceZ;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.spinX = 0;
    this.ball.spinZ = 0;
    this.ball.spiralAngle = 0;
    this.ball.tumbleAngle = 0;
    this.ball.isGrubber = false;
    this.ball.isKickForTouch = false;
    this.ball.kickChaseTeam = null;
    this.ball.passPickupCooldown = 0;
    this.resetBallTrail();

    if (attackingTeam === 0) {
      const scrumHalf = this.players.find(p => p.team === 0 && p.number === 9 && p.id !== this.ruckCarrierId);
      const standFwd = this.players
        .filter(p => p.team === 0 && p.unit === 'Forward' && p.id !== this.ruckCarrierId)
        .sort((a, b) => this.distXZ(a, { x: this.setPieceX, z: this.setPieceZ }) - this.distXZ(b, { x: this.setPieceX, z: this.setPieceZ }))[0];
      this.controlled = scrumHalf || standFwd || this.controlled;
    } else {
      const onsideDefender =
        this.players
          .filter(p => p.team === 0 && p.unit === 'Forward' && p.id !== this.ruckTacklerId)
          .sort((a, b) => this.distXZ(a, { x: this.setPieceX, z: this.setPieceZ }) - this.distXZ(b, { x: this.setPieceX, z: this.setPieceZ }))[0] ||
        this.nearestPlayer(this.setPieceX, this.setPieceZ, 0);
      if (onsideDefender) {
        this.controlled = onsideDefender;
        const minSafeX = this.offsideLineX + attDir * 1.15;
        if ((onsideDefender.x - minSafeX) * attDir < 0) {
          onsideDefender.x = THREE.MathUtils.clamp(minSafeX, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
        }
      }
    }

    this.setStatus(`PHASE ${this.phaseCount} RUCK`);
    this.hudDirty = true;
  }

  private startScrum(x: number, z: number, feedTeam: 0 | 1, reason: string): void {
    this.clearBreakdownPoses();
    this.phase = 'SCRUM';
    this.scrumStage = 'CROUCH_BIND';
    this.scrumStageTimer = 0.65;
    this.phaseTimer = 2.15;
    this.phaseCount = 1;
    this.setPieceTeam = feedTeam;
    this.setPieceX = THREE.MathUtils.clamp(x, this.fieldDims.leftTry + 5.5, this.fieldDims.rightTry - 5.5);
    this.setPieceZ = THREE.MathUtils.clamp(z, -(this.fieldDims.touchZ - 10), this.fieldDims.touchZ - 10);
    this.scrumLiveX = this.setPieceX;
    this.gainLineX = this.setPieceX;
    this.offsideLineX = this.setPieceX + this.attackDir(feedTeam) * 5.0;
    this.offsideWarning = false;
    this.advantageState = null;
    this.setPieceProgress = feedTeam === 0 ? 54 : 46;
    this.carrier = null;

    const openDir = this.setPieceZ >= 0 ? -1 : 1;
    this.ball.x = this.setPieceX;
    this.ball.y = 0.95;
    this.ball.z = this.setPieceZ + openDir * 1.45;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.spinX = 0;
    this.ball.spinZ = 0;
    this.ball.spiralAngle = 0;
    this.ball.tumbleAngle = 0;
    this.resetBallTrail();

    const userEight =
      this.players.find(p => p.team === 0 && p.number === 8) ||
      this.players.find(p => p.team === 0 && p.number === 9) ||
      this.controlled;
    if (userEight) this.controlled = userEight;

    soundEngine.playWhistle('kickoff');
    this.setRefSignal('SCRUM', 2.4, `REF: SCRUM (${feedTeam === 0 ? this.homeNation.code : this.awayNation.code})`);
    this.setStatus(reason);
    this.hudDirty = true;
  }

  private getLineoutPodZ(target: 1 | 2 | 3 | 4, zSign: number): number {
    const step = Math.min(4.0, (this.fieldDims.touchZ - 9) / 3.5);
    return zSign * (this.fieldDims.touchZ - 5.5 - (target - 1) * step);
  }

  private startLineout(x: number, zSide: number, throwTeam: 0 | 1): void {
    this.clearBreakdownPoses();
    this.phase = 'LINEOUT';
    this.lineoutStage = 'SELECT';
    this.lineoutTarget = 2;
    this.lineoutThrowFlight = 0;
    this.phaseTimer = throwTeam === 0 ? 5.2 : 1.25;
    this.phaseCount = 1;
    this.setPieceTeam = throwTeam;
    this.setPieceX = THREE.MathUtils.clamp(x, this.fieldDims.leftTry + 5, this.fieldDims.rightTry - 5);
    const zSign = zSide < 0 ? -1 : 1;
    this.setPieceZ = this.getLineoutPodZ(2, zSign);
    this.lineoutThrowOriginZ = zSign * (this.fieldDims.touchZ + 0.15);
    this.lineoutThrowTargetZ = this.getLineoutPodZ(2, zSign);
    this.gainLineX = this.setPieceX;
    this.offsideLineX = this.setPieceX + this.attackDir(throwTeam) * 9.5;
    this.offsideWarning = false;
    this.advantageState = null;
    this.setPieceProgress = 12;
    this.setPieceDir = 1;
    this.carrier = null;
    this.ball.x = this.setPieceX;
    this.ball.y = 2.15;
    this.ball.z = this.lineoutThrowOriginZ;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.resetBallTrail();
    soundEngine.playWhistle('kickoff');
    this.setRefSignal('ADVANTAGE', 2.2, `REF: LINEOUT ${throwTeam === 0 ? this.homeNation.code : this.awayNation.code}`);
    this.setStatus(
      throwTeam === 0
        ? `LINEOUT THROW`
        : `${this.awayNation.code} LINEOUT`
    );
    this.hudDirty = true;
  }

  private executeLineoutThrow(target: 1 | 2 | 3 | 4): void {
    if (this.phase !== 'LINEOUT' || this.lineoutStage !== 'SELECT') return;
    const zSign = this.setPieceZ >= 0 ? 1 : -1;
    this.lineoutTarget = target;
    this.lineoutStage = 'THROW';
    this.lineoutThrowFlight = 0;
    this.lineoutThrowDuration = 0.42 + target * 0.12;
    this.lineoutThrowOriginZ = zSign * (this.fieldDims.touchZ + 0.15);
    this.lineoutThrowTargetZ = this.getLineoutPodZ(target, zSign);
    this.phaseTimer = this.lineoutThrowDuration + 0.35;
    this.setPieceProgress = 10;
    this.setPieceDir = 1;
    this.resetBallTrail();
    soundEngine.playPass();
    this.setStatus(`LINEOUT POD ${target}`);
    this.hudDirty = true;
  }

  private awardPenalty(x: number, z: number, team: 0 | 1, offence: string): void {
    this.clearBreakdownPoses();
    this.phase = 'PENALTY_CHOICE';
    this.phaseTimer = 12.0;
    this.phaseCount = 1;
    this.setPieceTeam = team;
    this.setPieceX = THREE.MathUtils.clamp(x, this.fieldDims.leftTry + 5, this.fieldDims.rightTry - 5);
    this.setPieceZ = THREE.MathUtils.clamp(z, -(this.fieldDims.touchZ - 6), this.fieldDims.touchZ - 6);
    this.gainLineX = this.setPieceX;
    this.offsideLineX = this.setPieceX + this.attackDir(team) * 10.0;
    this.offsideWarning = false;
    this.advantageState = null;
    this.carrier = null;
    this.ball.x = this.setPieceX;
    this.ball.y = 0.4;
    this.ball.z = this.setPieceZ;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.resetBallTrail();
    soundEngine.playPenaltyWhistle();
    this.setRefSignal('PENALTY', 3.0, `REF: PENALTY — ${offence}`);
    this.setStatus(`PENALTY (${offence})`);
    this.hudDirty = true;
  }

  public executePenaltyChoice(choice: 'touch' | 'tap' | 'goal'): void {
    if (this.phase !== 'PENALTY_CHOICE' || this.setPieceTeam !== 0) return;
    const dir = this.attackDir(0);

    if (choice === 'touch') {
      const gainX = THREE.MathUtils.clamp(this.setPieceX + dir * 24, this.fieldDims.leftTry + 5, this.fieldDims.rightTry - 5);
      soundEngine.playKick();
      this.startLineout(gainX, this.setPieceZ >= 0 ? 1 : -1, 0);
      this.setStatus('LINEOUT TO ATTACK');
      return;
    }

    if (choice === 'goal') {
      this.penaltyGoalAttempt = true;
      this.conversionTeam = 0;
      this.convMeter = 12;
      this.convDir = 1;
      this.convPostKickTimer = 0;
      this.convKickInFlight = false;
      this.ball.y = 0.34;
      this.positionGoalKickPlayers(0, false);
      const kicker = this.players.find(p => p.team === 0 && p.number === 10);
      this.convSweetWidth = kicker ? 26 + (kicker.handling / 100) * 14 : 32;
      this.phase = 'CONVERSION';
      this.setStatus('PENALTY GOAL (+3)');
      this.hudDirty = true;
      return;
    }

    // Tap & Go
    const tapper = this.nearestPlayer(this.setPieceX, this.setPieceZ, 0);
    tapper.x = this.setPieceX;
    tapper.z = this.setPieceZ;
    this.carrier = tapper;
    this.controlled = tapper;
    this.possession = 0;
    this.phase = 'OPEN_PLAY';
    this.tackleCooldown = 0.7;
    this.players
      .filter(p => p.team === 1)
      .forEach(d => {
        d.x = THREE.MathUtils.clamp(this.setPieceX + dir * 10, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
      });
    soundEngine.playWhistle('kickoff');
    this.setStatus('QUICK TAP & GO');
    this.hudDirty = true;
  }

  private resolveLineoutJump(userTimed: boolean): void {
    const sweet = this.setPieceProgress >= 36 && this.setPieceProgress <= 66;
    let winner: 0 | 1 = this.setPieceTeam;
    if (userTimed) {
      if (sweet) {
        winner = 0;
        if (this.setPieceTeam === 1) this.stats.stealsWon += 1;
      } else {
        winner = this.setPieceTeam === 0 && Math.random() < 0.35 ? 0 : 1;
      }
    } else {
      winner = Math.random() < (this.setPieceTeam === 0 ? 0.68 : 0.72) ? this.setPieceTeam : (1 - this.setPieceTeam as 0 | 1);
    }

    const zSign = this.setPieceZ >= 0 ? 1 : -1;
    const catchZ = this.getLineoutPodZ(this.lineoutTarget, zSign);

    this.offsideLineX = null;
    this.gainLineX = this.setPieceX;
    this.possession = winner;

    const receiver =
      this.players.find(p => p.team === winner && p.number === 9) ||
      this.nearestPlayer(this.setPieceX, catchZ, winner);
    receiver.x = this.setPieceX - this.attackDir(winner) * 1.8;
    receiver.z = catchZ - zSign * 1.2;

    this.carrier = receiver;
    if (winner === 0) this.controlled = receiver;
    this.phase = 'OPEN_PLAY';
    this.tackleCooldown = 0.65;

    if (winner === 0 && (this.attackPlay === 'flat_spread' || this.attackPlay === 'deep_pocket')) {
      const flyHalf = this.players.find(p => p.team === 0 && p.number === 10);
      if (flyHalf && flyHalf.knockdownTimer <= 0) {
        flyHalf.x = THREE.MathUtils.clamp(this.setPieceX - this.attackDir(0) * 4.2, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
        flyHalf.z = catchZ * 0.55;
        this.controlled = flyHalf;
        this.executePass(0);
        this.setStatus(`LINEOUT WON`);
        this.hudDirty = true;
        return;
      }
    }

    soundEngine.playPass();
    this.setStatus(
      winner === 0
        ? `${this.homeNation.name.toUpperCase()} WINS POD ${this.lineoutTarget} LINEOUT!`
        : `${this.awayNation.name.toUpperCase()} TAKES LINEOUT BALL!`
    );
    this.hudDirty = true;
  }

  // ==================== BUFFERED ACTIONS ====================

  private handleBufferedAction(): void {
    if (!this.input.bufferedAction) return;
    const action = this.input.bufferedAction;

    if (action === 'toggle_tackle_mode') {
      this.toggleTackleMode();
      this.input.bufferedAction = null;
      return;
    }

    if (action === 'score_try') {
      if (this.phase === 'OPEN_PLAY' && this.carrier && this.carrier.team === 0) {
        const { canScore, inGoal } = this.canUserScoreTry();
        if (canScore) {
          const dir = this.attackDir(0);
          if (!inGoal) {
            this.carrier.x = dir === 1 ? this.fieldDims.rightTry + 0.9 : this.fieldDims.leftTry - 0.9;
            this.carrier.diveTimer = 0.35;
          }
          this.scoreTry(0);
        }
      }
      this.input.bufferedAction = null;
      return;
    }

    if (action === 'penalty_touch') {
      this.executePenaltyChoice('touch');
      this.input.bufferedAction = null;
      return;
    }
    if (action === 'penalty_tap') {
      this.executePenaltyChoice('tap');
      this.input.bufferedAction = null;
      return;
    }
    if (action === 'penalty_goal') {
      this.executePenaltyChoice('goal');
      this.input.bufferedAction = null;
      return;
    }

    if (action === 'kickoff_deep_left') {
      if (this.phase === 'KICKOFF' && this.setPieceTeam === 0) this.executeKickoff('deep_left');
      this.input.bufferedAction = null;
      return;
    }
    if (action === 'kickoff_deep_right') {
      if (this.phase === 'KICKOFF' && this.setPieceTeam === 0) this.executeKickoff('deep_right');
      this.input.bufferedAction = null;
      return;
    }
    if (action === 'kickoff_short') {
      if (this.phase === 'KICKOFF' && this.setPieceTeam === 0) this.executeKickoff('short');
      this.input.bufferedAction = null;
      return;
    }
    if (action === 'kickoff_drive') {
      if (this.phase === 'KICKOFF' && this.setPieceTeam === 0) this.executeKickoff('drive');
      this.input.bufferedAction = null;
      return;
    }
    if (this.phase === 'KICKOFF') {
      if (this.setPieceTeam === 0 && (action === 'kick' || action === 'compete' || action === 'pass')) {
        this.executeKickoff('deep_right');
      }
      this.input.bufferedAction = null;
      return;
    }
    if (this.phase === 'HALFTIME') {
      this.input.bufferedAction = null;
      return;
    }

    // Lineout 1 / 2 / 3 / 4 throws by #2 Hooker
    if (
      action === 'lineout_1' ||
      action === 'lineout_2' ||
      action === 'lineout_3' ||
      action === 'lineout_4'
    ) {
      if (this.phase === 'LINEOUT' && this.setPieceTeam === 0 && this.lineoutStage === 'SELECT') {
        const target = Number(action.slice(-1)) as 1 | 2 | 3 | 4;
        this.executeLineoutThrow(target);
      }
      this.input.bufferedAction = null;
      return;
    }

    // Breakdown Contest commands

    if (action === 'counter_ruck') {
      if (this.phase === 'RUCK_CONTEST') {
        if (this.setPieceTeam === 1) {
          this.ruckControlPct = Math.max(5, this.ruckControlPct - 20);
          this.competeBonus = Math.min(0.72, this.competeBonus + 0.24);
          this.addShake(0.28, 0.12);
          this.spawnParticles(this.setPieceX, 0.35, this.setPieceZ, 10, 0x3b8c47, 4.2);
          soundEngine.playScrumEngage();
          this.setStatus('COUNTER-RUCK DRIVE!');
          this.hudDirty = true;
        } else {
          this.ruckControlPct = Math.min(95, this.ruckControlPct + 18);
          this.spawnParticles(this.setPieceX, 0.35, this.setPieceZ, 8, 0x9de3a6, 3.6);
          this.setStatus('FORWARDS CLEAR RUCK!');
          this.hudDirty = true;
        }
      }
      this.input.bufferedAction = null;
      return;
    }

    if (action === 'quick_ruck') {
      if (this.phase === 'RUCK_CONTEST' && this.setPieceTeam === 0) {
        if (this.phaseTimer > 0.88 && this.attemptTackleOffload()) {
          this.input.bufferedAction = null;
          return;
        }
        this.ruckControlPct = Math.max(this.ruckControlPct, 75);
        this.quickRuckRequested = true;
        this.phaseTimer = Math.min(this.phaseTimer, 0.04);
        this.setStatus('QUICK RUCK BALL!');
      }
      this.input.bufferedAction = null;
      return;
    }

    // Compete / Set-Piece interactions
    if (action === 'compete' || (this.phase !== 'OPEN_PLAY' && this.phase !== 'CONVERSION' && (action === 'tackle' || action === 'kick'))) {
      if (this.phase === 'SCRUM') {
        if (this.scrumStage === 'PUSH') {
          this.setPieceProgress = Math.min(96, this.setPieceProgress + 7.5);
          this.addShake(0.18, 0.08);
          this.spawnParticles(this.scrumLiveX, 0.2, this.setPieceZ, 4, 0x3b8c47, 2.8);
          this.hudDirty = true;
        }
        this.input.bufferedAction = null;
        return;
      }
      if (this.phase === 'LINEOUT') {
        if (this.lineoutStage === 'SELECT' && this.setPieceTeam === 0) {
          this.executeLineoutThrow(this.lineoutTarget);
        } else if (this.lineoutStage !== 'SELECT') {
          this.resolveLineoutJump(true);
        }
        this.input.bufferedAction = null;
        return;
      }
      if (this.phase === 'RUCK_CONTEST') {
        const isFwd = this.controlled?.unit === 'Forward';
        if (this.setPieceTeam === 0) {
          this.ruckControlPct = Math.min(95, this.ruckControlPct + (isFwd ? 22 : 13));
          this.spawnParticles(this.setPieceX, 0.35, this.setPieceZ, 7, 0x9de3a6, 3.2);
          this.setStatus(isFwd ? 'RUCK SECURED!' : 'BACK SECURES BALL!');
        } else {
          const swing = isFwd ? 24 : 14;
          this.ruckControlPct = Math.max(5, this.ruckControlPct - swing);
          this.competeBonus = Math.min(0.72, this.competeBonus + (isFwd ? 0.28 : 0.18));
          if (this.controlled) this.controlled.tackleWindup = 0.25;
          this.spawnParticles(this.setPieceX, 0.35, this.setPieceZ, 8, 0xf6d66a, 3.6);
          this.setStatus(isFwd ? 'JACKAL OVER THE BALL!' : 'JACKAL CONTEST!');
        }
        this.hudDirty = true;
        this.input.bufferedAction = null;
        return;
      }
      // Aerial contest on loose kick
      if (this.phase === 'OPEN_PLAY' && !this.carrier && this.controlled) {
        this.controlled.jumpTimer = 0.55;
        this.controlled.y = 1.45;
        const d = Math.hypot(this.controlled.x - this.ball.x, this.controlled.z - this.ball.z);
        if (d < 4.5 && this.ball.y < 5.5) {
          this.carrier = this.controlled;
          this.possession = 0;
          this.ball.vx = 0;
          this.ball.vy = 0;
          this.ball.vz = 0;
          this.stats.stealsWon += 1;
          this.spawnParticles(this.controlled.x, 1.8, this.controlled.z, 10, 0xf6d66a, 4.5);
          soundEngine.playPass();
          this.setStatus(`AERIAL TAKE BY #${this.controlled.number} ${this.controlled.name.toUpperCase()}!`);
        }
        this.input.bufferedAction = null;
        return;
      }
    }

    if (action === 'switch') {
      if (this.phase === 'OPEN_PLAY') {
        const next = this.nearestPlayer(this.ball.x, this.ball.z, 0, this.controlled);
        if (next) {
          this.controlled = next;
          soundEngine.playClick();
          this.setStatus(`SWITCHED TO #${next.number} ${next.name.toUpperCase()}`);
        }
      }
      this.input.bufferedAction = null;
      return;
    }

    // Conversion / Penalty Goal kick timing
    if (this.phase === 'CONVERSION' && action === 'kick') {
      if (this.conversionTeam === 0 && this.convPostKickTimer <= 0) {
        this.attemptPlayerGoalKick();
        this.input.bufferedAction = null;
      }
      return;
    }

    // Pass (triggers live Tackle Offload in early tackle window, Quick Ball at Ruck, and Pass L/R in Open Play)
    if (action === 'pass' || action === 'pass_left' || action === 'pass_right') {
      const side: 'left' | 'right' | undefined =
        action === 'pass_left' ? 'left' : action === 'pass_right' ? 'right' : undefined;
      if (this.phase === 'RUCK_CONTEST' && this.setPieceTeam === 0) {
        if (this.phaseTimer > 0.88 && this.attemptTackleOffload(side)) {
          this.input.bufferedAction = null;
          return;
        }
        this.ruckControlPct = Math.max(this.ruckControlPct, 75);
        this.quickRuckRequested = true;
        this.phaseTimer = Math.min(this.phaseTimer, 0.04);
        this.setStatus('QUICK RUCK BALL! #9 FIRES IT OUT!');
        this.input.bufferedAction = null;
        return;
      }
      if (this.phase === 'OPEN_PLAY' && this.carrier && this.carrier.team === 0) {
        this.executePass(0, side);
        this.input.bufferedAction = null;
      }
      return;
    }

    // Open-play Kicks
    if (this.phase === 'OPEN_PLAY' && this.carrier && this.carrier.team === 0) {
      if (action === 'kick') {
        this.executeKick(0, 'punt');
        this.input.bufferedAction = null;
        return;
      }
      if (action === 'cross_kick') {
        this.executeKick(0, 'cross_field');
        this.input.bufferedAction = null;
        return;
      }
      if (action === 'grubber') {
        this.executeKick(0, 'grubber');
        this.input.bufferedAction = null;
        return;
      }
      if (action === 'box_kick') {
        this.executeKick(0, 'box');
        this.input.bufferedAction = null;
        return;
      }
      if (action === 'touch_kick') {
        this.executeKick(0, 'touch');
        this.input.bufferedAction = null;
        return;
      }
    }

    // Smooth Velocity Sidestep + Ankle-Breaker & Fend-Off
    if (this.phase === 'OPEN_PLAY' && this.controlled) {
      if (action === 'sidestep' && this.controlled.sidestepTimer <= 0) {
        const c = this.controlled;
        const isBack = c.unit === 'Back';
        const attDir = this.attackDir(0);
        const nearDef = this.nearestPlayer(c.x, c.z, 1);
        const dirZ = this.input.held.up
          ? -1
          : this.input.held.down
          ? 1
          : Math.abs(this.input.analogY) > 0.25
          ? Math.sign(this.input.analogY)
          : nearDef && Math.abs(nearDef.z - c.z) < 4.5
          ? c.z >= nearDef.z
            ? 1
            : -1
          : c.z >= 0
          ? -1
          : 1;

        c.sidestepTimer = isBack ? 0.26 : 0.22;
        c.sidestepVx = attDir * (isBack ? 5.2 : 3.2);
        c.sidestepVz = dirZ * (isBack ? 16.5 : 11.2);
        c.facingYaw = Math.atan2(c.sidestepVx, c.sidestepVz);
        this.spawnParticles(c.x, 0.2, c.z, isBack ? 10 : 6, 0x7be08a, 4.6);
        soundEngine.playSidestep();

        // Ankle-breaker check: defenders diving in front get wrong-footed!
        let brokeAnkle = false;
        for (const def of this.players) {
          if (def.team !== 1 || def.knockdownTimer > 0) continue;
          const distToDef = this.distXZ(c, def);
          const ahead = (def.x - c.x) * attDir;
          if (distToDef < 4.2 && ahead > -0.6 && ahead < 3.6) {
            def.knockdownTimer = isBack ? 0.78 : 0.55;
            def.tackleAnimTimer = isBack ? 0.78 : 0.55;
            def.tackleRole = 'CARRIER_STUMBLE';
            def.tacklePushVz = -dirZ * 4.0;
            brokeAnkle = true;
            this.spawnParticles(def.x, 0.35, def.z, 9, 0xf6d66a, 4.4);
          }
        }
        if (brokeAnkle) {
          soundEngine.playLineBreak();
          this.tackleCooldown = Math.max(this.tackleCooldown, 0.36);
          this.setStatus(`ANKLE BREAKER BY #${c.number}!`);
        } else {
          this.setStatus(isBack ? `ELECTRIC STEP #${c.number}` : `SIDESTEP #${c.number}`);
        }
        this.input.bufferedAction = null;
        return;
      }

      if (action === 'fend' && this.carrier === this.controlled && this.controlled.fendTimer <= 0) {
        const isFwd = this.controlled.unit === 'Forward';
        this.controlled.fendTimer = isFwd ? 0.42 : 0.5;
        const nearestDef = this.nearestPlayer(this.controlled.x, this.controlled.z, 1);
        soundEngine.playFend();
        if (this.distXZ(this.controlled, nearestDef) < (isFwd ? 4.3 : 3.6)) {
          const pushDirX = Math.sign(nearestDef.x - this.controlled.x) || this.attackDir(0);
          const fwdBonus = (isFwd ? 0.16 : -0.04) - (nearestDef.unit === 'Forward' ? 0.08 : 0);
          const powerEdge = (this.controlled.power - nearestDef.power) * 0.008 + fwdBonus;
          if (Math.random() < 0.74 + powerEdge) {
            const pushAmt = isFwd ? 4.6 : 3.1;
            nearestDef.x = THREE.MathUtils.clamp(nearestDef.x + pushDirX * pushAmt, this.fieldDims.leftTry - 2, this.fieldDims.rightTry + 2);
            nearestDef.knockdownTimer = isFwd ? 1.05 : 0.75;
            nearestDef.hitFlashTimer = 0.2;
            this.tackleCooldown = 0.45;
            this.addShake(isFwd ? 0.42 : 0.26, 0.16);
            this.spawnParticles(nearestDef.x, 0.8, nearestDef.z, 12, 0xf6d66a, 5.2);
            this.setStatus(`MONSTER FEND BY #${this.controlled.number}!`);
          } else {
            this.setStatus('FEND RESISTED');
          }
        } else {
          this.setStatus('FEND');
        }
        this.input.bufferedAction = null;
        return;
      }

      // Tackle / Big Hit on defense governed by user TackleMode ('wrap' vs 'big_hit')
      if (action === 'tackle') {
        if (this.carrier && this.carrier.team === 0) {
          this.executePass(0);
          this.input.bufferedAction = null;
          return;
        }
        if (this.carrier && this.carrier.team === 1) {
          let tackler = this.controlled;
          if (!tackler || tackler.knockdownTimer > 0) {
            tackler = this.nearestPlayer(this.carrier.x, this.carrier.z, 0);
            this.controlled = tackler;
          }
          let d = this.distXZ(tackler, this.carrier);
          if (d > 8.2) {
            const closer = this.nearestPlayer(this.carrier.x, this.carrier.z, 0);
            if (closer && closer.knockdownTimer <= 0) {
              this.controlled = closer;
              tackler = closer;
              d = this.distXZ(tackler, this.carrier);
            }
          }

          const isBigHit = this.tackleMode === 'big_hit' || this.input.held.sprint;
          const reach = isBigHit ? 4.6 : 4.2;

          if (d <= reach) {
            this.resolveRealisticTackle(tackler, this.carrier, isBigHit);
            this.input.bufferedAction = null;
          } else if (d <= 8.2) {
            const lx = this.carrier.x - tackler.x;
            const lz = this.carrier.z - tackler.z;
            const ld = Math.hypot(lx, lz) || 1;
            tackler.tacklePushVx = (lx / ld) * 15.2;
            tackler.tacklePushVz = (lz / ld) * 15.2;
            tackler.facingYaw = Math.atan2(lx, lz);
            tackler.diveTimer = 0.38;
            this.setStatus(isBigHit ? 'BIG HIT LUNGE!' : 'WRAP TACKLE LUNGE!');
            this.input.bufferedAction = null;
          } else {
            this.input.bufferedAction = null;
          }
        }
      }
    }
  }

  // ==================== REALISTIC RUGBY TACKLE PHYSICS ====================

  private resolveRealisticTackle(tackler: SimPlayer3D, carrier: SimPlayer3D, isBigHit: boolean): void {
    const dx = carrier.x - tackler.x;
    const dz = carrier.z - tackler.z;
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;

    // Approach alignment: front-on vs side/chop tackle + Forward power edge
    const carrierDirX = this.attackDir(carrier.team);
    const frontDot = nx * carrierDirX; // negative = tackler hits carrier front-on!
    const isFrontHit = frontDot < -0.22;
    const unitCollisionEdge =
      (tackler.unit === 'Forward' ? 0.09 : 0) - (carrier.unit === 'Forward' ? 0.09 : 0);
    const relPower = (tackler.power - carrier.power) * 0.009 + unitCollisionEdge;

    // 1. Reckless High Tackle Risk on wild sprinting front-on hits
    if (isBigHit && isFrontHit && Math.random() < 0.055) {
      this.awardPenalty(carrier.x, carrier.z, carrier.team, 'HIGH TACKLE');
      return;
    }

    // 2. Fend / Arm-Tackle Break if carrier is fending or wins power duel on an angled tackle
    const breakChance = tackler.team === 0 ? 0.10 - relPower : 0.22 - relPower;
    if (
      carrier.fendTimer > 0 ||
      (!isBigHit && !isFrontHit && Math.random() < breakChance)
    ) {
      tackler.knockdownTimer = 0.72;
      tackler.tackleAnimTimer = 0.72;
      tackler.tackleRole = 'CARRIER_STUMBLE';
      tackler.tacklePushVx = -nx * 5.2;
      tackler.tacklePushVz = -nz * 5.2;
      carrier.tackleRole = 'CARRIER_STUMBLE';
      carrier.tackleAnimTimer = 0.35;
      this.tackleCooldown = 0.55;
      soundEngine.playFend();
      this.addShake(0.28, 0.14);
      this.spawnParticles(tackler.x, 0.7, tackler.z, 10, 0xf6d66a, 4.5);
      this.setStatus(`CARRIER BOUNCES #${tackler.number} OFF THE ARM TACKLE!`);
      return;
    }

    // If ball carrier is already inside opponent's In-Goal area, grounding occurs cleanly instead of a ruck!
    if (
      (carrierDirX === 1 && carrier.x >= this.fieldDims.rightTry - 0.1) ||
      (carrierDirX === -1 && carrier.x <= this.fieldDims.leftTry + 0.1)
    ) {
      this.scoreTry(carrier.team);
      return;
    }

    tackler.facingYaw = Math.atan2(dx, dz);
    tackler.x += dx * 0.42;
    tackler.z += dz * 0.42;
    carrier.hitFlashTimer = 0.2;
    carrier.stamina = Math.max(0, carrier.stamina - (isBigHit ? 24 : 15));
    this.tackleCooldown = 0.75;

    const momentum = isBigHit ? 8.2 : 4.2;
    tackler.tacklePushVx = nx * momentum * 0.85;
    tackler.tacklePushVz = nz * momentum * 0.85;
    carrier.tacklePushVx = nx * momentum;
    carrier.tacklePushVz = nz * momentum;

    tackler.tackleRole = isBigHit ? 'TACKLER_WRAP' : 'TACKLER_CHOP';
    tackler.tackleAnimTimer = 0.68;
    tackler.knockdownTimer = 0.68;
    tackler.diveTimer = 0.34;

    carrier.tackleRole = 'CARRIER_GOING_DOWN';
    carrier.tackleAnimTimer = 0.72;
    carrier.knockdownTimer = 0.72;

    if (tackler.team === 0) this.stats.tacklesWon += 1;

    if (isBigHit) {
      if (tackler.team === 0) this.stats.bigHits += 1;
      this.hitstopTimer = 0.08;
      this.addShake(0.85, 0.26);
      this.spawnParticles(carrier.x, 0.9, carrier.z, 18, 0xf6d66a, 6.8);
      soundEngine.playBigHit();

      const spillChance = carrier.stamina < 45 ? 0.42 : 0.28;
      if (Math.random() < spillChance) {
        const kx = carrier.x;
        const kz = carrier.z;
        this.carrier = null;
        this.ball.x = kx;
        this.ball.y = 0.95;
        this.ball.z = kz;
        this.ball.vx = carrierDirX * 3.8 + nx * 1.4;
        this.ball.vy = 2.8;
        this.ball.vz = (Math.random() - 0.5) * 3.2;
        this.ball.spinZ = 14;
        this.ball.passPickupCooldown = 0.32;
        this.resetBallTrail();
        this.advantageState = {
          team: tackler.team,
          reason: 'KNOCK-ON',
          spotX: kx,
          spotZ: kz,
          timer: 3.6,
          penalty: false
        };
        this.setRefSignal('ADVANTAGE', 2.6, 'REF: KNOCK-ON ADVANTAGE');
        this.setStatus(`BIG HIT BY #${tackler.number} — KNOCK-ON ADVANTAGE`);
        return;
      }

      const ruckX = THREE.MathUtils.clamp(carrier.x + nx * 0.45, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
      const ruckZ = THREE.MathUtils.clamp(carrier.z + nz * 0.3, -this.fieldDims.touchZ + 1.5, this.fieldDims.touchZ - 1.5);
      this.ruckCarrierId = carrier.id;
      this.ruckTacklerId = tackler.id;
      this.startRuckContest(ruckX, ruckZ, carrier.team, isFrontHit ? 42 : 52);
      this.setStatus(`DOMINANT HIT #${tackler.number}`);
    } else {
      // Dynamic AI Offload on non-dominant wrap tackles to keep defense alert!
      if (carrier.team === 1 && !isFrontHit && Math.random() < 0.16) {
        this.carrier = carrier;
        const offloadTarget = this.findPassTarget(1);
        if (offloadTarget && this.distXZ(carrier, offloadTarget) < 12) {
          this.executePass(1);
          this.addShake(0.3, 0.14);
          soundEngine.playTackle(false);
          this.setStatus(`${this.awayNation.code} #${carrier.number} OFFLOADS OUT OF TACKLE!`);
          return;
        }
        this.carrier = null;
      }
      this.addShake(0.35, 0.16);
      this.spawnParticles(carrier.x, 0.65, carrier.z, 10, 0x9de3a6, 4.5);
      soundEngine.playTackle(false);
      const ruckX = THREE.MathUtils.clamp(carrier.x + nx * 0.35, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
      const ruckZ = THREE.MathUtils.clamp(carrier.z + nz * 0.25, -this.fieldDims.touchZ + 1.5, this.fieldDims.touchZ - 1.5);
      this.ruckCarrierId = carrier.id;
      this.ruckTacklerId = tackler.id;
      this.startRuckContest(ruckX, ruckZ, carrier.team, 60);
      this.setStatus(`WRAP TACKLE #${tackler.number}`);
    }
  }

  private attemptTackleOffload(side?: 'left' | 'right'): boolean {
    if (this.phase !== 'RUCK_CONTEST' || this.setPieceTeam !== 0) return false;
    const dir = this.attackDir(0);
    const candidates = this.players.filter(
      p => p.team === 0 && p.id !== this.ruckCarrierId && p.knockdownTimer <= 0 && this.distXZ(p, { x: this.setPieceX, z: this.setPieceZ }) <= 18
    );
    if (candidates.length === 0) return false;

    const wantZSign = side === 'left' ? -dir : side === 'right' ? dir : 0;
    const target = candidates.sort((a, b) => {
      const aScore =
        this.distXZ(a, { x: this.setPieceX, z: this.setPieceZ }) -
        (wantZSign !== 0 && (a.z - this.setPieceZ) * wantZSign > 0 ? 5.5 : 0) -
        (a.unit === 'Back' ? 1.5 : 0);
      const bScore =
        this.distXZ(b, { x: this.setPieceX, z: this.setPieceZ }) -
        (wantZSign !== 0 && (b.z - this.setPieceZ) * wantZSign > 0 ? 5.5 : 0) -
        (b.unit === 'Back' ? 1.5 : 0);
      return aScore - bScore;
    })[0];
    if (!target) return false;

    const originX = this.setPieceX;
    const originZ = this.setPieceZ;
    const carrierId = this.ruckCarrierId ?? -1;
    this.clearBreakdownPoses();

    const dx = target.x - originX;
    const dz = target.z - originZ;
    const dist = Math.hypot(dx, dz) || 1;
    const speed = Math.min(25, Math.max(15, dist * 2.2));
    this.ball.x = originX;
    this.ball.y = 1.18;
    this.ball.z = originZ;
    this.ball.vx = (dx / dist) * speed;
    this.ball.vz = (dz / dist) * speed;
    this.ball.vy = 1.35;
    this.ball.spinX = 18;
    this.ball.spinZ = 0;
    this.ball.spiralAngle = 0;
    this.ball.tumbleAngle = 0;
    this.ball.isGrubber = false;
    this.ball.isKickForTouch = false;
    this.ball.kickedByTeam = 0;
    this.ball.kickChaseTeam = null;
    this.ball.passPickupCooldown = 0.14;
    this.ball.lastTouchPlayerId = carrierId;
    this.resetBallTrail();

    this.carrier = null;
    this.possession = 0;
    this.controlled = target;
    this.phase = 'OPEN_PLAY';
    this.offsideLineX = null;
    this.offsideWarning = false;
    this.tackleCooldown = 0.55;
    this.passChainCount += 1;
    this.stats.passesCompleted += 1;
    this.spawnParticles(originX, 0.9, originZ, 12, 0xf6d66a, 5.2);
    soundEngine.playPass();
    soundEngine.playLineBreak();
    this.setStatus(`TACKLE OFFLOAD TO #${target.number} ${target.name.toUpperCase()}!`);
    this.hudDirty = true;
    return true;
  }

  private positionGoalKickPlayers(kickingTeam: 0 | 1, isConversion: boolean): void {
    const dir = this.attackDir(kickingTeam);
    const goalX = dir === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
    const teeX = this.ball.x;
    const teeZ = this.ball.z;
    const wScale = this.fieldDims.touchZ / 31;

    const dxGoal = goalX - teeX;
    const dzGoal = 0 - teeZ;
    const distGoal = Math.hypot(dxGoal, dzGoal) || 1;
    const nx = dxGoal / distGoal;
    const nz = dzGoal / distGoal;

    const kicker =
      this.players.find(p => p.team === kickingTeam && p.number === 10) ||
      this.nearestPlayer(teeX, teeZ, kickingTeam);
    kicker.x = THREE.MathUtils.clamp(
      teeX - nx * 2.6,
      -this.fieldDims.deadBall + 2,
      this.fieldDims.deadBall - 2
    );
    kicker.z = THREE.MathUtils.clamp(
      teeZ - nz * 2.6,
      -this.fieldDims.touchZ + 1.5,
      this.fieldDims.touchZ - 1.5
    );
    kicker.vx = 0;
    kicker.vz = 0;
    kicker.y = 0;
    kicker.stridePhase = 0;
    kicker.facingYaw = Math.atan2(nx, nz);
    if (kickingTeam === 0) this.controlled = kicker;

    // Attacking teammates stand respectfully behind the kicker facing the goalposts
    const teammates = this.players.filter(p => p.team === kickingTeam && p !== kicker);
    teammates.forEach((p, idx) => {
      const spreadZ = -18 * wScale + (idx / Math.max(1, teammates.length - 1)) * 36 * wScale;
      const rowDepth = 6.2 + (idx % 2) * 1.4;
      p.x = THREE.MathUtils.clamp(
        teeX - dir * rowDepth,
        -this.fieldDims.deadBall + 2.5,
        this.fieldDims.deadBall - 2.5
      );
      p.z = THREE.MathUtils.clamp(spreadZ, -this.fieldDims.touchZ + 2, this.fieldDims.touchZ - 2);
      p.vx = 0;
      p.vz = 0;
      p.y = 0;
      p.stridePhase = 0;
      p.facingYaw = Math.atan2(goalX - p.x, 0 - p.z);
    });

    // Defending team stands behind their own try line (Conversions) or 10m back (Penalty Goals)
    const defenders = this.players.filter(p => p.team !== kickingTeam);
    defenders.forEach((p, idx) => {
      const spreadZ = -18 * wScale + (idx / Math.max(1, defenders.length - 1)) * 36 * wScale;
      let defX: number;
      if (isConversion) {
        defX = THREE.MathUtils.clamp(
          goalX + dir * (1.1 + (idx % 2) * 0.7),
          -this.fieldDims.deadBall + 2.5,
          this.fieldDims.deadBall - 2.5
        );
      } else {
        const minTenX = teeX + dir * 10.8;
        const tooCloseToGoal = (goalX - minTenX) * dir < 0.8;
        defX = tooCloseToGoal
          ? goalX - dir * 0.5
          : minTenX + dir * (idx % 2) * 1.1;
        defX = THREE.MathUtils.clamp(
          defX,
          -this.fieldDims.deadBall + 2.5,
          this.fieldDims.deadBall - 2.5
        );
      }
      p.x = defX;
      p.z = THREE.MathUtils.clamp(spreadZ, -this.fieldDims.touchZ + 2, this.fieldDims.touchZ - 2);
      p.vx = 0;
      p.vz = 0;
      p.y = 0;
      p.stridePhase = 0;
      p.facingYaw = Math.atan2(teeX - p.x, teeZ - p.z);
    });
  }

  private positionPenaltyPlayers(dt: number): void {
    const attTeam = this.setPieceTeam;
    const attDir = this.attackDir(attTeam);
    const defGoalX = attDir === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
    const wScale = this.fieldDims.touchZ / 31;

    const minTenX = this.setPieceX + attDir * 10.6;
    const clampDefBaseX =
      (defGoalX - minTenX) * attDir < 0.8 ? defGoalX - attDir * 0.5 : minTenX;

    this.players.forEach(p => {
      let tx = p.x;
      let tz = p.z;
      let yaw: number;

      if (p.team === attTeam) {
        if (p.number === 10) {
          tx = this.setPieceX - attDir * 1.6;
          tz = this.setPieceZ;
        } else if (p.number === 9) {
          tx = this.setPieceX - attDir * 2.1;
          tz = this.setPieceZ + (this.setPieceZ >= 0 ? -1.8 : 1.8);
        } else if (p.unit === 'Forward') {
          const laneZ =
            p.number === 1 || p.number === 3 || p.number === 4
              ? -attDir * 10 * wScale
              : p.number === 6 || p.number === 7 || p.number === 8
              ? attDir * 10 * wScale
              : 0;
          tx = this.setPieceX - attDir * 4.5;
          tz = laneZ * 0.7 + this.setPieceZ * 0.3;
        } else {
          const openDir = this.setPieceZ >= 0 ? -1 : 1;
          const backOffsets: Record<number, { d: number; z: number }> = {
            12: { d: 5.8, z: this.setPieceZ + openDir * 8.5 * wScale },
            13: { d: 7.0, z: this.setPieceZ + openDir * 15 * wScale },
            11: { d: 7.5, z: -attDir * 23 * wScale },
            14: { d: 7.5, z: attDir * 23 * wScale },
            15: { d: 12.0, z: this.setPieceZ * 0.4 }
          };
          const slot = backOffsets[p.number] || { d: 6, z: p.homeZ };
          tx = this.setPieceX - attDir * slot.d;
          tz = slot.z;
        }
        yaw = attDir === 1 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        // Defending team retreats 10m behind the mark!
        const defDir = this.attackDir(p.team);
        if (p.number === 15) {
          tx = clampDefBaseX + attDir * 11;
          tz = this.setPieceZ * 0.4;
        } else if (p.unit === 'Forward') {
          const laneZ =
            p.number === 1 || p.number === 3 || p.number === 4
              ? -defDir * 9 * wScale
              : p.number === 6 || p.number === 7 || p.number === 8
              ? defDir * 9 * wScale
              : 0;
          tx = clampDefBaseX;
          tz = laneZ * 0.75 + this.setPieceZ * 0.25;
        } else {
          const backLanes: Record<number, number> = {
            9: this.setPieceZ * 0.65,
            10: defDir * 5.5 * wScale,
            12: defDir * 11.5 * wScale,
            13: defDir * 17.5 * wScale,
            11: -defDir * 24 * wScale,
            14: defDir * 24 * wScale
          };
          tx = clampDefBaseX + attDir * (p.number === 9 ? 0.5 : 1.2);
          tz = backLanes[p.number] ?? p.homeZ;
        }
        yaw = Math.atan2(this.setPieceX - p.x, this.setPieceZ - p.z);
      }

      tx = THREE.MathUtils.clamp(tx, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
      tz = THREE.MathUtils.clamp(tz, -this.fieldDims.touchZ + 1.5, this.fieldDims.touchZ - 1.5);
      p.x = THREE.MathUtils.damp(p.x, tx, 9, dt);
      p.z = THREE.MathUtils.damp(p.z, tz, 9, dt);
      p.y = 0;
      p.vx = 0;
      p.vz = 0;
      p.facingYaw = yaw;
    });
  }

  // ==================== SCORING & CONVERSION ====================

  private launchGoalKickBall(team: 0 | 1, good: boolean): void {
    const dir = this.attackDir(team);
    const targetX = dir === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
    const targetZ = good ? (Math.random() - 0.5) * 2.2 : (this.convMeter >= 50 ? 5.6 : -5.6);

    const dxGoal = targetX - this.ball.x;
    const dzGoal = 0 - this.ball.z;
    const distGoal = Math.hypot(dxGoal, dzGoal) || 1;
    const nx = dxGoal / distGoal;
    const nz = dzGoal / distGoal;

    const kicker = this.players.find(p => p.team === team && p.number === 10);
    if (kicker) {
      kicker.x = this.ball.x - nx * 0.45;
      kicker.z = this.ball.z - nz * 0.45;
      kicker.facingYaw = Math.atan2(nx, nz);
      kicker.kickAnimTimer = 0.46;
    }

    const t = 1.25;
    this.ball.vx = (targetX + dir * 4 - this.ball.x) / t;
    this.ball.vz = (targetZ - this.ball.z) / t;
    this.ball.vy = 11.2;
    this.ball.spinX = 18;
    this.ball.spinZ = 0;
    this.resetBallTrail();
    this.convKickInFlight = true;
  }

  private attemptPlayerGoalKick(): void {
    const halfSweet = this.convSweetWidth / 2;
    const good = Math.abs(this.convMeter - 50) <= halfSweet;
    const isPen = this.penaltyGoalAttempt;
    soundEngine.playConversion(good);
    this.launchGoalKickBall(0, good);

    if (good) {
      const pts = isPen ? 3 : 2;
      this.stats.homeScore += pts;
      if (isPen) this.stats.homePenalties += 1;
      else this.stats.homeConversions += 1;
      this.addShake(0.45, 0.22);
      const goalX = this.attackDir(0) === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
      this.spawnParticles(goalX, 4.5, 0, 24, 0xf6d66a, 8.0);
      this.setRefSignal('TRY', 1.8, isPen ? 'FLAGS UP +3' : 'FLAGS UP +2');
      this.setStatus(isPen ? 'PENALTY +3' : 'CONVERSION +2');
    } else {
      this.setRefSignal('NONE', 0, '');
      this.setStatus('KICK WIDE');
    }
    this.hudDirty = true;
    this.convPostKickTimer = 1.45;
  }

  private scoreTry(team: 0 | 1): void {
    if (this.phase === 'CONVERSION') return;

    const scorer = this.carrier;
    const tryX = scorer ? scorer.x : team === 0 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
    const tryZ = scorer ? scorer.z : 0;
    this.lastTryX = tryX;
    this.lastTryZ = tryZ;
    this.passChainCount = 0;
    this.advantageState = null;
    this.offsideLineX = null;
    this.offsideWarning = false;
    this.clearBreakdownPoses();
    this.resetBallTrail();

    if (scorer) {
      scorer.jumpTimer = 0.45;
    }

    if (team === 0) {
      this.stats.homeScore += 5;
      this.stats.homeTries += 1;
    } else {
      this.stats.awayScore += 5;
      this.stats.awayTries += 1;
    }

    // Conversion tee inline with try
    const dir = this.attackDir(team);
    const teeX = THREE.MathUtils.clamp(
      (dir === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry) - dir * Math.round(this.fieldDims.halfLength * 0.34),
      this.fieldDims.leftTry + 8,
      this.fieldDims.rightTry - 8
    );
    const teeZ = THREE.MathUtils.clamp(tryZ, -(this.fieldDims.touchZ - 10), this.fieldDims.touchZ - 10);
    this.ball.x = teeX;
    this.ball.y = 0.34;
    this.ball.z = teeZ;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.convKickInFlight = false;
    this.positionGoalKickPlayers(team, true);

    const kicker = this.players.find(p => p.team === team && p.number === 10);
    this.phase = 'CONVERSION';
    this.penaltyGoalAttempt = false;
    this.conversionTeam = team;
    this.convMeter = 12;
    this.convDir = 1;
    this.convPostKickTimer = 0;

    const anglePenalty = Math.abs(teeZ) * 0.35;
    this.convSweetWidth = Math.max(18, (kicker ? 26 + (kicker.handling / 100) * 14 : 30) - anglePenalty);

    this.carrier = null;
    this.hitstopTimer = 0.075;
    this.addShake(0.7, 0.3);
    this.spawnParticles(tryX, 1.2, tryZ, 30, 0xf6d66a, 8.5);
    soundEngine.playTryCelebration();
    this.setRefSignal('TRY', 3.2, 'REF: TRY!');

    if (team === 0) {
      this.setStatus(`TRY! ${this.homeNation.code} +5`);
    } else {
      this.convDelayTimer = 1.1;
      this.setStatus(`TRY! ${this.awayNation.code} +5`);
    }
    this.hudDirty = true;
  }

  // ==================== MAIN 60FPS UPDATE ====================

  public update(rawDt: number): void {
    if (!this.running || this.paused) return;
    const baseDt = Math.min(rawDt, 0.05);

    // Keep gameplay snappy, responsive, and fast at full 1.0x speed (impact freezes still punch via hitstopTimer)
    this.currentTimeScale = THREE.MathUtils.damp(this.currentTimeScale, 1.0, 12.0, baseDt);
    const dt = baseDt * this.currentTimeScale;
    this.elapsedTime += dt;

    // Corner flag wind animation
    for (let i = 0; i < this.stadium.cornerFlags.length; i++) {
      this.stadium.cornerFlags[i].rotation.y = Math.sin(this.elapsedTime * 5 + i) * 0.25;
    }

    // Update 3D particles
    for (const pt of this.particles) {
      if (!pt.active) continue;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.vy -= 14 * dt;
      if (pt.mesh.position.y < 0.1) {
        pt.mesh.position.y = 0.1;
        pt.vy *= -0.35;
      }
      pt.life -= dt;
      const s = Math.max(0.01, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(s);
      if (pt.life <= 0) {
        pt.active = false;
        pt.mesh.visible = false;
      }
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - baseDt);
      this.updateCamera(baseDt);
      return;
    }

    if (this.input.bufferTimer > 0) {
      this.input.bufferTimer = Math.max(0, this.input.bufferTimer - baseDt);
      if (this.input.bufferTimer === 0) this.input.bufferedAction = null;
    }
    this.handleBufferedAction();

    if (this.referee && this.referee.signalTimer > 0) {
      this.referee.signalTimer = Math.max(0, this.referee.signalTimer - baseDt);
      if (this.referee.signalTimer === 0) {
        this.referee.signal = 'NONE';
        this.referee.callText = null;
      }
    }

    // Conversion / Penalty Goal state (calm, readable meter speed)
    if (this.phase === 'CONVERSION') {
      if (this.convKickInFlight) {
        this.ball.x += this.ball.vx * baseDt;
        this.ball.y += this.ball.vy * baseDt;
        this.ball.z += this.ball.vz * baseDt;
        this.ball.vy -= 12.5 * baseDt;
        this.ball.spiralAngle += 20 * baseDt;
        if (this.ball.y < 0.3) {
          this.ball.y = 0.3;
          this.ball.vy = 0;
        }
      }
      if (this.convPostKickTimer > 0) {
        this.convPostKickTimer -= baseDt;
        if (this.convPostKickTimer <= 0) {
          this.convKickInFlight = false;
          const nextKickoff: 0 | 1 = this.conversionTeam === 0 ? 1 : 0;
          this.restartPlay(nextKickoff);
          soundEngine.playWhistle('kickoff');
        }
      } else if (this.conversionTeam === 0) {
        this.convMeter += this.convDir * 86 * baseDt;
        if (this.convMeter >= 100) {
          this.convMeter = 100;
          this.convDir = -1;
        }
        if (this.convMeter <= 0) {
          this.convMeter = 0;
          this.convDir = 1;
        }
      } else {
        this.convDelayTimer -= baseDt;
        if (this.convDelayTimer <= 0) {
          const aiSuccess = Math.random() < this.awayNation.rating / 115;
          soundEngine.playConversion(aiSuccess);
          this.launchGoalKickBall(1, aiSuccess);
          if (aiSuccess) {
            const pts = this.penaltyGoalAttempt ? 3 : 2;
            this.stats.awayScore += pts;
            if (this.penaltyGoalAttempt) this.stats.awayPenalties += 1;
            else this.stats.awayConversions += 1;
            this.setRefSignal('TRY', 1.5, `FLAGS UP! +${pts}`);
            this.setStatus(`${this.awayNation.name.toUpperCase()} SLOTS THE KICK! +${pts}`);
          } else {
            this.setStatus(`${this.awayNation.name.toUpperCase()} MISSES THE KICK!`);
          }
          this.hudDirty = true;
          this.convPostKickTimer = 1.5;
        }
      }
      this.updateReferee(baseDt);
      this.updatePlayerVisuals(baseDt);
      this.updateCamera(baseDt);
      this.emitHud();
      return;
    }

    // Half Time Pause State (teams rested on switched ends waiting for Start 2nd Half)
    if (this.phase === 'HALFTIME') {
      this.updateReferee(baseDt);
      this.updatePlayerVisuals(baseDt);
      this.updateCamera(baseDt);
      this.emitHud();
      return;
    }

    // Kick-Off / 22m Drop-Out Choice Phase
    if (this.phase === 'KICKOFF') {
      this.phaseTimer -= baseDt;
      if (this.phaseTimer <= 0) {
        if (this.setPieceTeam === 1) {
          const aiChoices: ('deep_left' | 'deep_right' | 'short')[] = ['deep_left', 'deep_right', 'short'];
          this.executeKickoff(aiChoices[Math.floor(Math.random() * aiChoices.length)]);
        } else {
          this.executeKickoff('deep_right');
        }
      }
      this.updateReferee(baseDt);
      this.updatePlayerVisuals(baseDt);
      this.updateCamera(baseDt);
      this.emitHud();
      return;
    }

    // Match Clock ticks only during live open play / ruck (pauses cleanly on kickoff, halftime, scrum, lineout, penalty choice!)
    const clockRunning =
      this.phase === 'OPEN_PLAY' || this.phase === 'RUCK_CONTEST';
    if (clockRunning) {
      const prevHalf = this.half;
      this.gameSeconds += this.clockStepSeconds * dt;
      if (prevHalf === 1 && this.gameSeconds >= 40 * 60) {
        this.gameSeconds = 40 * 60;
        this.half = 2;
        this.phase = 'HALFTIME';
        this.carrier = null;
        this.offsideLineX = null;
        this.gainLineX = 0;
        this.offsideWarning = false;
        this.advantageState = null;
        this.clearBreakdownPoses();
        this.updateHomePositions();
        this.players.forEach(p => {
          p.x = p.homeX;
          p.y = 0;
          p.z = p.homeZ;
          p.vx = 0;
          p.vz = 0;
          p.stamina = 100;
          p.facingYaw = this.attackDir(p.team) === 1 ? Math.PI / 2 : -Math.PI / 2;
        });
        this.ball.x = 0;
        this.ball.y = 0.28;
        this.ball.z = 0;
        this.ball.vx = 0;
        this.ball.vy = 0;
        this.ball.vz = 0;
        this.resetBallTrail();
        soundEngine.playWhistle('halftime');
        this.setRefSignal('ADVANTAGE', 2.4, 'REF: HALF TIME');
        this.setStatus('HALF TIME! TEAMS SWITCH ENDS — PAUSED FOR TEAM TALK!');
        this.updateReferee(baseDt);
        this.updatePlayerVisuals(baseDt);
        this.updateCamera(baseDt);
        this.emitHud(true);
        return;
      }
      if (this.gameSeconds >= 80 * 60) {
        this.gameSeconds = 80 * 60;
        this.running = false;
        soundEngine.playWhistle('fulltime');
        this.emitHud(true);
        this.callbacks.onMatchEnd({ ...this.stats });
        return;
      }
    }

    // Handle Set Pieces
    if (this.phase === 'RUCK_CONTEST') {
      this.phaseTimer -= dt;
      // Natural breakdown ebb: AI contest pushes slightly depending on nation rating & defenseSystem
      const naturalDrift =
        this.setPieceTeam === 0
          ? -((this.awayNation.rating - 60) * 0.16) * dt
          : (this.defenseSystem === 'ruck_contest' ? -9 : 8) * dt;
      this.ruckControlPct = THREE.MathUtils.clamp(this.ruckControlPct + naturalDrift, 8, 94);

      // Allow controlled player to step behind offside line or position cleanly around the breakdown!
      this.updateControlledPlayerMovement(dt);

      // Keep ball strictly pinned at the breakdown turf & keep tackled carrier presenting cleanly!
      const attDir = this.attackDir(this.setPieceTeam);
      this.ball.x = this.setPieceX;
      this.ball.y = 0.28;
      this.ball.z = this.setPieceZ;
      for (const p of this.players) {
        if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
        if (p.tackleWindup > 0) p.tackleWindup = Math.max(0, p.tackleWindup - dt);
        if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);
        if (p.id === this.ruckCarrierId) {
          // Tackled carrier stays placed just ahead of the ball, facing back to present cleanly
          p.tackleRole = 'CARRIER_GOING_DOWN';
          p.knockdownTimer = 0.25;
          p.x = THREE.MathUtils.damp(
            p.x,
            THREE.MathUtils.clamp(
              this.setPieceX + attDir * 0.55,
              this.fieldDims.leftTry + 1.5,
              this.fieldDims.rightTry - 1.5
            ),
            12,
            dt
          );
          p.z = THREE.MathUtils.damp(p.z, this.setPieceZ, 12, dt);
          p.facingYaw = Math.atan2(-attDir, 0);
          p.tacklePushVx = 0;
          p.tacklePushVz = 0;
        } else {
          if (p.knockdownTimer > 0) p.knockdownTimer = Math.max(0, p.knockdownTimer - dt);
          if (p.tackleAnimTimer > 0) {
            p.tackleAnimTimer = Math.max(0, p.tackleAnimTimer - dt);
            if (p.tackleAnimTimer === 0) p.tackleRole = 'NONE';
          }
          if (p.id === this.ruckTacklerId && p.knockdownTimer <= 0) {
            p.tackleRole = 'NONE';
          }
          p.tacklePushVx = THREE.MathUtils.damp(p.tacklePushVx, 0, 14, dt);
          p.tacklePushVz = THREE.MathUtils.damp(p.tacklePushVz, 0, 14, dt);
        }
      }

      this.positionRuckPlayers(dt);

      // Check user offside discipline during Ruck Contest with early warning before penalty
      this.offsideWarning = false;
      if (this.setPieceTeam === 1 && this.offsideLineX !== null && this.controlled) {
        const rel = (this.controlled.x - this.offsideLineX) * attDir;
        if (rel < -0.15) {
          this.offsideWarning = true;
        }
        if (this.phaseTimer < 1.05 && rel < -1.55) {
          this.advantageState = {
            team: 1,
            reason: 'OFFSIDE',
            spotX: this.setPieceX,
            spotZ: this.setPieceZ,
            timer: 3.4,
            penalty: true
          };
          this.setRefSignal('ADVANTAGE', 2.4, 'REF: OFFSIDE');
          this.phaseTimer = Math.min(this.phaseTimer, 0.12);
        }
      }

      if (this.phaseTimer <= 0) {
        const userSystemBonus = this.setPieceTeam === 1 && this.defenseSystem === 'ruck_contest' ? 0.14 : 0;
        if (
          this.setPieceTeam === 1 &&
          (this.competeBonus + userSystemBonus >= 0.42 || this.ruckControlPct <= 30) &&
          Math.random() < 0.42
        ) {
          this.stats.stealsWon += 1;
          this.clearBreakdownPoses();
          this.awardPenalty(this.setPieceX, this.setPieceZ, 0, 'NOT RELEASING');
          this.updateReferee(dt);
          this.updatePlayerVisuals(dt);
          this.updateCamera(dt);
          this.emitHud();
          return;
        }

        const aiJackalBonus = this.setPieceTeam === 0 && this.awayNation.rating >= 82 ? 0.04 : 0;
        const controlBias = (50 - this.ruckControlPct) * 0.005;
        const turnoverChance = THREE.MathUtils.clamp(
          0.08 + this.competeBonus + userSystemBonus + aiJackalBonus + controlBias,
          0.04,
          0.82
        );
        const winner: 0 | 1 =
          this.quickRuckRequested
            ? 0
            : Math.random() < turnoverChance
            ? (this.setPieceTeam === 0 ? 1 : 0)
            : this.setPieceTeam;
        const shouldQuickPass = this.quickRuckRequested && winner === 0;
        const tackledCarrierId = this.ruckCarrierId;
        if (winner === 0 && this.setPieceTeam === 1) this.stats.stealsWon += 1;
        if (winner !== this.setPieceTeam) this.phaseCount = 1;

        this.clearBreakdownPoses();

        const halfback =
          this.players.find(p => p.team === winner && p.number === 9 && p.id !== tackledCarrierId) ||
          this.players.find(p => p.team === winner && p.number === 10 && p.id !== tackledCarrierId) ||
          this.nearestPlayer(this.setPieceX, this.setPieceZ, winner);
        const winDir = this.attackDir(winner);
        halfback.x = THREE.MathUtils.clamp(
          this.setPieceX - winDir * 1.45,
          this.fieldDims.leftTry + 1.5,
          this.fieldDims.rightTry - 1.5
        );
        halfback.z = this.setPieceZ;
        halfback.y = 0;
        halfback.facingYaw = winDir === 1 ? Math.PI / 2 : -Math.PI / 2;

        // Nudge defending ruckers cleanly clear of the halfback
        for (const p of this.players) {
          if (p.team !== winner && this.distXZ(p, halfback) < 2.2) {
            p.x = THREE.MathUtils.clamp(
              halfback.x + winDir * 2.2,
              this.fieldDims.leftTry + 1,
              this.fieldDims.rightTry - 1
            );
          }
        }

        this.possession = winner;
        this.carrier = halfback;
        this.ball.x = halfback.x + winDir * 0.65;
        this.ball.y = 1.05;
        this.ball.z = halfback.z;
        if (winner === 0) {
          this.controlled = halfback;
        } else {
          this.controlled = this.nearestPlayer(this.setPieceX, this.setPieceZ, 0);
        }
        this.phase = 'OPEN_PLAY';
        this.gainLineX = this.setPieceX;
        this.offsideLineX = null;
        this.offsideWarning = false;
        this.tackleCooldown = 0.85;

        if (shouldQuickPass) {
          const targetNum = this.attackPlay === 'pod_crash' ? 8 : 10;
          const receiver = this.players.find(p => p.team === 0 && p.number === targetNum && p.knockdownTimer <= 0);
          if (receiver && this.distXZ(halfback, receiver) < 20) {
            this.executePass(0);
            this.setStatus(
              this.attackPlay === 'pod_crash'
                ? `PHASE ${this.phaseCount} · QUICK POD #${receiver.number}`
                : `PHASE ${this.phaseCount} · QUICK BALL #10`
            );
            this.updateReferee(dt);
            this.updatePlayerVisuals(dt);
            this.updateCamera(dt);
            this.emitHud();
            return;
          }
        }

        soundEngine.playPass();
        this.setStatus(
          winner !== this.setPieceTeam
            ? `TURNOVER! ${winner === 0 ? this.homeNation.code : this.awayNation.code} STEALS`
            : `PHASE ${this.phaseCount} · #${halfback.number} BALL OUT`
        );
      }
      this.updateReferee(dt);
      this.updatePlayerVisuals(dt);
      this.updateCamera(dt);
      this.emitHud();
      return;
    }

    if (this.phase === 'SCRUM') {
      const openDir = this.setPieceZ >= 0 ? -1 : 1;
      const scrumDriveDir = this.attackDir(0);
      this.scrumStageTimer -= baseDt;

      if (this.scrumStage === 'CROUCH_BIND') {
        this.ball.x = this.scrumLiveX;
        this.ball.y = 0.95;
        this.ball.z = this.setPieceZ + openDir * 1.45;
        if (this.scrumStageTimer <= 0) {
          this.scrumStage = 'ENGAGE';
          this.scrumStageTimer = 0.45;
          soundEngine.playScrumEngage();
          this.addShake(0.38, 0.16);
          this.spawnParticles(this.scrumLiveX, 0.25, this.setPieceZ, 12, 0x3b8c47, 4.5);
          this.setStatus('PACKS ENGAGE!');
          this.hudDirty = true;
        }
      } else if (this.scrumStage === 'ENGAGE') {
        this.ball.x = this.scrumLiveX;
        this.ball.y = 0.95;
        this.ball.z = this.setPieceZ + openDir * 1.3;
        if (this.scrumStageTimer <= 0) {
          this.scrumStage = 'PUSH';
          this.phaseTimer = 1.65;
          soundEngine.playPass();
          this.setStatus('BALL FED — DRIVE!');
          this.hudDirty = true;
        }
      } else {
        // PUSH stage: symmetric pack weight vs pack weight, Sprint brace, and feed into tunnel
        this.phaseTimer -= baseDt;
        const homeFwdPower =
          this.players
            .filter(p => p.team === 0 && p.number <= 8)
            .reduce((acc, p) => acc + p.power, 0) / 8;
        const awayFwdPower =
          this.players
            .filter(p => p.team === 1 && p.number <= 8)
            .reduce((acc, p) => acc + p.power, 0) / 8;
        const powerDiff = (homeFwdPower - awayFwdPower) * 0.28;
        const feedEdge = this.setPieceTeam === 0 ? 4.5 : -4.5;
        const sprintPush = this.input.held.sprint ? 9.5 : 0;
        const netDrift = powerDiff + feedEdge + sprintPush - 4.0 * this.aiSkillMult;
        this.setPieceProgress = THREE.MathUtils.clamp(
          this.setPieceProgress + netDrift * baseDt,
          5,
          95
        );

        const targetLiveX = THREE.MathUtils.clamp(
          this.setPieceX + scrumDriveDir * ((this.setPieceProgress - 50) * 0.055),
          this.fieldDims.leftTry + 4.5,
          this.fieldDims.rightTry - 4.5
        );
        this.scrumLiveX = THREE.MathUtils.damp(this.scrumLiveX, targetLiveX, 8, baseDt);
        this.offsideLineX = this.scrumLiveX + this.attackDir(this.setPieceTeam) * 5.0;

        // Ball feeds smoothly along the tunnel and heels back toward the winning #8
        const feedU = THREE.MathUtils.clamp(1 - this.phaseTimer / 1.65, 0, 1);
        const likelyWinner: 0 | 1 = this.setPieceProgress >= 50 ? 0 : 1;
        const winDir = this.attackDir(likelyWinner);
        if (feedU < 0.25) {
          const t = feedU / 0.25;
          this.ball.x = this.scrumLiveX;
          this.ball.y = THREE.MathUtils.lerp(0.95, 0.28, t);
          this.ball.z = THREE.MathUtils.lerp(this.setPieceZ + openDir * 1.3, this.setPieceZ, t);
        } else {
          const t = (feedU - 0.25) / 0.75;
          this.ball.x = THREE.MathUtils.lerp(this.scrumLiveX, this.scrumLiveX - winDir * 2.25, t);
          this.ball.y = 0.28;
          this.ball.z = this.setPieceZ;
        }
      }

      this.positionScrumPlayers(baseDt);

      // Dominant shove wins a clean Scrum Penalty; otherwise ball exits cleanly at base
      if (this.scrumStage === 'PUSH' && (this.phaseTimer <= 0 || this.setPieceProgress >= 92 || this.setPieceProgress <= 8)) {
        this.setPieceX = this.scrumLiveX;
        if (this.setPieceProgress >= 92) {
          this.stats.stealsWon += this.setPieceTeam === 1 ? 1 : 0;
          this.awardPenalty(this.setPieceX, this.setPieceZ, 0, 'SCRUM COLLAPSE');
          this.updateReferee(baseDt);
          this.updatePlayerVisuals(baseDt);
          this.updateCamera(baseDt);
          this.emitHud();
          return;
        }
        if (this.setPieceProgress <= 8) {
          this.awardPenalty(this.setPieceX, this.setPieceZ, 1, 'SCRUM COLLAPSE');
          this.updateReferee(baseDt);
          this.updatePlayerVisuals(baseDt);
          this.updateCamera(baseDt);
          this.emitHud();
          return;
        }

        const winner: 0 | 1 = this.setPieceProgress >= 50 ? 0 : 1;
        if (winner === 0 && this.setPieceTeam === 1) this.stats.stealsWon += 1;
        this.offsideLineX = null;
        this.gainLineX = this.setPieceX;
        this.possession = winner;
        const winDir = this.attackDir(winner);

        // Keep opposing backs clearly 5m behind the scrum base on exit
        this.players.forEach(p => {
          p.knockdownTimer = 0;
          p.tackleAnimTimer = 0;
          p.tackleRole = 'NONE';
          if (p.team !== winner && p.number >= 10) {
            const minDefX = this.setPieceX + winDir * 5.2;
            if ((p.x - minDefX) * winDir < 0) {
              p.x = THREE.MathUtils.clamp(minDefX, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
            }
          }
        });

        if (winner === 0 && this.attackPlay === 'pod_crash') {
          const eight =
            this.players.find(p => p.team === 0 && p.number === 8) ||
            this.nearestPlayer(this.setPieceX, this.setPieceZ, 0);
          eight.x = THREE.MathUtils.clamp(this.setPieceX - winDir * 2.35, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
          eight.z = this.setPieceZ;
          this.carrier = eight;
          this.controlled = eight;
          this.ball.x = eight.x + winDir * 0.65;
          this.ball.y = 1.05;
          this.ball.z = eight.z;
          this.phase = 'OPEN_PLAY';
          this.tackleCooldown = 0.75;
          soundEngine.playPass();
          this.setStatus(`#8 ${eight.name.toUpperCase()} PICKS & DRIVES`);
        } else {
          const scrumHalf =
            this.players.find(p => p.team === winner && p.number === 9) ||
            this.nearestPlayer(this.setPieceX, this.setPieceZ, winner);
          scrumHalf.x = THREE.MathUtils.clamp(this.setPieceX - winDir * 2.2, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
          scrumHalf.z = this.setPieceZ;
          this.carrier = scrumHalf;
          this.ball.x = scrumHalf.x + winDir * 0.65;
          this.ball.y = 1.05;
          this.ball.z = scrumHalf.z;
          if (winner === 0) {
            this.controlled = scrumHalf;
          } else {
            this.controlled = this.nearestPlayer(this.setPieceX, this.setPieceZ, 0);
          }
          this.phase = 'OPEN_PLAY';
          this.tackleCooldown = 0.7;
          if (winner === 0 && (this.attackPlay === 'flat_spread' || this.attackPlay === 'deep_pocket')) {
            const flyHalf = this.players.find(p => p.team === 0 && p.number === 10 && p.knockdownTimer <= 0);
            if (flyHalf) {
              this.executePass(0);
              this.setStatus('SCRUM WON · #9 TO #10');
              this.updateReferee(baseDt);
              this.updatePlayerVisuals(baseDt);
              this.updateCamera(baseDt);
              this.emitHud();
              return;
            }
          }
          soundEngine.playPass();
          this.setStatus(`${winner === 0 ? this.homeNation.code : this.awayNation.code} WINS SCRUM`);
        }
      }
      this.updateReferee(baseDt);
      this.updatePlayerVisuals(baseDt);
      this.updateCamera(baseDt);
      this.emitHud();
      return;
    }

    if (this.phase === 'LINEOUT') {
      this.phaseTimer -= baseDt;
      const zSign = this.setPieceZ >= 0 ? 1 : -1;

      if (this.lineoutStage === 'SELECT') {
        this.ball.x = this.setPieceX;
        this.ball.y = 2.15;
        this.ball.z = this.lineoutThrowOriginZ;
        if (this.phaseTimer <= 0) {
          const autoTarget =
            this.setPieceTeam === 0
              ? this.lineoutTarget
              : ([1, 2, 3, 4][Math.floor(Math.random() * 4)] as 1 | 2 | 3 | 4);
          this.executeLineoutThrow(autoTarget);
        }
      } else {
        this.lineoutThrowFlight = Math.min(this.lineoutThrowDuration, this.lineoutThrowFlight + baseDt);
        const u = THREE.MathUtils.clamp(this.lineoutThrowFlight / this.lineoutThrowDuration, 0, 1);
        this.ball.x = this.setPieceX;
        this.ball.z = THREE.MathUtils.lerp(this.lineoutThrowOriginZ, this.lineoutThrowTargetZ, u);
        this.ball.y = 2.1 + Math.sin(u * Math.PI) * (2.6 + this.lineoutTarget * 0.35) + (1 - u) * 0.1;
        this.ball.spiralAngle += 18 * baseDt;

        if (this.lineoutStage === 'THROW' && u >= 0.42) {
          this.lineoutStage = 'JUMP';
        }

        this.setPieceProgress += this.setPieceDir * 64 * baseDt;
        if (this.setPieceProgress >= 100) {
          this.setPieceProgress = 100;
          this.setPieceDir = -1;
        }
        if (this.setPieceProgress <= 0) {
          this.setPieceProgress = 0;
          this.setPieceDir = 1;
        }
        if (this.phaseTimer <= 0 || u >= 1) {
          this.resolveLineoutJump(false);
        }
      }
      this.setPieceZ = this.getLineoutPodZ(this.lineoutTarget, zSign);
      this.positionLineoutPlayers();
      this.updateReferee(baseDt);
      this.updatePlayerVisuals(baseDt);
      this.updateCamera(baseDt);
      this.emitHud();
      return;
    }

    if (this.phase === 'PENALTY_CHOICE') {
      this.phaseTimer -= baseDt;
      this.positionPenaltyPlayers(baseDt);
      if (this.setPieceTeam === 1 && this.phaseTimer <= 10.6) {
        const dir = this.attackDir(1);
        const distToPosts =
          dir === 1 ? this.fieldDims.rightTry - this.setPieceX : this.setPieceX - this.fieldDims.leftTry;
        if (distToPosts <= 44) {
          this.penaltyGoalAttempt = true;
          this.conversionTeam = 1;
          this.convDelayTimer = 1.1;
          this.convKickInFlight = false;
          this.ball.x = this.setPieceX;
          this.ball.y = 0.34;
          this.ball.z = this.setPieceZ;
          this.ball.vx = 0;
          this.ball.vy = 0;
          this.ball.vz = 0;
          this.positionGoalKickPlayers(1, false);
          this.phase = 'CONVERSION';
          this.setStatus(`${this.awayNation.name.toUpperCase()} KICKING FOR PENALTY POINTS...`);
        } else {
          const gainX = THREE.MathUtils.clamp(
            this.setPieceX + dir * 24,
            this.fieldDims.leftTry + 5,
            this.fieldDims.rightTry - 5
          );
          soundEngine.playKick();
          this.startLineout(gainX, this.setPieceZ >= 0 ? 1 : -1, 1);
        }
      } else if (this.setPieceTeam === 0 && this.phaseTimer <= 0) {
        this.executePenaltyChoice('tap');
      }
      this.updateReferee(baseDt);
      this.updatePlayerVisuals(baseDt);
      this.updateCamera(baseDt);
      this.emitHud();
      return;
    }

    // ==================== OPEN PLAY SIMULATION ====================
    if (this.tackleCooldown > 0) {
      this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    }
    if (this.linebreakCooldown > 0) {
      this.linebreakCooldown = Math.max(0, this.linebreakCooldown - dt);
    }
    if (this.ball.passPickupCooldown > 0) {
      this.ball.passPickupCooldown = Math.max(0, this.ball.passPickupCooldown - dt);
    }

    // Decay timers & apply realistic tackle impact slide / sidestep burst momentum on all players
    for (const p of this.players) {
      if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
      if (p.knockdownTimer > 0) p.knockdownTimer = Math.max(0, p.knockdownTimer - dt);
      if (p.sidestepTimer > 0) {
        p.sidestepTimer = Math.max(0, p.sidestepTimer - dt);
        if (p !== this.controlled) {
          p.x = THREE.MathUtils.clamp(p.x + p.sidestepVx * dt, -this.fieldDims.deadBall + 1, this.fieldDims.deadBall - 1);
          p.z = THREE.MathUtils.clamp(p.z + p.sidestepVz * dt, -this.fieldDims.touchZ + 0.8, this.fieldDims.touchZ - 0.8);
        }
        p.sidestepVx = THREE.MathUtils.damp(p.sidestepVx, 0, 10, dt);
        p.sidestepVz = THREE.MathUtils.damp(p.sidestepVz, 0, 10, dt);
      } else {
        p.sidestepVx = 0;
        p.sidestepVz = 0;
      }
      if (p.fendTimer > 0) p.fendTimer = Math.max(0, p.fendTimer - dt);
      if (p.tackleWindup > 0) p.tackleWindup = Math.max(0, p.tackleWindup - dt);
      if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);
      if (p.tackleAnimTimer > 0) {
        p.tackleAnimTimer = Math.max(0, p.tackleAnimTimer - dt);
        if (p.tackleAnimTimer === 0) p.tackleRole = 'NONE';
      }
      if (Math.abs(p.tacklePushVx) > 0.1 || Math.abs(p.tacklePushVz) > 0.1) {
        p.x = THREE.MathUtils.clamp(
          p.x + p.tacklePushVx * dt,
          -this.fieldDims.deadBall + 1,
          this.fieldDims.deadBall - 1
        );
        p.z = THREE.MathUtils.clamp(
          p.z + p.tacklePushVz * dt,
          -this.fieldDims.touchZ + 0.8,
          this.fieldDims.touchZ - 0.8
        );
        p.tacklePushVx = THREE.MathUtils.damp(p.tacklePushVx, 0, 7.5, dt);
        p.tacklePushVz = THREE.MathUtils.damp(p.tacklePushVz, 0, 7.5, dt);
      }
      if (p.jumpTimer > 0) {
        p.jumpTimer = Math.max(0, p.jumpTimer - dt);
        p.y = Math.sin((p.jumpTimer / 0.55) * Math.PI) * 1.6;
      } else {
        p.y = 0;
      }
    }

    // Controlled Player Movement (Camera-Relative 360° Analog + Keyboard)
    this.updateControlledPlayerMovement(dt);

    // Track realistic Possession % & Evaluate Advantage Law
    this.totalOpenPlaySec += dt;
    if (this.possession === 0) this.homePossessionSec += dt;

    if (this.advantageState) {
      this.advantageState.timer -= dt;
      const adv = this.advantageState;
      const advDir = this.attackDir(adv.team);
      if (this.carrier && this.carrier.team === adv.team) {
        const gain = (this.carrier.x - adv.spotX) * advDir;
        if (gain >= 7.5) {
          this.advantageState = null;
          this.setRefSignal('NONE', 0.8, 'REF: ADVANTAGE OVER');
          this.setStatus('ADVANTAGE OVER — GREAT TERRITORIAL GAIN!');
        }
      }
      if (this.advantageState && (this.advantageState.timer <= 0 || (this.carrier && this.carrier.team !== adv.team))) {
        const { team, reason, spotX, spotZ, penalty } = this.advantageState;
        this.advantageState = null;
        if (penalty) {
          this.awardPenalty(spotX, spotZ, team, reason);
        } else {
          this.startScrum(spotX, spotZ, team, `NO ADVANTAGE (${reason})!`);
        }
        this.updateReferee(dt);
        this.updatePlayerVisuals(dt);
        this.updateCamera(dt);
        this.emitHud();
        return;
      }
    }

    // AI Attack & Defense Team Logic (Structured Defensive Wall + Intelligent Attacking Channels)
    this.offsideWarning = false;
    const wScale = this.fieldDims.touchZ / 31;
    let pressers: SimPlayer3D[] = [];
    if (this.carrier) {
      const userDefending = this.carrier.team === 1;
      const presserCount = userDefending
        ? this.defenseSystem === 'blitz_rush'
          ? 2
          : 1
        : this.aiSkillMult >= 1.02
        ? 2
        : 1;
      const carrierWide = Math.abs(this.carrier.z) > 17.5 * wScale;
      const eligibleDefenders = this.players.filter(
        p =>
          p.team !== this.carrier!.team &&
          p !== this.controlled &&
          p.knockdownTimer <= 0 &&
          p.number !== 15 &&
          (carrierWide || (p.number !== 11 && p.number !== 14))
      );
      const pool = eligibleDefenders.length > 0
        ? eligibleDefenders
        : this.players.filter(p => p.team !== this.carrier!.team && p !== this.controlled && p.knockdownTimer <= 0);
      pressers = pool
        .sort((a, b) => this.distXZ(a, this.carrier!) - this.distXZ(b, this.carrier!))
        .slice(0, presserCount);
    }

    // Closest 2 support forwards clear/bind near carrier; remaining forwards hold clean 1-3-3-1 channel pods!
    let supportForwards: SimPlayer3D[] = [];
    if (this.carrier) {
      supportForwards = this.players
        .filter(p => p.team === this.carrier!.team && p !== this.carrier && p.unit === 'Forward' && p.knockdownTimer <= 0)
        .sort((a, b) => this.distXZ(a, this.carrier!) - this.distXZ(b, this.carrier!))
        .slice(0, 2);
    }

    // Kick chasers (include closest chaser to kick landing zone so wingers chase cross-kicks cleanly!)
    let chasers0: SimPlayer3D[] = [];
    let chasers1: SimPlayer3D[] = [];
    if (!this.carrier) {
      const targetPt = this.ball.kickChaseTeam !== null ? { x: this.ball.kickTargetX, z: this.ball.kickTargetZ } : this.ball;
      chasers0 = this.players
        .filter(p => p.team === 0 && p !== this.controlled && p.knockdownTimer <= 0)
        .sort((a, b) => Math.min(this.distXZ(a, this.ball), this.distXZ(a, targetPt)) - Math.min(this.distXZ(b, this.ball), this.distXZ(b, targetPt)))
        .slice(0, 2);
      chasers1 = this.players
        .filter(p => p.team === 1 && p.knockdownTimer <= 0)
        .sort((a, b) => Math.min(this.distXZ(a, this.ball), this.distXZ(a, targetPt)) - Math.min(this.distXZ(b, this.ball), this.distXZ(b, targetPt)))
        .slice(0, 2);
    }

    const activeFocusX = this.carrier ? this.carrier.x : this.ball.x;
    const activeFocusZ = this.carrier ? this.carrier.z : this.ball.z;

    for (const p of this.players) {
      if (p === this.controlled || p.knockdownTimer > 0) continue;

      let targetX = p.homeX;
      let targetZ = p.homeZ;
      let speedMult = 0.66;
      p.isPressing = false;

      if (this.carrier) {
        if (p === this.carrier) {
          // Intelligent AI Attack: #9 distributes quickly; Backs sidestep, skip-pass wide & throw tactical grubbers
          const dir = this.attackDir(p.team);
          const goalX = dir === 1 ? this.fieldDims.rightTry + 2 : this.fieldDims.leftTry - 2;
          const oppTeam: 0 | 1 = p.team === 0 ? 1 : 0;
          const nearestDef = this.nearestPlayer(p.x, p.z, oppTeam);
          const defDist = nearestDef ? this.distXZ(p, nearestDef) : 99;
          const skillFactor = p.team === 1 ? this.aiSkillMult : 1.0;

          let evadeZ = 0;
          if (p.number === 9) {
            if (Math.random() < 5.6 * skillFactor * dt) {
              this.executePass(p.team);
            }
          }
          if (nearestDef && defDist < 6.8) {
            const openWingZ = p.z >= 0 ? -1 : 1;
            evadeZ =
              p.unit === 'Back'
                ? (Math.abs(p.z) > this.fieldDims.touchZ * 0.65 ? openWingZ * 5.0 : p.z >= nearestDef.z ? 5.6 : -5.6)
                : p.z >= nearestDef.z
                ? 2.6
                : -2.6;

            // Agile AI backline step when defender closes fast
            if (p.unit === 'Back' && p.sidestepTimer <= 0 && defDist < 5.5 && Math.random() < 1.15 * skillFactor * dt) {
              const stepDir = p.z >= nearestDef.z ? 1 : -1;
              p.sidestepTimer = 0.24;
              p.sidestepVx = dir * 4.0;
              p.sidestepVz = stepDir * 12.5;
            }

            // Overlap detection: if an outside support back or winger is wide & clear, fire the pass!
            const openMate = this.findPassTarget(p.team, openWingZ > 0 ? 'right' : 'left') || this.findPassTarget(p.team);
            const mateDef = openMate ? this.nearestPlayer(openMate.x, openMate.z, oppTeam) : null;
            const hasOverlap =
              openMate &&
              openMate.knockdownTimer <= 0 &&
              Math.abs(openMate.z - p.z) > 4.2 &&
              (!mateDef || this.distXZ(openMate, mateDef) > 4.2);

            if (defDist < 4.5) {
              const r = Math.random();
              const passRate = (p.unit === 'Back' ? 2.8 : 1.6) * skillFactor;
              if (hasOverlap && r < (passRate + 1.35) * dt) {
                this.executePass(p.team, openWingZ > 0 ? 'right' : 'left');
              } else if (r < passRate * dt) {
                this.executePass(p.team);
              } else if (
                p.unit === 'Back' &&
                p.x * dir < this.fieldDims.line22X &&
                r < (passRate + 0.65) * dt
              ) {
                this.executeKick(p.team, p.x * dir < -this.fieldDims.line22X ? 'punt' : Math.random() < 0.6 ? 'grubber' : 'box');
              }
            }
          }
          targetX = goalX;
          targetZ = THREE.MathUtils.clamp(p.z + evadeZ, -this.fieldDims.touchZ + 2, this.fieldDims.touchZ - 2);
          speedMult = THREE.MathUtils.clamp(0.95 + 0.08 * skillFactor, 0.90, 1.08);
        } else if (p.team === this.carrier.team) {
          // Disciplined 15-a-Side Attack Alignment: #9 Scrum-Half links play, Forwards in 1-3-3-1 pods, Backs in structured staircase!
          const dir = this.attackDir(p.team);
          const activePlay: AttackPlay = p.team === 0 ? this.attackPlay : 'flat_spread';
          const openDir = this.carrier.z >= 0 ? -1 : 1;

          if (p.number === 9) {
            targetX = THREE.MathUtils.clamp(
              this.carrier.x - dir * 2.1,
              this.fieldDims.leftTry + 2,
              this.fieldDims.rightTry - 2
            );
            targetZ = THREE.MathUtils.clamp(
              this.carrier.z + openDir * 1.4,
              -this.fieldDims.touchZ + 2,
              this.fieldDims.touchZ - 2
            );
            speedMult = 0.94;
          } else if (p.unit === 'Forward') {
            if (supportForwards.includes(p)) {
              const shoulder = supportForwards[0] === p ? -1.7 : 1.7;
              targetX = THREE.MathUtils.clamp(
                this.carrier.x - dir * 2.1,
                this.fieldDims.leftTry + 2,
                this.fieldDims.rightTry - 2
              );
              targetZ = THREE.MathUtils.clamp(this.carrier.z + shoulder, -18.5 * wScale, 18.5 * wScale);
              speedMult = 0.87;
            } else {
              const laneZ =
                p.number === 1 || p.number === 3 || p.number === 4
                  ? -dir * 12.0 * wScale
                  : p.number === 6 || p.number === 7 || p.number === 8
                  ? dir * 12.0 * wScale
                  : 0;
              const podZ = activePlay === 'pod_crash' ? this.carrier.z * 0.3 + laneZ * 0.7 : laneZ;
              const podDepth = activePlay === 'pod_crash' ? 3.4 : 5.6;
              targetX = THREE.MathUtils.clamp(
                this.carrier.x - dir * podDepth,
                this.fieldDims.leftTry + 2,
                this.fieldDims.rightTry - 2
              );
              targetZ = THREE.MathUtils.clamp(podZ, -16.5 * wScale, 16.5 * wScale);
              speedMult = 0.72;
            }
          } else if (p.number === 15) {
            const fbDepth = activePlay === 'deep_pocket' ? 9.5 : activePlay === 'kick_exit' ? 17.0 : 13.0;
            targetX = THREE.MathUtils.clamp(
              this.carrier.x - dir * fbDepth,
              this.fieldDims.leftTry + 2,
              this.fieldDims.rightTry - 2
            );
            targetZ =
              activePlay === 'deep_pocket'
                ? THREE.MathUtils.clamp(
                    this.carrier.z + openDir * 7.5 * wScale,
                    -this.fieldDims.touchZ + 2,
                    this.fieldDims.touchZ - 2
                  )
                : this.carrier.z * 0.35;
            speedMult = 0.78;
          } else {
            const depthStep =
              activePlay === 'flat_spread' ? 1.55 : activePlay === 'deep_pocket' ? 2.4 : 1.8;
            const latStep = (activePlay === 'flat_spread' ? 7.6 : 6.2) * wScale;
            const baseDepth = activePlay === 'kick_exit' ? 5.8 : 3.4;

            const orderMap: Record<number, { step: number; side: number }> = {
              10: { step: 0, side: 0.9 },
              12: { step: 1, side: 1.9 },
              13: { step: 2, side: 2.9 },
              11: { step: activePlay === 'kick_exit' ? -1.4 : 2.6, side: -10 },
              14: { step: activePlay === 'kick_exit' ? -1.4 : 2.6, side: 10 }
            };
            const slot = orderMap[p.number] || { step: 1, side: 1 };
            const rawZ =
              slot.side === -10
                ? -dir * 25.0 * wScale
                : slot.side === 10
                ? dir * 25.0 * wScale
                : this.carrier.z + openDir * slot.side * latStep;
            targetX = THREE.MathUtils.clamp(
              this.carrier.x - dir * (baseDepth + slot.step * depthStep),
              this.fieldDims.leftTry + 2,
              this.fieldDims.rightTry - 2
            );
            targetZ = THREE.MathUtils.clamp(
              rawZ,
              -this.fieldDims.touchZ + 1.8,
              this.fieldDims.touchZ - 1.8
            );
            speedMult = 0.84;
          }
        } else if (pressers.includes(p)) {
          // Dedicated channel presser(s) close down the carrier using angled pursuit
          const carrierDir = this.attackDir(this.carrier.team);
          const leadX = this.carrier.x + carrierDir * 0.9;
          targetX = THREE.MathUtils.clamp(leadX, this.fieldDims.leftTry + 0.5, this.fieldDims.rightTry - 0.5);
          targetZ = this.carrier.z;
          p.isPressing = this.distXZ(p, this.carrier) < 5.5;
          const isUserWall = this.carrier.team === 1;
          const defBoost = isUserWall ? 1.02 : THREE.MathUtils.clamp(0.88 + 0.12 * this.aiSkillMult, 0.84, 1.04);
          speedMult = isUserWall && this.defenseSystem === 'blitz_rush' ? 1.02 : 0.93 * defBoost;
        } else if (p.number === 15) {
          const carrierAttackDir = this.attackDir(this.carrier.team);
          targetX = THREE.MathUtils.clamp(
            this.carrier.x + carrierAttackDir * 14.5,
            this.fieldDims.leftTry + 1,
            this.fieldDims.rightTry - 1
          );
          targetZ = THREE.MathUtils.clamp(
            this.carrier.z * 0.55,
            -this.fieldDims.touchZ + 3,
            this.fieldDims.touchZ - 3
          );
          speedMult = 0.80;
        } else if (p.number === 9) {
          // Defending #9 Scrum-Half acts as inner bootlace sweeper behind the wall
          const carrierAttackDir = this.attackDir(this.carrier.team);
          targetX = THREE.MathUtils.clamp(
            this.carrier.x + carrierAttackDir * 5.8,
            this.fieldDims.leftTry + 1,
            this.fieldDims.rightTry - 1
          );
          targetZ = THREE.MathUtils.clamp(this.carrier.z * 0.72, -18 * wScale, 18 * wScale);
          speedMult = 0.84;
        } else {
          // Disciplined Flat Defensive Wall by Position — prevents bunching and covers outside drift!
          const carrierAttackDir = this.attackDir(this.carrier.team);
          const defDir = this.attackDir(p.team);
          const isUserTeamDef = this.carrier.team === 1;
          const defSys: DefenseSystem = isUserTeamDef ? this.defenseSystem : 'drift_wall';
          const gainDepth =
            defSys === 'blitz_rush'
              ? 2.2
              : defSys === 'ruck_contest' && p.unit === 'Forward'
              ? 2.0
              : p.unit === 'Forward'
              ? 3.2
              : 4.0;
          const driftBias = defSys === 'drift_wall' ? 0.34 : 0.22;
          targetX = THREE.MathUtils.clamp(
            this.carrier.x + carrierAttackDir * gainDepth,
            this.fieldDims.leftTry + 1,
            this.fieldDims.rightTry - 1
          );
          let laneZ = p.homeZ;
          if (p.unit === 'Forward') {
            laneZ =
              p.number === 1 || p.number === 3 || p.number === 4
                ? -defDir * 9.5 * wScale
                : p.number === 6 || p.number === 7 || p.number === 8
                ? defDir * 9.5 * wScale
                : 0;
          } else if (p.number === 10) {
            laneZ = defDir * 5.0 * wScale;
          } else if (p.number === 12) {
            laneZ = defDir * 11.5 * wScale;
          } else if (p.number === 13) {
            laneZ = defDir * 17.5 * wScale;
          }
          const channelZ =
            p.unit === 'Forward'
              ? THREE.MathUtils.clamp(
                  laneZ * (1 - driftBias) + this.carrier.z * driftBias,
                  -16 * wScale,
                  16 * wScale
                )
              : p.number === 11
              ? THREE.MathUtils.clamp(
                  -defDir * 24.5 * wScale + this.carrier.z * 0.16,
                  -this.fieldDims.touchZ + 1.5,
                  this.fieldDims.touchZ - 1.5
                )
              : p.number === 14
              ? THREE.MathUtils.clamp(
                  defDir * 24.5 * wScale + this.carrier.z * 0.16,
                  -this.fieldDims.touchZ + 1.5,
                  this.fieldDims.touchZ - 1.5
                )
              : THREE.MathUtils.clamp(
                  laneZ * (1 - driftBias) + this.carrier.z * 0.38,
                  -this.fieldDims.touchZ + 1.5,
                  this.fieldDims.touchZ - 1.5
                );
          targetZ = channelZ;
          const wallAgility = isUserTeamDef ? 1.04 : THREE.MathUtils.clamp(0.88 + 0.12 * this.aiSkillMult, 0.85, 1.05);
          speedMult = (defSys === 'blitz_rush' ? 0.88 : 0.78) * wallAgility;
        }
      } else {
        // Loose Ball / Kick Chase with real Rugby Onside Law & Back-Three Fielding!
        const isChaser = chasers0.includes(p) || chasers1.includes(p);
        if (this.ball.kickChaseTeam !== null) {
          const kickTeam = this.ball.kickChaseTeam;
          const kickDir = this.attackDir(kickTeam);
          if (p.team === kickTeam) {
            const isOffsideAhead =
              (p.x - this.ball.kickOriginX) * kickDir > 1.2 &&
              p.id !== this.ball.lastTouchPlayerId &&
              (this.ball.x - p.x) * kickDir < 0;
            if (isOffsideAhead) {
              // Offside teammates hold/retreat behind the kick/onside player instead of illegally sprinting
              targetX = this.ball.kickOriginX - kickDir * 1.5;
              targetZ = p.z;
              speedMult = 0.65;
            } else if (isChaser) {
              targetX = this.ball.kickTargetX * 0.45 + this.ball.x * 0.55;
              targetZ = this.ball.kickTargetZ * 0.45 + this.ball.z * 0.55;
              speedMult = 1.02;
            } else {
              targetX = THREE.MathUtils.clamp(this.ball.x - kickDir * 6.5, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
              targetZ = p.homeZ;
              speedMult = 0.72;
            }
          } else {
            // Receiving Back-Three (#15, #11, #14) drop smoothly to field the kick in the landing zone
            const isBackThree = p.number === 15 || p.number === 11 || p.number === 14;
            if (isChaser || isBackThree) {
              const offsetZ = p.number === 11 ? -kickDir * 6 : p.number === 14 ? kickDir * 6 : 0;
              targetX = isChaser ? this.ball.kickTargetX * 0.5 + this.ball.x * 0.5 : this.ball.kickTargetX + kickDir * 4;
              targetZ = isChaser ? this.ball.kickTargetZ * 0.5 + this.ball.z * 0.5 : THREE.MathUtils.clamp(this.ball.kickTargetZ + offsetZ, -this.fieldDims.touchZ + 2, this.fieldDims.touchZ - 2);
              speedMult = isChaser ? 1.02 : 0.90;
            } else {
              targetX = THREE.MathUtils.clamp(this.ball.x * 0.5 + p.homeX * 0.5, this.fieldDims.leftTry + 2, this.fieldDims.rightTry - 2);
              targetZ = p.unit === 'Forward' ? THREE.MathUtils.clamp(p.homeZ, -16 * wScale, 16 * wScale) : p.homeZ;
              speedMult = 0.66;
            }
          }
        } else if (isChaser) {
          targetX = this.ball.x;
          targetZ = this.ball.z;
          speedMult = 1.02;
        } else {
          targetX = THREE.MathUtils.clamp(
            this.ball.x * 0.45 + p.homeX * 0.55,
            this.fieldDims.leftTry + 2,
            this.fieldDims.rightTry - 2
          );
          targetZ = p.unit === 'Forward' ? THREE.MathUtils.clamp(p.homeZ, -16 * wScale, 16 * wScale) : p.homeZ;
          speedMult = 0.62;
        }
      }

      // Smooth arrival easing so AI players hold structured line calmly
      const dx = targetX - p.x;
      const dz = targetZ - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.75) {
        const arriveScale = d < 2.4 ? d / 2.4 : 1;
        const spd = p.baseSpeed * speedMult * Math.max(0.28, arriveScale);
        p.vx = THREE.MathUtils.damp(p.vx, (dx / d) * spd, 8.5, dt);
        p.vz = THREE.MathUtils.damp(p.vz, (dz / d) * spd, 8.5, dt);
        p.x = THREE.MathUtils.clamp(
          p.x + p.vx * dt,
          -this.fieldDims.deadBall + 1,
          this.fieldDims.deadBall - 1
        );
        p.z = THREE.MathUtils.clamp(
          p.z + p.vz * dt,
          -this.fieldDims.touchZ + 0.8,
          this.fieldDims.touchZ - 0.8
        );
        const curSpd = Math.hypot(p.vx, p.vz);
        p.stridePhase += (5.0 + curSpd * 1.1) * dt;
        if (curSpd > 0.6) {
          p.facingYaw = Math.atan2(p.vx, p.vz);
        }
      } else {
        p.vx = THREE.MathUtils.damp(p.vx, 0, 12, dt);
        p.vz = THREE.MathUtils.damp(p.vz, 0, 12, dt);
        p.facingYaw = Math.atan2(activeFocusX - p.x, activeFocusZ - p.z);
      }
    }

    // Ball Flight, Oblong Turf Bounce & 4D Trail History
    if (!this.carrier) {
      this.ball.x += this.ball.vx * dt;
      this.ball.z += this.ball.vz * dt;
      this.ball.y += this.ball.vy * dt;
      this.ball.vy -= 14.0 * dt;

      const drag = this.ball.isGrubber ? 0.991 : 0.986;
      this.ball.vx *= Math.pow(drag, dt * 60);
      this.ball.vz *= Math.pow(drag, dt * 60);

      // Update spiral / tumble rotation angles
      this.ball.spiralAngle += this.ball.spinX * dt;
      this.ball.tumbleAngle += this.ball.spinZ * dt;

      // Record 4D trajectory trail breadcrumbs
      this.ballTrailTimer += dt;
      if (this.ballTrailTimer >= 0.028) {
        this.ballTrailTimer = 0;
        for (let i = this.ballTrailHistory.length - 1; i > 0; i--) {
          this.ballTrailHistory[i].x = this.ballTrailHistory[i - 1].x;
          this.ballTrailHistory[i].y = this.ballTrailHistory[i - 1].y;
          this.ballTrailHistory[i].z = this.ballTrailHistory[i - 1].z;
        }
        this.ballTrailHistory[0].x = this.ball.x;
        this.ballTrailHistory[0].y = this.ball.y;
        this.ballTrailHistory[0].z = this.ball.z;
      }

      if (this.ball.y <= 0.28) {
        this.ball.y = 0.28;
        if (Math.abs(this.ball.vy) > 1.7) {
          // Authentic unpredictable oblong rugby ball bounce (grubbers stay low along the turf!)
          const bounceRestitution = this.ball.isGrubber ? 0.45 : 0.46;
          const nextVy = -this.ball.vy * bounceRestitution + Math.random() * (this.ball.isGrubber ? 0.35 : 0.65);
          this.ball.vy = this.ball.isGrubber ? Math.min(2.9, nextVy) : nextVy;
          const lateralKick = (Math.random() - 0.5) * (this.ball.isGrubber ? 2.4 : 2.2);
          this.ball.vz += lateralKick;
          this.ball.spinZ = (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 8);
          this.ball.spinX *= 0.65;
          this.spawnParticles(this.ball.x, 0.12, this.ball.z, 4, 0x3b8c47, 2.2);
        } else {
          this.ball.vy = 0;
          this.ball.spinX *= 0.85;
          this.ball.spinZ *= 0.85;
        }
      }

      // Catch / Pickup check (respects passPickupCooldown so passer/kicker cannot immediately catch their own ball!)
      if (this.ball.y < 2.25) {
        const homeRec = this.nearestPlayer(this.ball.x, this.ball.z, 0);
        const awayRec = this.nearestPlayer(this.ball.x, this.ball.z, 1);
        const blockHomeSelf =
          this.ball.passPickupCooldown > 0 && homeRec.id === this.ball.lastTouchPlayerId;
        const blockAwaySelf =
          this.ball.passPickupCooldown > 0 && awayRec.id === this.ball.lastTouchPlayerId;

        const d0 =
          !blockHomeSelf && homeRec.knockdownTimer <= 0 ? this.distXZ(homeRec, this.ball) : 99;
        const d1 =
          !blockAwaySelf && awayRec.knockdownTimer <= 0 ? this.distXZ(awayRec, this.ball) : 99;

        if (d0 < 2.15 || d1 < 2.15) {
          const rec = d0 <= d1 ? homeRec : awayRec;
          this.carrier = rec;
          this.possession = rec.team;
          if (rec.team === 0) {
            this.controlled = rec;
          } else if (this.controlled && this.distXZ(this.controlled, rec) > 12) {
            const standingDef =
              this.players
                .filter(p => p.team === 0 && p.knockdownTimer <= 0)
                .sort((a, b) => this.distXZ(a, rec) - this.distXZ(b, rec))[0] ||
              this.nearestPlayer(rec.x, rec.z, 0);
            this.controlled = standingDef;
          }
          this.ball.vx = 0;
          this.ball.vy = 0;
          this.ball.vz = 0;
          this.ball.spinX = 0;
          this.ball.spinZ = 0;
          this.ball.isGrubber = false;
          this.ball.kickChaseTeam = null;
          this.ball.passPickupCooldown = 0;
          this.tackleCooldown = 0.5;
          soundEngine.playPass();
          this.setStatus(
            rec.team === 0
              ? `CLEAN CATCH BY #${rec.number} ${rec.name.toUpperCase()}!`
              : `${this.awayNation.name.toUpperCase()} COLLECTS THE BALL!`
          );
        }
      }
    } else {
      this.ball.x = this.carrier.x + this.attackDir(this.carrier.team) * 0.65;
      this.ball.y = 1.05;
      this.ball.z = this.carrier.z;

      // Linebreak Surge reward when slicing +12m cleanly past the gain line!
      if (this.carrier.team === 0 && this.gainLineX !== null && this.linebreakCooldown <= 0) {
        const gain = (this.carrier.x - this.gainLineX) * this.attackDir(0);
        if (gain >= 12.0) {
          this.carrier.stamina = Math.min(100, this.carrier.stamina + 18);
          this.gainLineX = this.carrier.x;
          this.linebreakCooldown = 4.0;
          soundEngine.playLineBreak();
          this.spawnParticles(this.carrier.x, 0.85, this.carrier.z, 14, 0xf6d66a, 5.5);
          this.setStatus(`LINE BREAK! #${this.carrier.number} ${this.carrier.name.toUpperCase()} IN SPACE!`);
        }
      }

      // User Diving Tackle Lunge collision connects cleanly regardless of cooldown!
      if (
        this.controlled &&
        this.controlled.diveTimer > 0 &&
        this.controlled.knockdownTimer <= 0 &&
        this.carrier.team === 1 &&
        this.distXZ(this.controlled, this.carrier) <= 2.35
      ) {
        this.controlled.diveTimer = 0;
        this.resolveRealisticTackle(this.controlled, this.carrier, true);
      } else if (this.tackleCooldown <= 0 && this.carrier.sidestepTimer <= 0) {
        // Realistic AI / Contact Defender Tackle collision
        const defenders = this.players.filter(
          p => p.team !== this.carrier!.team && p.knockdownTimer <= 0
        );
        for (const d of defenders) {
          if (this.distXZ(d, this.carrier) < 1.85) {
            const aiRelSpeed = Math.hypot(d.vx - this.carrier.vx, d.vz - this.carrier.vz);
            const aiBigHit = aiRelSpeed > 10.5 && d.power >= 75 && Math.random() < 0.45;
            this.resolveRealisticTackle(d, this.carrier, aiBigHit);
            break;
          }
        }
      }

      // Try Line & In-Goal Grounding Check (User can run under posts or press Y / PUT TRY; safety auto-ground at dead-ball edge)
      if (this.carrier && this.phase === 'OPEN_PLAY') {
        const dir = this.attackDir(this.carrier.team);
        const inGoal =
          (dir === 1 && this.carrier.x >= this.fieldDims.rightTry) ||
          (dir === -1 && this.carrier.x <= this.fieldDims.leftTry);
        if (inGoal) {
          if (this.carrier.team === 0) {
            const nearDeadBall =
              (dir === 1 && this.carrier.x >= this.fieldDims.deadBall - 1.5) ||
              (dir === -1 && this.carrier.x <= -this.fieldDims.deadBall + 1.5);
            if (nearDeadBall) {
              this.scoreTry(0);
              this.emitHud(true);
              return;
            }
            if (!this.lastInGoalArea) {
              this.setStatus('IN-GOAL! RUN UNDER POSTS OR PRESS Y / PUT TRY TO SCORE!');
              this.hudDirty = true;
            }
          } else {
            const aiDeepEnough =
              (dir === 1 && this.carrier.x >= this.fieldDims.rightTry + 1.2) ||
              (dir === -1 && this.carrier.x <= this.fieldDims.leftTry - 1.2);
            const nearestUserDef = this.nearestPlayer(this.carrier.x, this.carrier.z, 0);
            if (aiDeepEnough || this.distXZ(this.carrier, nearestUserDef) < 2.5) {
              this.scoreTry(1);
              this.emitHud(true);
              return;
            }
          }
        }
      }
    }

    // Touchline -> Lineout (or Touch-in-Goal / Dead-ball 22m drop-out)
    if (this.phase === 'OPEN_PLAY') {
      if (Math.abs(this.ball.z) >= this.fieldDims.touchZ) {
        if (Math.abs(this.ball.x) > this.fieldDims.rightTry) {
          const restartTeam: 0 | 1 = this.ball.kickedByTeam === 0 ? 1 : 0;
          this.restartPlay(restartTeam, true);
        } else {
          const throwTeam: 0 | 1 = this.ball.isKickForTouch
            ? this.ball.kickedByTeam === 0
              ? 1
              : 0
            : this.possession === 0
            ? 1
            : 0;
          this.startLineout(this.ball.x, this.ball.z, throwTeam);
        }
      } else if (Math.abs(this.ball.x) >= this.fieldDims.deadBall) {
        // Kicked dead -> 22m drop-out!
        const restartTeam: 0 | 1 = this.ball.kickedByTeam === 0 ? 1 : 0;
        this.restartPlay(restartTeam, true);
      }
    }

    this.updateReferee(dt);
    this.updatePlayerVisuals(dt);
    this.updateCamera(dt);
    this.emitHud();
  }

  // ==================== SET-PIECE FORMATIONS ====================

  private positionScrumPlayers(dt: number): void {
    const openDir = this.setPieceZ >= 0 ? -1 : 1;
    const isCrouch = this.scrumStage === 'CROUCH_BIND';
    const isPush = this.scrumStage === 'PUSH';
    const wScale = this.fieldDims.touchZ / 31;

    [0, 1].forEach(team => {
      const side = team as 0 | 1;
      const dir = this.attackDir(side);
      const isFeedingTeam = side === this.setPieceTeam;

      // Guarantee #1 Loosehead, #2 Hooker (interlocking center), #3 Tighthead, #4-#5 Locks, #6-#7 Flankers, #8 Tail
      const forwards = this.players
        .filter(p => p.team === side && p.number <= 8)
        .sort((a, b) => a.number - b.number);
      forwards.forEach((p, idx) => {
        const row =
          idx < 3
            ? isCrouch
              ? 0.95
              : 0.56
            : idx < 5
            ? isCrouch
              ? 1.85
              : 1.48
            : idx < 7
            ? isCrouch
              ? 1.92
              : 1.56
            : isCrouch
            ? 2.72
            : 2.38;
        const lat =
          idx === 0
            ? -0.76 * dir
            : idx === 1
            ? 0.08 * dir
            : idx === 2
            ? 0.76 * dir
            : idx === 3
            ? -0.42 * dir
            : idx === 4
            ? 0.42 * dir
            : idx === 5
            ? -1.18 * dir
            : idx === 6
            ? 1.18 * dir
            : 0;
        const tx = THREE.MathUtils.clamp(
          this.scrumLiveX - dir * row,
          this.fieldDims.leftTry + 1.5,
          this.fieldDims.rightTry - 1.5
        );
        const tz = THREE.MathUtils.clamp(
          this.setPieceZ + lat,
          -this.fieldDims.touchZ + 1.2,
          this.fieldDims.touchZ - 1.2
        );
        p.x = THREE.MathUtils.damp(p.x, tx, 16, dt);
        p.z = THREE.MathUtils.damp(p.z, tz, 16, dt);
        p.y = 0;
        p.vx = isPush ? dir * 1.4 : 0;
        p.vz = 0;
        if (isPush) p.stridePhase += 9.5 * dt;
        p.facingYaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      });

      // Position #9 Scrum-Half & #10..#15 Backs cleanly behind 5m offside line in true channels
      const backs = this.players.filter(p => p.team === side && p.number >= 9);
      backs.forEach(p => {
        let tx = this.scrumLiveX - dir * 5.6;
        let tz = p.homeZ;
        if (p.number === 9) {
          tx = isFeedingTeam ? this.scrumLiveX : this.scrumLiveX - dir * 3.1;
          tz = isFeedingTeam ? this.setPieceZ + openDir * 1.85 : this.setPieceZ - openDir * 1.65;
        } else if (isFeedingTeam) {
          const attMap: Record<number, { d: number; z: number }> = {
            10: { d: 5.2, z: this.setPieceZ + openDir * 6.0 * wScale },
            12: { d: 6.6, z: this.setPieceZ + openDir * 11.8 * wScale },
            13: { d: 8.0, z: this.setPieceZ + openDir * 17.5 * wScale },
            11: { d: 8.4, z: -dir * 24.5 * wScale },
            14: { d: 8.4, z: dir * 24.5 * wScale },
            15: { d: 13.5, z: this.setPieceZ * 0.35 }
          };
          const slot = attMap[p.number] || { d: 7.0, z: p.homeZ };
          tx = this.scrumLiveX - dir * slot.d;
          tz = slot.z;
        } else {
          const defMap: Record<number, { d: number; z: number }> = {
            10: { d: 5.6, z: this.setPieceZ - openDir * 5.5 * wScale },
            12: { d: 5.8, z: this.setPieceZ - openDir * 11.2 * wScale },
            13: { d: 6.0, z: this.setPieceZ - openDir * 17.0 * wScale },
            11: { d: 6.8, z: -dir * 24.5 * wScale },
            14: { d: 6.8, z: dir * 24.5 * wScale },
            15: { d: 15.0, z: this.setPieceZ * 0.45 }
          };
          const slot = defMap[p.number] || { d: 6.0, z: p.homeZ };
          tx = this.scrumLiveX - dir * slot.d;
          tz = slot.z;
        }
        const clampedX = THREE.MathUtils.clamp(tx, this.fieldDims.leftTry + 1.5, this.fieldDims.rightTry - 1.5);
        const clampedZ = THREE.MathUtils.clamp(tz, -this.fieldDims.touchZ + 1.5, this.fieldDims.touchZ - 1.5);
        p.x = THREE.MathUtils.damp(p.x, clampedX, 12, dt);
        p.z = THREE.MathUtils.damp(p.z, clampedZ, 12, dt);
        p.y = 0;
        p.vx = 0;
        p.vz = 0;
        p.facingYaw =
          p.number === 9 && isFeedingTeam
            ? openDir > 0
              ? Math.PI
              : 0
            : dir === 1
            ? Math.PI / 2
            : -Math.PI / 2;
      });
    });
  }

  private positionLineoutPlayers(): void {
    const zSign = this.setPieceZ >= 0 ? 1 : -1;
    const openDir = -zSign;
    const wScale = this.fieldDims.touchZ / 31;
    const targetPodZ = this.getLineoutPodZ(this.lineoutTarget, zSign);

    [0, 1].forEach(team => {
      const side = team as 0 | 1;
      const dir = this.attackDir(side);
      const isThrowingTeam = side === this.setPieceTeam;

      // #2 Hooker of the throwing team stands right on the touchline holding/throwing the ball!
      const hooker = this.players.find(p => p.team === side && p.number === 2);
      if (hooker && isThrowingTeam) {
        hooker.x = this.setPieceX;
        hooker.z = zSign * (this.fieldDims.touchZ + 0.35);
        hooker.y = 0;
        hooker.facingYaw = zSign > 0 ? Math.PI : 0;
      }

      // #9 Scrumhalf stands just behind the lineout tunnel ready to receive off the top
      const scrumHalf = this.players.find(p => p.team === side && p.number === 9);
      if (scrumHalf) {
        scrumHalf.x = this.setPieceX - dir * 2.5;
        scrumHalf.z = targetPodZ;
        scrumHalf.y = 0;
        scrumHalf.facingYaw = zSign > 0 ? 0 : Math.PI;
      }

      // Lineout Jumpers (4 clear pods: 1=Front, 2=Middle, 3=Back, 4=Tail; throwing team excludes #2 Hooker)
      const jumpers = this.players
        .filter(p => p.team === side && p.number <= 8 && !(isThrowingTeam && p.number === 2))
        .sort((a, b) => a.number - b.number);

      jumpers.forEach((p, idx) => {
        p.x = this.setPieceX - dir * 1.05;
        const slotZ = zSign * (this.fieldDims.touchZ - 5.2 - idx * 2.0 * wScale);
        p.z = slotZ;
        // Target pod jumper leaps when ball approaches in JUMP stage
        const nearTargetPod = Math.abs(slotZ - targetPodZ) < 1.9;
        if (this.lineoutStage === 'JUMP' && nearTargetPod) {
          const u = THREE.MathUtils.clamp(this.lineoutThrowFlight / this.lineoutThrowDuration, 0, 1);
          p.y = Math.sin(u * Math.PI) * 1.35;
        } else {
          p.y = 0;
        }
        p.facingYaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      });

      // Position #10..#15 Backs cleanly 10m back from the lineout mark
      this.players
        .filter(p => p.team === side && p.number >= 10)
        .forEach(p => {
          const backOffsets: Record<number, { d: number; z: number }> = {
            10: { d: 10.4, z: zSign * 11 * wScale + openDir * 6.0 * wScale },
            12: { d: 11.4, z: zSign * 11 * wScale + openDir * 12.0 * wScale },
            13: { d: 12.4, z: zSign * 11 * wScale + openDir * 18.0 * wScale },
            11: { d: 12.6, z: -dir * 24.5 * wScale },
            14: { d: 12.6, z: dir * 24.5 * wScale },
            15: { d: 17.5, z: 0 }
          };
          const slot = backOffsets[p.number] || { d: 11.0, z: p.homeZ };
          p.x = THREE.MathUtils.clamp(
            this.setPieceX - dir * slot.d,
            this.fieldDims.leftTry + 1.5,
            this.fieldDims.rightTry - 1.5
          );
          p.z = THREE.MathUtils.clamp(
            slot.z,
            -this.fieldDims.touchZ + 1.5,
            this.fieldDims.touchZ - 1.5
          );
          p.y = 0;
          p.facingYaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        });
    });
  }

  private updateControlledPlayerMovement(dt: number): void {
    if (!this.controlled || this.controlled.knockdownTimer > 0) return;
    const c = this.controlled;
    let screenX = 0;
    let screenY = 0;

    if (this.input.analogActive && (Math.abs(this.input.analogX) > 0.08 || Math.abs(this.input.analogY) > 0.08)) {
      screenX = this.input.analogX;
      screenY = this.input.analogY;
    } else {
      if (this.input.held.up) screenY -= 1;
      if (this.input.held.down) screenY += 1;
      if (this.input.held.left) screenX -= 1;
      if (this.input.held.right) screenX += 1;
      const mag = Math.hypot(screenX, screenY);
      if (mag > 1) {
        screenX /= mag;
        screenY /= mag;
      }
    }

    const analogMag = Math.min(1, Math.hypot(screenX, screenY));
    const moving = analogMag > 0.08;

    this.camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() < 0.0001) _camForward.set(1, 0, 0);
    _camForward.normalize();
    _camRight.crossVectors(_camForward, _worldUp).normalize();

    const dx = _camRight.x * screenX + _camForward.x * -screenY;
    const dz = _camRight.z * screenX + _camForward.z * -screenY;

    const autoSprintFromStick = this.input.analogActive && analogMag > 0.76;
    const sprinting = (this.input.held.sprint || autoSprintFromStick) && moving && c.stamina > 5;
    const drainScale = 1 - (c.power - 65) * 0.005;

    if (sprinting) {
      c.stamina = Math.max(0, c.stamina - 13.5 * drainScale * dt);
      if (Math.random() < 0.2) {
        this.spawnParticles(c.x, 0.1, c.z, 1, 0x226a32, 2.2);
      }
    } else {
      c.stamina = Math.min(100, c.stamina + 16 * dt);
    }

    const stamLabel = c.stamina > 60 ? 'FRESH' : c.stamina > 25 ? 'STEADY' : 'FATIGUED';
    this.callbacks.onStaminaUpdate(Math.round(c.stamina), stamLabel);

    const stepBurstActive = c.sidestepTimer > 0 && (Math.abs(c.sidestepVx) > 0.2 || Math.abs(c.sidestepVz) > 0.2);

    if (moving || stepBurstActive) {
      let spd = c.baseSpeed * (sprinting ? 1.36 : 0.76 + analogMag * 0.3);
      if (c.stamina < 15) spd *= 0.84;
      const moveVx = moving ? dx * spd : 0;
      const moveVz = moving ? dz * spd : 0;
      c.vx = moveVx + c.sidestepVx;
      c.vz = moveVz + c.sidestepVz;
      c.x = THREE.MathUtils.clamp(
        c.x + c.vx * dt,
        -this.fieldDims.deadBall + 1,
        this.fieldDims.deadBall - 1
      );
      c.z = THREE.MathUtils.clamp(
        c.z + c.vz * dt,
        -this.fieldDims.touchZ + 0.8,
        this.fieldDims.touchZ - 0.8
      );
      c.stridePhase += (sprinting || stepBurstActive ? 14.0 : 9.5) * dt;
      if (Math.hypot(c.vx, c.vz) > 0.4) {
        c.facingYaw = Math.atan2(c.vx, c.vz);
      }
    } else {
      c.vx = 0;
      c.vz = 0;
    }

    if (this.carrier === c) {
      this.ball.x = c.x + this.attackDir(0) * 0.7;
      this.ball.y = 1.05;
      this.ball.z = c.z;
    }
  }

  private positionRuckPlayers(dt: number): void {
    const attDir = this.attackDir(this.setPieceTeam);
    const ruckShift =
      attDir * THREE.MathUtils.clamp((this.ruckControlPct - 50) * 0.022, -0.85, 0.85);

    // Max 2 forwards per team contest the breakdown gate chest-to-chest over the ball
    const ruckAtt = this.players
      .filter(
        p =>
          p.team === this.setPieceTeam &&
          p.number <= 8 &&
          p !== this.controlled &&
          p.id !== this.ruckCarrierId &&
          p.knockdownTimer <= 0
      )
      .sort(
        (a, b) =>
          this.distXZ(a, { x: this.setPieceX, z: this.setPieceZ }) -
          this.distXZ(b, { x: this.setPieceX, z: this.setPieceZ })
      )
      .slice(0, 2);
    const ruckDef = this.players
      .filter(
        p =>
          p.team !== this.setPieceTeam &&
          p.number <= 8 &&
          p !== this.controlled &&
          p.id !== this.ruckTacklerId &&
          p.knockdownTimer <= 0
      )
      .sort(
        (a, b) =>
          this.distXZ(a, { x: this.setPieceX, z: this.setPieceZ }) -
          this.distXZ(b, { x: this.setPieceX, z: this.setPieceZ })
      )
      .slice(0, 2);

    this.ruckBoundIds.clear();
    ruckAtt.forEach(p => this.ruckBoundIds.add(p.id));
    ruckDef.forEach(p => this.ruckBoundIds.add(p.id));

    const userMoving =
      this.input.analogActive ||
      this.input.held.up ||
      this.input.held.down ||
      this.input.held.left ||
      this.input.held.right;

    this.players.forEach(p => {
      const isControlledIdleHalfback =
        p === this.controlled &&
        p.team === this.setPieceTeam &&
        p.number === 9 &&
        !userMoving;
      if ((p === this.controlled && !isControlledIdleHalfback) || p.id === this.ruckCarrierId) return;
      p.isPressing = false;
      let tx = p.x;
      let tz = p.z;
      let customYaw: number | null = null;

      if (p.id === this.ruckTacklerId) {
        // Tackler rolls cleanly away laterally out of the ruck gate and rejoins defensive side
        const rollSide = p.z >= this.setPieceZ ? 1 : -1;
        tx = this.setPieceX + attDir * 1.55;
        tz = this.setPieceZ + rollSide * 2.25;
        customYaw = Math.atan2(-attDir, 0);
      } else if (ruckAtt.includes(p)) {
        const slotIdx = ruckAtt.indexOf(p);
        tx = this.setPieceX + ruckShift - attDir * 0.68;
        tz = this.setPieceZ + (slotIdx === 0 ? -0.62 : 0.62);
        customYaw = Math.atan2(attDir, 0);
        p.stridePhase += 7.5 * dt;
      } else if (ruckDef.includes(p)) {
        const slotIdx = ruckDef.indexOf(p);
        tx = this.setPieceX + ruckShift + attDir * 0.72;
        tz = this.setPieceZ + (slotIdx === 0 ? -0.62 : 0.62);
        customYaw = Math.atan2(-attDir, 0);
        p.stridePhase += 7.5 * dt;
      } else if (p.team === this.setPieceTeam) {
        if (p.number === 9) {
          // Attacking #9 stands right behind the breakdown ready to scoop & distribute
          tx = this.setPieceX - attDir * 1.48;
          tz = this.setPieceZ;
          customYaw = Math.atan2(attDir, 0);
        } else if (p.unit === 'Forward') {
          const wScale = this.fieldDims.touchZ / 31;
          const laneZ =
            p.number === 1 || p.number === 3 || p.number === 4
              ? -attDir * 12.0 * wScale
              : p.number === 6 || p.number === 7 || p.number === 8
              ? attDir * 12.0 * wScale
              : 0;
          tx = THREE.MathUtils.clamp(
            this.setPieceX - attDir * 3.4,
            this.fieldDims.leftTry + 2,
            this.fieldDims.rightTry - 2
          );
          tz = THREE.MathUtils.clamp(
            laneZ * 0.75 + this.setPieceZ * 0.25,
            -16.5 * wScale,
            16.5 * wScale
          );
        } else {
          const wScale = this.fieldDims.touchZ / 31;
          const openDir = this.setPieceZ >= 0 ? -1 : 1;
          const backOffsets: Record<number, { d: number; z: number }> = {
            10: { d: 3.4, z: this.setPieceZ + openDir * 6.0 * wScale },
            12: { d: 4.8, z: this.setPieceZ + openDir * 12.0 * wScale },
            13: { d: 6.2, z: this.setPieceZ + openDir * 18.0 * wScale },
            11: { d: 7.0, z: -attDir * 25.0 * wScale },
            14: { d: 7.0, z: attDir * 25.0 * wScale },
            15: { d: 11.5, z: this.setPieceZ * 0.4 }
          };
          const slot = backOffsets[p.number] || { d: 5.0, z: p.homeZ };
          tx = THREE.MathUtils.clamp(
            this.setPieceX - attDir * slot.d,
            this.fieldDims.leftTry + 2,
            this.fieldDims.rightTry - 2
          );
          tz = THREE.MathUtils.clamp(
            slot.z,
            -this.fieldDims.touchZ + 1.8,
            this.fieldDims.touchZ - 1.8
          );
        }
      } else if (this.offsideLineX !== null) {
        const wScale = this.fieldDims.touchZ / 31;
        const defDir = this.attackDir(p.team);
        const defX =
          this.offsideLineX +
          attDir * (p.number === 15 ? 14 : p.number === 9 ? 3.2 : 1.0);
        tx = THREE.MathUtils.clamp(defX, this.fieldDims.leftTry + 1, this.fieldDims.rightTry - 1);
        if (p.number === 9) {
          tz = THREE.MathUtils.clamp(this.setPieceZ * 0.7, -18 * wScale, 18 * wScale);
        } else if (p.unit === 'Forward') {
          const laneZ =
            p.number === 1 || p.number === 3 || p.number === 4
              ? -defDir * 9.5 * wScale
              : p.number === 6 || p.number === 7 || p.number === 8
              ? defDir * 9.5 * wScale
              : 0;
          tz = THREE.MathUtils.clamp(laneZ * 0.78 + this.setPieceZ * 0.22, -15.5 * wScale, 15.5 * wScale);
        } else if (p.number === 11) {
          tz = -defDir * 24.5 * wScale;
        } else if (p.number === 14) {
          tz = defDir * 24.5 * wScale;
        } else if (p.number === 15) {
          tz = this.setPieceZ * 0.45;
        } else {
          const midLane =
            p.number === 10
              ? defDir * 4.5 * wScale
              : p.number === 12
              ? defDir * 11.0 * wScale
              : defDir * 17.0 * wScale;
          tz = THREE.MathUtils.clamp(midLane * 0.7 + this.setPieceZ * 0.3, -22 * wScale, 22 * wScale);
        }
      }

      tx = THREE.MathUtils.clamp(tx, this.fieldDims.leftTry + 1, this.fieldDims.rightTry - 1);
      tz = THREE.MathUtils.clamp(tz, -this.fieldDims.touchZ + 0.9, this.fieldDims.touchZ - 0.9);
      const dampRate = this.ruckBoundIds.has(p.id) ? 14 : 7.5;
      p.x = THREE.MathUtils.damp(p.x, tx, dampRate, dt);
      p.z = THREE.MathUtils.damp(p.z, tz, dampRate, dt);
      p.y = 0;
      p.vx = 0;
      p.vz = 0;
      p.facingYaw =
        customYaw !== null ? customYaw : Math.atan2(this.setPieceX - p.x, this.setPieceZ - p.z);
    });

    // Anti-overlap spacing for non-bound players around the breakdown
    const nearby = this.players.filter(
      p =>
        p !== this.controlled &&
        p.id !== this.ruckCarrierId &&
        !this.ruckBoundIds.has(p.id) &&
        this.distXZ(p, { x: this.setPieceX, z: this.setPieceZ }) < 3.6
    );
    for (let i = 0; i < nearby.length; i++) {
      for (let j = i + 1; j < nearby.length; j++) {
        const a = nearby[i];
        const b = nearby[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 0.95) {
          const push = (0.95 - dist) * 0.5;
          a.x -= (dx / dist) * push;
          a.z -= (dz / dist) * push;
          b.x += (dx / dist) * push;
          b.z += (dz / dist) * push;
        }
      }
    }
  }

  // ==================== 3D RIG & CAMERA UPDATES ====================

  private updatePlayerVisuals(dt: number): void {
    // Update 3D Tactical Structure Lines (Offside Line & Gain Line)
    if (this.offsideLineX !== null && (this.phase === 'RUCK_CONTEST' || this.phase === 'SCRUM' || this.phase === 'LINEOUT' || this.phase === 'PENALTY_CHOICE')) {
      this.stadium.offsideLineMesh.visible = true;
      this.stadium.offsideLineMesh.position.x = this.offsideLineX;
    } else {
      this.stadium.offsideLineMesh.visible = false;
    }

    if (this.gainLineX !== null && (this.phase === 'OPEN_PLAY' || this.phase === 'RUCK_CONTEST')) {
      this.stadium.gainLineMesh.visible = true;
      this.stadium.gainLineMesh.position.x = this.gainLineX;
    } else {
      this.stadium.gainLineMesh.visible = false;
    }

    // Show golden kicking tee beneath the ball during Kick-Off and Conversion/Penalty Goal setup
    const showTee =
      this.phase === 'KICKOFF' || (this.phase === 'CONVERSION' && !this.convKickInFlight);
    this.stadium.teeMesh.visible = showTee;
    if (showTee) {
      this.stadium.teeMesh.position.set(this.ball.x, 0.095, this.ball.z);
    }

    // Update 4D Ball Mesh & Aerodynamic Wake Trail
    this.stadium.ballGroup.position.set(this.ball.x, this.ball.y, this.ball.z);
    const flightSpeed = Math.hypot(this.ball.vx, this.ball.vz);
    if (!this.carrier) {
      if (this.phase === 'RUCK_CONTEST' || this.phase === 'KICKOFF' || this.phase === 'HALFTIME') {
        this.stadium.ballMesh.rotation.order = 'XYZ';
        this.stadium.ballMesh.rotation.set(
          0,
          Math.PI / 4,
          this.phase === 'KICKOFF' ? 0.52 : 0
        );
      } else if (flightSpeed > 1.2) {
        const yaw = Math.atan2(-this.ball.vz, this.ball.vx);
        const pitch = Math.atan2(this.ball.vy, Math.max(0.5, flightSpeed));
        this.stadium.ballMesh.rotation.order = 'YXZ';
        this.stadium.ballMesh.rotation.y = yaw;
        this.stadium.ballMesh.rotation.z = this.ball.isGrubber ? this.ball.tumbleAngle : pitch * 0.85 + this.ball.tumbleAngle * 0.2;
        this.stadium.ballMesh.rotation.x = this.ball.spiralAngle;
      } else {
        this.stadium.ballMesh.rotation.x += this.ball.spinX * dt;
        this.stadium.ballMesh.rotation.z += this.ball.spinZ * dt;
      }

      // Render 4D aerodynamic flight wake ribbon when kicked/passed cleanly through air
      const showTrail = flightSpeed > 4.8 && this.ball.y > 0.42;
      for (let i = 0; i < this.stadium.ballTrail.length; i++) {
        const dot = this.stadium.ballTrail[i];
        const mat = dot.material as THREE.MeshBasicMaterial;
        if (showTrail) {
          const hist = this.ballTrailHistory[i];
          dot.visible = true;
          dot.position.set(hist.x, hist.y, hist.z);
          const fade = 1 - i / this.stadium.ballTrail.length;
          dot.scale.setScalar(0.35 + fade * 0.75);
          mat.opacity = fade * 0.28;
        } else {
          dot.visible = false;
        }
      }
    } else {
      // Tucked realistically into the carrier's outside arm
      this.stadium.ballMesh.rotation.order = 'XYZ';
      this.stadium.ballMesh.rotation.set(0.18, this.carrier.facingYaw, 0.28);
      for (let i = 0; i < this.stadium.ballTrail.length; i++) {
        this.stadium.ballTrail[i].visible = false;
      }
    }
    const shadowScale = Math.max(0.4, 1 - (this.ball.y - 0.3) * 0.055);
    this.stadium.ballShadow.position.set(this.ball.x, 0.025, this.ball.z);
    this.stadium.ballShadow.scale.setScalar(shadowScale);

    const passTarget = this.carrier && this.carrier.team === 0 ? this.findPassTarget(0) : null;

    for (const p of this.players) {
      if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);
      const r = p.rig;
      r.root.position.set(p.x, p.y, p.z);
      r.body.rotation.y = p.facingYaw;

      const speed = Math.hypot(p.vx, p.vz);
      const swing = speed > 0.5 ? Math.sin(p.stridePhase) * 0.65 : 0;

      // Reset lateral arm angles before pose
      r.leftArm.rotation.z = 0;
      r.rightArm.rotation.z = 0;

      // Realistic 2-Player Tackle, Breakdown, Kicking & Running Animations
      if (p.tackleRole === 'TACKLER_WRAP' || p.tackleRole === 'TACKLER_CHOP') {
        // Tackler drives horizontally into waist/legs with arms wrapped!
        r.body.rotation.x = p.tackleRole === 'TACKLER_CHOP' ? 1.25 : 1.05;
        r.body.position.y = p.tackleRole === 'TACKLER_CHOP' ? 0.22 : 0.32;
        r.leftLeg.rotation.x = 0.45;
        r.rightLeg.rotation.x = -0.35;
        r.leftArm.rotation.x = -1.55;
        r.rightArm.rotation.x = -1.55;
        r.leftArm.rotation.z = 0.42;
        r.rightArm.rotation.z = -0.42;
      } else if (p.id === this.ruckCarrierId && this.phase === 'RUCK_CONTEST') {
        // Tackled carrier lies prone reaching out to present ball cleanly at setPieceX
        r.body.rotation.x = 1.32;
        r.body.position.y = 0.20;
        r.leftLeg.rotation.x = 0.25;
        r.rightLeg.rotation.x = -0.2;
        r.leftArm.rotation.x = -1.65;
        r.rightArm.rotation.x = -1.65;
      } else if (p.tackleRole === 'CARRIER_GOING_DOWN' || p.knockdownTimer > 0) {
        // Carrier falls & reaches out to present the ball cleanly
        r.body.rotation.x = -1.32;
        r.body.position.y = 0.3;
        r.leftLeg.rotation.x = -0.35;
        r.rightLeg.rotation.x = 0.4;
        r.leftArm.rotation.x = -1.75;
        r.rightArm.rotation.x = -1.45;
      } else if (this.phase === 'RUCK_CONTEST' && this.ruckBoundIds.has(p.id)) {
        // Deep shoulder-to-shoulder ruck bind / counter-ruck drive over the ball
        const ruckDriveSwing = Math.sin(p.stridePhase) * 0.42;
        r.body.rotation.x = 0.98;
        r.body.position.y = -0.14;
        r.leftLeg.rotation.x = ruckDriveSwing;
        r.rightLeg.rotation.x = -ruckDriveSwing;
        r.leftArm.rotation.x = -1.35;
        r.rightArm.rotation.x = -1.35;
        r.leftArm.rotation.z = 0.28;
        r.rightArm.rotation.z = -0.28;
      } else if (p.kickAnimTimer > 0) {
        // Dynamic rugby kick strike & follow-through!
        const u = 1 - Math.min(1, p.kickAnimTimer / 0.44);
        r.body.rotation.x = -0.14;
        r.body.rotation.z = 0;
        r.body.position.y = 0;
        r.leftLeg.rotation.x = 0.24;
        r.rightLeg.rotation.x =
          u < 0.28 ? 0.55 * (u / 0.28) : -Math.sin(((u - 0.28) / 0.72) * Math.PI) * 1.55;
        r.leftArm.rotation.x = -0.85;
        r.rightArm.rotation.x = 0.65;
      } else if (p.diveTimer > 0) {
        r.body.rotation.x = 0.92;
        r.body.position.y = 0.24;
        r.leftLeg.rotation.x = 0.4;
        r.rightLeg.rotation.x = -0.3;
        r.leftArm.rotation.x = -1.65;
        r.rightArm.rotation.x = -1.65;
      } else if (this.phase === 'SCRUM' && p.number <= 8) {
        // Deep realistic rugby scrum spine angle & tight shoulder-to-shoulder bind
        const scrumSwing = this.scrumStage === 'PUSH' ? Math.sin(p.stridePhase) * 0.38 : 0;
        r.body.rotation.x = this.scrumStage === 'CROUCH_BIND' ? 0.92 : 1.18;
        r.body.position.y = this.scrumStage === 'CROUCH_BIND' ? -0.18 : -0.26;
        r.leftLeg.rotation.x = scrumSwing;
        r.rightLeg.rotation.x = -scrumSwing;
        r.leftArm.rotation.x = -1.45;
        r.rightArm.rotation.x = -1.45;
        r.leftArm.rotation.z = p.number <= 3 ? 0.34 : 0.22;
        r.rightArm.rotation.z = p.number <= 3 ? -0.34 : -0.22;
      } else if (this.phase === 'LINEOUT' && p.team === this.setPieceTeam && p.number === 2) {
        // #2 Hooker overhead lineout throw pose!
        r.body.rotation.x = this.lineoutStage === 'SELECT' ? -0.06 : 0.28;
        r.body.rotation.z = 0;
        r.body.position.y = 0;
        r.leftLeg.rotation.x = -0.15;
        r.rightLeg.rotation.x = 0.2;
        if (this.lineoutStage === 'SELECT') {
          r.leftArm.rotation.x = -2.45;
          r.rightArm.rotation.x = -2.45;
          r.leftArm.rotation.z = -0.18;
          r.rightArm.rotation.z = 0.18;
        } else {
          r.leftArm.rotation.x = -0.95;
          r.rightArm.rotation.x = -0.95;
        }
      } else {
        r.body.rotation.x =
          p.tackleRole === 'CARRIER_STUMBLE' ? 0.32 : speed > 1 ? 0.14 : 0;
        r.body.rotation.z = p.sidestepTimer > 0 ? Math.sin(p.sidestepTimer * 18) * 0.35 : 0;
        r.body.position.y = 0;

        r.leftLeg.rotation.x = swing;
        r.rightLeg.rotation.x = -swing;

        if (p.fendTimer > 0) {
          r.rightArm.rotation.x = -1.45;
          r.leftArm.rotation.x = swing * 0.6;
        } else if (p.jumpTimer > 0 || (this.phase === 'LINEOUT' && p.y > 0.2)) {
          r.leftArm.rotation.x = -2.5;
          r.rightArm.rotation.x = -2.5;
        } else {
          r.leftArm.rotation.x = -swing * 0.75;
          r.rightArm.rotation.x = swing * 0.75;
        }
      }

      // Hit flash (preserve patterned jersey texture colors cleanly when not flashing)
      r.jerseyMat.color.setHex(0xffffff);
      if (p.hitFlashTimer > 0) {
        r.jerseyMat.emissive.setHex(0x888888);
      } else {
        r.jerseyMat.emissive.setHex(0x000000);
      }

      // Ground foot rings (Controlled = Gold, Pass Target = Green, Tackler Telegraph = Red)
      if (p === this.controlled) {
        r.ringMat.color.setHex(0xffe16a);
        r.ringMat.opacity = 0.95;
      } else if (p === passTarget) {
        r.ringMat.color.setHex(0x65e58b);
        r.ringMat.opacity = 0.8;
      } else if (p.isPressing || p.diveTimer > 0 || p.tackleRole === 'TACKLER_WRAP' || p.tackleRole === 'TACKLER_CHOP') {
        r.ringMat.color.setHex(0xef4444);
        r.ringMat.opacity = 0.75;
      } else {
        r.ringMat.opacity = 0;
      }

      r.carrierMarker.visible = p === this.carrier;
      if (r.carrierMarker.visible) {
        r.carrierMarker.position.y = 2.75 + Math.sin(this.elapsedTime * 7) * 0.12;
      }
    }
  }

  private updateReferee(dt: number): void {
    if (!this.referee) return;
    const ref = this.referee;
    const focusX = this.ball.x;
    const focusZ = this.ball.z;
    const dir = this.carrier ? this.attackDir(this.carrier.team) : this.attackDir(0);

    // Hold referee out of the kick corridor on set-piece kicks and behind active play otherwise
    let targetX: number;
    let targetZ: number;
    if (this.phase === 'CONVERSION') {
      const kickDir = this.attackDir(this.conversionTeam);
      const goalX = kickDir === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
      const dGoal = Math.hypot(goalX - focusX, 0 - focusZ) || 1;
      const nx = (goalX - focusX) / dGoal;
      const nz = (0 - focusZ) / dGoal;
      targetX = THREE.MathUtils.clamp(focusX - nx * 5.2 - nz * 4.2, -this.fieldDims.deadBall + 3, this.fieldDims.deadBall - 3);
      targetZ = THREE.MathUtils.clamp(focusZ - nz * 5.2 + nx * 4.2, -this.fieldDims.touchZ + 2, this.fieldDims.touchZ - 2);
    } else if (this.phase === 'KICKOFF') {
      const kickDir = this.attackDir(this.setPieceTeam);
      targetX = THREE.MathUtils.clamp(this.setPieceX - kickDir * 4.8, -this.fieldDims.deadBall + 3, this.fieldDims.deadBall - 3);
      targetZ = 7.2;
    } else if (this.phase === 'PENALTY_CHOICE') {
      const kickDir = this.attackDir(this.setPieceTeam);
      targetX = THREE.MathUtils.clamp(this.setPieceX - kickDir * 3.8, -this.fieldDims.deadBall + 3, this.fieldDims.deadBall - 3);
      targetZ = THREE.MathUtils.clamp(this.setPieceZ + (this.setPieceZ >= 0 ? -5.5 : 5.5), -this.fieldDims.touchZ + 2, this.fieldDims.touchZ - 2);
    } else {
      targetX = THREE.MathUtils.clamp(
        focusX - dir * 6.5,
        -this.fieldDims.deadBall + 3,
        this.fieldDims.deadBall - 3
      );
      targetZ = THREE.MathUtils.clamp(
        focusZ + (focusZ > 0 ? -5.5 : 5.5),
        -this.fieldDims.touchZ + 2,
        this.fieldDims.touchZ - 2
      );
    }

    const dx = targetX - ref.x;
    const dz = targetZ - ref.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.6) {
      const spd = Math.min(11.5, 5.5 + dist * 0.85);
      ref.vx = (dx / dist) * spd;
      ref.vz = (dz / dist) * spd;
      ref.x += ref.vx * dt;
      ref.z += ref.vz * dt;
      ref.stridePhase += 11 * dt;
      ref.facingYaw = Math.atan2(focusX - ref.x, focusZ - ref.z);
    } else {
      ref.vx = 0;
      ref.vz = 0;
      ref.facingYaw = Math.atan2(focusX - ref.x, focusZ - ref.z);
    }

    const rig = ref.rig;
    rig.root.position.set(ref.x, 0, ref.z);
    rig.body.rotation.y = ref.facingYaw;

    const swing = Math.hypot(ref.vx, ref.vz) > 0.6 ? Math.sin(ref.stridePhase) * 0.55 : 0;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;

    // Animated Referee Hand Signals!
    if (ref.signal === 'TRY') {
      rig.leftArm.rotation.x = -2.95;
      rig.rightArm.rotation.x = -2.95;
      rig.leftArm.rotation.z = 0.15;
      rig.rightArm.rotation.z = -0.15;
    } else if (ref.signal === 'PENALTY') {
      rig.rightArm.rotation.x = -2.35;
      rig.leftArm.rotation.x = -swing * 0.5;
      rig.leftArm.rotation.z = 0;
      rig.rightArm.rotation.z = 0;
    } else if (ref.signal === 'ADVANTAGE' || ref.signal === 'SCRUM') {
      rig.rightArm.rotation.x = -1.55;
      rig.leftArm.rotation.x = -swing * 0.5;
      rig.leftArm.rotation.z = 0;
      rig.rightArm.rotation.z = -0.35;
    } else {
      rig.leftArm.rotation.x = -swing * 0.65;
      rig.rightArm.rotation.x = swing * 0.65;
      rig.leftArm.rotation.z = 0;
      rig.rightArm.rotation.z = 0;
    }
  }

  private updateCamera(dt: number): void {
    const focusX = this.carrier ? this.carrier.x * 0.7 + this.ball.x * 0.3 : this.ball.x;
    const focusZ = this.carrier ? this.carrier.z * 0.7 + this.ball.z * 0.3 : this.ball.z;

    if (this.phase === 'KICKOFF') {
      // Show Kicker: angle cleanly behind #10 kicker & tee facing downfield
      const kickingTeam = this.setPieceTeam;
      const kickDir = this.attackDir(kickingTeam);
      const kicker =
        this.players.find(p => p.team === kickingTeam && p.number === 10) ||
        this.nearestPlayer(this.ball.x, this.ball.z, kickingTeam);
      _camPosTarget.set(kicker.x - kickDir * 7.8, 4.2, kicker.z + (kicker.z >= 0 ? -3.2 : 3.2));
      _camLookTarget.set(this.ball.x + kickDir * 14, 1.1, this.ball.z);
    } else if (this.phase === 'CONVERSION' && !this.convKickInFlight) {
      // Show Kicker & Tee facing the target goalposts!
      const kickTeam = this.conversionTeam;
      const kickDir = this.attackDir(kickTeam);
      const goalX = kickDir === 1 ? this.fieldDims.rightTry : this.fieldDims.leftTry;
      const dx = goalX - this.ball.x;
      const dz = 0 - this.ball.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      const nx = dx / dist;
      const nz = dz / dist;
      _camPosTarget.set(this.ball.x - nx * 7.2, 3.3, this.ball.z - nz * 7.2 + 1.1);
      _camLookTarget.set(goalX, 3.2, 0);
    } else if (this.phase === 'SCRUM' && this.cameraPreset === 'action_chase') {
      // Crisp closer framing over the scrum bind, tunnel feed & halfback channels
      const dir = this.attackDir(this.setPieceTeam);
      const zOffset = Math.max(15.5, this.fieldDims.touchZ * 0.58);
      _camPosTarget.set(
        this.scrumLiveX - dir * 7.5,
        11.2,
        this.setPieceZ * 0.5 + zOffset
      );
      _camLookTarget.set(this.scrumLiveX + dir * 2.5, 0.9, this.setPieceZ * 0.75);
    } else if (this.phase === 'RUCK_CONTEST' && this.cameraPreset === 'action_chase') {
      const dir = this.attackDir(this.setPieceTeam);
      const zOffset = Math.max(18.5, this.fieldDims.touchZ * 0.72);
      _camPosTarget.set(
        this.setPieceX - dir * 9.5,
        13.8,
        this.setPieceZ * 0.55 + zOffset
      );
      _camLookTarget.set(this.setPieceX + dir * 3.5, 0.95, this.setPieceZ * 0.75);
    } else if (this.cameraPreset === 'broadcast') {
      _camPosTarget.set(focusX * 0.72, 26, this.fieldDims.touchZ + 11 + focusZ * 0.25);
      _camLookTarget.set(focusX, 0.8, focusZ * 0.55);
    } else if (this.cameraPreset === 'endzone') {
      const dir = this.attackDir(0);
      _camPosTarget.set(focusX - dir * 19, 13.5, focusZ * 0.65);
      _camLookTarget.set(focusX + dir * 11, 1.0, focusZ * 0.7);
    } else {
      // Rugby Nations style Wide Landscape Action Camera (scaled to pitch touchZ!)
      const dir = this.carrier ? this.attackDir(this.carrier.team) : this.attackDir(0);
      const zOffset = Math.max(22, this.fieldDims.touchZ * 0.88);
      _camPosTarget.set(
        focusX - dir * 13.5,
        16.5 + Math.min(4.5, this.ball.y * 0.35),
        focusZ * 0.54 + zOffset
      );
      _camLookTarget.set(focusX + dir * 5.0, 1.0, focusZ * 0.75);
    }

    // Smooth exponential damping
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, 6.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, 6.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, 6.5, dt);

    _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camLookTarget.x, 8.0, dt);
    _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camLookTarget.y, 8.0, dt);
    _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camLookTarget.z, 8.0, dt);

    // Dynamic FOV widening on sprinting breakaways
    const speed = this.controlled ? Math.hypot(this.controlled.vx, this.controlled.vz) : 0;
    const targetFov = speed > 13.5 ? 54 : 48;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(_camCurrentLook);

    if (this.shakeTime > 0 && this.shakeIntensity > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
    }
  }
}
