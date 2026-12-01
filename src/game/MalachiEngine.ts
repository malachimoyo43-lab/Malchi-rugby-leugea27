// src/game/MalachiEngine.ts
// MALACHI ENGINE - Best of both worlds
// Extends the working RugbyEngine (rendering, input, HUD, match flow)
// + Adds AdvancedRugbyEngine (scrums, lineouts, rucks, mauls, kicks)

import { RugbyEngine } from "./engine";
import { AdvancedRugbyEngine } from "./AdvancedRugbyEngine";

export class MalachiEngine extends RugbyEngine {
  advanced: AdvancedRugbyEngine | null = null;
  malachiPhase: string = "open-play";

  constructor(
    homeNation: any,
    awayNation: any,
    homeSetup: any,
    matchLengthSeconds: number,
    callbacks: any
  ) {
    super(homeNation, awayNation, homeSetup, matchLengthSeconds, callbacks);

    try {
      this.advanced = new AdvancedRugbyEngine(this as any);
    } catch (e) {
      console.warn("Advanced engine not attached, using base engine", e);
      this.advanced = null;
    }
  }

  override update(dt: number) {
    const phase = (this as any).phase || (this as any).match?.phase || this.malachiPhase;

    if (
      this.advanced &&
      (phase === "scrum" || phase === "ruck" || phase === "maul")
    ) {
      try {
        if (phase === "scrum") this.advanced.updateScrum(dt);
        if (phase === "ruck") this.advanced.updateRuck(dt);
        if (phase === "maul") this.advanced.updateMaul(dt);
        this.advanced.update(dt);
        return;
      } catch (e) {
      }
    }

    super.update(dt);
  }

  scrum(team: 0 | 1) {
    if (this.advanced) {
      this.malachiPhase = "scrum";
      return this.advanced.startScrum(team, 0, 0);
    }
    return this.triggerAction("scrum" as any);
  }

  lineout(team: 0 | 1) {
    if (this.advanced) {
      this.malachiPhase = "lineout";
      return this.advanced.startLineout(team, 0, 0);
    }
    return null;
  }

  penalty(team: 0 | 1) {
    if (this.advanced) return this.advanced.awardPenalty(team, "Offside");
    return null;
  }

  dropGoal(player: any) {
    if (this.advanced) return this.advanced.attemptDropGoal(player);
    return this.triggerAction("kick" as any);
  }

  triggerConversion(team: 0 | 1) {
    if (this.advanced) return this.advanced.attemptConversion(team);
    return null;
  }

  pass() { return this.triggerAction("pass"); }
  kick() { return this.triggerAction("kick"); }
  tackle() { return this.triggerAction("tackle"); }
  switchPlayer() { return this.triggerAction("switch"); }
  }
