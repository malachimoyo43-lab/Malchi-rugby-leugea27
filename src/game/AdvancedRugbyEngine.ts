// src/game/AdvancedRugbyEngine.ts
// MALACHI LEAGUE RUGBY - Set-Piece Engine (Scrums / Lineouts / Rucks / Mauls / Penalties)
// FIXED: Maul no longer stuck, Fatigue balanced

export class AdvancedRugbyEngine {
  match: any;
  setPieceTimer: number = 0;
  setPieceType: string = "";
  maulProgress: number = 0;
  scrumPower: [number, number] = [50, 50];

  constructor(match: any) {
    this.match = match;
  }

  update(dt: number) {
    // Fatigue + crowd + stamina regen - runs every frame
    for (const p of this.match.players || []) {
      if (p.animation === "sprint" || p.animation === "tackle") {
        p.stamina = Math.max(0, (p.stamina || 100) - dt * 3);
      } else {
        p.stamina = Math.min(100, (p.stamina || 100) + dt * 1.5);
      }
      // Tired players are slower
      if ((p.stamina || 100) < 25) {
        p.speed = (p.speed || 6) * 0.7;
      }
    }
    if (this.setPieceTimer > 0) this.setPieceTimer -= dt;
  }

  // --- SCRUM ---
  startScrum(team: 0 | 1, x: number, y: number) {
    this.match.phase = "scrum";
    this.setPieceType = "scrum";
    this.setPieceTimer = 3.0;
    // Pack players around ball
    const pack: any[] = [];
    for (const p of this.match.players) {
      if (pack.length < 12) {
        p.x = x + (Math.random() - 0.5) * 4;
        p.y = y + (Math.random() - 0.5) * 4;
        p.animation = "scrum";
        pack.push(p);
      }
    }
    this.match.ball.x = x;
    this.match.ball.y = y;
    this.match.ball.holderId = null;
    // Decide winner by scrum power + random
    const power0 = this.scrumPower[0] + Math.random() * 20;
    const power1 = this.scrumPower[1] + Math.random() * 20;
    const winner = power0 > power1 ? 0 : 1;
    // After 3 sec, ball goes to winner - handled in updateScrum
    (this as any)._scrumWinner = winner;
    (this as any)._scrumTeam = team;
    return winner;
  }

  updateScrum(dt: number) {
    if (this.setPieceTimer <= 0 && this.match.phase === "scrum") {
      const winner = (this as any)._scrumWinner ?? 0;
      // Give ball to scrum-half of winner
      const sh = this.match.players.find((p: any) => p.team === winner && !p.isTackled);
      if (sh) {
        sh.hasBall = true;
        this.match.ball.holderId = sh.id;
        this.match.ball.x = sh.x;
        this.match.ball.y = sh.y;
      }
      this.match.phase = "open";
      for (const p of this.match.players) if (p.animation === "scrum") p.animation = "idle";
    }
  }

  // --- LINEOUT ---
  startLineout(team: 0 | 1, x: number, y: number) {
    this.match.phase = "lineout";
    this.setPieceType = "lineout";
    this.setPieceTimer = 2.5;
    // Line up players
    let i = 0;
    for (const p of this.match.players) {
      p.x = x;
      p.y = y - 8 + i * 1.5;
      p.animation = "lineout";
      i++;
      if (i > 12) break;
    }
    this.match.ball.x = x;
    this.match.ball.y = y;
    this.match.ball.holderId = null;
    (this as any)._lineoutTeam = team;
    return true;
  }

  // --- RUCK ---
  updateRuck(dt: number) {
    // Quick ruck - ball comes out after 1.5s to team that had it
    if (this.setPieceTimer <= 0 && this.match.phase === "ruck") {
      this.match.phase = "open";
      // Ball stays where it was, nearest player picks it up in GameplayEngine
      this.match.ball.vx = 0.5;
    } else if (this.match.phase === "ruck" && this.setPieceTimer <= 0.1) {
      // Just in case timer was never set
      this.setPieceTimer = 1.5;
    }
    if (this.match.phase === "ruck" && this.setPieceTimer === 0) {
      this.setPieceTimer = 1.5;
    }
  }

  // --- MAUL - FIXED: No longer stuck forever ---
  startMaul(team: 0 | 1) {
    this.match.phase = "maul";
    this.maulProgress = 0;
    this.setPieceTimer = 4.0; // FIXED: Maul ends after 4 sec max
    return true;
  }

  updateMaul(dt: number) {
    // FIXED: Maul now progresses and ends
    this.maulProgress += dt * 10; // Push forward
    for (const p of this.match.players) {
      if (p.animation === "maul") {
        p.x += (p.team === 0 ? 1 : -1) * dt * 1.5;
      }
    }
    // End maul after timer or progress
    if (this.setPieceTimer <= 0 || this.maulProgress > 40) {
      this.match.phase = "open";
      this.maulProgress = 0;
      for (const p of this.match.players) if (p.animation === "maul") p.animation = "idle";
      // Ball to team driving maul
      const carrier = this.match.players.find((p: any) => p.hasBall);
      if (carrier) {
        this.match.ball.x = carrier.x;
        this.match.ball.y = carrier.y;
      }
    }
  }

  // --- PENALTY ---
  awardPenalty(team: 0 | 1, reason: string) {
    this.match.phase = "penalty";
    this.setPieceTimer = 2.0;
    // Move ball to penalty spot
    this.match.ball.x = 20;
    this.match.ball.y = 0;
    this.match.ball.holderId = null;
    // Give to captain / nearest player
    const taker = this.match.players.find((p: any) => p.team === team);
    if (taker) {
      this.giveBallTo(taker.id);
      this.match.phase = "open";
    }
    return { team, reason };
  }

  giveBallTo(playerId: number) {
    for (const p of this.match.players) p.hasBall = false;
    const p = this.match.players.find((x: any) => x.id === playerId);
    if (p) { p.hasBall = true; this.match.ball.holderId = playerId; }
  }

  // --- DROP GOAL ---
  attemptDropGoal(player: any) {
    if (!player || !player.hasBall) return false;
    const dist = Math.abs(50 - player.x); // Distance to posts
    const chance = Math.max(0.2, 1 - dist / 60) * ((player.stamina || 100) / 100);
    const success = Math.random() < chance;
    player.hasBall = false;
    this.match.ball.holderId = null;
    this.match.ball.vx = player.team === 0 ? 22 : -22;
    this.match.ball.vz = 10;
    if (success) {
      this.match.score[player.team] += 1;
      this.match.phase = "kickoff";
    }
    return success;
  }

  // --- CONVERSION ---
  attemptConversion(team: 0 | 1) {
    const success = Math.random() < 0.75;
    if (success) this.match.score[team] += 2;
    return success;
  }
}
