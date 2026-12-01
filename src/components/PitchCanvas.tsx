import React, { useEffect, useRef } from 'react';
import { Nation, TeamSetupConfig } from '../data/nations';
import {
  EngineCallbacks,
  HudSnapshot,
  MatchStats,
  PITCH_H,
  PITCH_W,
  } from '../game/engine';
import { MalachiEngine } from '../game/MalachiEngine';

interface PitchCanvasProps {
  homeNation: Nation;
  awayNation: Nation;
  homeSetup: TeamSetupConfig;
  matchLengthSeconds: number;
  paused: boolean;
  engineRef: React.MutableRefObject<MalachiEngine| null>;
  staminaBarRef: React.RefObject<HTMLDivElement | null>;
  staminaTextRef: React.RefObject<HTMLSpanElement | null>;
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchEnd: (stats: MatchStats) => void;
  onTogglePause: () => void;
}

export const PitchCanvas: React.FC<PitchCanvasProps> = ({
  homeNation,
  awayNation,
  homeSetup,
  matchLengthSeconds,
  paused,
  engineRef,
  staminaBarRef,
  staminaTextRef,
  onHudUpdate,
  onMatchEnd,
  onTogglePause
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const callbacksRef = useRef<EngineCallbacks>({
    onHudUpdate,
    onStaminaUpdate: (pct, label) => {
      if (staminaBarRef.current) {
        staminaBarRef.current.style.width = `${pct}%`;
        staminaBarRef.current.style.backgroundColor =
          pct > 55 ? '#65e58b' : pct > 25 ? '#f59e0b' : '#ef4444';
      }
      if (staminaTextRef.current) {
        staminaTextRef.current.textContent = `${pct}% · ${label}`;
      }
    },
    onMatchEnd
  });

  callbacksRef.current.onHudUpdate = onHudUpdate;
  callbacksRef.current.onMatchEnd = onMatchEnd;

  // Initialize engine once per match mount
  useEffect(() => {
    const engine = new MalachiEngine(
      homeNation,
      awayNation,
      homeSetup,
      matchLengthSeconds,
      {
        onHudUpdate: (hud: HudSnapshot) => callbacksRef.current.onHudUpdate(hud),
        onStaminaUpdate: (pct: number, label: string) => callbacksRef.current.onStaminaUpdate(pct, label),
        onMatchEnd: (stats: MatchStats) => callbacksRef.current.onMatchEnd(stats)
      }
    );
    engineRef.current = engine;

    let animId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      engine.update(rawDt);

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          engine.render(ctx);
        }
      }
      animId = requestAnimationFrame(frame);
    };

    animId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(animId);
      engine.running = false;
      engineRef.current = null;
    };
  }, [homeNation, awayNation, homeSetup, matchLengthSeconds, engineRef]);

  // Sync paused state without resetting the engine
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.paused = paused;
      if (paused) {
        engineRef.current.clearHeldKeys();
      }
    }
  }, [paused, engineRef]);

  // Keyboard & Blur input listeners
  useEffect(() => {
    const keyMap: Record<string, keyof MalachiEngine['input']['held']> = {
      arrowup: 'up',
      w: 'up',
      arrowdown: 'down',
      s: 'down',
      arrowleft: 'left',
      a: 'left',
      arrowright: 'right',
      d: 'right',
      shift: 'sprint'
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        e.preventDefault();
        onTogglePause();
        return;
      }

      const engine = engineRef.current;
      if (!engine || engine.paused) return;

      if (keyMap[k]) {
        e.preventDefault();
        engine.input.held[keyMap[k]] = true;
        return;
      }
      if (e.repeat) return;

      if (k === 'p') {
        e.preventDefault();
        engine.triggerAction('pass');
      } else if (k === 'k' || k === ' ') {
        e.preventDefault();
        engine.triggerAction('kick');
      } else if (k === 't') {
        e.preventDefault();
        engine.triggerAction('tackle');
      } else if (k === 'c') {
        e.preventDefault();
        engine.triggerAction('switch');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const engine = engineRef.current;
      if (!engine) return;
      if (keyMap[k]) {
        engine.input.held[keyMap[k]] = false;
      }
    };

    const handleBlur = () => {
      engineRef.current?.clearHeldKeys();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleBlur);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleBlur);
    };
  }, [engineRef, onTogglePause]);

  return (
    <canvas
      ref={canvasRef}
      width={PITCH_W}
      height={PITCH_H}
      className="max-h-full max-w-full aspect-video rounded-md border-2 border-[#b7dfb0]/70 shadow-2xl bg-[#247537] object-contain"
    />
  );
};
