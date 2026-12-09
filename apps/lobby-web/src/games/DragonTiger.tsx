import { useEffect, useMemo, useRef, useState } from 'react';
import { BET_PRESET_CHIPS, chipArt, chipTierClass, formatChipLabel } from '../chips';
import { DEALER_MAIN } from '../assets';
import { audio } from '../audio';
import { TableEffects, type EffectTrigger } from '../components/TableEffects';
import { cnPointText, speakDealerQuote, speakDealerSequence, stopDealerSpeech } from '../speech';
import { cardArt, cardLabel, isRedCard, type CardView } from './cards';
import { usePhaseCountdown } from './usePhaseCountdown';
import './dragontiger.css';

interface SideView {
  points: number | null;
  card: CardView | null;
}

interface HistoryRow {
  round: number;
  dragonPoints: number;
  dragonSuit: string;
  tigerPoints: number;
  tigerSuit: string;
  outcome: 'dragon' | 'tiger' | 'tie';
  suitedTie?: boolean;
}

interface DragonTigerSnapshot {
  phase: 'bet' | 'reveal' | 'idle';
  round: number;
  remainMs: number;
  phaseDurationMs: number;
  dragon: SideView;
  tiger: SideView;
  outcome: 'dragon' | 'tiger' | 'tie' | null;
  suitedTie?: boolean;
  myBet: Record<string, number>;
  zoneTotals: Record<string, number>;
  myStreak: number;
  results: Array<{ playerId: string; nickname: string; delta: number; detail: string }>;
  history: HistoryRow[];
  limits: { min: number; max: number; total: number };
}

interface Props {
  snapshot: Record<string, unknown> | null;
  myId: string;
  status: string;
  balance: number;
  onBet: (area: string, amount: number) => void;
  onClear: (area?: string) => void;
}

const PRESET = BET_PRESET_CHIPS;

const PRIMARY_ZONES: Array<{ key: string; label: string; odds: string; sub: string; cls: string }> = [
  { key: 'dragon', label: '🐉 龙', odds: '1 : 1', sub: '和局退50%', cls: 'dt-zone--dragon' },
  { key: 'tie', label: '☯️ 和', odds: '1 : 8', sub: '龙虎同点', cls: 'dt-zone--tie' },
  { key: 'suited_tie', label: '👑 同花和', odds: '1 : 50', sub: '同点同花色', cls: 'dt-zone--suited' },
  { key: 'tiger', label: '🐯 虎', odds: '1 : 1', sub: '和局退50%', cls: 'dt-zone--tiger' },
];

const SIDE_ZONES: Array<{ key: string; label: string; odds: string; sub: string }> = [
  { key: 'dragon_big', label: '龙大 (8-K)', odds: '1 : 1', sub: '开7通杀' },
  { key: 'dragon_small', label: '龙小 (A-6)', odds: '1 : 1', sub: '开7通杀' },
  { key: 'tiger_big', label: '虎大 (8-K)', odds: '1 : 1', sub: '开7通杀' },
  { key: 'tiger_small', label: '虎小 (A-6)', odds: '1 : 1', sub: '开7通杀' },
];

const BET_CALL_QUOTES = [
  '龙虎斗一牌定胜负，请各位老板下注！',
  '买定离手喔，龙虎相争押哪一边？',
  '押龙押虎和局退半，同花和一赔五十喔！',
];

const SUIT_ICON: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };

function dtPointName(pts: number | null): string {
  if (pts === null) return '—';
  if (pts === 1) return 'A (1点)';
  if (pts === 11) return 'J (11点)';
  if (pts === 12) return 'Q (12点)';
  if (pts === 13) return 'K (13点)';
  return `${pts} 点`;
}

function dtCompactRank(pts: number): string {
  if (pts === 1) return 'A';
  if (pts === 11) return 'J';
  if (pts === 12) return 'Q';
  if (pts === 13) return 'K';
  return String(pts);
}

/** 3D 翻牌单张组件 */
function FighterCard({
  card,
  revealed,
  side,
  pts,
  isWinner,
  isLoser,
  isFocusing,
}: {
  card: CardView | null;
  revealed: boolean;
  side: 'dragon' | 'tiger';
  pts: number | null;
  isWinner: boolean;
  isLoser: boolean;
  isFocusing: boolean;
}) {
  const showFront = revealed && Boolean(card);
  return (
    <div
      className={`dt-fighter dt-fighter--${side} ${isWinner ? 'is-winner' : ''} ${
        isLoser ? 'is-loser' : ''
      } ${isFocusing ? 'is-focus' : ''}`}
    >
      <div className="dt-fighter__info">
        <div className={`dt-totem-badge is-${side}`}>{side === 'dragon' ? '🐉' : '🐯'}</div>
        <span className="dt-fighter__name">{side === 'dragon' ? '龙' : '虎'}</span>
        <span className={`dt-fighter__pts ${showFront ? 'is-revealed' : ''}`}>
          {showFront ? dtPointName(pts) : '待揭牌'}
        </span>
      </div>

      <div className="dt-card-perspective">
        <div className={`dt-card-3d ${showFront ? 'is-flipped' : ''}`}>
          <div className="dt-card-face dt-card-face--back">
            <img src={cardArt('back')} alt="暗牌" draggable={false} />
          </div>
          <div className={`dt-card-face dt-card-face--front ${card && isRedCard(card) ? 'is-red' : ''}`}>
            {card && <img src={cardArt(card.id)} alt={cardLabel(card)} draggable={false} />}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DragonTiger({ snapshot, myId, status, balance, onBet, onClear }: Props) {
  const data = snapshot as unknown as DragonTigerSnapshot | undefined;
  /** 开牌步骤：0=暗牌, 1=亮龙牌, 2=亮虎牌, 3=龙虎碰撞胜负结算 */
  const [revealStep, setRevealStep] = useState<number>(0);
  const [amount, setAmount] = useState<number>(100);
  const [fxTrigger, setFxTrigger] = useState<EffectTrigger | null>(null);
  const [centerBanner, setCenterBanner] = useState<{ id: number; kind: string; text: string; sub?: string } | null>(
    null,
  );
  const [lastBetSnapshot, setLastBetSnapshot] = useState<Record<string, number> | null>(null);

  const lastPhaseKeyRef = useRef<string>('');
  const betQuoteIdxRef = useRef<number>(0);
  const cancelSeqRef = useRef<(() => void) | null>(null);
  const bannerIdRef = useRef<number>(1);
  const bannerTimerRef = useRef<number | null>(null);
  const currentBetRef = useRef<Record<string, number>>({});

  useEffect(() => {
    return () => {
      cancelSeqRef.current?.();
      stopDealerSpeech();
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  // 记录本局下注用于下一局「复投上局」
  useEffect(() => {
    if (!data?.myBet) return;
    const total = Object.values(data.myBet).reduce((s, v) => s + (v ?? 0), 0);
    if (data.phase === 'bet' && total > 0) {
      currentBetRef.current = { ...data.myBet };
    }
  }, [data?.phase, data?.myBet]);

  // 下注阶段荷官热场播报
  useEffect(() => {
    if (data?.phase !== 'bet' || status !== 'playing') return;
    const speakNext = () => {
      if (!audio.sfxOn) return;
      const line = BET_CALL_QUOTES[betQuoteIdxRef.current % BET_CALL_QUOTES.length]!;
      betQuoteIdxRef.current += 1;
      speakDealerQuote(line);
    };
    const t0 = window.setTimeout(speakNext, 750);
    const timer = window.setInterval(speakNext, 7600);
    return () => {
      window.clearTimeout(t0);
      window.clearInterval(timer);
    };
  }, [data?.phase, data?.round, status]);

  // 开牌三段式动画 + 语音 + 特效联动
  useEffect(() => {
    if (!data) return;
    const key = `${data.round}:${data.phase}`;
    if (key === lastPhaseKeyRef.current) return;
    lastPhaseKeyRef.current = key;

    const showBanner = (kind: string, text: string, sub?: string, ms = 2000) => {
      const id = bannerIdRef.current++;
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      setCenterBanner({ id, kind, text, sub });
      bannerTimerRef.current = window.setTimeout(() => {
        setCenterBanner((cur) => (cur?.id === id ? null : cur));
      }, ms);
    };

    if (data.phase === 'bet') {
      cancelSeqRef.current?.();
      cancelSeqRef.current = null;
      setRevealStep(0);
      if (Object.values(currentBetRef.current).some((v) => v > 0)) {
        setLastBetSnapshot({ ...currentBetRef.current });
      }
      currentBetRef.current = {};
      if (data.round > 0) audio.play('poker_deal');
      return;
    }

    if (data.phase === 'idle') {
      setRevealStep(3);
      return;
    }

    if (data.phase === 'reveal') {
      cancelSeqRef.current?.();
      setRevealStep(0);

      const dp = data.dragon.points ?? 0;
      const tp = data.tiger.points ?? 0;
      const outcome = data.outcome ?? (dp > tp ? 'dragon' : tp > dp ? 'tiger' : 'tie');
      const isSuited = Boolean(data.suitedTie);
      const myRow = data.results.find((r) => r.playerId === myId);
      const outcomeVoice =
        outcome === 'dragon'
          ? '龙胜！'
          : outcome === 'tiger'
            ? '虎胜！'
            : isSuited
              ? '同花和五十倍大奖！'
              : '和局，龙虎退一半！';

      cancelSeqRef.current = speakDealerSequence(
        [
          {
            text: `龙，${cnPointText(dp)}点`,
            onStart: () => {
              setRevealStep(1);
              audio.play('poker_deal');
              showBanner('deal', `🐉 龙开牌 · ${dtPointName(dp)}`, undefined, 1400);
            },
            delayAfterMs: 320,
          },
          {
            text: `虎，${cnPointText(tp)}点`,
            onStart: () => {
              setRevealStep(2);
              audio.play('poker_deal');
              showBanner('street', `🐯 虎开牌 · ${dtPointName(tp)}`, undefined, 1400);
            },
            delayAfterMs: 360,
          },
          {
            text: outcomeVoice,
            onStart: () => {
              setRevealStep(3);
              if (isSuited) {
                audio.play('jackpot');
                audio.play('coin_stream');
                setFxTrigger({ id: String(Date.now()), type: 'jackpot' });
              } else {
                setFxTrigger({
                  id: String(Date.now()),
                  type: outcome === 'tie' ? 'shunzi' : 'allin',
                  text: outcome === 'dragon' ? '🐉 龙腾胜出' : outcome === 'tiger' ? '🐯 猛虎夺魁' : '☯️ 龙虎和局',
                });
                if (myRow && myRow.delta > 0) {
                  audio.play('win');
                  audio.play('coin_stream');
                } else if (myRow && myRow.delta < 0) {
                  audio.play('lose');
                } else {
                  audio.play('dice_open');
                }
              }

              const title = isSuited
                ? `👑 同花和大奖 1:50！（${dtCompactRank(dp)} vs ${dtCompactRank(tp)}）`
                : outcome === 'dragon'
                  ? `🐉 龙胜！（${dtCompactRank(dp)} > ${dtCompactRank(tp)}）`
                  : outcome === 'tiger'
                    ? `🐯 虎胜！（${dtCompactRank(tp)} > ${dtCompactRank(dp)}）`
                    : `☯️ 和局！（${dtCompactRank(dp)} = ${dtCompactRank(tp)} · 龙虎退半）`;

              const sub =
                myRow && myRow.delta !== 0
                  ? myRow.delta > 0
                    ? `恭喜斩获 +${myRow.delta.toLocaleString()} 欢乐豆`
                    : `本局结算 ${myRow.delta.toLocaleString()}（${myRow.detail}）`
                  : undefined;

              showBanner(outcome === 'tie' ? 'raise' : 'showdown', title, sub, 2600);
            },
            delayAfterMs: 0,
          },
        ],
        { gapMs: 260, mutedStepMs: 980 },
      );
    }
  }, [data?.round, data?.phase, data?.outcome, data?.suitedTie, data?.dragon?.points, data?.tiger?.points, data?.results, myId]);

  const rankedResults = useMemo(() => {
    const list = [...(data?.results ?? [])];
    list.sort((a, b) => {
      if (a.playerId === myId) return -1;
      if (b.playerId === myId) return 1;
      return Math.abs(b.delta) - Math.abs(a.delta);
    });
    return list;
  }, [data?.results, myId]);

  const trendStats = useMemo(() => {
    const h = data?.history ?? [];
    const total = h.length;
    if (total === 0) {
      return { dragonPct: 46, tiePct: 8, tigerPct: 46, streakSide: null as string | null, streakCount: 0 };
    }
    const dCount = h.filter((r) => r.outcome === 'dragon').length;
    const tCount = h.filter((r) => r.outcome === 'tiger').length;
    const dragonPct = Math.round((dCount / total) * 100);
    const tigerPct = Math.round((tCount / total) * 100);
    const tiePct = Math.max(0, 100 - dragonPct - tigerPct);

    const lastOutcome = h[h.length - 1]!.outcome;
    let streakCount = 0;
    if (lastOutcome !== 'tie') {
      for (let i = h.length - 1; i >= 0; i -= 1) {
        if (h[i]!.outcome === lastOutcome) streakCount += 1;
        else break;
      }
    }
    return {
      dragonPct,
      tiePct,
      tigerPct,
      streakSide: streakCount >= 3 ? lastOutcome : null,
      streakCount,
    };
  }, [data?.history]);

  const { leftSec: left, progressPct: progress } = usePhaseCountdown(
    data?.remainMs,
    data?.phaseDurationMs,
    data?.phase,
    data?.round,
    24_000,
  );

  if (!data) return <div className="board-placeholder">正在连接龙虎擂台…</div>;

  const phaseLabel = data.phase === 'reveal' ? '开牌决胜' : data.phase === 'idle' ? '准备下一局' : '极速下注';
  const phaseClass =
    data.phase === 'bet' ? (left <= 5 ? 'is-urgent' : 'is-open') : data.phase === 'reveal' ? 'is-reveal' : 'is-idle';
  const canBet = data.phase === 'bet' && status === 'playing';
  const canPlace = canBet && amount > 0 && amount <= balance;
  const dragonRevealed = data.phase !== 'bet' && revealStep >= 1;
  const tigerRevealed = data.phase !== 'bet' && revealStep >= 2;
  const outcomeRevealed = data.phase !== 'bet' && revealStep >= 3;
  const betting = Object.values(data.myBet ?? {}).reduce((s, v) => s + (v ?? 0), 0);

  const dp = data.dragon.points ?? 0;
  const tp = data.tiger.points ?? 0;

  const isZoneWin = (zoneKey: string): boolean => {
    if (!outcomeRevealed || !data.outcome) return false;
    if (zoneKey === 'dragon') return data.outcome === 'dragon';
    if (zoneKey === 'tiger') return data.outcome === 'tiger';
    if (zoneKey === 'tie') return data.outcome === 'tie';
    if (zoneKey === 'suited_tie') return Boolean(data.suitedTie);
    if (zoneKey === 'dragon_big') return dp >= 8;
    if (zoneKey === 'dragon_small') return dp >= 1 && dp <= 6;
    if (zoneKey === 'tiger_big') return tp >= 8;
    if (zoneKey === 'tiger_small') return tp >= 1 && tp <= 6;
    return false;
  };

  const handleRepeatLastBet = () => {
    if (!canBet || !lastBetSnapshot) return;
    const totalNeed = Object.values(lastBetSnapshot).reduce((s, v) => s + (v ?? 0), 0);
    if (totalNeed <= 0 || totalNeed > balance) {
      audio.play('alert');
      return;
    }
    audio.play('poker_chip_bet');
    for (const [area, amt] of Object.entries(lastBetSnapshot)) {
      if (amt > 0) onBet(area, amt);
    }
  };

  // 构建 24 格珠盘路（3行×8列或最近24局）
  const beads = data.history.slice(-24);

  return (
    <div className="lobby-game lobby-game--poker-pro dt-root">
      <TableEffects trigger={fxTrigger} onComplete={() => setFxTrigger(null)} />

      {centerBanner && (
        <div key={centerBanner.id} className={`texas-fx-banner is-${centerBanner.kind}`} role="status" aria-live="polite">
          <strong>{centerBanner.text}</strong>
          {centerBanner.sub && <span>{centerBanner.sub}</span>}
        </div>
      )}

      <div className="lobby-game__main dt-main">
        {/* 顶栏状态与倒计时 */}
        <div className="lobby-game__bar">
          <span className="lobby-game__round">第 {data.round} 局</span>
          <span className={`lobby-game__phase ${phaseClass}`}>
            {phaseLabel} · {left}s
          </span>
          {betting > 0 && <span className="lobby-game__mine">我已下注 {betting.toLocaleString()}</span>}
          {data.myStreak >= 2 && <span className="streak-badge">🔥 连续命中 {data.myStreak}</span>}
          <div className="phase-progress">
            <i style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* 胜率统计 + 长龙提示 */}
        <div className="dt-trend-banner">
          <span className="dt-trend-side is-dragon">🐉 龙 {trendStats.dragonPct}%</span>
          <div className="dt-trend-bar" aria-label="历史龙虎胜率占比">
            <span className="dt-bar-seg is-dragon" style={{ width: `${trendStats.dragonPct}%` }} />
            <span className="dt-bar-seg is-tie" style={{ width: `${trendStats.tiePct}%` }} />
            <span className="dt-bar-seg is-tiger" style={{ width: `${trendStats.tigerPct}%` }} />
          </div>
          <span className="dt-trend-side is-tiger">虎 {trendStats.tigerPct}% 🐯</span>
          {trendStats.streakSide && (
            <span className="dt-dragon-streak-pill">
              🔥 {trendStats.streakSide === 'dragon' ? '龙' : '虎'} {trendStats.streakCount} 连胜
            </span>
          )}
        </div>

        {/* 荷官席位 */}
        <div className="table-dealer-host">
          <div className="dealer-mini-portrait">
            <img src={DEALER_MAIN} alt="荷官艾莉丝" draggable={false} />
          </div>
          <div className="dealer-text-badge">
            <span className="dealer-title">荷官·艾莉丝</span>
            <span className="dealer-action">
              {data.phase === 'bet'
                ? '买定离手 · 一牌定胜负'
                : revealStep === 1
                  ? '正在揭晓龙牌…'
                  : revealStep === 2
                    ? '正在揭晓虎牌…'
                    : '龙虎斗结算完毕'}
            </span>
          </div>
        </div>

        {/* 东方曜金龙虎对战擂台 */}
        <div
          className={`dt-arena ${
            outcomeRevealed && data.outcome ? `is-win-${data.outcome}` : ''
          }`}
        >
          {outcomeRevealed && <div className="dt-clash-burst" key={`burst-${data.round}`} />}

          <FighterCard
            card={data.dragon.card}
            revealed={dragonRevealed}
            side="dragon"
            pts={data.dragon.points}
            isWinner={outcomeRevealed && data.outcome === 'dragon'}
            isLoser={outcomeRevealed && data.outcome === 'tiger'}
            isFocusing={revealStep === 1}
          />

          <div className="dt-clash-hub">
            {outcomeRevealed && data.outcome ? (
              <>
                <span className={`dt-outcome-stamp is-${data.outcome}`}>
                  {data.suitedTie
                    ? '👑 同花和'
                    : data.outcome === 'dragon'
                      ? '🐉 龙胜'
                      : data.outcome === 'tiger'
                        ? '🐯 虎胜'
                        : '☯️ 和局'}
                </span>
                {data.outcome === 'tie' && <span className="dt-tie-refund-hint">龙虎退50%</span>}
              </>
            ) : (
              <div className="dt-vs-medallion">VS</div>
            )}
          </div>

          <FighterCard
            card={data.tiger.card}
            revealed={tigerRevealed}
            side="tiger"
            pts={data.tiger.points}
            isWinner={outcomeRevealed && data.outcome === 'tiger'}
            isLoser={outcomeRevealed && data.outcome === 'dragon'}
            isFocusing={revealStep === 2}
          />
        </div>

        {/* 八大下注盘口区 */}
        <div className="dt-zones-wrap">
          <div className="dt-zones-primary">
            {PRIMARY_ZONES.map((zone) => {
              const bet = data.myBet[zone.key] ?? 0;
              const won = isZoneWin(zone.key);
              const halfReturn =
                outcomeRevealed && data.outcome === 'tie' && (zone.key === 'dragon' || zone.key === 'tiger');
              return (
                <button
                  key={zone.key}
                  type="button"
                  className={`dt-zone ${zone.cls} ${bet > 0 ? 'is-bet' : ''} ${won ? 'is-win' : ''} ${
                    halfReturn ? 'is-half' : ''
                  }`}
                  disabled={!canPlace}
                  onClick={() => {
                    audio.play('poker_chip_bet');
                    onBet(zone.key, amount);
                  }}
                >
                  <span className="dt-zone__label">{zone.label}</span>
                  <span className="dt-zone__odds">{zone.odds}</span>
                  <span className="dt-zone__sub">{zone.sub}</span>
                  {(data.zoneTotals?.[zone.key] ?? 0) > 0 && (
                    <span className="dt-zone__pool">总 {data.zoneTotals[zone.key]?.toLocaleString()}</span>
                  )}
                  {bet > 0 && (
                    <span className="dt-zone__bet">
                      <img src={chipArt(bet)} alt="" />
                      <span>{bet.toLocaleString()}</span>
                      {canBet && (
                        <span
                          className="bet-cancel"
                          role="button"
                          tabIndex={0}
                          title="取消该区下注"
                          onClick={(e) => {
                            e.stopPropagation();
                            audio.play('poker_fold');
                            onClear(zone.key);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.stopPropagation();
                              onClear(zone.key);
                            }
                          }}
                        >
                          ×
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="dt-zones-side">
            {SIDE_ZONES.map((zone) => {
              const bet = data.myBet[zone.key] ?? 0;
              const won = isZoneWin(zone.key);
              return (
                <button
                  key={zone.key}
                  type="button"
                  className={`dt-zone dt-zone--minor ${bet > 0 ? 'is-bet' : ''} ${won ? 'is-win' : ''}`}
                  disabled={!canPlace}
                  onClick={() => {
                    audio.play('poker_chip_bet');
                    onBet(zone.key, amount);
                  }}
                >
                  <span className="dt-zone__label">{zone.label}</span>
                  <span className="dt-zone__odds">
                    {zone.odds} · {zone.sub}
                  </span>
                  {bet > 0 && (
                    <span className="dt-zone__bet">
                      <img src={chipArt(bet)} alt="" />
                      <span>{bet.toLocaleString()}</span>
                      {canBet && (
                        <span
                          className="bet-cancel"
                          role="button"
                          tabIndex={0}
                          title="取消该区下注"
                          onClick={(e) => {
                            e.stopPropagation();
                            audio.play('poker_fold');
                            onClear(zone.key);
                          }}
                        >
                          ×
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 筹码选档 + 复投 + 清空 */}
        <div className="bet-controls">
          <div className="bet-controls__chips">
            {PRESET.map((value) => (
              <button
                key={value}
                type="button"
                className={`chip-btn ${chipTierClass(value)} ${amount === value ? 'is-active' : ''}`}
                onClick={() => {
                  audio.play('click');
                  setAmount(value);
                }}
              >
                <img src={chipArt(value)} alt="" />
                <span>{formatChipLabel(value)}</span>
              </button>
            ))}
          </div>

          {canBet && lastBetSnapshot && (
            <button
              type="button"
              className="dt-repeat-btn"
              onClick={handleRepeatLastBet}
              title="按上一局投注组合快速复投"
            >
              🔄 复投上局
            </button>
          )}

          {canBet && betting > 0 && (
            <button
              type="button"
              className="ghost clear-bet-btn"
              onClick={() => {
                audio.play('poker_fold');
                onClear();
              }}
            >
              清空下注
            </button>
          )}

          <div className="bet-controls__custom">
            <span>自定义</span>
            <input
              type="number"
              min={data.limits.min}
              step={10}
              value={amount}
              onChange={(event) => {
                const next = Number(event.target.value);
                setAmount(Number.isFinite(next) ? Math.max(0, Math.floor(next)) : 0);
              }}
            />
            <span className="bet-controls__hint">底注 {data.limits.min} · A最小 K最大 · 和局龙虎退半</span>
          </div>
        </div>

        {outcomeRevealed && data.results.length > 0 && (
          <div className="lobby-results">
            {rankedResults.map((row) => (
              <span
                key={row.playerId}
                className={`${row.delta > 0 ? 'up' : row.delta < 0 ? 'down' : 'muted'} ${
                  row.playerId === myId ? 'is-me' : ''
                }`}
              >
                {row.playerId === myId ? '我' : row.nickname}{' '}
                {row.delta > 0 ? `+${row.delta.toLocaleString()}` : row.delta.toLocaleString()}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 右侧专业珠盘路 + 明细走势栏 */}
      <aside className="history">
        <div className="history__title">珠盘路单 · 走势</div>
        <div className="dt-bead-plate" aria-label="龙虎珠盘路">
          {Array.from({ length: 24 }, (_, idx) => {
            const row = beads[idx];
            if (!row) return <span key={idx} className="dt-bead is-empty" />;
            const cls =
              row.outcome === 'dragon'
                ? 'is-dragon'
                : row.outcome === 'tiger'
                  ? 'is-tiger'
                  : row.suitedTie
                    ? 'is-tie is-suited'
                    : 'is-tie';
            return (
              <span
                key={row.round}
                className={`dt-bead ${cls}`}
                title={`第${row.round}局 龙${dtCompactRank(row.dragonPoints)} vs 虎${dtCompactRank(row.tigerPoints)}`}
              >
                {row.outcome === 'dragon' ? '龙' : row.outcome === 'tiger' ? '虎' : '和'}
              </span>
            );
          })}
        </div>

        <div className="history__legend history__legend--dice">
          <span>局</span>
          <span>龙</span>
          <span>虎</span>
          <span>果</span>
        </div>
        <div className="history__list">
          {data.history.length === 0 && <p className="history__empty">暂无记录</p>}
          {[...data.history].reverse().map((item) => (
            <div key={item.round} className="history__row history__row--dice">
              <span className="history__no">{item.round}</span>
              <span className="history__banker">
                {SUIT_ICON[item.dragonSuit] ?? ''}
                {dtCompactRank(item.dragonPoints)}
              </span>
              <span>
                {SUIT_ICON[item.tigerSuit] ?? ''}
                {dtCompactRank(item.tigerPoints)}
              </span>
              <span
                className={
                  item.outcome === 'tiger' ? 'is-small' : item.outcome === 'dragon' ? 'is-big' : 'is-triple'
                }
              >
                {item.outcome === 'dragon' ? '龙' : item.outcome === 'tiger' ? '虎' : item.suitedTie ? '同花' : '和'}
              </span>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
