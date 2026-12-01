import React, { useState } from 'react';
import { ArrowLeftRight, Coins, RefreshCw, ShoppingBag, Tag, X } from 'lucide-react';
import {
  Nation,
  SquadPlayer,
  TeamSetupConfig,
  getEffectiveAttr
} from '../data/nations';
import {
  MarketPlayer,
  SCOUT_REFRESH_COST,
  createAcademyReplacement,
  formatCurrency,
  getPlayerOverall,
  getPlayerSellValue
} from '../data/economy';
import { soundEngine } from '../audio/soundEngine';
import { TeamCrest } from './TeamCrest';

interface TransferMarketModalProps {
  nation: Nation;
  setup: TeamSetupConfig;
  treasury: number;
  marketPool: MarketPlayer[];
  onBuyPlayer: (marketPlayer: MarketPlayer, replaceIndex: number) => void;
  onSellPlayer: (squadIndex: number) => void;
  onScoutMarket: () => void;
  onClose: () => void;
}

export const TransferMarketModal: React.FC<TransferMarketModalProps> = ({
  nation,
  setup,
  treasury,
  marketPool,
  onBuyPlayer,
  onSellPlayer,
  onScoutMarket,
  onClose
}) => {
  const [tab, setTab] = useState<'buy' | 'sell'>('buy');
  const [unitFilter, setUnitFilter] = useState<'ALL' | 'Forward' | 'Back'>('ALL');
  const [selectedBuy, setSelectedBuy] = useState<MarketPlayer | null>(null);
  const [replaceIndex, setReplaceIndex] = useState<number>(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const division = nation.division || 'international';

  const filteredMarket = marketPool.filter(mp =>
    unitFilter === 'ALL' ? true : mp.unit === unitFilter
  );

  const handleOpenBuyConfirm = (mp: MarketPlayer) => {
    soundEngine.playClick();
    // Pre-select the matching positional slot (1..15 -> index 0..14)
    const defaultIdx = Math.max(0, Math.min(setup.squad.length - 1, mp.preferredSlot - 1));
    setReplaceIndex(defaultIdx);
    setSelectedBuy(mp);
  };

  const handleConfirmPurchase = () => {
    if (!selectedBuy) return;
    if (treasury < selectedBuy.askingPrice) {
      setFeedback(`Need ${formatCurrency(selectedBuy.askingPrice - treasury)} more to sign ${selectedBuy.name}.`);
      return;
    }
    soundEngine.playCashRegister();
    onBuyPlayer(selectedBuy, replaceIndex);
    setFeedback(`Signed ${selectedBuy.name} (#${setup.squad[replaceIndex].slotNumber}) for ${formatCurrency(selectedBuy.askingPrice)}!`);
    setSelectedBuy(null);
  };

  const handleSellClick = (idx: number, player: SquadPlayer) => {
    const sellPrice = getPlayerSellValue(player, division);
    soundEngine.playCashRegister();
    const academyCover = createAcademyReplacement(player, idx);
    onSellPlayer(idx);
    setFeedback(
      `Sold ${player.name} for +${formatCurrency(sellPrice)}! ${academyCover.name} called up as cover.`
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#040e08]/88 flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[90dvh] rounded-2xl border border-[#2d6240] bg-[#081a10] text-[#f2f7f3] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#1d452c] bg-[#0a2114]">
          <div className="flex items-center gap-3">
            <TeamCrest nation={nation} size="md" />
            <div>
              <h2 className="font-display text-2xl font-bold text-white leading-none">
                {nation.name} Transfer Market
              </h2>
              <p className="text-xs text-[#9bc2a7] mt-1">
                Buy star signings or sell squad players to grow your rugby treasury
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#f6d66a]/50 bg-[#122e1d] text-sm font-mono-tabular font-bold text-[#f6d66a]">
              <Coins className="w-4 h-4" />
              <span>{formatCurrency(treasury)}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onClose();
              }}
              aria-label="Close Transfer Market"
              className="w-9 h-9 rounded-lg border border-[#2a5c3d] bg-[#0e2718] hover:bg-[#163a25] text-[#cde4d4] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Sub-Toolbar */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-[#193b26] bg-[#07160d]">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0b2013] border border-[#224b32]">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setTab('buy');
                setSelectedBuy(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
                tab === 'buy'
                  ? 'bg-[#3dc46c] text-[#041209]'
                  : 'text-[#9bc2a7] hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Buy Players ({marketPool.length})
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setTab('sell');
                setSelectedBuy(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
                tab === 'sell'
                  ? 'bg-[#f6d66a] text-[#08170e]'
                  : 'text-[#9bc2a7] hover:text-white'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              Sell Squad Players
            </button>
          </div>

          {tab === 'buy' && (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0b2013] border border-[#224b32]">
                {(['ALL', 'Forward', 'Back'] as const).map(u => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnitFilter(u)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                      unitFilter === u
                        ? 'bg-[#1a4e2f] text-white'
                        : 'text-[#9bc2a7] hover:text-white'
                    }`}
                  >
                    {u === 'ALL' ? 'All Roles' : `${u}s`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={treasury < SCOUT_REFRESH_COST}
                onClick={() => {
                  soundEngine.playClick();
                  onScoutMarket();
                  setFeedback(`Scouted fresh prospects across Africa (-${formatCurrency(SCOUT_REFRESH_COST)})`);
                }}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-lg border border-[#2d6240] bg-[#102d1c] hover:bg-[#174129] disabled:opacity-40 text-xs font-semibold text-[#cde4d4] whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#65e58b]" />
                Scout New ({formatCurrency(SCOUT_REFRESH_COST)})
              </button>
            </div>
          )}
        </div>

        {feedback && (
          <div className="shrink-0 mx-5 mt-3 px-3.5 py-2 rounded-lg bg-[#123822] border border-[#45c470]/60 text-xs font-medium text-[#d8f7e1] flex items-center justify-between gap-2">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[#9bc2a7] hover:text-white text-[11px]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Slot Assignment Overlay when buying */}
        {selectedBuy && (
          <div className="shrink-0 mx-5 mt-3 p-4 rounded-xl bg-[#102d1c] border border-[#f6d66a]/60 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#f6d66a]">
                  Confirm Signing · {selectedBuy.nationalityFlag} {selectedBuy.name} ({selectedBuy.position})
                </div>
                <div className="text-xs text-[#b9d6c2] mt-0.5">
                  Select which squad slot on {nation.name} this signing takes over (displaced player enters free agency):
                </div>
              </div>
              <div className="font-mono-tabular text-base font-extrabold text-[#f6d66a]">
                Fee: {formatCurrency(selectedBuy.askingPrice)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={replaceIndex}
                onChange={e => setReplaceIndex(Number(e.target.value))}
                className="flex-1 min-w-[220px] min-h-[40px] px-3 py-2 rounded-lg bg-[#081a10] border border-[#2d6240] text-xs text-white focus:outline-none focus:border-[#65e58b]"
              >
                {setup.squad.map((p, idx) => (
                  <option key={p.id} value={idx}>
                    #{p.slotNumber} {p.position} — Replacing {p.name} (OVR {getPlayerOverall(p)})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setSelectedBuy(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[#2d6240] bg-[#081a10] text-xs font-semibold text-[#cde4d4] hover:bg-[#122e1d]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={treasury < selectedBuy.askingPrice}
                onClick={handleConfirmPurchase}
                className="min-h-[40px] px-5 py-2 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] disabled:opacity-45 text-xs font-extrabold text-[#041209] inline-flex items-center gap-1.5"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Sign for {formatCurrency(selectedBuy.askingPrice)}
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'buy' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredMarket.map(mp => {
                const ovr = getPlayerOverall(mp);
                const canAfford = treasury >= mp.askingPrice;
                return (
                  <div
                    key={mp.id}
                    className="rounded-xl border border-[#214a31] bg-[#0b2013] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{mp.nationalityFlag}</span>
                        <span className="font-display text-lg font-bold text-white truncate">
                          {mp.name}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#163d26] text-[10px] font-mono-tabular font-bold text-[#65e58b]">
                          OVR {ovr}
                        </span>
                      </div>
                      <div className="text-xs text-[#9bc2a7] truncate">
                        #{mp.preferredSlot} {mp.position} · {mp.originLabel}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-[#cde4d4]">
                        <span>PAC {mp.baseAttributes.pace}</span>
                        <span>PWR {mp.baseAttributes.power}</span>
                        <span>HND {mp.baseAttributes.handling}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-1.5">
                      <div className="font-mono-tabular text-sm font-extrabold text-[#f6d66a]">
                        {formatCurrency(mp.askingPrice)}
                      </div>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleOpenBuyConfirm(mp)}
                        className="min-h-[34px] px-3.5 py-1.5 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] disabled:bg-[#173524] disabled:text-[#6b8e78] text-[#041209] text-xs font-bold transition-colors whitespace-nowrap"
                      >
                        {canAfford ? 'Buy Player' : 'Insufficient Funds'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-[11px] text-[#83aa8f] border-b border-[#193824]">
                    <th className="py-2 pr-2 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Player</th>
                    <th className="py-2 pr-3 font-medium">Role</th>
                    <th className="py-2 px-2 font-medium text-right">OVR</th>
                    <th className="py-2 px-2 font-medium text-right">PAC/PWR/HND</th>
                    <th className="py-2 pl-3 font-medium text-right">Transfer Sale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#15301f] text-sm">
                  {setup.squad.map((p, idx) => {
                    const ovr = getPlayerOverall(p);
                    const pac = getEffectiveAttr(p, 'pace');
                    const pwr = getEffectiveAttr(p, 'power');
                    const hnd = getEffectiveAttr(p, 'handling');
                    const sellVal = getPlayerSellValue(p, division);
                    const isAcademyCover = p.id.startsWith('acad_');
                    return (
                      <tr key={p.id} className="hover:bg-[#0f2919]">
                        <td className="py-2.5 pr-2 font-mono-tabular font-bold text-[#f6d66a]">
                          {p.slotNumber}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-white whitespace-nowrap">
                          {p.name}
                        </td>
                        <td className="py-2.5 pr-3 text-xs text-[#9bc2a7] whitespace-nowrap">
                          {p.position}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-tabular font-bold text-[#65e58b]">
                          {ovr}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-tabular text-xs text-[#dcefe2]">
                          {pac}/{pwr}/{hnd}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            disabled={isAcademyCover}
                            onClick={() => handleSellClick(idx, p)}
                            className="min-h-[32px] px-3 py-1 rounded-lg bg-[#f6d66a] hover:bg-[#fae187] disabled:bg-[#173524] disabled:text-[#6b8e78] text-[#08170e] text-xs font-bold transition-colors whitespace-nowrap"
                          >
                            {isAcademyCover ? 'Academy Cover' : `Sell +${formatCurrency(sellVal)}`}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
