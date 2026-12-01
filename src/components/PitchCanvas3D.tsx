import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MatchLevelConfig, Nation, TeamSetupConfig, getMatchLevelConfig } from '../data/nations';
import { Rugby3DEngine } from '../game/rugby3dEngine';
import { CameraPreset, HudSnapshot, MatchStats, TimeOfDay } from '../game/rugby3dTypes';

interface PitchCanvas3DProps {
  homeNation: Nation;
  awayNation: Nation;
  homeSetup: TeamSetupConfig;
  matchLengthSeconds: number;
  levelConfig?: MatchLevelConfig;
  paused: boolean;
  cameraPreset: CameraPreset;
  timeOfDay: TimeOfDay;
  engineRef: React.MutableRefObject<Rugby3DEngine | null>;
  staminaBarRef: React.RefObject<HTMLDivElement | null>;
  staminaTextRef: React.RefObject<HTMLSpanElement | null>;
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchEnd: (stats: MatchStats) => void;
  onTogglePause: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const PitchCanvas3D: React.FC<PitchCanvas3DProps> = ({
  homeNation,
  awayNation,
  homeSetup,
  matchLengthSeconds,
  levelConfig,
  paused,
  cameraPreset,
  timeOfDay,
  engineRef,
  staminaBarRef,
  staminaTextRef,
  onHudUpdate,
  onMatchEnd,
  onTogglePause
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const lightingRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    hemi: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    engine: Rugby3DEngine;
  } | null>(null);

  const initialConfigRef = useRef({
    homeNation,
    awayNation,
    homeSetup,
    matchLengthSeconds,
    levelConfig,
    cameraPreset,
    timeOfDay
  });

  const callbacksRef = useRef({
    onHudUpdate,
    onStaminaUpdate: (pct: number, label: string) => {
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

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const cfg = initialConfigRef.current;
    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(200, container.clientHeight || window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const domEl = renderer.domElement;
    domEl.style.width = '100%';
    domEl.style.height = '100%';
    domEl.style.display = 'block';
    container.appendChild(domEl);

    const handleLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleRestored = () => {
      setContextLost(false);
    };
    domEl.addEventListener('webglcontextlost', handleLost);
    domEl.addEventListener('webglcontextrestored', handleRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071a10);
    scene.fog = new THREE.FogExp2(0x071a10, 0.004);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const hemi = new THREE.HemisphereLight(0xa3d8ff, 0x163820, 0.72);
    scene.add(hemi);

    const effectiveLevel = cfg.levelConfig || getMatchLevelConfig(cfg.homeNation, cfg.awayNation);
    const shadowSpanX = effectiveLevel.dims.deadBall + 12;
    const shadowSpanZ = effectiveLevel.dims.touchZ + 14;

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    keyLight.position.set(34, 58, 38);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 175;
    keyLight.shadow.camera.left = -shadowSpanX;
    keyLight.shadow.camera.right = shadowSpanX;
    keyLight.shadow.camera.top = shadowSpanZ;
    keyLight.shadow.camera.bottom = -shadowSpanZ;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8bc8ff, 0.55);
    rimLight.position.set(-42, 32, -38);
    scene.add(rimLight);

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.5, 340);
    camera.position.set(-16, 17, 27);

    const engine = new Rugby3DEngine(
      renderer,
      scene,
      camera,
      cfg.homeNation,
      cfg.awayNation,
      cfg.homeSetup,
      cfg.matchLengthSeconds,
      {
        onHudUpdate: h => callbacksRef.current.onHudUpdate(h),
        onStaminaUpdate: (pct, lbl) => callbacksRef.current.onStaminaUpdate(pct, lbl),
        onMatchEnd: s => callbacksRef.current.onMatchEnd(s)
      },
      effectiveLevel
    );
    engine.setCameraPreset(cfg.cameraPreset);
    engineRef.current = engine;
    lightingRef.current = { scene, renderer, hemi, keyLight, rimLight, engine };

    const applyInitialTime = (mode: TimeOfDay) => {
      if (mode === 'day') {
        scene.background = new THREE.Color(0x6ec3f4);
        scene.fog = new THREE.FogExp2(0x88cceb, 0.0026);
        renderer.toneMappingExposure = 1.08;
        hemi.color.setHex(0xd6eeff);
        hemi.groundColor.setHex(0x2e6438);
        hemi.intensity = 0.98;
        keyLight.color.setHex(0xfff5d8);
        keyLight.intensity = 1.95;
        keyLight.position.set(38, 66, 36);
        rimLight.color.setHex(0xb5dcff);
        rimLight.intensity = 0.45;
        engine.stadium.bulbMat.color.setHex(0x6b7280);
        engine.stadium.floodlightBeams.forEach(b => {
          b.visible = false;
        });
      } else {
        scene.background = new THREE.Color(0x050e17);
        scene.fog = new THREE.FogExp2(0x071420, 0.0042);
        renderer.toneMappingExposure = 1.18;
        hemi.color.setHex(0x5384b0);
        hemi.groundColor.setHex(0x0e2414);
        hemi.intensity = 0.62;
        keyLight.color.setHex(0xe8f4ff);
        keyLight.intensity = 1.7;
        keyLight.position.set(34, 58, 38);
        rimLight.color.setHex(0x8cc8ff);
        rimLight.intensity = 0.78;
        engine.stadium.bulbMat.color.setHex(0xfff5d6);
        engine.stadium.floodlightBeams.forEach(b => {
          b.visible = true;
        });
      }
    };
    applyInitialTime(cfg.timeOfDay);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(320, container.clientWidth || window.innerWidth);
      const h = Math.max(200, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 24);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 4);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 16);
        }
      };
      frameId = window.setTimeout(poll, 4);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      engine.update(rawDt);
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      domEl.removeEventListener('webglcontextlost', handleLost);
      domEl.removeEventListener('webglcontextrestored', handleRestored);
      engine.dispose();
      envTex.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
      lightingRef.current = null;
      engineRef.current = null;
    };
  }, [engineRef]);

  useEffect(() => {
    const refs = lightingRef.current;
    if (!refs) return;
    const { scene, renderer, hemi, keyLight, rimLight, engine } = refs;
    if (timeOfDay === 'day') {
      scene.background = new THREE.Color(0x6ec3f4);
      scene.fog = new THREE.FogExp2(0x88cceb, 0.0026);
      renderer.toneMappingExposure = 1.08;
      hemi.color.setHex(0xd6eeff);
      hemi.groundColor.setHex(0x2e6438);
      hemi.intensity = 0.98;
      keyLight.color.setHex(0xfff5d8);
      keyLight.intensity = 1.95;
      keyLight.position.set(38, 66, 36);
      rimLight.color.setHex(0xb5dcff);
      rimLight.intensity = 0.45;
      engine.stadium.bulbMat.color.setHex(0x6b7280);
      engine.stadium.floodlightBeams.forEach(b => {
        b.visible = false;
      });
    } else {
      scene.background = new THREE.Color(0x050e17);
      scene.fog = new THREE.FogExp2(0x071420, 0.0042);
      renderer.toneMappingExposure = 1.18;
      hemi.color.setHex(0x5384b0);
      hemi.groundColor.setHex(0x0e2414);
      hemi.intensity = 0.62;
      keyLight.color.setHex(0xe8f4ff);
      keyLight.intensity = 1.7;
      keyLight.position.set(34, 58, 38);
      rimLight.color.setHex(0x8cc8ff);
      rimLight.intensity = 0.78;
      engine.stadium.bulbMat.color.setHex(0xfff5d6);
      engine.stadium.floodlightBeams.forEach(b => {
        b.visible = true;
      });
    }
  }, [timeOfDay]);

  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.paused = paused;
      if (paused) engineRef.current.clearHeldKeys();
    }
  }, [paused, engineRef]);

  useEffect(() => {
    engineRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset, engineRef]);

  // Keyboard & Blur input handling
  useEffect(() => {
    const heldMap: Record<string, keyof Rugby3DEngine['input']['held']> = {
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

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        e.preventDefault();
        onTogglePause();
        return;
      }

      const engine = engineRef.current;
      if (!engine || engine.paused) return;

      if (heldMap[k]) {
        e.preventDefault();
        engine.input.held[heldMap[k]] = true;
        return;
      }
      if (e.repeat) return;

      if (k === 'p') {
        e.preventDefault();
        engine.triggerAction('pass');
      } else if (k === 'j') {
        e.preventDefault();
        engine.triggerAction('pass_left');
      } else if (k === 'l') {
        e.preventDefault();
        engine.triggerAction('pass_right');
      } else if (k === 'k') {
        e.preventDefault();
        engine.triggerAction('kick');
      } else if (k === ' ') {
        e.preventDefault();
        if (engine.canUserScoreTry().inGoal) {
          engine.triggerAction('score_try');
        } else {
          engine.triggerAction('kick');
        }
      } else if (k === 'y') {
        e.preventDefault();
        engine.triggerAction('score_try');
      } else if (k === 'r') {
        e.preventDefault();
        engine.triggerAction('cross_kick');
      } else if (k === 'g') {
        e.preventDefault();
        engine.triggerAction('grubber');
      } else if (k === 'b') {
        e.preventDefault();
        engine.triggerAction('box_kick');
      } else if (k === 'x') {
        e.preventDefault();
        engine.triggerAction('touch_kick');
      } else if (k === 't' || k === 'enter') {
        e.preventDefault();
        if (engine.phase === 'HALFTIME' && k === 'enter') {
          engine.startSecondHalf();
        } else {
          engine.triggerAction('tackle');
        }
      } else if (k === 'q') {
        e.preventDefault();
        engine.triggerAction('sidestep');
      } else if (k === 'f') {
        e.preventDefault();
        engine.triggerAction('fend');
      } else if (k === 'e') {
        e.preventDefault();
        engine.triggerAction('compete');
      } else if (k === 'h') {
        e.preventDefault();
        engine.triggerAction('toggle_tackle_mode');
      } else if (k === 'c' || k === 'tab') {
        e.preventDefault();
        engine.triggerAction('switch');
      } else if (k === 'm') {
        e.preventDefault();
        if (engine.phase === 'RUCK_CONTEST' && engine.setPieceTeam !== 0) {
          engine.triggerAction('counter_ruck');
        }
      } else if (k === 'z') {
        e.preventDefault();
        engine.cycleStructure();
      } else if (k === '1') {
        e.preventDefault();
        if (engine.phase === 'KICKOFF' && engine.setPieceTeam === 0) {
          engine.triggerAction('kickoff_deep_left');
        } else if (engine.phase === 'LINEOUT' && engine.setPieceTeam === 0) {
          engine.triggerAction('lineout_1');
        } else if (engine.phase === 'RUCK_CONTEST') {
          engine.triggerAction(engine.setPieceTeam === 0 ? 'quick_ruck' : 'compete');
        } else {
          engine.triggerAction('penalty_touch');
        }
      } else if (k === '2') {
        e.preventDefault();
        if (engine.phase === 'KICKOFF' && engine.setPieceTeam === 0) {
          engine.triggerAction('kickoff_deep_right');
        } else if (engine.phase === 'LINEOUT' && engine.setPieceTeam === 0) {
          engine.triggerAction('lineout_2');
        } else if (engine.phase === 'RUCK_CONTEST') {
          engine.triggerAction(engine.setPieceTeam === 0 ? 'compete' : 'counter_ruck');
        } else {
          engine.triggerAction('penalty_tap');
        }
      } else if (k === '3') {
        e.preventDefault();
        if (engine.phase === 'KICKOFF' && engine.setPieceTeam === 0) {
          engine.triggerAction('kickoff_short');
        } else if (engine.phase === 'LINEOUT' && engine.setPieceTeam === 0) {
          engine.triggerAction('lineout_3');
        } else {
          engine.triggerAction('penalty_goal');
        }
      } else if (k === '4') {
        e.preventDefault();
        if (engine.phase === 'KICKOFF' && engine.setPieceTeam === 0) {
          engine.triggerAction('kickoff_drive');
        } else if (engine.phase === 'LINEOUT' && engine.setPieceTeam === 0) {
          engine.triggerAction('lineout_4');
        } else if (engine.possession === 1 && engine.carrier) {
          engine.setDefenseSystem('drift_wall');
        } else {
          engine.setAttackPlay('pod_crash');
        }
      } else if (k === '5') {
        e.preventDefault();
        if (engine.possession === 1 && engine.carrier) engine.setDefenseSystem('blitz_rush');
        else engine.setAttackPlay('flat_spread');
      } else if (k === '6') {
        e.preventDefault();
        if (engine.possession === 1 && engine.carrier) engine.setDefenseSystem('ruck_contest');
        else engine.setAttackPlay('deep_pocket');
      } else if (k === '7') {
        e.preventDefault();
        engine.setAttackPlay('kick_exit');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const engine = engineRef.current;
      if (!engine) return;
      if (heldMap[k]) engine.input.held[heldMap[k]] = false;
    };

    const onBlur = () => {
      engineRef.current?.clearHeldKeys();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
    };
  }, [engineRef, onTogglePause]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#071a10]">
      <div ref={mountRef} className="w-full h-full" />
      {contextLost && (
        <div className="absolute inset-0 bg-[#06130b]/95 flex flex-col items-center justify-center p-6 text-center z-30">
          <p className="font-display text-2xl font-bold text-white">
            3D Stadium Renderer Interrupted
          </p>
          <p className="text-xs text-[#9bc2a7] mt-1">
            WebGL context was lost and is attempting to restore automatically.
          </p>
        </div>
      )}
    </div>
  );
};
