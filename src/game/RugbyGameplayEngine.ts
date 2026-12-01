// src/game/RugbyGameplayEngine.ts
// MALACHI LEAGUE RUGBY - Open Play Engine (Running / Passing / Tackling)
// FIXED: Pass speed + Tackling for both teams

export interface PlayerState {
  id: number;
  team: 0 | 1;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  stamina: number;
  hasBall: boolean;
  isTackled: boolean;
  tackleTimer: number;
  animation: string;
  direction: number;
  isAI: boolean;
}

export interface MatchState {
  phase: string;
  ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number; holderId: number | null };
  players: PlayerState[];
  score: [number, number];
  time: number;
  selectedPlayer: number;
}

export class RugbyGameplayEngine {
  match: MatchState;
  difficulty: string;
  input: any = { x: 0, y: 0, pass: false, kick: false, tackle: false, sprint: false };

  constructor(match: MatchState, options: any = {}) {
    this.match = match;
    this.difficulty = options.difficulty || "normal";
  }

  update(now: number, input: any) {
    this.input = input || this.input;
    const dt = 0.016;
    this.updatePlayers(dt);
    this.updateBall(dt);
    this.checkAutomaticTackle();
    this.checkTry();
  }

  updatePlayers(dt: number) {
    for (const p of this.match.players) {
      if (p.isTackled) {
        p.tackleTimer -= dt;
        if (p.tackleTimer <= 0) {
          p.isTackled = false;
          p.animation = "idle";
        }
        continue;
      }

      // Player controlled
      if (p.id === this.match.selectedPlayer && p.team === 0) {
        const speed = this.input.sprint ? 9.5 : 6.5;
        p.vx = this.input.x * speed;
        p.vy = this.input.y * speed;
        if (this.input.x !== 0 || this.input.y !== 0) {
          p.direction = Math.atan2(this.input.y, this.input.x);
          p.animation = this.input.sprint ? "sprint" : "run";
        } else {
          p.animation = "idle";
        }
      } else {
        // Simple AI - chase ball / support
        this.updateAI(p, dt);
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.x = Math.max(-50, Math.min(50, p.x));
      p.y = Math.max(-30, Math.min(30, p.y));

      // Stamina drain when sprinting
      if (p.animation === "sprint") p.stamina = Math.max(0, p.stamina - dt * 4);
      else p.stamina = Math.min(100, p.stamina + dt * 2);
    }
  }

  updateAI(p: PlayerState, dt: number) {
    const ball = this.match.ball;
    let tx = ball.x, ty = ball.y;
    if (p.hasBall) {
      // Run forward
      tx = p.x + (p.team === 0 ? 1 : -1) * 20;
      ty = p.y;
    } else if (p.team === 1) {
      // Defenders chase carrier
      tx = ball.x; ty = ball.y;
    } else {
      // Support runners stay near ball
      tx = ball.x - 5; ty = ball.y + (p.id % 3 - 1) * 4;
    }
    const dx = tx - p.x, dy = ty - p.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const speed = p.team === 1 ? 6.0 : 5.5;
    p.vx = (dx / dist) * speed;
    p.vy = (dy / dist) * speed;
    p.direction = Math.atan2(dy, dx);
    p.animation = dist > 0.5 ? "run" : "idle";
  }

  updateBall(dt: number) {
    const ball = this.match.ball;
    if (ball.holderId !== null) {
      const holder = this.match.players.find(p => p.id === ball.holderId);
      if (holder) {
        ball.x = holder.x;
        ball.y = holder.y;
        ball.z = 1.0;
        ball.vx = 0; ball.vy = 0; ball.vz = 0;
      }
    } else {
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;
      ball.vz -= 20 * dt;
      if (ball.z < 0.3) { ball.z = 0.3; ball.vx *= 0.7; ball.vy *= 0.7; ball.vz = 0; }
      // Pickup
      for (const p of this.match.players) {
        if (!p.isTackled && Math.abs(p.x - ball.x) < 1.2 && Math.abs(p.y - ball.y) < 1.2) {
          this.giveBall(p.id);
          break;
        }
      }
    }
  }

  giveBall(playerId: number) {
    for (const p of this.match.players) p.hasBall = false;
    const p = this.match.players.find(x => x.id === playerId);
    if (p) { p.hasBall = true; this.match.ball.holderId = playerId; }
  }

  // FIXED: Pass is now fast - was * 3.2, now * 6.5
  passBall() {
    const carrier = this.match.players.find(p => p.hasBall);
    if (!carrier || carrier.team !== 0) return false;
    // Find nearest teammate ahead / to side
    let best: PlayerState | null = null;
    let bestDist = 999;
    for (const p of this.match.players) {
      if (p.team === carrier.team && p.id !== carrier.id && !p.isTackled) {
        const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
        if (d < bestDist) { bestDist = d; best = p; }
      }
    }
    if (!best) return false;
    carrier.hasBall = false;
    this.match.ball.holderId = null;
    const dx = best.x - carrier.x, dy = best.y - carrier.y;
    const dist = Math.hypot(dx, dy) || 1;
    // FIXED SPEED
    this.match.ball.vx = (dx / dist) * 6.5 * 3;
    this.match.ball.vy = (dy / dist) * 6.5 * 3;
    this.match.ball.vz = 2.5;
    this.match.ball.x = carrier.x;
    this.match.ball.y = carrier.y;
    return true;
  }

  kickBall() {
    const carrier = this.match.players.find(p => p.hasBall);
    if (!carrier) return false;
    carrier.hasBall = false;
    this.match.ball.holderId = null;
    this.match.ball.vx = carrier.team === 0 ? 18 : -18;
    this.match.ball.vy = 0;
    this.match.ball.vz = 8;
    return true;
  }

  tackle() {
    const me = this.match.players.find(p => p.id === this.match.selectedPlayer);
    if (!me) return false;
    return this.tryTackle(me);
  }

  tryTackle(tackler: PlayerState) {
    const carrier = this.match.players.find(p => p.hasBall);
    if (!carrier || carrier.team === tackler.team) return false;
    const d = Math.hypot(carrier.x - tackler.x, carrier.y - tackler.y);
    if (d < 2.2) {
      carrier.isTackled = true;
      carrier.tackleTimer = 1.2;
      carrier.animation = "tackled";
      tackler.animation = "tackle";
      // Ball goes loose / play-the-ball
      carrier.hasBall = false;
      this.match.ball.holderId = null;
      this.match.ball.x = carrier.x + 1;
      this.match.ball.vx = 1;
      this.match.phase = "ruck";
      return true;
    }
    return false;
  }

  // FIXED: Removed "if (carrier.team === 0) return;" - now BOTH teams can be tackled
  checkAutomaticTackle() {
    const carrier = this.match.players.find(p => p.hasBall);
    if (!carrier) return;
    // REMOVED BUG LINE HERE - old code stopped AI tackling you
    for (const p of this.match.players) {
      if (p.team !== carrier.team && !p.isTackled) {
        const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
        if (d < 1.1) {
          this.tryTackle(p);
          break;
        }
      }
    }
  }

  checkTry() {
    const carrier = this.match.players.find(p => p.hasBall);
    if (!carrier) return;
    if (carrier.team === 0 && carrier.x > 48) {
      this.match.score[0] += 4;
      this.resetAfterTry();
    } else if (carrier.team === 1 && carrier.x < -48) {
      this.match.score[1] += 4;
      this.resetAfterTry();
    }
  }

  resetAfterTry() {
    this.match.phase = "kickoff";
    this.match.ball.holderId = null;
    this.match.ball.x = 0; this.match.ball.y = 0; this.match.ball.z = 1;
    for (const p of this.match.players) { p.hasBall = false; p.isTackled = false; }
  }

  switchPlayer() {
    // Switch to closest player to ball on your team
    let best: PlayerState | null = null;
    let bestDist = 999;
    for (const p of this.match.players) {
      if (p.team === 0 && !p.hasBall) {
        const d = Math.hypot(p.x - this.match.ball.x, p.y - this.match.ball.y);
        if (d < bestDist) { bestDist = d; best = p; }
      }
    }
    if (best) this.match.selectedPlayer = best.id;
  }
      }
