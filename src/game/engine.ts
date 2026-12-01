import {
  FORMATIONS,
  FormationId,
  Nation,
  SquadPlayer,
  TeamSetupConfig,
  getEffectiveAttr,
  generateSquadForNation
} from '../data/nations';
import { soundEngine } from '../audio/soundEngine';

export const PITCH_W = 960;
export const PITCH_H = 540;
export const LEFT_TRY = 100;
export const RIGHT_TRY = 860;

export interface SimPlayer {
  id: number;
  team: 0 | 1;
  number: number; // 1..15
  name: string;
  position: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number;
  homeY: number;
  pace: number;
  power: number;
  handling: number;
  baseSpeed: number;
  stamina: number;
  stridePhase: number;
  hitFlash: number;
  squash: number;
  tackleWindup: number;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  trail: { x: number; y: number; z: number }[];
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface MatchStats {
  homeScore: number;
  awayScore: number;
  homeTries: number;
  awayTries: number;
  homeConversions: number;
  awayConversions: number;
  tacklesWon: number;
  passesCompleted: number;
}

export interface HudSnapshot {
  homeScore: number;
  awayScore: number;
  clockText: string;
  half: 1 | 2;
  statusText: string;
  controlledLabel: string;
  conversionActive: boolean;
  conversionTeam: 0 | 1;
}

export interface InputState {
  held: {
    up: boolean;
    down: boolean;
    left: boolean;
    right: boolean;
    sprint: boolean;
  };
  bufferedAction: 'pass' | 'kick' | 'tackle' | 'switch' | null;
  bufferTimer: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onStaminaUpdate: (staminaPct: number, staminaLabel: string) => void;
  onMatchEnd: (stats: MatchStats) => void;
}

export class RugbyEngine {
  public homeNation: Nation;
  public awayNation: Nation;
  public homeFormation: FormationId;
  public awayFormation: FormationId;

  public players: SimPlayer[] = [];
  public ball: BallState = { x: 480, y: 270, vx: 0, vy: 0, z: 0, vz: 0, trail: [] };
  public carrier: SimPlayer | null = null;
  public controlled: SimPlayer | null = null;
  public possession: 0 | 1 = 0;

  public stats: MatchStats = {
    homeScore: 0,
    awayScore: 0,
    homeTries: 0,
    awayTries: 0,
    homeConversions: 0,
    awayConversions: 0,
    tacklesWon: 0,
    passesCompleted: 0
  };

  public gameSeconds = 0;
  public clockStepSeconds = 20;
  public half: 1 | 2 = 1;
  public running = false;
  public paused = false;

  public conversion = false;
  public conversionTeam: 0 | 1 = 0;
  public convMeter = 15;
  public convDir = 1;
  public convSweetWidth = 30; // derived from kicker's handling
  private convDelayTimer = 0;
  private convPostKickTimer = 0;

  public tackleCooldown = 0;
  public hitstopTimer = 0;
  public shakeTime = 0;
  public shakeIntensity = 0;
  public breezeTime = 0;

  public statusText = 'KICK OFF! DRIVE TOWARD THE TRY LINE!';
  private lastHudClock = '';
  private lastControlledId = -1;
  private lastStatusSent = '';
  private hudDirty = true;

  public input: InputState = {
    held: { up: false, down: false, left: false, right: false, sprint: false },
    bufferedAction: null,
    bufferTimer: 0
  };

  private particles: Particle[] = Array.from({ length: 90 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    size: 3,
    color: '#fff'
  }));

  private callbacks: EngineCallbacks;

  constructor(
    homeNation: Nation,
    awayNation: Nation,
    homeSetup: TeamSetupConfig,
    matchDurationSeconds: number,
    callbacks: EngineCallbacks
  ) {
    this.homeNation = homeNation;
    this.awayNation = awayNation;
    this.homeFormation = homeSetup.formation;
    this.awayFormation =
      awayNation.rating >= 80 ? 'spread_wide' : awayNation.rating >= 74 ? 'balanced' : 'forward_pod';
    this.clockStepSeconds = 4800 / matchDurationSeconds;
    this.callbacks = callbacks;

    const homeSquad = homeSetup.squad.slice(0, 15);
    const awaySquad = generateSquadForNation(awayNation.id).slice(0, 15);

    this.players = [
      ...this.buildTeam(homeSquad, 0, this.homeFormation),
      ...this.buildTeam(awaySquad, 1, this.awayFormation)
    ];

    this.running = true;
    this.restartPlay(0);
    soundEngine.playWhistle('kickoff');
    this.emitHud(true);
  }

  private attackDir(team: 0 | 1): number {
    return this.half === 1 ? (team === 0 ? 1 : -1) : team === 0 ? -1 : 1;
  }

  private buildTeam(squad: SquadPlayer[], side: 0 | 1, formation: FormationId): SimPlayer[] {
    const dir = this.attackDir(side);
    const offsets = FORMATIONS[formation].offsets;
    return squad.map((sq, i) => {
      const pos = offsets[i] || [100, 0];
      const pace = getEffectiveAttr(sq, 'pace');
      const power = getEffectiveAttr(sq, 'power');
      const handling = getEffectiveAttr(sq, 'handling');
      const x = 480 - dir * pos[0];
      const y = 270 + pos[1];
      return {
        id: side * 15 + i,
        team: side,
        number: i + 1,
        name: sq.name,
        position: sq.position,
        x,
        y,
        vx: 0,
        vy: 0,
        homeX: x,
        homeY: y,
        pace,
        power,
        handling,
        baseSpeed: 1.52 + (pace / 100) * 0.72,
        stamina: 100,
        stridePhase: (i * 0.7) % (Math.PI * 2),
        hitFlash: 0,
        squash: 0,
        tackleWindup: 0
      };
    });
  }

  private updateHomePositions(): void {
    this.players.forEach(p => {
      const dir = this.attackDir(p.team);
      const formation = p.team === 0 ? this.homeFormation : this.awayFormation;
      const pos = FORMATIONS[formation].offsets[p.number - 1] || [100, 0];
      p.homeX = 480 - dir * pos[0];
      p.homeY = 270 + pos[1];
    });
  }

  public restartPlay(startTeam: 0 | 1 = this.possession): void {
    this.updateHomePositions();
    this.players.forEach(p => {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
      p.stamina = 100;
      p.hitFlash = 0;
      p.squash = 0;
      p.tackleWindup = 0;
    });
    this.possession = startTeam;
    this.carrier =
      this.players.find(p => p.team === this.possession && p.number === 10) || this.players[0];
    this.controlled =
      this.players.find(
        p => p.team === 0 && p.number === (this.possession === 0 ? 10 : 12)
      ) || this.players[0];
    this.ball = {
      x: this.carrier.x,
      y: this.carrier.y,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      trail: []
    };
    this.conversion = false;
    this.convDelayTimer = 0;
    this.convPostKickTimer = 0;
    this.tackleCooldown = 40;
    this.hudDirty = true;
  }

  public clearHeldKeys(): void {
    this.input.held.up = false;
    this.input.held.down = false;
    this.input.held.left = false;
    this.input.held.right = false;
    this.input.held.sprint = false;
  }

  public triggerAction(action: 'pass' | 'kick' | 'tackle' | 'switch'): void {
    if (!this.running || this.paused) return;
    this.input.bufferedAction = action;
    this.input.bufferTimer = 0.14;
  }

  private spawnParticles(
    x: number,
    y: number,
    count: number,
    color: string,
    speed = 2.6,
    life = 0.45,
    size = 3.5
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        const ang = Math.random() * Math.PI * 2;
        const mag = (0.35 + Math.random() * 0.85) * speed;
        pt.active = true;
        pt.x = x;
        pt.y = y;
        pt.vx = Math.cos(ang) * mag;
        pt.vy = Math.sin(ang) * mag;
        pt.life = life * (0.7 + Math.random() * 0.5);
        pt.maxLife = pt.life;
        pt.size = size * (0.75 + Math.random() * 0.5);
        pt.color = color;
        spawned++;
      }
    }
  }

  private addShake(intensity: number, duration = 0.22): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  private dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private nearestPlayer(
    x: number,
    y: number,
    team: 0 | 1,
    exclude: SimPlayer | null = null
  ): SimPlayer {
    const candidates = this.players.filter(p => p.team === team && p !== exclude);
    let best = candidates[0];
    let bestD = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private findPassTarget(team: 0 | 1): SimPlayer | null {
    if (!this.carrier || this.carrier.team !== team) return null;
    const dir = this.attackDir(team);
    const candidates = this.players.filter(p => p.team === team && p !== this.carrier);
    let best: SimPlayer | null = null;
    let bestScore = Infinity;
    for (const c of candidates) {
      const forwardPenalty = (c.x - this.carrier.x) * dir > 20 ? 190 : 0;
      const d = this.dist(c, this.carrier) + forwardPenalty;
      if (d < bestScore) {
        bestScore = d;
        best = c;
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

  private emitHud(force = false): void {
    const clockText = this.formatClock();
    const ctrlId = this.controlled ? this.controlled.id : -1;
    if (
      !force &&
      !this.hudDirty &&
      clockText === this.lastHudClock &&
      ctrlId === this.lastControlledId &&
      this.statusText === this.lastStatusSent
    ) {
      return;
    }
    this.lastHudClock = clockText;
    this.lastControlledId = ctrlId;
    this.lastStatusSent = this.statusText;
    this.hudDirty = false;

    const controlledLabel = this.controlled
      ? `#${this.controlled.number} ${this.controlled.name} · ${this.controlled.position}`
      : 'No Player Selected';

    this.callbacks.onHudUpdate({
      homeScore: this.stats.homeScore,
      awayScore: this.stats.awayScore,
      clockText,
      half: this.half,
      statusText: this.statusText,
      controlledLabel,
      conversionActive: this.conversion,
      conversionTeam: this.conversionTeam
    });
  }

  private handleBufferedAction(): void {
    if (!this.input.bufferedAction) return;
    const action = this.input.bufferedAction;

    if (action === 'switch') {
      if (!this.conversion) {
        const next = this.nearestPlayer(this.ball.x, this.ball.y, 0, this.controlled);
        if (next) {
          this.controlled = next;
          this.setStatus(`SWITCHED TO #${next.number} ${next.name.toUpperCase()}`);
          soundEngine.playClick();
        }
      }
      this.input.bufferedAction = null;
      return;
    }

    if (action === 'kick') {
      if (this.conversion && this.conversionTeam === 0 && this.convPostKickTimer <= 0) {
        this.attemptPlayerConversion();
        this.input.bufferedAction = null;
        return;
      }
      if (this.carrier && this.carrier.team === 0 && !this.conversion) {
        const dir = this.attackDir(0);
        const kickPower = 8.8 + (this.carrier.handling / 100) * 2.1;
        this.ball.x = this.carrier.x;
        this.ball.y = this.carrier.y;
        this.ball.vx = dir * kickPower;
        this.ball.vy = this.input.held.up ? -3.4 : this.input.held.down ? 3.4 : 0;
        this.ball.z = 5;
        this.ball.vz = 4.0;
        this.ball.trail = [];
        this.carrier.squash = 0.28;
        this.carrier = null;
        this.tackleCooldown = 28;
        this.addShake(3.2, 0.14);
        this.spawnParticles(this.ball.x, this.ball.y, 8, '#a7e8b2', 2.0, 0.35, 3);
        soundEngine.playKick();
        this.setStatus('KICK AHEAD! CHASE THE BOUNCE!');
        this.input.bufferedAction = null;
      }
      return;
    }

    if (action === 'pass' && !this.conversion) {
      if (this.carrier && this.carrier.team === 0) {
        this.executePass(0);
        this.input.bufferedAction = null;
      }
      return;
    }

    if (action === 'tackle' && !this.conversion && this.controlled) {
      if (this.carrier && this.carrier.team === 0) {
        this.executePass(0);
        this.input.bufferedAction = null;
        return;
      }
      if (this.carrier && this.carrier.team === 1) {
        const d = this.dist(this.controlled, this.carrier);
        if (d < 46) {
          this.controlled.squash = 0.32;
          this.controlled.x += (this.carrier.x - this.controlled.x) * 0.42;
          this.controlled.y += (this.carrier.y - this.controlled.y) * 0.42;
          this.carrier.hitFlash = 0.16;
          const powerAdvantage = (this.controlled.power - this.carrier.power) * 0.004;
          const winChance = Math.max(0.45, Math.min(0.88, 0.7 + powerAdvantage));
          this.carrier.stamina = Math.max(0, this.carrier.stamina - 24);
          this.spawnParticles(this.carrier.x, this.carrier.y, 12, '#86d68e', 3.1, 0.4, 3.5);

          if (Math.random() < winChance) {
            this.possession = 0;
            this.carrier = this.controlled;
            this.tackleCooldown = 42;
            this.stats.tacklesWon += 1;
            this.hitstopTimer = 0.048;
            this.addShake(6.5, 0.24);
            soundEngine.playTackle(true);
            this.setStatus(`CRUNCHING TACKLE BY #${this.controlled.number}! TURNOVER WON!`);
          } else {
            this.tackleCooldown = 25;
            this.addShake(3.5, 0.16);
            soundEngine.playTackle(false);
            this.setStatus('TACKLED! RUCK BATTLE!');
          }
          this.input.bufferedAction = null;
        } else if (this.input.bufferTimer > 0.11) {
          this.controlled.squash = 0.16;
          this.setStatus('GET CLOSER TO MAKE THE TACKLE!');
          this.input.bufferedAction = null;
        }
      }
    }
  }

  private executePass(team: 0 | 1): void {
    if (!this.carrier || this.carrier.team !== team) return;
    const teammate = this.findPassTarget(team);
    if (!teammate) return;

    const dx = teammate.x - this.carrier.x;
    const dy = teammate.y - this.carrier.y;
    const d = Math.hypot(dx, dy) || 1;
    const handBonus = 0.85 + (this.carrier.handling / 100) * 0.35;
    const speed = Math.min(14.5, Math.max(9.0, d * 0.14)) * handBonus;

    this.ball.x = this.carrier.x;
    this.ball.y = this.carrier.y;
    this.ball.vx = (dx / d) * speed;
    this.ball.vy = (dy / d) * speed;
    this.ball.z = 4;
    this.ball.vz = 1.2;
    this.ball.trail = [];
    this.carrier.squash = 0.2;
    this.carrier = null;
    this.tackleCooldown = 18;
    soundEngine.playPass();
    if (team === 0) {
      this.stats.passesCompleted += 1;
      this.setStatus(`PASS TO #${teammate.number} ${teammate.name.toUpperCase()}!`);
    }
  }

  private attemptPlayerConversion(): void {
    const halfSweet = this.convSweetWidth / 2;
    const good = Math.abs(this.convMeter - 50) <= halfSweet;
    soundEngine.playConversion(good);
    if (good) {
      this.stats.homeScore += 2;
      this.stats.homeConversions += 1;
      this.addShake(4.5, 0.2);
      this.spawnParticles(RIGHT_TRY, 270, 22, '#f6d66a', 3.8, 0.7, 4);
      this.setStatus('CONVERSION GOOD! +2 POINTS!');
    } else {
      this.setStatus('CONVERSION MISSED WIDE!');
    }
    this.hudDirty = true;
    this.convPostKickTimer = 1.05;
  }

  private scoreTry(team: 0 | 1): void {
    if (this.conversion) return;
    if (team === 0) {
      this.stats.homeScore += 5;
      this.stats.homeTries += 1;
    } else {
      this.stats.awayScore += 5;
      this.stats.awayTries += 1;
    }
    this.conversion = true;
    this.conversionTeam = team;
    this.convMeter = 12;
    this.convDir = 1;
    this.convPostKickTimer = 0;

    // Kicker handling dictates conversion sweet-spot width (26%..38%)
    const kicker = this.players.find(p => p.team === team && p.number === 10);
    this.convSweetWidth = kicker ? 24 + (kicker.handling / 100) * 14 : 30;

    const tryX = this.carrier ? this.carrier.x : team === 0 ? RIGHT_TRY : LEFT_TRY;
    const tryY = this.carrier ? this.carrier.y : 270;
    this.carrier = null;
    this.hitstopTimer = 0.065;
    this.addShake(7.5, 0.32);
    this.spawnParticles(tryX, tryY, 28, '#f6d66a', 4.2, 0.85, 4.5);
    soundEngine.playTryCelebration();

    if (team === 0) {
      this.setStatus(`TRY! ${this.homeNation.name.toUpperCase()} +5! PRESS KICK IN THE GREEN ZONE!`);
    } else {
      this.convDelayTimer = 1.15;
      this.setStatus(`TRY! ${this.awayNation.name.toUpperCase()} SCORES +5!`);
    }
    this.hudDirty = true;
  }

  public update(rawDt: number): void {
    if (!this.running || this.paused) return;

    const dt = Math.min(rawDt, 0.05);
    this.breezeTime += dt;

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }

    // Update particles even during hitstop
    for (const pt of this.particles) {
      if (!pt.active) continue;
      pt.x += pt.vx * dt * 60;
      pt.y += pt.vy * dt * 60;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) pt.active = false;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.input.bufferTimer > 0) {
      this.input.bufferTimer = Math.max(0, this.input.bufferTimer - dt);
      if (this.input.bufferTimer === 0) this.input.bufferedAction = null;
    }
    this.handleBufferedAction();

    const step = dt * 60;

    // Conversion state
    if (this.conversion) {
      if (this.convPostKickTimer > 0) {
        this.convPostKickTimer -= dt;
        if (this.convPostKickTimer <= 0) {
          const nextKickoff: 0 | 1 = this.conversionTeam === 0 ? 1 : 0;
          this.restartPlay(nextKickoff);
          soundEngine.playWhistle('kickoff');
          this.setStatus('PLAY ON!');
        }
      } else if (this.conversionTeam === 0) {
        this.convMeter += this.convDir * 2.15 * step;
        if (this.convMeter >= 100) {
          this.convMeter = 100;
          this.convDir = -1;
        }
        if (this.convMeter <= 0) {
          this.convMeter = 0;
          this.convDir = 1;
        }
      } else {
        this.convDelayTimer -= dt;
        if (this.convDelayTimer <= 0) {
          const aiSuccess = Math.random() < this.awayNation.rating / 115;
          soundEngine.playConversion(aiSuccess);
          if (aiSuccess) {
            this.stats.awayScore += 2;
            this.stats.awayConversions += 1;
            this.setStatus(`${this.awayNation.name.toUpperCase()} CONVERTS! +2`);
          } else {
            this.setStatus(`${this.awayNation.name.toUpperCase()} MISSES CONVERSION!`);
          }
          this.hudDirty = true;
          this.convPostKickTimer = 0.9;
        }
      }
      this.emitHud();
      return;
    }

    // Match Clock
    const prevHalf = this.half;
    this.gameSeconds += this.clockStepSeconds * dt;
    if (prevHalf === 1 && this.gameSeconds >= 40 * 60) {
      this.gameSeconds = 40 * 60;
      this.half = 2;
      this.updateHomePositions();
      this.restartPlay(1);
      soundEngine.playWhistle('halftime');
      this.setStatus('HALF TIME! TEAMS SWITCH ENDS!');
    }
    if (this.gameSeconds >= 80 * 60) {
      this.gameSeconds = 80 * 60;
      this.running = false;
      soundEngine.playWhistle('fulltime');
      this.emitHud(true);
      this.callbacks.onMatchEnd({ ...this.stats });
      return;
    }

    // Controlled Player Movement
    if (this.controlled) {
      const c = this.controlled;
      let dx = 0;
      let dy = 0;
      if (this.input.held.up) dy -= 1;
      if (this.input.held.down) dy += 1;
      if (this.input.held.left) dx -= 1;
      if (this.input.held.right) dx += 1;

      if (dx !== 0 && dy !== 0) {
        dx *= 0.7071;
        dy *= 0.7071;
      }

      const moving = dx !== 0 || dy !== 0;
      const sprinting = this.input.held.sprint && moving && c.stamina > 5;
      const staminaDrainFactor = 1 - (c.power - 65) * 0.005;

      if (sprinting) {
        c.stamina = Math.max(0, c.stamina - 0.52 * staminaDrainFactor * step);
        if (Math.random() < 0.25) {
          this.spawnParticles(c.x, c.y + 10, 1, '#1d5d2d', 0.9, 0.28, 2.5);
        }
      } else {
        c.stamina = Math.min(100, c.stamina + 0.28 * step);
      }

      const stamLabel =
        c.stamina > 60 ? 'FRESH' : c.stamina > 25 ? 'STEADY' : 'FATIGUED';
      this.callbacks.onStaminaUpdate(Math.round(c.stamina), stamLabel);

      if (moving) {
        let spd = c.baseSpeed * (sprinting ? 1.56 : 1.05);
        if (c.stamina < 15) spd *= 0.76;
        c.vx = dx * spd;
        c.vy = dy * spd;
        c.x = Math.max(42, Math.min(918, c.x + c.vx * step));
        c.y = Math.max(30, Math.min(510, c.y + c.vy * step));
        c.stridePhase += (sprinting ? 0.34 : 0.22) * step;
      } else {
        c.vx = 0;
        c.vy = 0;
      }

      if (this.carrier === c) {
        this.ball.x = c.x + this.attackDir(0) * 12;
        this.ball.y = c.y;
      }
    }

    // Decay visual timers
    for (const p of this.players) {
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
      if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 2.2);
    }

    if (this.tackleCooldown > 0) {
      this.tackleCooldown = Math.max(0, this.tackleCooldown - step);
    }

    // AI Positioning & Behavior
    let pressers: SimPlayer[] = [];
    if (this.carrier) {
      pressers = this.players
        .filter(p => p.team !== this.carrier!.team && p !== this.controlled)
        .sort((a, b) => this.dist(a, this.carrier!) - this.dist(b, this.carrier!))
        .slice(0, 2);
    }

    for (const p of this.players) {
      if (p === this.controlled) continue;
      let target = { x: p.homeX, y: p.homeY };

      if (this.carrier) {
        if (p === this.carrier) {
          const dir = this.attackDir(p.team);
          const goalX = dir === 1 ? RIGHT_TRY + 20 : LEFT_TRY - 20;
          const nearestDef = this.nearestPlayer(p.x, p.y, p.team === 0 ? 1 : 0);
          let evadeY = 0;
          if (this.dist(p, nearestDef) < 45 && Math.random() < 0.08 * step) {
            evadeY = p.y >= nearestDef.y ? 48 : -48;
            if (this.dist(p, nearestDef) < 28 && Math.random() < 0.032 * step) {
              this.executePass(p.team);
            }
          }
          target = {
            x: goalX,
            y: Math.max(45, Math.min(495, p.y + evadeY))
          };
        } else if (p.team === this.carrier.team) {
          const dir = this.attackDir(p.team);
          const laneOffset = (p.number - 8) * 18;
          target = {
            x: Math.max(65, Math.min(895, this.carrier.x - dir * (35 + (p.number % 3) * 18))),
            y: Math.max(
              40,
              Math.min(500, this.carrier.y * 0.45 + p.homeY * 0.55 + laneOffset * 0.2)
            )
          };
        } else if (pressers.includes(p)) {
          target = { x: this.carrier.x, y: this.carrier.y };
          p.tackleWindup = this.dist(p, this.carrier) < 42 ? 1 : 0;
        } else {
          p.tackleWindup = 0;
          const lineX = Math.max(
            90,
            Math.min(870, this.carrier.x + this.attackDir(this.carrier.team) * 75)
          );
          target = {
            x: lineX,
            y: Math.max(35, Math.min(505, p.homeY * 0.65 + this.carrier.y * 0.35))
          };
        }
      } else {
        p.tackleWindup = 0;
        const chaser = this.nearestPlayer(this.ball.x, this.ball.y, p.team);
        if (p === chaser) {
          target = { x: this.ball.x, y: this.ball.y };
        } else {
          target = {
            x: Math.max(65, Math.min(895, this.ball.x * 0.5 + p.homeX * 0.5)),
            y: p.homeY
          };
        }
      }

      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const spd = (p === this.carrier ? p.baseSpeed * 0.92 : p.baseSpeed * 0.72) * step;
      if (d > 6) {
        p.vx = (dx / d) * (spd / step);
        p.vy = (dy / d) * (spd / step);
        p.x = Math.max(42, Math.min(918, p.x + (dx / d) * spd));
        p.y = Math.max(30, Math.min(510, p.y + (dy / d) * spd));
        p.stridePhase += 0.22 * step;
      } else {
        p.vx = 0;
        p.vy = 0;
      }
    }

    // Ball Physics & Collisions
    if (!this.carrier) {
      this.ball.trail.push({ x: this.ball.x, y: this.ball.y, z: this.ball.z });
      if (this.ball.trail.length > 10) this.ball.trail.shift();

      this.ball.x += this.ball.vx * step;
      this.ball.y += this.ball.vy * step;
      this.ball.vx *= Math.pow(0.975, step);
      this.ball.vy *= Math.pow(0.975, step);

      if (this.ball.z > 0 || this.ball.vz !== 0) {
        this.ball.z += this.ball.vz * step;
        this.ball.vz -= 0.16 * step;
        if (this.ball.z <= 0) {
          this.ball.z = 0;
          this.ball.vz = Math.abs(this.ball.vz) > 0.8 ? -this.ball.vz * 0.42 : 0;
        }
      }

      if (this.ball.z < 12) {
        const homeRec = this.nearestPlayer(this.ball.x, this.ball.y, 0);
        const awayRec = this.nearestPlayer(this.ball.x, this.ball.y, 1);
        const d0 = this.dist(homeRec, this.ball);
        const d1 = this.dist(awayRec, this.ball);
        if (d0 < 23 || d1 < 23) {
          if (d0 <= d1) {
            this.carrier = homeRec;
            this.controlled = homeRec;
            this.possession = 0;
            this.setStatus(`BALL RECOVERED BY #${homeRec.number} ${homeRec.name.toUpperCase()}!`);
          } else {
            this.carrier = awayRec;
            this.possession = 1;
            this.setStatus(`${this.awayNation.name.toUpperCase()} PICKS UP THE BALL!`);
          }
          this.ball.vx = 0;
          this.ball.vy = 0;
          this.ball.z = 0;
          this.ball.trail = [];
          this.tackleCooldown = 24;
        }
      }
    } else {
      this.ball.trail = [];
      this.ball.x = this.carrier.x + this.attackDir(this.carrier.team) * 12;
      this.ball.y = this.carrier.y;
      this.ball.z = 0;

      // Defender collision tackle
      if (this.tackleCooldown <= 0) {
        const defenders = this.players.filter(p => p.team !== this.carrier!.team);
        for (const d of defenders) {
          if (this.dist(d, this.carrier) < 16) {
            this.carrier.stamina = Math.max(0, this.carrier.stamina - 10);
            this.carrier.hitFlash = 0.14;
            d.squash = 0.25;
            this.tackleCooldown = 40;
            const powerEdge = (d.power - this.carrier.power) * 0.004;
            const turnoverChance = Math.max(0.22, Math.min(0.55, 0.35 + powerEdge));
            this.spawnParticles(this.carrier.x, this.carrier.y, 9, '#9de3a6', 2.4, 0.35, 3);

            if (Math.random() < turnoverChance) {
              this.hitstopTimer = 0.04;
              this.addShake(5.0, 0.2);
              soundEngine.playTackle(true);
              if (this.carrier.team === 0) {
                this.possession = 1;
                this.carrier = d;
                this.controlled = this.nearestPlayer(this.ball.x, this.ball.y, 0);
                this.setStatus('TURNOVER! OPPONENT WINS THE RUCK!');
              } else {
                this.possession = 0;
                this.carrier = d;
                this.controlled = d;
                this.stats.tacklesWon += 1;
                this.setStatus(`GREAT DEFENCE BY #${d.number}! BALL WON!`);
              }
            } else {
              this.addShake(2.8, 0.14);
              soundEngine.playTackle(false);
              this.setStatus('BIG HIT! CARRIER FIGHTS FORWARD!');
            }
            break;
          }
        }
      }

      const dir = this.attackDir(this.carrier.team);
      if ((dir === 1 && this.carrier.x >= RIGHT_TRY) || (dir === -1 && this.carrier.x <= LEFT_TRY)) {
        this.scoreTry(this.carrier.team);
        this.emitHud(true);
        return;
      }
    }

    // Touchline -> Lineout
    if (this.ball.y <= 22 || this.ball.y >= 518) {
      const restartTeam: 0 | 1 = this.possession === 0 ? 1 : 0;
      const lineoutX = Math.max(140, Math.min(820, this.ball.x));
      const lineoutY = this.ball.y <= 22 ? 58 : 482;
      this.carrier = this.nearestPlayer(lineoutX, lineoutY, restartTeam);
      this.carrier.x = lineoutX;
      this.carrier.y = lineoutY;
      this.possession = restartTeam;
      if (restartTeam === 0) this.controlled = this.carrier;
      this.ball = { x: lineoutX, y: lineoutY, vx: 0, vy: 0, z: 0, vz: 0, trail: [] };
      this.tackleCooldown = 34;
      soundEngine.playWhistle('kickoff');
      this.setStatus(
        `LINEOUT! ${restartTeam === 0 ? this.homeNation.name.toUpperCase() : this.awayNation.name.toUpperCase()} BALL!`
      );
    }

    this.emitHud();
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.save();

    if (this.shakeTime > 0 && this.shakeIntensity > 0) {
      const sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      ctx.translate(sx, sy);
    }

    this.drawPitch(ctx);

    // Pass target indicator
    if (this.carrier && this.carrier.team === 0 && !this.conversion) {
      const target = this.findPassTarget(0);
      if (target) {
        ctx.save();
        ctx.strokeStyle = 'rgba(101, 229, 139, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(this.carrier.x, this.carrier.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(target.x, target.y + 11, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Sort players by y for clean depth overlap
    const sorted = this.players.slice().sort((a, b) => a.y - b.y);
    for (const p of sorted) {
      this.drawPlayer(ctx, p);
    }

    this.drawBall(ctx);

    // Pooled particles
    for (const pt of this.particles) {
      if (!pt.active) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    if (this.conversion) {
      this.drawConversionOverlay(ctx);
    }

    ctx.restore();
  }

  private drawPitch(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = '#247537';
    ctx.fillRect(0, 0, PITCH_W, PITCH_H);

    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#28803d' : '#237135';
      ctx.fillRect(i * 80, 0, 80, PITCH_H);
    }

    // Subtle in-goal area tint
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(35, 20, LEFT_TRY - 35, 500);
    ctx.fillRect(RIGHT_TRY, 20, 925 - RIGHT_TRY, 500);

    // Chalk perimeter
    ctx.strokeStyle = '#e6f5df';
    ctx.lineWidth = 3;
    ctx.strokeRect(35, 20, 890, 500);

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(480, 20);
    ctx.lineTo(480, 520);
    ctx.stroke();

    // 22m & 10m lines
    [225, 735].forEach(x => {
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, 520);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    [400, 560].forEach(x => {
      ctx.strokeStyle = 'rgba(230, 245, 223, 0.45)';
      ctx.setLineDash([4, 10]);
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, 520);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // Try lines
    ctx.strokeStyle = '#f2faee';
    [LEFT_TRY, RIGHT_TRY].forEach(x => {
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(x, 20);
      ctx.lineTo(x, 520);
      ctx.stroke();
    });

    // Centre circle
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(480, 270, 52, 0, Math.PI * 2);
    ctx.stroke();

    // Corner flags with gentle breeze wave
    const wave = Math.sin(this.breezeTime * 4) * 3;
    [
      [LEFT_TRY, 20],
      [LEFT_TRY, 520],
      [RIGHT_TRY, 20],
      [RIGHT_TRY, 520]
    ].forEach(([fx, fy]) => {
      ctx.fillStyle = '#e8f5e9';
      ctx.fillRect(fx - 1, fy - 14, 2, 14);
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.moveTo(fx + 1, fy - 14);
      ctx.lineTo(fx + 11, fy - 11 + wave * 0.4);
      ctx.lineTo(fx + 1, fy - 7);
      ctx.closePath();
      ctx.fill();
    });

    // Goal posts (H-posts)
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#ffffff';
    [92, 868].forEach(x => {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x - 2, 232, 6, 80);
      ctx.beginPath();
      ctx.moveTo(x, 230);
      ctx.lineTo(x, 310);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 14, 270);
      ctx.lineTo(x + 14, 270);
      ctx.stroke();
    });

    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.textAlign = 'center';
    ctx.fillText('MALACHI LEAGUE', 480, 40);
    ctx.textAlign = 'left';
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: SimPlayer): void {
    const nation = p.team === 0 ? this.homeNation : this.awayNation;
    const isMoving = Math.abs(p.vx) > 0.1 || Math.abs(p.vy) > 0.1;
    const bob = isMoving ? Math.abs(Math.sin(p.stridePhase)) * 2.2 : 0;
    const legSwing = isMoving ? Math.sin(p.stridePhase) * 3.5 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.squash > 0) {
      ctx.scale(1 + p.squash * 0.35, 1 - p.squash * 0.25);
    }

    // Controlled ring / Defender lunge telegraph
    if (p === this.controlled) {
      ctx.strokeStyle = '#ffe16a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 12, 13, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.tackleWindup > 0) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 12, 13, 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated legs
    ctx.fillStyle = '#1b241e';
    ctx.fillRect(-6, 3 + legSwing * 0.4, 4, 9);
    ctx.fillRect(2, 3 - legSwing * 0.4, 4, 9);

    // Jersey
    ctx.fillStyle = p.hitFlash > 0 ? '#ffffff' : nation.color;
    ctx.fillRect(-9, -12 - bob, 18, 15);

    // Kit trim stripe
    ctx.fillStyle = p.hitFlash > 0 ? '#ffffff' : nation.trimColor;
    ctx.fillRect(-9, -12 - bob, 18, 3);

    // Shorts
    ctx.fillStyle = nation.shortsColor;
    ctx.fillRect(-8, 2 - bob, 16, 4.5);

    // Head
    ctx.fillStyle = '#a86b44';
    ctx.fillRect(-5, -22 - bob, 10, 10);

    // Number
    const lightJersey = nation.color.toLowerCase() === '#ececec' || nation.color.toLowerCase() === '#f1f1f1';
    ctx.fillStyle = p.hitFlash > 0 ? '#111' : lightJersey ? '#111' : '#fff';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(p.number), 0, -1 - bob);

    // Carrier dot above head
    if (p === this.carrier) {
      ctx.fillStyle = '#f6d66a';
      ctx.beginPath();
      ctx.moveTo(0, -27 - bob);
      ctx.lineTo(-4, -33 - bob);
      ctx.lineTo(4, -33 - bob);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private drawBall(ctx: CanvasRenderingContext2D): void {
    // Ball trail
    if (this.ball.trail.length > 1) {
      for (let i = 0; i < this.ball.trail.length; i++) {
        const t = this.ball.trail[i];
        const alpha = ((i + 1) / this.ball.trail.length) * 0.25;
        ctx.fillStyle = `rgba(246, 214, 106, ${alpha})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y - t.z * 1.4, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Shadow shrinks slightly with height
    const shadowScale = Math.max(0.45, 1 - this.ball.z * 0.015);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(this.ball.x, this.ball.y + 6, 9 * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawY = this.ball.y - this.ball.z * 1.4;
    ctx.fillStyle = '#924f22';
    ctx.beginPath();
    ctx.ellipse(this.ball.x, drawY, 9.5, 5.8, -0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(this.ball.x - 3, drawY);
    ctx.lineTo(this.ball.x + 3, drawY);
    ctx.stroke();
  }

  private drawConversionOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 19, 11, 0.88)';
    ctx.fillRect(230, 185, 500, 152);
    ctx.strokeStyle = '#65e58b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(230, 185, 500, 152);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 26px "Barlow Condensed", sans-serif';
    ctx.fillText('CONVERSION ATTEMPT (+2 PTS)', 480, 224);

    if (this.conversionTeam === 0) {
      ctx.fillStyle = '#a8cdb3';
      ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Press K or Kick when the gold marker enters the green target zone', 480, 250);

      // Meter Track
      ctx.fillStyle = '#183623';
      ctx.fillRect(280, 274, 400, 24);

      // Sweet Spot scaled by kicker's handling attribute
      const sweetStart = (50 - this.convSweetWidth / 2) / 100;
      const sweetWidthFrac = this.convSweetWidth / 100;
      ctx.fillStyle = '#3dc46c';
      ctx.fillRect(280 + 400 * sweetStart, 274, 400 * sweetWidthFrac, 24);

      // Marker
      ctx.fillStyle = '#ffe16a';
      ctx.fillRect(280 + (this.convMeter / 100) * 394, 268, 6, 36);
    } else {
      ctx.fillStyle = '#f6d66a';
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${this.awayNation.name.toUpperCase()} LINING UP THE CONVERSION...`, 480, 282);
    }
    ctx.restore();
  }
}
