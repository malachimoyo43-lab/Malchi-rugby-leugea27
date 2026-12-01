import React, { useRef, useState } from 'react';
import { ActionCommand, LineoutStage, RugbyPhase, TackleMode } from '../game/rugby3dTypes';

interface RugbyNationsControlsProps {
  phase: RugbyPhase;
  userPossession: 'ATTACK' | 'DEFENSE' | 'LOOSE';
  tackleMode: TackleMode;
  kickoffTeam: 0 | 1;
  conversionTeam: 0 | 1;
  lineoutTeam: 0 | 1;
  lineoutStage: LineoutStage | null;
  ruckAttackingTeam: 0 | 1;
  canScoreTry: boolean;
  inGoalArea: boolean;
  onAnalogChange: (x: number, y: number, active: boolean) => void;
  onAction: (action: ActionCommand) => void;
  onToggleTackleMode: () => void;
}

export const RugbyNationsControls: React.FC<RugbyNationsControlsProps> = ({
  phase,
  userPossession,
  tackleMode,
  kickoffTeam,
  conversionTeam,
  lineoutTeam,
  lineoutStage,
  ruckAttackingTeam,
  canScoreTry,
  inGoalArea,
  onAnalogChange,
  onAction,
  onToggleTackleMode
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean; sprinting: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprinting: false
  });

  const MAX_RADIUS = 48;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(MAX_RADIUS, dist);
    const angle = Math.atan2(rawDy, rawDx);
    const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0 ? Math.sin(angle) * clamped : 0;
    const nx = kx / MAX_RADIUS;
    const ny = ky / MAX_RADIUS;
    const mag = Math.hypot(nx, ny);
    const sprinting = mag > 0.76;

    setKnob({ x: kx, y: ky, active: true, sprinting });
    onAnalogChange(nx, ny, true);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false, sprinting: false });
    onAnalogChange(0, 0, false);
  };

  const fire = (e: React.PointerEvent, action: ActionCommand) => {
    e.preventDefault();
    e.stopPropagation();
    onAction(action);
  };

  const isKickoff = phase === 'KICKOFF';
  const isSetPiece = phase === 'SCRUM' || phase === 'LINEOUT';
  const isRuck = phase === 'RUCK_CONTEST';
  const isConversionUser = phase === 'CONVERSION' && conversionTeam === 0;

  return (
    <div className="absolute inset-x-0 bottom-0 pointer-events-none z-20 flex items-end justify-between px-3 sm:px-5 pb-2 sm:pb-3.5">
      {/* Bottom-Left: Rugby Nations Floating 360° Analog Stick */}
      <div
        ref={padRef}
        onPointerDown={e => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          pointerIdRef.current = e.pointerId;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={e => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={e => {
          if (pointerIdRef.current === e.pointerId) resetStick();
        }}
        onPointerCancel={e => {
          if (pointerIdRef.current === e.pointerId) resetStick();
        }}
        onLostPointerCapture={() => resetStick()}
        className="pointer-events-auto relative w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
        aria-label="Virtual movement joystick"
      >
        {/* Outer Sprint Rim */}
        <div
          className={`absolute inset-1 rounded-full border-2 transition-colors ${
            knob.sprinting
              ? 'border-[#f6d66a] bg-[#f6d66a]/15 shadow-[0_0_24px_rgba(246,214,106,0.35)]'
              : knob.active
              ? 'border-[#65e58b]/80 bg-[#0b2616]/60'
              : 'border-[#55bb79]/35 bg-[#081a0f]/45'
          }`}
        />
        {/* Inner Deadzone Guide */}
        <div className="absolute w-14 h-14 rounded-full border border-white/15 pointer-events-none" />

        {/* Sprint Hint */}
        <span
          className={`absolute top-1.5 text-[8px] font-bold tracking-widest uppercase pointer-events-none ${
            knob.sprinting ? 'text-[#f6d66a]' : 'text-[#89b597]/65'
          }`}
        >
          {knob.sprinting ? 'SPRINT' : 'MOVE'}
        </span>

        {/* Draggable Thumb Nub */}
        <div
          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 flex items-center justify-center shadow-xl pointer-events-none transition-colors ${
            knob.sprinting
              ? 'bg-[#f6d66a] border-white text-[#08170e]'
              : knob.active
              ? 'bg-[#3dc46c] border-white text-[#041209]'
              : 'bg-[#17462b]/90 border-[#65e58b]/80 text-white'
          }`}
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`
          }}
        >
          <div className="w-3 h-3 rounded-full bg-current opacity-60" />
        </div>
      </div>

      {/* Bottom-Right: Contextual Curved Rugby Nations Action Buttons */}
      <div className="pointer-events-auto flex flex-col items-end gap-1.5">
        {/* Set-Piece / Breakdown / Conversion Contextual Primary Control */}
        {isKickoff ? (
          kickoffTeam === 0 ? (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onPointerDown={e => fire(e, 'kickoff_deep_left')}
                className="w-13 h-13 rounded-full bg-[#154529]/95 hover:bg-[#1f5e39] border-2 border-[#65e58b] text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">DEEP L</span>
                <span className="text-[8px] opacity-80 mt-0.5">1</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'kickoff_deep_right')}
                className="w-13 h-13 rounded-full bg-[#3dc46c] hover:bg-[#4bd47a] border-2 border-white text-[#041209] flex flex-col items-center justify-center shadow-xl active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">DEEP R</span>
                <span className="text-[8px] font-bold opacity-80 mt-0.5">2</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'kickoff_short')}
                className="w-13 h-13 rounded-full bg-[#154529]/95 hover:bg-[#1f5e39] border-2 border-[#f6d66a] text-[#f6d66a] flex flex-col items-center justify-center shadow-lg active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">SHORT</span>
                <span className="text-[8px] opacity-80 mt-0.5">3</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'kickoff_drive')}
                className="w-13 h-13 rounded-full bg-[#154529]/95 hover:bg-[#1f5e39] border-2 border-[#65e58b] text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">DRIVE</span>
                <span className="text-[8px] opacity-80 mt-0.5">4</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onPointerDown={e => fire(e, 'switch')}
              className="w-14 h-14 rounded-full bg-[#123522]/90 border-2 border-[#65e58b]/80 text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
            >
              <span className="text-[9px] font-extrabold leading-none">SWITCH</span>
              <span className="text-[8px] text-[#9be4b3] mt-0.5">C</span>
            </button>
          )
        ) : isConversionUser ? (
          <button
            type="button"
            onPointerDown={e => fire(e, 'kick')}
            className="w-16 h-16 rounded-full bg-[#3dc46c] hover:bg-[#4bd47a] border-2 border-white text-[#041209] font-display text-base font-extrabold tracking-wide shadow-2xl active:scale-95"
          >
            KICK
          </button>
        ) : isRuck ? (
          <div className="flex items-end gap-1.5">
            {ruckAttackingTeam === 0 ? (
              <>
                <button
                  type="button"
                  onPointerDown={e => fire(e, 'compete')}
                  className="w-14 h-14 rounded-full bg-[#154529]/95 hover:bg-[#1f5e39] border-2 border-[#65e58b] text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
                >
                  <span className="text-[10px] font-extrabold leading-none">SECURE</span>
                  <span className="text-[8px] opacity-80 mt-0.5">E</span>
                </button>
                <button
                  type="button"
                  onPointerDown={e => fire(e, 'quick_ruck')}
                  className="w-16 h-16 rounded-full bg-[#3dc46c] hover:bg-[#4bd47a] border-2 border-white text-[#041209] flex flex-col items-center justify-center shadow-2xl active:scale-95"
                >
                  <span className="font-display text-sm font-extrabold leading-none">QUICK</span>
                  <span className="text-[8px] font-bold opacity-80 mt-0.5">P</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onPointerDown={e => fire(e, 'counter_ruck')}
                  className="w-14 h-14 rounded-full bg-[#991b1b]/95 hover:bg-[#b91c1c] border-2 border-[#fca5a5] text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
                >
                  <span className="text-[9px] font-extrabold leading-none text-center">COUNTER</span>
                  <span className="text-[8px] opacity-85 mt-0.5">M</span>
                </button>
                <button
                  type="button"
                  onPointerDown={e => fire(e, 'compete')}
                  className="w-16 h-16 rounded-full bg-[#f6d66a] hover:bg-[#fae088] border-2 border-white text-[#08170e] flex flex-col items-center justify-center shadow-2xl active:scale-95"
                >
                  <span className="font-display text-sm font-extrabold leading-none">JACKAL</span>
                  <span className="text-[8px] font-bold opacity-80 mt-0.5">E</span>
                </button>
              </>
            )}
          </div>
        ) : isSetPiece ? (
          <div className="flex flex-col items-end gap-1.5">
            {phase === 'LINEOUT' && lineoutTeam === 0 && lineoutStage === 'SELECT' && (
              <div className="flex items-center gap-1">
                {([1, 2, 3, 4] as const).map(num => (
                  <button
                    key={num}
                    type="button"
                    onPointerDown={e => fire(e, `lineout_${num}` as ActionCommand)}
                    className="w-10 h-10 rounded-full bg-[#3dc46c] hover:bg-[#4bd47a] border-2 border-white text-[#041209] font-display text-sm font-extrabold shadow-xl active:scale-95"
                  >
                    {num}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onPointerDown={e => fire(e, 'compete')}
                className="w-16 h-16 rounded-full bg-[#f6d66a] hover:bg-[#fae088] border-2 border-white text-[#08170e] font-display text-base font-extrabold tracking-wide shadow-2xl active:scale-95"
              >
                {phase === 'SCRUM'
                  ? 'PUSH'
                  : lineoutStage === 'SELECT' && lineoutTeam === 0
                  ? 'THROW'
                  : 'JUMP'}
              </button>
            </div>
          </div>
        ) : userPossession === 'ATTACK' ? (
          /* ATTACK CONTROLS: Compact Kicks, Evasion, and Pass Left / Smart / Right */
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-1 bg-[#07180e]/85 border border-[#35744c]/80 rounded-lg px-1.5 py-1 shadow-lg">
              {(
                [
                  { label: 'CROSS·R', cmd: 'cross_kick' },
                  { label: 'GRUB·G', cmd: 'grubber' },
                  { label: 'BOX·B', cmd: 'box_kick' },
                  { label: 'TOUCH·X', cmd: 'touch_kick' }
                ] as const
              ).map(k => (
                <button
                  key={k.cmd}
                  type="button"
                  onPointerDown={e => fire(e, k.cmd)}
                  className="min-h-[26px] px-2 py-0.5 rounded bg-[#154529] hover:bg-[#1e5f39] border border-[#55bb79]/60 text-[9px] font-extrabold tracking-wide text-white whitespace-nowrap active:scale-95"
                >
                  {k.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onPointerDown={e => fire(e, 'sidestep')}
                className="w-11 h-11 rounded-full bg-[#123d24]/90 hover:bg-[#195432] border-2 border-[#65e58b]/80 text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">STEP</span>
                <span className="text-[8px] text-[#9be4b3] mt-0.5">Q</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'fend')}
                className="w-11 h-11 rounded-full bg-[#123d24]/90 hover:bg-[#195432] border-2 border-[#65e58b]/80 text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">FEND</span>
                <span className="text-[8px] text-[#9be4b3] mt-0.5">F</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'kick')}
                className="w-11 h-11 rounded-full bg-[#1a3e28]/90 hover:bg-[#235436] border-2 border-[#f6d66a] text-[#f6d66a] flex flex-col items-center justify-center shadow-lg active:scale-95"
              >
                <span className="text-[9px] font-extrabold leading-none">PUNT</span>
                <span className="text-[8px] opacity-80 mt-0.5">K</span>
              </button>
            </div>

            <div className="flex items-end gap-1.5">
              {canScoreTry && (
                <button
                  type="button"
                  onPointerDown={e => fire(e, 'score_try')}
                  className="w-16 h-16 rounded-full bg-[#f6d66a] hover:bg-[#fae088] border-2 border-white text-[#08170e] flex flex-col items-center justify-center shadow-2xl animate-pulse active:scale-95"
                >
                  <span className="font-display text-xs font-extrabold leading-none tracking-wide">
                    {inGoalArea ? 'PUT TRY' : 'DIVE TRY'}
                  </span>
                  <span className="text-[8px] font-bold opacity-85 mt-0.5">Y</span>
                </button>
              )}
              <button
                type="button"
                onPointerDown={e => fire(e, 'pass_left')}
                className="w-13 h-13 rounded-full bg-[#184f2f]/95 hover:bg-[#216b40] border-2 border-[#65e58b] text-white flex flex-col items-center justify-center shadow-xl active:scale-95"
              >
                <span className="text-[10px] font-extrabold leading-none">← L</span>
                <span className="text-[8px] text-[#9be4b3] mt-0.5">J</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'pass')}
                className="w-16 h-16 rounded-full bg-[#3dc46c] hover:bg-[#4bd47a] border-2 border-white text-[#041209] flex flex-col items-center justify-center shadow-2xl active:scale-95"
              >
                <span className="font-display text-sm font-extrabold leading-none tracking-wide">
                  PASS
                </span>
                <span className="text-[8px] font-bold opacity-75 mt-0.5">P</span>
              </button>
              <button
                type="button"
                onPointerDown={e => fire(e, 'pass_right')}
                className="w-13 h-13 rounded-full bg-[#184f2f]/95 hover:bg-[#216b40] border-2 border-[#65e58b] text-white flex flex-col items-center justify-center shadow-xl active:scale-95"
              >
                <span className="text-[10px] font-extrabold leading-none">R →</span>
                <span className="text-[8px] text-[#9be4b3] mt-0.5">L</span>
              </button>
            </div>
          </div>
        ) : userPossession === 'DEFENSE' ? (
          /* DEFENSE ARC: TACKLE STYLE OPTION (WRAP / BIG HIT), TACKLE, SWITCH, JACKAL */
          <div className="relative w-48 h-36 sm:w-52 sm:h-40">
            <button
              type="button"
              onPointerDown={e => {
                e.preventDefault();
                e.stopPropagation();
                onToggleTackleMode();
              }}
              className={`absolute right-1 bottom-20 min-h-[28px] px-2.5 py-0.5 rounded-full border-2 text-[9px] font-extrabold tracking-wide shadow-lg active:scale-95 transition-colors whitespace-nowrap ${
                tackleMode === 'big_hit'
                  ? 'bg-[#b91c1c] border-[#fca5a5] text-white'
                  : 'bg-[#123522]/90 border-[#65e58b] text-[#d5f5df]'
              }`}
            >
              {tackleMode === 'big_hit' ? 'BIG HIT · H' : 'WRAP · H'}
            </button>

            <button
              type="button"
              onPointerDown={e => fire(e, 'compete')}
              className="absolute right-24 bottom-20 w-12 h-12 rounded-full bg-[#153d24]/90 border-2 border-[#f6d66a]/80 text-[#f6d66a] flex flex-col items-center justify-center shadow-lg active:scale-95"
            >
              <span className="text-[9px] font-extrabold leading-none">JACKAL</span>
              <span className="text-[8px] opacity-80 mt-0.5">E</span>
            </button>

            <button
              type="button"
              onPointerDown={e => fire(e, 'switch')}
              className="absolute right-20 bottom-2 w-12 h-12 rounded-full bg-[#123522]/90 border-2 border-[#65e58b]/80 text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
            >
              <span className="text-[9px] font-extrabold leading-none">SWITCH</span>
              <span className="text-[8px] text-[#9be4b3] mt-0.5">C</span>
            </button>

            <button
              type="button"
              onPointerDown={e => fire(e, 'tackle')}
              className={`absolute right-1 bottom-1 w-16 h-16 rounded-full border-2 border-white text-white flex flex-col items-center justify-center shadow-2xl active:scale-95 ${
                tackleMode === 'big_hit' || knob.sprinting
                  ? 'bg-[#b91c1c] hover:bg-[#dc2626]'
                  : 'bg-[#dc2626] hover:bg-[#ef4444]'
              }`}
            >
              <span className="font-display text-xs sm:text-sm font-extrabold leading-none tracking-wide">
                {tackleMode === 'big_hit' || knob.sprinting ? 'BIG HIT' : 'WRAP HIT'}
              </span>
              <span className="text-[8px] font-bold opacity-85 mt-0.5">T</span>
            </button>
          </div>
        ) : (
          /* LOOSE BALL ARC: LEAP / CATCH, SWITCH */
          <div className="relative w-40 h-28">
            <button
              type="button"
              onPointerDown={e => fire(e, 'switch')}
              className="absolute right-20 bottom-2 w-12 h-12 rounded-full bg-[#123522]/90 border-2 border-[#65e58b]/80 text-white flex flex-col items-center justify-center shadow-lg active:scale-95"
            >
              <span className="text-[9px] font-extrabold leading-none">SWITCH</span>
              <span className="text-[8px] text-[#9be4b3] mt-0.5">C</span>
            </button>

            <button
              type="button"
              onPointerDown={e => fire(e, 'compete')}
              className="absolute right-1 bottom-1 w-16 h-16 rounded-full bg-[#f6d66a] hover:bg-[#fae088] border-2 border-white text-[#08170e] flex flex-col items-center justify-center shadow-2xl active:scale-95"
            >
              <span className="font-display text-sm font-extrabold leading-none">LEAP</span>
              <span className="text-[8px] font-bold opacity-80 mt-0.5">E</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
