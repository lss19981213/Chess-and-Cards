import { useEffect, useRef, useState } from 'react';
import { api, type SlotsSpinResponse, type User } from '../api';
import { audio } from '../audio';
import { Chip } from './Chip';

interface Props {
  user: User;
  onBalanceChange: (newBalance: number) => void;
  onUserUpdate?: (patch: Partial<User>) => void;
  onClose: () => void;
}

interface SymbolDef {
  id: string;
  name: string;
  icon: string;
  payout3: number;
  tier: 'jackpot' | 'fruit';
}

/** 经典三列单线老虎机：777 超级大奖 + 五种相同水果三连小奖 */
const SYMBOLS: SymbolDef[] = [
  { id: '777', name: '777大奖', icon: '7️⃣', payout3: 100, tier: 'jackpot' },
  { id: 'watermelon', name: '西瓜', icon: '🍉', payout3: 10, tier: 'fruit' },
  { id: 'grape', name: '葡萄', icon: '🍇', payout3: 8, tier: 'fruit' },
  { id: 'orange', name: '橙子', icon: '🍊', payout3: 6, tier: 'fruit' },
  { id: 'lemon', name: '柠檬', icon: '🍋', payout3: 5, tier: 'fruit' },
  { id: 'cherry', name: '樱桃', icon: '🍒', payout3: 3, tier: 'fruit' },
];

const BET_OPTIONS = [10, 50, 100, 500, 1000, 5000];
const PARTICLE_ICONS = ['🪙', '✨', '7️⃣', '🍉', '🍒'];

interface ParticleItem {
  id: number;
  left: number;
  delay: number;
  duration: number;
  size: number;
  icon: string;
}

export function LuxurySlotsModal({ user, onBalanceChange, onUserUpdate, onClose }: Props) {
  // 经典 3 列 × 3 行机械滚轮初始展示（中间一排默认为 7️⃣ 🍉 🍒 展示效果）
  const [reels, setReels] = useState<string[][]>([
    ['cherry', '777', 'lemon'],
    ['grape', 'watermelon', 'orange'],
    ['lemon', '777', 'cherry'],
  ]);

  const [spinning, setSpinning] = useState(false);
  const [reelSpinState, setReelSpinState] = useState<boolean[]>([false, false, false]);
  const [reelSlamState, setReelSlamState] = useState<boolean[]>([false, false, false]);
  // 默认 100 押注，新玩家初始 1000 欢乐豆即可直接点击 SPIN
  const [bet, setBet] = useState(100);
  const [lastWin, setLastWin] = useState(0);
  const [displayWin, setDisplayWin] = useState(0);
  const [lastXpGain, setLastXpGain] = useState(0);
  const [lastOutcome, setLastOutcome] = useState<{
    tier: 'jackpot' | 'small';
    symbolName: string;
    symbolIcon: string;
    multiplier: number;
  } | null>(null);
  const [levelUpBanner, setLevelUpBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasCenterWin, setHasCenterWin] = useState(false);
  const [celebration, setCelebration] = useState<'small' | 'jackpot' | null>(null);
  const [cabinetShake, setCabinetShake] = useState(false);
  const [showPaytable, setShowPaytable] = useState(false);
  const [coinParticles, setCoinParticles] = useState<ParticleItem[]>([]);

  const timersRef = useRef<number[]>([]);
  const spinAudioTimerRef = useRef<number | null>(null);
  const countRafRef = useRef<number | null>(null);
  const pendingSettlementRef = useRef<SlotsSpinResponse | null>(null);
  const onBalanceChangeRef = useRef(onBalanceChange);
  const onUserUpdateRef = useRef(onUserUpdate);

  onBalanceChangeRef.current = onBalanceChange;
  onUserUpdateRef.current = onUserUpdate;

  const maxJackpotPrize = bet * 100;

  // 组件卸载时清理定时器与动画帧，并同步未揭示完成的最新服务端钱包余额
  useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
      if (spinAudioTimerRef.current !== null) {
        window.clearInterval(spinAudioTimerRef.current);
        spinAudioTimerRef.current = null;
      }
      if (countRafRef.current !== null) {
        window.cancelAnimationFrame(countRafRef.current);
        countRafRef.current = null;
      }
      const pending = pendingSettlementRef.current;
      if (pending) {
        pendingSettlementRef.current = null;
        onBalanceChangeRef.current(pending.balance);
        onUserUpdateRef.current?.({
          balance: pending.balance,
          level: pending.level,
          xp: pending.xp,
          rewardedLevel: pending.rewardedLevel,
          totalTurnover: pending.totalTurnover,
        });
      }
    };
  }, []);

  const syncUserFromSpin = (res: SlotsSpinResponse) => {
    pendingSettlementRef.current = null;
    onBalanceChangeRef.current(res.balance);
    onUserUpdateRef.current?.({
      balance: res.balance,
      level: res.level,
      xp: res.xp,
      rewardedLevel: res.rewardedLevel,
      totalTurnover: res.totalTurnover,
    });
  };

  useEffect(() => {
    audio.setInGame(true);
    return () => audio.setInGame(false);
  }, []);

  const animateWinCounter = (target: number) => {
    if (countRafRef.current !== null) window.cancelAnimationFrame(countRafRef.current);
    if (target <= 0) {
      setDisplayWin(0);
      return;
    }
    const startAt = performance.now();
    const duration = Math.min(1100, Math.max(420, target > 10000 ? 1050 : 600));
    const step = (now: number) => {
      const progress = Math.min(1, (now - startAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayWin(Math.round(target * eased));
      if (progress < 1) {
        countRafRef.current = window.requestAnimationFrame(step);
      } else {
        setDisplayWin(target);
        countRafRef.current = null;
      }
    };
    countRafRef.current = window.requestAnimationFrame(step);
  };

  const handleSpin = async () => {
    if (spinning) return;
    if (user.balance < bet) {
      audio.play('alert');
      setErrorMsg('筹码不足，请降低押注或前往福利中心领取救济金');
      return;
    }

    setErrorMsg(null);
    setLevelUpBanner(null);
    setShowPaytable(false);
    setSpinning(true);
    setCelebration(null);
    setCabinetShake(false);
    setHasCenterWin(false);
    setLastWin(0);
    setDisplayWin(0);
    setLastOutcome(null);
    setCoinParticles([]);
    setReelSlamState([false, false, false]);
    setReelSpinState([true, true, true]);
    audio.play('chip_clack');

    let res: SlotsSpinResponse;
    try {
      res = await api.spinSlots(bet);
    } catch (err) {
      setSpinning(false);
      setReelSpinState([false, false, false]);
      audio.play('alert');
      setErrorMsg(err instanceof Error ? err.message : '摇奖结算失败，请重试');
      return;
    }

    pendingSettlementRef.current = res;
    onBalanceChange(Math.max(0, res.balance - res.winAmount));

    if (spinAudioTimerRef.current !== null) {
      window.clearInterval(spinAudioTimerRef.current);
    }
    spinAudioTimerRef.current = window.setInterval(() => {
      audio.play('slot_spin');
    }, 115);

    // 若前两列停在同一个 777 上，第 3 列略微延迟揭晓以增强经典老虎机悬念
    const teaseThird = res.reels[0]?.[1] === '777' && res.reels[1]?.[1] === '777';
    const stopDelays = [460, 720, teaseThird ? 1240 : 980];

    for (let c = 0; c < 3; c++) {
      const stopTimer = window.setTimeout(() => {
        setReels((prev) => {
          const next = [...prev];
          next[c] = res.reels[c] ?? prev[c]!;
          return next;
        });
        setReelSpinState((prev) => {
          const next = [...prev];
          next[c] = false;
          return next;
        });
        setReelSlamState((prev) => {
          const next = [...prev];
          next[c] = true;
          return next;
        });
        const clearSlam = window.setTimeout(() => {
          setReelSlamState((prev) => {
            const next = [...prev];
            next[c] = false;
            return next;
          });
        }, 260);
        timersRef.current.push(clearSlam);
        audio.play('slot_stop');

        if (c === 2) {
          if (spinAudioTimerRef.current !== null) {
            window.clearInterval(spinAudioTimerRef.current);
            spinAudioTimerRef.current = null;
          }
          const revealTimer = window.setTimeout(() => {
            revealResult(res);
          }, 200);
          timersRef.current.push(revealTimer);
        }
      }, stopDelays[c]);
      timersRef.current.push(stopTimer);
    }
  };

  const revealResult = (res: SlotsSpinResponse) => {
    setSpinning(false);
    syncUserFromSpin(res);
    setLastXpGain(res.totalBet);

    if (res.levelsGained > 0) {
      setLevelUpBanner(`🎉 恭喜升级至 Lv.${res.level}！可前往个人中心领取升级筹码！`);
    }

    if (res.winAmount > 0) {
      const centerId = res.winSymbol ?? res.reels[0]?.[1] ?? 'cherry';
      const def = SYMBOLS.find((s) => s.id === centerId) ?? SYMBOLS[SYMBOLS.length - 1]!;
      const tier: 'jackpot' | 'small' = res.isJackpot || centerId === '777' ? 'jackpot' : 'small';
      const mult = res.winMultiplier ?? (res.totalBet > 0 ? Math.round((res.winAmount / res.totalBet) * 100) / 100 : def.payout3);

      setLastWin(res.winAmount);
      setHasCenterWin(true);
      setLastOutcome({
        tier,
        symbolName: def.name,
        symbolIcon: def.icon,
        multiplier: mult,
      });
      animateWinCounter(res.winAmount);

      const particleCount = tier === 'jackpot' ? 56 : 24;
      const particles: ParticleItem[] = Array.from({ length: particleCount }).map((_, i) => ({
        id: Date.now() + i,
        left: Math.random() * 94 + 3,
        delay: Math.random() * 0.55,
        duration: 1.35 + Math.random() * 1.0,
        size: 20 + Math.floor(Math.random() * 14),
        icon: tier === 'jackpot' ? PARTICLE_ICONS[i % PARTICLE_ICONS.length]! : def.icon,
      }));
      setCoinParticles(particles);

      if (tier === 'jackpot') {
        setCelebration('jackpot');
        setCabinetShake(true);
        audio.play('slot_jackpot');
        const stopShake = window.setTimeout(() => setCabinetShake(false), 750);
        timersRef.current.push(stopShake);
      } else {
        setCelebration('small');
        audio.play('slot_win');
      }
    }
  };

  return (
    <div className="modal-mask slots-stage-mask" onClick={onClose} role="presentation">
      <div
        className={`luxury-slots-cabinet luxury-slots-cabinet--3reel ${spinning ? 'is-cabinet-spinning' : ''} ${celebration ? `has-win is-win-${celebration}` : ''} ${cabinetShake ? 'is-cabinet-shake' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部鎏金跑马灯标题栏 */}
        <div className="slots-marquee-header">
          <div className="slots-marquee-lights" aria-hidden="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <span key={i} className="light-bulb" style={{ animationDelay: `${i * 0.14}s` }} />
            ))}
          </div>

          <div className="slots-jackpot-board">
            <span className="jackpot-neon-title">🎰 经典三列水果 777 老虎机</span>
            <div className="jackpot-counter-digits">
              <span className="gold-coin-symbol">7️⃣</span>
              <span>777 超级大奖 · +{maxJackpotPrize.toLocaleString()}</span>
            </div>
          </div>

          <div className="slots-header-actions">
            <button
              type="button"
              className={`slots-paytable-btn ${showPaytable ? 'is-active' : ''}`}
              onClick={() => {
                audio.play('click');
                setShowPaytable((v) => !v);
              }}
              title="查看 777 与水果赔率"
            >
              📊 赔率
            </button>
            <button
              type="button"
              className="slots-close-btn"
              onClick={onClose}
              title="关闭老虎机"
            >
              ✕
            </button>
          </div>
        </div>

        {/* 彩灯条 */}
        <div className="slots-bulb-strip" aria-hidden="true">
          {Array.from({ length: 14 }).map((_, i) => (
            <span key={i} className="strip-led" style={{ animationDelay: `${(i % 5) * 0.15}s` }} />
          ))}
        </div>

        {errorMsg && <div className="slots-banner slots-banner--error">⚠️ {errorMsg}</div>}
        {levelUpBanner && <div className="slots-banner slots-banner--levelup">{levelUpBanner}</div>}

        {/* 经典 3 列滚轮视窗 */}
        <div className="slots-reels-stage">
          <div className="slots-stage-ambient" aria-hidden="true" />

          {/* 一眼看懂的简洁规则赔率条 */}
          <div className="slots-classic-legend" aria-label="中奖倍率速览">
            <span className="legend-pill is-jackpot">7️⃣×3 = 超级大奖 ×100</span>
            <span className="legend-pill">🍉×10</span>
            <span className="legend-pill">🍇×8</span>
            <span className="legend-pill">🍊×6</span>
            <span className="legend-pill">🍋×5</span>
            <span className="legend-pill">🍒×3</span>
          </div>

          <div className="slots-reels-frame-wrap">
            <div className="slots-reels-frame slots-reels-frame--3col">
              {/* 中间单线中奖指示框 */}
              <div className={`slots-center-payline-band ${hasCenterWin ? 'is-winning' : ''}`} aria-hidden="true">
                <span className="payline-arrow is-left">▶</span>
                <span className="payline-arrow is-right">◀</span>
              </div>

              {reels.map((col, colIdx) => {
                const isColSpinning = reelSpinState[colIdx];
                const isColSlam = reelSlamState[colIdx];
                return (
                  <div
                    key={colIdx}
                    className={`slots-reel-column ${isColSpinning ? 'is-spinning' : ''} ${isColSlam ? 'is-just-stopped' : ''}`}
                  >
                    {col.map((symId, rowIdx) => {
                      const sym = SYMBOLS.find((s) => s.id === symId) || SYMBOLS[0]!;
                      const isCenter = rowIdx === 1;
                      const isWinCell = hasCenterWin && isCenter;
                      return (
                        <div
                          key={rowIdx}
                          className={`slots-symbol-cell ${isCenter ? 'is-center-row' : 'is-edge-row'} tier-${sym.tier} ${isWinCell ? 'is-win-pulse' : ''}`}
                        >
                          <div className="symbol-halo" />
                          <span className="symbol-icon">{sym.icon}</span>
                          <span className="symbol-name">{sym.name}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {/* 命中中间主线时的金色激光线 */}
              {hasCenterWin && !spinning && (
                <svg
                  className="slots-paylines-svg"
                  viewBox="0 0 1000 360"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <line
                    x1="150"
                    y1="180"
                    x2="850"
                    y2="180"
                    stroke={lastOutcome?.tier === 'jackpot' ? '#ffd700' : '#4ade80'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    className="slots-payline-beam"
                  />
                  {[166, 500, 834].map((cx) => (
                    <circle
                      key={cx}
                      cx={cx}
                      cy={180}
                      r="11"
                      fill="#fff"
                      stroke={lastOutcome?.tier === 'jackpot' ? '#ffd700' : '#4ade80'}
                      strokeWidth="4"
                    />
                  ))}
                </svg>
              )}
            </div>

            <div className="slots-drum-gloss" aria-hidden="true" />
          </div>

          {/* 赔率表浮层 */}
          {showPaytable && (
            <div className="slots-paytable-overlay" onClick={() => setShowPaytable(false)}>
              <div className="slots-paytable-card" onClick={(e) => e.stopPropagation()}>
                <div className="paytable-head">
                  <h3>🎰 经典三列老虎机 · 中奖说明</h3>
                  <button type="button" onClick={() => setShowPaytable(false)}>✕</button>
                </div>
                <div className="paytable-grid">
                  {SYMBOLS.map((s) => (
                    <div key={s.id} className={`paytable-item tier-${s.tier}`}>
                      <span className="paytable-icon">{s.icon}</span>
                      <div className="paytable-info">
                        <strong>{s.name} × 3</strong>
                        <span>
                          {s.tier === 'jackpot' ? '🏆 超级大奖' : '🍀 水果小奖'} · <b>×{s.payout3} 倍</b>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="paytable-foot">
                  规则极简：3 列中间一排同时出现 <b>7️⃣7️⃣7️⃣</b> 即赢超级大奖（100 倍），出现任意 3 个相同水果即赢小奖（3～10 倍），押注 1:1 计入等级经验！
                </p>
              </div>
            </div>
          )}

          {/* 中奖庆典浮层（区分 777 超级大奖 vs 相同水果小奖） */}
          {celebration && lastOutcome && (
            <div
              className={`slots-win-overlay is-${celebration}`}
              onClick={() => setCelebration(null)}
              role="button"
              tabIndex={0}
              title="点击关闭继续游戏"
            >
              <div className="win-sunburst-rays" aria-hidden="true" />
              <div className="win-popup-card">
                <span className="win-stars">
                  {celebration === 'jackpot' ? '🏆 7️⃣ 7️⃣ 7️⃣ 🏆' : `${lastOutcome.symbolIcon} ${lastOutcome.symbolIcon} ${lastOutcome.symbolIcon}`}
                </span>
                <h2 className="win-title-text">
                  {celebration === 'jackpot' ? '🎆 777 超级大奖 🎆' : '🍀 水果小奖 · 三连命中'}
                </h2>
                <div className="win-coins-count">
                  +<b>{displayWin.toLocaleString()}</b>
                </div>
                <div className="win-meta-pills">
                  <span>{lastOutcome.symbolName} ×{lastOutcome.multiplier}</span>
                  <span>+{lastXpGain.toLocaleString()} 经验</span>
                </div>
                <span className="win-congrats-sub">已即时入账 · 点击任意处继续</span>
              </div>
            </div>
          )}
        </div>

        {/* 状态指示栏 */}
        <div className="slots-status-bar">
          <div className="status-metric">
            <span className="metric-label">玩法规则</span>
            <span className="metric-val">三列中间单线</span>
          </div>
          <div className="status-metric metric--win">
            <span className="metric-label">本局赢得</span>
            <span className="metric-val">
              {lastWin > 0 ? (
                <>
                  <Chip size={15} /> +{displayWin.toLocaleString()}
                </>
              ) : (
                '--'
              )}
            </span>
          </div>
          <div className="status-metric">
            <span className="metric-label">等级经验</span>
            <span className="metric-val metric-val--xp">
              Lv.{user.level ?? 1}
              {lastXpGain > 0 ? ` (+${lastXpGain.toLocaleString()} XP)` : ''}
            </span>
          </div>
          <div className="status-metric">
            <span className="metric-label">我的筹码</span>
            <span className="metric-val metric-val--balance">
              <Chip size={15} /> {user.balance.toLocaleString()}
            </span>
          </div>
        </div>

        {/* 极简控制台：单局筹码 + 最高押注 + SPIN */}
        <div className="slots-control-dashboard">
          <div className="ctrl-group">
            <span className="ctrl-label">选择本局押注</span>
            <div className="ctrl-btn-group">
              {BET_OPTIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`btn-ctrl-pill ${bet === v ? 'is-active' : ''}`}
                  disabled={spinning}
                  onClick={() => {
                    audio.play('click');
                    setBet(v);
                  }}
                >
                  {v >= 1000 ? `${v / 1000}K` : v}
                </button>
              ))}
            </div>
          </div>

          <div className="ctrl-group ctrl-group--total">
            <span className="ctrl-label">本局投入</span>
            <div className="total-bet-val">
              <Chip size={16} />
              <b>{bet.toLocaleString()}</b>
            </div>
          </div>

          <button
            type="button"
            className="btn-slots-secondary"
            disabled={spinning || user.balance < 10}
            onClick={() => {
              audio.play('click');
              const affordable = [...BET_OPTIONS].reverse().find((v) => v <= user.balance) ?? 10;
              setBet(affordable);
            }}
          >
            🔥 最大可押
          </button>

          <button
            type="button"
            className={`btn-slots-spin ${spinning ? 'is-spinning' : ''}`}
            disabled={spinning || user.balance < bet}
            onClick={handleSpin}
          >
            <span className="spin-text">{spinning ? '转动中…' : `🎰 SPIN · 押 ${bet}`}</span>
            <span className="spin-sub">777 超级大奖 {maxJackpotPrize.toLocaleString()}</span>
          </button>
        </div>

        {/* 金币水果雨特效 */}
        {coinParticles.length > 0 && (
          <div className="slots-coin-rain-fx">
            {coinParticles.map((p) => (
              <span
                key={p.id}
                className="slots-falling-coin"
                style={{
                  left: `${p.left}%`,
                  animationDelay: `${p.delay}s`,
                  animationDuration: `${p.duration}s`,
                  fontSize: `${p.size}px`,
                }}
              >
                {p.icon}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
