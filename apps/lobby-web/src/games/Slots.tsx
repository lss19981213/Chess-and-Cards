import { useState } from 'react';
import { audio } from '../audio';
import { DEALER_MAIN } from '../assets';

type SlotSymbol =
  | '777'
  | 'WATERMELON'
  | 'GRAPE'
  | 'ORANGE'
  | 'LEMON'
  | 'CHERRY';

interface PaylineWin {
  lineIndex: number;
  symbol: SlotSymbol;
  count: number;
  payout: number;
  tier?: 'jackpot' | 'small';
}

interface SpinResult {
  playerId: string;
  grid: SlotSymbol[][];
  totalBet: number;
  totalWin: number;
  wins: PaylineWin[];
  jackpotHit: boolean;
}

interface SlotsSnapshot {
  phase: string;
  grid: SlotSymbol[][];
  lastSpin: SpinResult | null;
  jackpot: number;
  history: SpinResult[];
}

interface Props {
  snapshot: Record<string, unknown> | null;
  myId: string;
  status: string;
  balance: number;
  onSpin: (betPerLine: number, lines: number) => void;
}

const SYMBOL_DISPLAY: Record<SlotSymbol, { icon: string; label: string; color: string }> = {
  '777': { icon: '7️⃣', label: '777大奖', color: '#ffd700' },
  WATERMELON: { icon: '🍉', label: '西瓜', color: '#10b981' },
  GRAPE: { icon: '🍇', label: '葡萄', color: '#a855f7' },
  ORANGE: { icon: '🍊', label: '橙子', color: '#f97316' },
  LEMON: { icon: '🍋', label: '柠檬', color: '#eab308' },
  CHERRY: { icon: '🍒', label: '樱桃', color: '#ec4899' },
};

const BET_PRESETS = [10, 50, 100, 500, 1000, 5000];

export function Slots({ snapshot, myId: _myId, status: _status, balance, onSpin }: Props) {
  const data = snapshot as unknown as SlotsSnapshot | undefined;
  const [bet, setBet] = useState(100);
  const [spinning, setSpinning] = useState(false);

  const canSpin = balance >= bet && !spinning;

  const currentGrid: SlotSymbol[][] =
    data?.grid && data.grid.length === 3
      ? data.grid
      : [
          ['CHERRY', '777', 'LEMON'],
          ['GRAPE', 'WATERMELON', 'ORANGE'],
          ['LEMON', '777', 'CHERRY'],
        ];

  const handleStartSpin = () => {
    if (!canSpin) return;
    setSpinning(true);
    audio.play('chip_clack');
    onSpin(bet, 1);

    setTimeout(() => {
      setSpinning(false);
      if (data?.lastSpin && data.lastSpin.totalWin > 0) {
        audio.play('win');
      }
    }, 850);
  };

  return (
    <div className="lobby-game slots-game">
      <div className="lobby-game__main">
        <div className="slots-jackpot-header">
          <span className="jackpot-tag">经典三列水果 777 老虎机</span>
          <div className="jackpot-counter">
            7️⃣ 777 超级大奖 · {(bet * 100).toLocaleString()}
          </div>
        </div>

        <div className="table-dealer-host">
          <div className="dealer-mini-portrait">
            <img src={DEALER_MAIN} alt="荷官艾莉丝" draggable={false} />
          </div>
          <div className="dealer-text-badge">
            <span className="dealer-title">荷官·艾莉丝</span>
            <span className="dealer-action">
              {spinning ? '三列极速转动中！' : '中间一排 777 赢超级大奖，三同水果赢小奖'}
            </span>
          </div>
        </div>

        <div className="slots-cabinet">
          <div className="slots-marquee">
            <span className="marquee-bulb">●</span>
            <span className="marquee-title">★ 777 LUCKY FRUITS ★</span>
            <span className="marquee-bulb">●</span>
          </div>

          <div className="slots-reels-container slots-reels-container--3col">
            {currentGrid.map((col, colIdx) => (
              <div key={colIdx} className={`slots-reel ${spinning ? 'is-spinning' : ''}`}>
                {col.map((sym, rowIdx) => {
                  const info = SYMBOL_DISPLAY[sym] ?? { icon: '❓', label: sym, color: '#fff' };
                  return (
                    <div
                      key={rowIdx}
                      className={`slots-symbol-cell ${rowIdx === 1 ? 'is-center-row' : 'is-edge-row'}`}
                      style={{ borderColor: rowIdx === 1 ? info.color : 'rgba(255,255,255,0.08)' }}
                    >
                      <span className="symbol-icon">{info.icon}</span>
                      <span className="symbol-label" style={{ color: info.color }}>{info.label}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="slots-win-bar">
            {data?.lastSpin && data.lastSpin.totalWin > 0 ? (
              <div className="slots-win-alert">
                {data.lastSpin.jackpotHit ? '🎆 777 超级大奖！' : '🍀 水果小奖！'} 赢得{' '}
                <strong>+{data.lastSpin.totalWin.toLocaleString()}</strong> 筹码！
              </div>
            ) : (
              <span className="slots-prompt-text">
                777 三连超级大奖 ×100 · 相同水果三连小奖 ×3~×10
              </span>
            )}
          </div>
        </div>

        <div className="slots-controls">
          <div className="slots-chips-selector">
            <span className="controls-label">押注:</span>
            {BET_PRESETS.map((val) => (
              <button
                key={val}
                type="button"
                className={`chip-btn ${bet === val ? 'is-active' : ''}`}
                onClick={() => {
                  audio.play('click');
                  setBet(val);
                }}
              >
                <span>{val >= 1000 ? `${val / 1000}K` : val}</span>
              </button>
            ))}
          </div>

          <div className="slots-actions-row">
            <button
              type="button"
              className={`spin-btn-lever ${spinning ? 'is-spinning' : ''}`}
              disabled={!canSpin}
              onClick={handleStartSpin}
            >
              {spinning ? '🎰 转动中…' : `🎰 SPIN · 押 ${bet}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Slots;
