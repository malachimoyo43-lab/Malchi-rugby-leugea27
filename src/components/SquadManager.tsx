import React, { useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Coins, Play, RotateCcw, Shield, ShoppingBag } from 'lucide-react';
import {
  FORMATIONS,
  FormationId,
  Nation,
  PlayerAttributes,
  SPONSORS,
  SquadPlayer,
  TRAINING_POINTS_BUDGET,
  TeamSetupConfig,
  getEffectiveAttr,
  getTeamOverallRating,
  getTeamSponsor
} from '../data/nations';
import { formatCurrency } from '../data/economy';
import { soundEngine } from '../audio/soundEngine';
import { TeamCrest } from './TeamCrest';

interface SquadManagerProps {
  nation: Nation;
  setup: TeamSetupConfig;
  treasury?: number;
  primaryActionLabel: string;
  onUpdateSetup: (next: TeamSetupConfig) => void;
  onOpenTransferMarket?: () => void;
  onBack: () => void;
  onProceed: () => void;
}

export const SquadManager: React.FC<SquadManagerProps> = ({
  nation,
  setup,
  treasury = 0,
  primaryActionLabel,
  onUpdateSetup,
  onOpenTransferMarket,
  onBack,
  onProceed
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number>(9); // Default #10 Fly-Half
  const [swapSourceIdx, setSwapSourceIdx] = useState<number | null>(null);
  const [rosterTab, setRosterTab] = useState<'starters' | 'reserves'>('starters');

  const selectedPlayer = setup.squad[selectedIdx] || setup.squad[0];
  const overall = getTeamOverallRating(setup);
  const formation = FORMATIONS[setup.formation];
  const activeSponsor = getTeamSponsor(nation, setup);

  const handleSelectFormation = (fid: FormationId) => {
    soundEngine.playClick();
    onUpdateSetup({ ...setup, formation: fid });
  };

  const handleSelectSponsor = (sponsorId: string) => {
    soundEngine.playClick();
    onUpdateSetup({ ...setup, sponsorId });
  };

  const handlePlayerClick = (idx: number) => {
    soundEngine.playClick();
    if (swapSourceIdx !== null) {
      if (swapSourceIdx === idx) {
        setSwapSourceIdx(null);
        return;
      }
      const nextSquad = [...setup.squad];
      const a = { ...nextSquad[swapSourceIdx] };
      const b = { ...nextSquad[idx] };

      // Swap the players while keeping slotNumber & tactical position role aligned to slot
      nextSquad[swapSourceIdx] = {
        ...b,
        slotNumber: a.slotNumber,
        position: a.position,
        unit: a.unit
      };
      nextSquad[idx] = {
        ...a,
        slotNumber: b.slotNumber,
        position: b.position,
        unit: b.unit
      };

      onUpdateSetup({ ...setup, squad: nextSquad });
      setSelectedIdx(idx);
      setSwapSourceIdx(null);
      return;
    }
    setSelectedIdx(idx);
  };

  const handleAdjustSkill = (attr: keyof PlayerAttributes, delta: 1 | -1) => {
    const player = setup.squad[selectedIdx];
    if (!player) return;

    if (delta === 1) {
      if (setup.remainingPoints <= 0) return;
      if (getEffectiveAttr(player, attr) >= 99) return;
    } else {
      if (player.bonusAttributes[attr] <= 0) return;
    }

    soundEngine.playClick();
    const nextSquad = setup.squad.map((p, i) => {
      if (i !== selectedIdx) return p;
      return {
        ...p,
        bonusAttributes: {
          ...p.bonusAttributes,
          [attr]: p.bonusAttributes[attr] + delta
        }
      };
    });

    onUpdateSetup({
      ...setup,
      squad: nextSquad,
      remainingPoints: setup.remainingPoints - delta
    });
  };

  const handleResetTraining = () => {
    soundEngine.playClick();
    const nextSquad = setup.squad.map(p => ({
      ...p,
      bonusAttributes: { pace: 0, power: 0, handling: 0 }
    }));
    onUpdateSetup({
      ...setup,
      squad: nextSquad,
      remainingPoints: TRAINING_POINTS_BUDGET
    });
  };

  const visiblePlayers: { player: SquadPlayer; index: number }[] = setup.squad
    .map((player, index) => ({ player, index }))
    .filter(({ index }) => (rosterTab === 'starters' ? index < 15 : index >= 15));

  return (
    <div className="h-dvh w-screen overflow-y-auto bg-[#06130b] text-[#f2f7f3] flex flex-col">
      {/* Compact Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#1d452c] bg-[#08190f]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onBack();
            }}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#2a5c3d] bg-[#0e2718] text-sm font-medium text-[#d5e8da] hover:bg-[#153823] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <div className="flex items-center gap-2.5">
            <TeamCrest nation={nation} size="md" />
            <div>
              <h1 className="font-display text-2xl font-bold tracking-wide leading-none text-white">
                {nation.name} Squad &amp; Tactics
              </h1>
              <p className="text-xs text-[#9bc2a7] mt-0.5 font-mono-tabular">
                Team Overall {overall} · {formation.name} · Sponsor: {activeSponsor.name} · {setup.remainingPoints} Training Pts Left
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onOpenTransferMarket && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onOpenTransferMarket();
              }}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-[#f6d66a]/55 bg-[#12311f] hover:bg-[#19442b] text-[#f6d66a] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              Buy / Sell Players
              <span className="inline-flex items-center gap-1 ml-1 px-2 py-0.5 rounded bg-[#08190f] font-mono-tabular text-xs">
                <Coins className="w-3 h-3" />
                {formatCurrency(treasury)}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onProceed();
            }}
            className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] text-sm font-bold transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            {primaryActionLabel}
          </button>
        </div>
      </header>

      {/* Main 2-Column Landscape Workspace */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 py-3 sm:py-4 grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left Column: Tactical Formation & Pitch Map */}
        <section className="sm:col-span-5 flex flex-col gap-4">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Tactical Formation
              </h2>
              <span className="text-xs text-[#9bc2a7]">Affects kickoff &amp; AI shape</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(FORMATIONS) as FormationId[]).map(fid => {
                const f = FORMATIONS[fid];
                const active = setup.formation === fid;
                return (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => handleSelectFormation(fid)}
                    className={`min-h-[44px] px-3 py-2.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'bg-[#17462a] border-[#55d480] text-white'
                        : 'bg-[#0b2013] border-[#214a31] text-[#b4d1bd] hover:border-[#397550]'
                    }`}
                  >
                    <div className="text-sm font-semibold whitespace-nowrap truncate">{f.name}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[#9bc2a7] mt-2 leading-relaxed">{formation.summary}</p>
          </div>

          {/* Official Team Shirt Sponsor Selector */}
          <div className="bg-[#0b2013] border border-[#214a31] rounded-xl p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="font-display text-lg font-bold tracking-wide text-white">
                Official Shirt Sponsor
              </h2>
              <span
                className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wide"
                style={{ backgroundColor: activeSponsor.badgeColor, color: activeSponsor.textColor }}
              >
                {activeSponsor.shortName}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SPONSORS.map(sp => {
                const active = activeSponsor.id === sp.id;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => handleSelectSponsor(sp.id)}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'bg-[#17462a] border-[#55d480] text-white'
                        : 'bg-[#08170e] border-[#1f442d] text-[#b4d1bd] hover:border-[#397550]'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{sp.name}</div>
                    <div className="text-[10px] text-[#83aa8f] truncate">{sp.tagline}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Starting XV Mini-Pitch */}
          <div className="bg-[#0b2013] border border-[#214a31] rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-white">
                Starting XV Map (Click player to inspect or swap)
              </span>
              {swapSourceIdx !== null && (
                <button
                  type="button"
                  onClick={() => setSwapSourceIdx(null)}
                  className="text-xs text-[#f6d66a] hover:underline whitespace-nowrap"
                >
                  Cancel Swap
                </button>
              )}
            </div>

            <div className="relative w-full aspect-[16/10] bg-[#1e6a32] rounded-lg border border-[#b9e2b4]/60 overflow-hidden">
              {/* Pitch Lines SVG */}
              <svg
                viewBox="0 0 400 250"
                className="absolute inset-0 w-full h-full pointer-events-none"
                aria-hidden="true"
              >
                <rect x="16" y="10" width="368" height="230" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.5" />
                <line x1="50" y1="10" x2="50" y2="240" stroke="rgba(255,255,255,0.75)" strokeWidth="2" />
                <line x1="350" y1="10" x2="350" y2="240" stroke="rgba(255,255,255,0.75)" strokeWidth="2" />
                <line x1="200" y1="10" x2="200" y2="240" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                <line x1="110" y1="10" x2="110" y2="240" stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />
                <line x1="290" y1="10" x2="290" y2="240" stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4" />
              </svg>

              {setup.squad.slice(0, 15).map((p, i) => {
                const offset = formation.offsets[i] || [100, 0];
                // Map engine coords (480 - offset[0], 270 + offset[1]) attacking right onto 0..100%
                const pctX = Math.max(8, Math.min(92, ((440 - offset[0] * 0.95) / 480) * 100));
                const pctY = Math.max(10, Math.min(90, ((270 + offset[1]) / 540) * 100));
                const isSelected = selectedIdx === i;
                const isSwapSource = swapSourceIdx === i;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handlePlayerClick(i)}
                    title={`#${p.slotNumber} ${p.name} (${p.position})`}
                    style={{
                      left: `${pctX}%`,
                      top: `${pctY}%`,
                      backgroundColor: nation.color,
                      color:
                        nation.color.toLowerCase() === '#ececec' ? '#111111' : '#ffffff'
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full font-mono-tabular text-[11px] font-bold flex items-center justify-center border-2 transition-transform ${
                      isSwapSource
                        ? 'border-[#f6d66a] scale-125 ring-2 ring-[#f6d66a]/60 z-20'
                        : isSelected
                        ? 'border-white scale-115 z-10 shadow-lg'
                        : 'border-[#08190f] hover:scale-110'
                    }`}
                  >
                    {p.slotNumber}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between mt-2.5 text-xs text-[#9bc2a7]">
              <span>Defending End</span>
              <span>Attacking Try Line →</span>
            </div>
          </div>

          {/* Selected Player Skill Training Panel */}
          <div className="bg-[#0b2013] border border-[#214a31] rounded-xl p-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#1b3d28]">
              <div>
                <div className="text-xs text-[#9bc2a7] font-mono-tabular">
                  #{selectedPlayer.slotNumber} · {selectedPlayer.position} · {selectedPlayer.unit}
                </div>
                <h3 className="font-display text-2xl font-bold text-white leading-tight mt-0.5">
                  {selectedPlayer.name}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSwapSourceIdx(swapSourceIdx === selectedIdx ? null : selectedIdx)}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                    swapSourceIdx === selectedIdx
                      ? 'bg-[#f6d66a] border-[#f6d66a] text-[#09150d]'
                      : 'bg-[#12311f] border-[#2b6240] text-[#dcefe2] hover:bg-[#19442b]'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  {swapSourceIdx === selectedIdx ? 'Pick Target' : 'Swap Slot'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between mt-3 mb-2">
              <span className="text-xs font-medium text-[#b4d1bd]">
                Training Camp Points Available:{' '}
                <strong className="font-mono-tabular text-[#65e58b]">
                  {setup.remainingPoints} / {TRAINING_POINTS_BUDGET}
                </strong>
              </span>
              <button
                type="button"
                onClick={handleResetTraining}
                className="inline-flex items-center gap-1 text-xs text-[#9bc2a7] hover:text-white transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>

            <div className="space-y-3 mt-3">
              {(
                [
                  { key: 'pace', label: 'Pace', hint: 'Sprint & breakaway speed' },
                  { key: 'power', label: 'Power', hint: 'Tackle win rate & stamina' },
                  { key: 'handling', label: 'Handling', hint: 'Pass zip & kick accuracy' }
                ] as const
              ).map(stat => {
                const val = getEffectiveAttr(selectedPlayer, stat.key);
                const bonus = selectedPlayer.bonusAttributes[stat.key];
                return (
                  <div key={stat.key} className="flex items-center gap-3">
                    <div className="w-28 shrink-0">
                      <div className="text-sm font-medium text-white">{stat.label}</div>
                      <div className="text-[11px] text-[#83aa8f]">{stat.hint}</div>
                    </div>

                    <div className="flex-1 h-2.5 bg-[#153421] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#45c470] transition-all duration-150"
                        style={{ width: `${val}%` }}
                      />
                    </div>

                    <div className="w-12 text-right font-mono-tabular text-sm font-bold text-white">
                      {val}
                      {bonus > 0 && (
                        <span className="text-[#65e58b] text-xs ml-0.5">+{bonus}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleAdjustSkill(stat.key, -1)}
                        disabled={bonus <= 0}
                        aria-label={`Decrease ${stat.label}`}
                        className="w-9 h-9 rounded-md border border-[#29593b] bg-[#10291a] text-white font-bold disabled:opacity-35 hover:bg-[#193e28] transition-colors"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustSkill(stat.key, 1)}
                        disabled={setup.remainingPoints <= 0 || val >= 99}
                        aria-label={`Increase ${stat.label}`}
                        className="w-9 h-9 rounded-md border border-[#29593b] bg-[#10291a] text-white font-bold disabled:opacity-35 hover:bg-[#193e28] transition-colors"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Right Column: Starting XV & Bench Roster */}
        <section className="sm:col-span-7 bg-[#0b2013] border border-[#214a31] rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1b3d28]">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#65e58b]" />
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Matchday Squad Roster
              </h2>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#07150c] rounded-lg border border-[#1d432b]">
              <button
                type="button"
                onClick={() => setRosterTab('starters')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  rosterTab === 'starters'
                    ? 'bg-[#1a4e2f] text-white'
                    : 'text-[#9bc2a7] hover:text-white'
                }`}
              >
                Starting XV (1–15)
              </button>
              <button
                type="button"
                onClick={() => setRosterTab('reserves')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  rosterTab === 'reserves'
                    ? 'bg-[#1a4e2f] text-white'
                    : 'text-[#9bc2a7] hover:text-white'
                }`}
              >
                Reserves (16–20)
              </button>
            </div>
          </div>

          {swapSourceIdx !== null && (
            <div className="mt-3 px-3 py-2 rounded-lg bg-[#233a18] border border-[#f6d66a]/60 text-xs text-[#f6d66a] flex items-center justify-between">
              <span>
                Swapping <strong>#{setup.squad[swapSourceIdx].slotNumber} {setup.squad[swapSourceIdx].name}</strong> — click any player below (switch tabs to swap with reserves).
              </span>
              <button
                type="button"
                onClick={() => setSwapSourceIdx(null)}
                className="underline ml-3 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-[11px] text-[#83aa8f] border-b border-[#193824]">
                  <th className="py-2 pr-2 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Player</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 px-2 font-medium text-right">PAC</th>
                  <th className="py-2 px-2 font-medium text-right">PWR</th>
                  <th className="py-2 px-2 font-medium text-right">HND</th>
                  <th className="py-2 pl-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#15301f] text-sm">
                {visiblePlayers.map(({ player, index }) => {
                  const isSel = selectedIdx === index;
                  const isSwap = swapSourceIdx === index;
                  const pac = getEffectiveAttr(player, 'pace');
                  const pwr = getEffectiveAttr(player, 'power');
                  const hnd = getEffectiveAttr(player, 'handling');

                  return (
                    <tr
                      key={player.id}
                      onClick={() => handlePlayerClick(index)}
                      className={`cursor-pointer transition-colors ${
                        isSwap
                          ? 'bg-[#2a3919]'
                          : isSel
                          ? 'bg-[#133822]'
                          : 'hover:bg-[#0f2919]'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-mono-tabular font-bold text-[#f6d66a]">
                        {player.slotNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-white whitespace-nowrap">
                        {player.name}
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[#9bc2a7] whitespace-nowrap">
                        {player.position}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-xs text-[#dcefe2]">
                        {pac}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-xs text-[#dcefe2]">
                        {pwr}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-tabular text-xs text-[#dcefe2]">
                        {hnd}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            if (swapSourceIdx !== null && swapSourceIdx !== index) {
                              handlePlayerClick(index);
                            } else {
                              setSelectedIdx(index);
                              setSwapSourceIdx(swapSourceIdx === index ? null : index);
                            }
                          }}
                          className="min-h-[32px] px-2.5 py-1 rounded border border-[#2a5c3d] bg-[#0e2618] hover:bg-[#184229] text-xs font-medium text-[#d5e8da] whitespace-nowrap"
                        >
                          {swapSourceIdx !== null && swapSourceIdx !== index
                            ? 'Place Here'
                            : isSwap
                            ? 'Selected'
                            : 'Swap'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
};
