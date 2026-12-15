import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './trend-board.css';

/** 珠子颜色。红、蓝是对家两边，绿是和、豹子或中间结果。 */
export type BeadTone = 'red' | 'blue' | 'green';

/**
 * 一局在路单上的一颗珠。
 * 按时间从旧到新排列。和局在百家乐、龙虎里不另开一列，只在上一颗上画绿杠。
 */
export interface TrendBead {
  /** 红 / 蓝 / 绿。 */
  tone: BeadTone;
  /** 圈里的一个字，例如庄、闲、大、小。 */
  text: string;
  /** 悬停时的完整说明。可空。 */
  title?: string;
}

/** 顶栏里的一项计数，例如「庄 5」。 */
export interface TrendStat {
  /** 短标签，一个或两个字。 */
  label: string;
  /** 出现次数，非负整数。 */
  value: number;
  /** 和对应珠子同一套颜色。 */
  tone: BeadTone;
}

interface Cell {
  tone: BeadTone;
  text: string;
  title?: string;
  /** 贴在这颗珠上的和局次数。0 表示没有。 */
  ties: number;
}

interface Props {
  /** 左上角玩法名，如百家乐。 */
  title: string;
  /** 顶栏计数。顺序即从左到右。 */
  stats: TrendStat[];
  /** 右侧第一格的名称，如局数。 */
  totalLabel: string;
  /** 右侧第一格的数字。 */
  totalValue: number;
  /** 右侧第二格的名称，如本局。 */
  roundLabel: string;
  /** 右侧第二格的数字，一般是当前局号。 */
  roundValue: number;
  /** 从旧到新的结果。空数组只画空格子。 */
  beads: TrendBead[];
  /**
   * 绿珠是否算「和」，不另开一列。
   * 百家乐、龙虎的和局传 true。骰宝的豹子、21 点的平局传 false，它们自己占一格。
   */
  greenAsTie?: boolean;
  /** 格子正中的大字，如下注中、开牌中。空字符串则不显示。 */
  status?: string;
}

const ROWS = 6;

/**
 * 把一串结果排成大路：同色往下接，换色就新开一列。
 * 超过 6 行就向右拐，避免一列把格子撑破。
 *
 * @param beads 从旧到新。
 * @param greenAsTie 和局是否叠在上一颗上。
 * @returns 每一列从上到下的珠子。前面的列更旧。
 */
function buildColumns(beads: TrendBead[], greenAsTie: boolean): Cell[][] {
  const columns: Cell[][] = [];
  for (const bead of beads) {
    const lastCol = columns[columns.length - 1];
    const lastCell = lastCol?.[lastCol.length - 1];
    if (greenAsTie && bead.tone === 'green' && lastCell && lastCell.tone !== 'green') {
      lastCell.ties += 1;
      continue;
    }
    const cell: Cell = { tone: bead.tone, text: bead.text.slice(0, 1), title: bead.title, ties: 0 };
    if (lastCol && lastCol[0]?.tone === bead.tone && lastCol.length < ROWS) {
      lastCol.push(cell);
    } else {
      columns.push([cell]);
    }
  }
  return columns;
}

/**
 * 百家乐那种珠盘大路。
 *
 * 顶栏用颜色标出两边各开了几次，格子里同色往下排、换色换列。
 * 玩家不用读表格，看红蓝绿的走向就能跟路。
 */
export function TrendBoard({
  title,
  stats,
  totalLabel,
  totalValue,
  roundLabel,
  roundValue,
  beads,
  greenAsTie = false,
  status = '',
}: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const columns = buildColumns(beads, greenAsTie);
  const columnCount = Math.max(columns.length, 14);
  const recent = beads.slice(-6);
  const detailRows = [...beads].reverse().slice(0, 24);

  useEffect(() => {
    const el = scrollerRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [beads]);

  const renderGrid = (minCols: number) => {
    const cols = Math.max(columns.length, minCols);
    return (
      <div className="trend-board__grid">
        {Array.from({ length: cols }, (_, col) =>
          Array.from({ length: ROWS }, (_, row) => {
            const cell = columns[col]?.[row];
            return (
              <span key={`${col}-${row}`} className="trend-board__cell">
                {cell && (
                  <i className={`trend-bead is-${cell.tone}${cell.ties > 0 ? ' has-tie' : ''}`} title={cell.title}>
                    <span className="trend-bead__glyph">{cell.text}</span>
                    {cell.ties > 0 && (
                      <b>
                        <em>{cell.ties}</em>
                      </b>
                    )}
                  </i>
                )}
              </span>
            );
          }),
        )}
      </div>
    );
  };

  return (
    <>
      <section className="trend-board" aria-label={`${title}走势`}>
        <header
          className="trend-board__head"
          onClick={() => setExpanded(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded(true);
            }
          }}
          role="button"
          tabIndex={0}
        >
          <div className="trend-board__head-top">
            <strong className="trend-board__name">{title}</strong>
            <div className="trend-board__meta">
              <span>
                {totalLabel}
                <b>{totalValue}</b>
              </span>
              <span>
                {roundLabel}
                <b>{roundValue}</b>
              </span>
            </div>
            <span className="trend-board__expand-hint" title="点击放大查看全路与近局明细">
              ⤢ 详情
            </span>
          </div>
          <div className="trend-board__stats">
            {stats.map((stat) => (
              <span key={stat.label} className={`trend-stat is-${stat.tone}`}>
                {stat.label}
                <b>{stat.value}</b>
              </span>
            ))}
          </div>
        </header>
        <div className="trend-board__body">
          <ol className="trend-board__rail" aria-hidden>
            {recent.map((bead, index) => (
              <li key={`${bead.text}-${index}`} className={`is-${bead.tone}`}>
                {bead.text.slice(0, 1)}
              </li>
            ))}
          </ol>
          <div className="trend-board__scroller" ref={scrollerRef}>
            {renderGrid(columnCount)}
          </div>
          {status && <div className="trend-board__status">{status}</div>}
        </div>
        <div className="trend-board__desktop-list" aria-label="近期开奖明细">
          <div className="trend-board__desktop-list-head">
            <span>近期开奖记录</span>
            <small>{detailRows.length} 局</small>
          </div>
          <div className="trend-board__desktop-rows">
            {detailRows.length === 0 ? (
              <div className="trend-board__desktop-empty">等待本轮开奖结果…</div>
            ) : (
              detailRows.slice(0, 14).map((row, idx) => (
                <div key={idx} className="trend-board__desktop-row">
                  <i className={`trend-detail-dot is-${row.tone}`}>{row.text.slice(0, 1)}</i>
                  <span>{row.title || row.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {expanded &&
        createPortal(
          <div
            className="trend-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={`${title} 完整路单详情`}
            onClick={() => setExpanded(false)}
          >
            <div className="trend-modal-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="trend-modal-sheet__head">
                <div>
                  <strong>{title} · 完整大路分析</strong>
                  <span>
                    共 {totalValue} 局 · 第 {roundValue} 局
                  </span>
                </div>
                <button type="button" className="trend-modal-sheet__close" onClick={() => setExpanded(false)}>
                  ✕
                </button>
              </div>
              <div className="trend-modal-sheet__stats">
                {stats.map((stat) => {
                  const pct = totalValue > 0 ? Math.round((stat.value / totalValue) * 100) : 0;
                  return (
                    <div key={stat.label} className={`trend-modal-stat is-${stat.tone}`}>
                      <span>{stat.label}</span>
                      <strong>
                        {stat.value} 局 ({pct}%)
                      </strong>
                    </div>
                  );
                })}
              </div>
              <div className="trend-modal-sheet__board">
                <div className="trend-board__scroller is-expanded">{renderGrid(16)}</div>
              </div>
              <div className="trend-modal-sheet__list">
                {detailRows.length === 0 ? (
                  <p className="history__empty">暂无历史开奖记录</p>
                ) : (
                  detailRows.map((row, idx) => (
                    <div key={idx} className="trend-detail-row">
                      <span className={`trend-detail-dot is-${row.tone}`}>{row.text}</span>
                      <span className="trend-detail-text">{row.title || row.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * 把房间阶段写成路单正中的大字。
 *
 * @param phase 插件阶段。bet 下注，reveal 开牌，play 要牌，其余视为等待。可空。
 * @returns 给路单居中显示的四个字以内的状态。
 */
export function trendStatus(phase: string | undefined): string {
  if (phase === 'reveal') return '开牌中';
  if (phase === 'play') return '要牌中';
  if (phase === 'bet') return '下注中';
  return '等待中';
}
