import { useState } from 'react';
import { BET_PRESET_CHIPS, chipArt, chipTierClass, formatChipLabel } from '../chips';
import { audio } from '../audio';
import './live-bet-controls.css';

interface Props {
  /** 当前单注金额 */
  amount: number;
  /** 修改当前单注金额 */
  onAmountChange: (next: number) => void;
  /** 最低单注限制 */
  minBet: number;
  /** 玩家当前可用余额 */
  balance: number;
  /** 是否处于可下注阶段 */
  canBet: boolean;
  /** 我方本局累计已押总额（大于 0 时显示清空下注按钮） */
  totalBet: number;
  /** 清空全部下注 */
  onClearAll: () => void;
  /** 可选：一键复投上局 */
  canRepeatLast?: boolean;
  onRepeatLast?: () => void;
  /** 最低下注文案后缀 */
  hintText?: string;
}

/**
 * 百人玩法共用筹码与下注控制台：
 * - 电脑端保持筹码组 + 自定义输入框 + 清空下注；
 * - 手机竖屏下收敛成工具栏（当前注额 / ×2 / 自定义切换 / 复投 / 清空）+ 单行横向顺滑筹码轨，避免 3 行网格挤压牌桌空间。
 */
export function LiveBetControls({
  amount,
  onAmountChange,
  minBet,
  balance,
  canBet,
  totalBet,
  onClearAll,
  canRepeatLast = false,
  onRepeatLast,
  hintText,
}: Props) {
  const [customOpen, setCustomOpen] = useState(false);

  const handleDouble = () => {
    audio.play('click');
    const doubled = Math.max(minBet, amount * 2);
    const capped = balance >= minBet ? Math.min(doubled, balance) : doubled;
    onAmountChange(capped);
  };

  return (
    <div className="bet-controls">
      {/* 手机竖屏快捷操纵条（电脑端默认隐藏右侧自定义外框样式，仅显示紧凑工具） */}
      <div className="bet-controls__mobile-bar">
        <span className="bet-current-pill">
          当前筹码 <strong>{amount.toLocaleString()}</strong>
        </span>
        <button
          type="button"
          className="bet-mini-tool"
          onClick={handleDouble}
          title="将当前选中单注金额翻倍"
        >
          ×2 翻倍
        </button>
        <button
          type="button"
          className={`bet-mini-tool ${customOpen ? 'is-active' : ''}`}
          onClick={() => {
            audio.play('click');
            setCustomOpen((v) => !v);
          }}
        >
          ✏️ 自定义
        </button>
        {canBet && canRepeatLast && onRepeatLast && (
          <button type="button" className="bet-mini-tool is-repeat" onClick={onRepeatLast}>
            🔄 复投
          </button>
        )}
        {canBet && totalBet > 0 && (
          <button
            type="button"
            className="bet-mini-tool is-clear"
            onClick={() => {
              audio.play('poker_fold');
              onClearAll();
            }}
          >
            清空
          </button>
        )}
      </div>

      {/* 筹码档位单轨 / 网格 */}
      <div className="bet-controls__chips" role="group" aria-label="选择筹码面额">
        {BET_PRESET_CHIPS.map((value) => (
          <button
            key={value}
            type="button"
            className={`chip-btn ${chipTierClass(value)} ${amount === value ? 'is-active' : ''}`}
            onClick={() => {
              audio.play('click');
              onAmountChange(value);
            }}
          >
            <img src={chipArt(value)} alt="" />
            <span>{formatChipLabel(value)}</span>
          </button>
        ))}
      </div>

      {/* 桌面端 / 手机展开后的自定义输入与快捷操作 */}
      <div className={`bet-controls__extras ${customOpen ? 'is-custom-open' : ''}`}>
        {canBet && canRepeatLast && onRepeatLast && (
          <button type="button" className="dt-repeat-btn desktop-only-action" onClick={onRepeatLast}>
            🔄 复投上局
          </button>
        )}
        {canBet && totalBet > 0 && (
          <button
            type="button"
            className="ghost clear-bet-btn desktop-only-action"
            onClick={() => {
              audio.play('poker_fold');
              onClearAll();
            }}
          >
            清空下注
          </button>
        )}
        <div className={`bet-controls__custom ${customOpen ? 'is-mobile-visible' : ''}`}>
          <span>自定义</span>
          <input
            type="number"
            inputMode="numeric"
            min={minBet}
            step={10}
            value={amount}
            onChange={(event) => {
              const next = Number(event.target.value);
              onAmountChange(Number.isFinite(next) ? Math.max(0, Math.floor(next)) : 0);
            }}
            aria-label="自定义下注金额"
          />
          <span className="bet-controls__hint">{hintText ?? `底注 ${minBet} · 无上限自由下注`}</span>
        </div>
      </div>
    </div>
  );
}
