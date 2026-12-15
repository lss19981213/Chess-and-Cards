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
  /** 玩家当前可用余额（保留签名兼容各百人台传参） */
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
 * 百人玩法共用筹码与下注控制台（纯预设筹码点选，无自定义输入）：
 * - 电脑端：预设筹码按钮行 + 一键复投 / 清空下注 + 底注说明；
 * - 手机竖屏：精简当前筹码提示栏（当前注额 / 复投 / 清空）+ 单行横向顺滑筹码轨。
 */
export function LiveBetControls({
  amount,
  onAmountChange,
  minBet,
  balance: _balance,
  canBet,
  totalBet,
  onClearAll,
  canRepeatLast = false,
  onRepeatLast,
  hintText,
}: Props) {
  void _balance;

  return (
    <div className="bet-controls">
      {/* 手机竖屏快捷状态与复投/清空条（电脑端默认隐藏） */}
      <div className="bet-controls__mobile-bar">
        <span className="bet-current-pill">
          当前筹码 <strong>{amount.toLocaleString()}</strong>
        </span>
        {canBet && canRepeatLast && onRepeatLast && (
          <button type="button" className="bet-mini-tool is-repeat" onClick={onRepeatLast}>
            🔄 复投上局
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
            清空下注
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

      {/* 桌面端快捷操作与底注提示 */}
      <div className="bet-controls__extras">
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
        <span className="bet-controls__hint desktop-only-action">
          {hintText ?? `底注 ${minBet} · 点击筹码选择单注额`}
        </span>
      </div>
    </div>
  );
}
