import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  KlinePeriod,
  StockHolding,
  StockKlineItem,
  StockLeaderboardEntry,
  StockMeta,
  StockOrder,
  StockQuote,
  StockTrendPoint,
} from '@cc/protocol';
import { api, type User } from '../api';
import { audio } from '../audio';

interface Props {
  user: User;
  onBalanceChange?: (newBalance: number) => void;
  onUserUpdate?: (patch: Partial<User>) => void;
  onClose: () => void;
}

type TabType = 'market' | 'holdings' | 'orders' | 'leaderboard';
type TradeMode = 'buy' | 'sell';
type TradeSide = 'long' | 'short';

export function StockMarketModal({ user, onBalanceChange, onUserUpdate, onClose }: Props) {
  // 基础数据状态
  const [quotes, setQuotes] = useState<StockQuote[]>([]);
  const [definitions, setDefinitions] = useState<StockMeta[]>([]);
  const [holdings, setHoldings] = useState<StockHolding[]>([]);
  const [orders, setOrders] = useState<StockOrder[]>([]);
  const [summary, setSummary] = useState({
    totalAssets: user.balance,
    availableBalance: user.balance,
    totalMarketValue: 0,
    totalFloatingPnl: 0,
    totalFloatingPercent: 0,
    totalTodayPnl: 0,
  });

  // 界面状态
  const [activeTab, setActiveTab] = useState<TabType>('market');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedSymbol, setSelectedSymbol] = useState<string>('600519'); // 默认贵州茅台
  const [chartPeriod, setChartPeriod] = useState<KlinePeriod | 'trend'>('trend');
  const [trends, setTrends] = useState<StockTrendPoint[]>([]);
  const [klines, setKlines] = useState<StockKlineItem[]>([]);
  const [loadingChart, setLoadingChart] = useState<boolean>(false);

  // 交易面板状态
  const [tradeMode, setTradeMode] = useState<TradeMode>('buy');
  const [tradeSide, setTradeSide] = useState<TradeSide>('long');
  const [tradeShares, setTradeShares] = useState<number>(100);
  const [stockRank, setStockRank] = useState<StockLeaderboardEntry[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // 倒计时与刷新状态
  const [countdown, setCountdown] = useState<number>(4);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [chartResizeTick, setChartResizeTick] = useState<number>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trendReqRef = useRef<number>(0);
  const klineReqRef = useRef<number>(0);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3000);
  };

  // 获取行情与标的
  const fetchQuotes = async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const res = await api.getStockQuotes();
      if (res && res.quotes) {
        setQuotes(res.quotes);
        setDefinitions(res.definitions);
      }
    } catch {
      // 容灾忽略
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  };

  // 获取持仓与资产
  const fetchHoldings = async () => {
    try {
      const res = await api.getStockHoldings();
      if (res) {
        setHoldings(res.holdings || []);
        if (res.summary) {
          setSummary(res.summary);
          if (res.summary.availableBalance !== undefined && res.summary.availableBalance !== user.balance) {
            onBalanceChange?.(res.summary.availableBalance);
            onUserUpdate?.({ balance: res.summary.availableBalance });
          }
        }
      }
    } catch {
      // 容灾忽略
    }
  };

  // 获取历史订单
  const fetchOrders = async () => {
    try {
      const res = await api.getStockOrders(50);
      if (res && res.orders) {
        setOrders(res.orders);
      }
    } catch {
      // 容灾忽略
    }
  };

  // 获取选中标的分时走势（带请求序号防串台，切股不覆盖）
  const fetchTrends = async (symbol: string) => {
    const reqId = ++trendReqRef.current;
    setLoadingChart(true);
    try {
      const res = await api.getStockTrends(symbol);
      if (reqId === trendReqRef.current && res && res.trends) {
        setTrends(res.trends);
      }
    } catch {
      // 容灾忽略
    } finally {
      if (reqId === trendReqRef.current) setLoadingChart(false);
    }
  };

  // 获取选中标的蜡烛图 K 线（日K、周K、月K、年K，带请求序号防串台）
  const fetchKlines = async (symbol: string, period: KlinePeriod) => {
    const reqId = ++klineReqRef.current;
    setLoadingChart(true);
    try {
      const res = await api.getStockKlines(symbol, period);
      if (reqId === klineReqRef.current && res && res.klines) {
        setKlines(res.klines);
      }
    } catch {
      // 容灾忽略
    } finally {
      if (reqId === klineReqRef.current) setLoadingChart(false);
    }
  };

  // 获取股神排行榜
  const fetchLeaderboard = async () => {
    try {
      const res = await api.getStockLeaderboard(30);
      if (res && res.entries) {
        setStockRank(res.entries);
      }
    } catch {
      // 容灾忽略
    }
  };

  // 初始化加载与定时 4 秒刷新
  useEffect(() => {
    void fetchQuotes();
    void fetchHoldings();
    void fetchOrders();
    void fetchLeaderboard();

    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void fetchQuotes(true);
          void fetchHoldings();
          return 4;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  // 当选中的标的或周期改变时，重新拉取对应行情走势
  useEffect(() => {
    if (selectedSymbol) {
      if (chartPeriod === 'trend') {
        void fetchTrends(selectedSymbol);
      } else {
        void fetchKlines(selectedSymbol, chartPeriod);
      }
    }
  }, [selectedSymbol, chartPeriod]);

  // 当前选中的股票定义与行情快照
  const currentMeta = useMemo(() => {
    return definitions.find((d) => d.symbol === selectedSymbol) || definitions[0];
  }, [definitions, selectedSymbol]);

  const currentQuote = useMemo(() => {
    return quotes.find((q) => q.symbol === selectedSymbol);
  }, [quotes, selectedSymbol]);

  const currentHolding = useMemo(() => {
    return holdings.find((h) => h.symbol === selectedSymbol && (h.side ?? 'long') === tradeSide);
  }, [holdings, selectedSymbol, tradeSide]);

  const anyHoldingForSymbol = useMemo(() => {
    return currentHolding ?? holdings.find((h) => h.symbol === selectedSymbol);
  }, [holdings, selectedSymbol, currentHolding]);

  // 标的分类过滤
  const filteredDefinitions = useMemo(() => {
    if (categoryFilter === 'all') return definitions;
    return definitions.filter((d) => d.category === categoryFilter);
  }, [definitions, categoryFilter]);

  // 监听行情画布容器尺寸变化（切换横竖屏、切回行情页签或窗口缩放后立即重绘）
  useEffect(() => {
    const parent = canvasRef.current?.parentElement;
    if (!parent || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setChartResizeTick((t) => t + 1);
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, [activeTab]);

  // 绘制专业走势图 (分时曲线图 或 蜡烛图 K 线)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentQuote) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const padLeft = 58;
    const padRight = 14;
    const chartW = Math.max(20, w - padLeft - padRight);

    // 清空背景
    ctx.clearRect(0, 0, w, h);

    if (chartPeriod === 'trend') {
      // ---------- 绘制分时图 ----------
      if (trends.length === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('正在接入分时行情数据…', w / 2, h / 2);
        return;
      }

      const yClose = currentQuote.yesterdayClose || currentQuote.todayOpen || 100;
      const prices = trends.map((t) => t.price);
      const minP = Math.min(yClose * 0.99, ...prices);
      const maxP = Math.max(yClose * 1.01, ...prices);
      const range = Math.max(maxP - minP, yClose * 0.02);

      const getY = (val: number) => {
        return h - 30 - ((val - minP) / range) * (h - 68);
      };

      // 绘制昨收基准参考线与高/中/低价刻度
      const zeroY = getY(yClose);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(w - padRight, zeroY);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.font = '9.5px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(maxP.toFixed(2), padLeft - 6, 40);
      ctx.fillText(yClose.toFixed(2), padLeft - 6, Math.max(52, Math.min(h - 34, zeroY + 3)));
      ctx.fillText(minP.toFixed(2), padLeft - 6, h - 26);
      ctx.restore();

      // 绘制分时折线与下方向渐变填充
      const isUp = (currentQuote.changePercent ?? 0) >= 0;
      const lineColor = isUp ? '#ff4d4f' : '#52c41a';
      const gradColor = isUp ? 'rgba(255, 77, 79, 0.25)' : 'rgba(82, 196, 26, 0.25)';

      const stepX = trends.length > 1 ? chartW / (trends.length - 1) : chartW;
      const getX = (i: number) => (trends.length === 1 ? w - padRight : padLeft + i * stepX);

      ctx.save();
      ctx.beginPath();
      if (trends.length === 1) {
        const y0 = getY(trends[0]!.price);
        ctx.moveTo(padLeft, y0);
        ctx.lineTo(w - padRight, y0);
      } else {
        trends.forEach((t, i) => {
          const x = getX(i);
          const y = getY(t.price);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
      }

      // 渐变填充背景
      const fillPath = new Path2D();
      fillPath.moveTo(padLeft, getY(trends[0]!.price));
      if (trends.length === 1) {
        fillPath.lineTo(w - padRight, getY(trends[0]!.price));
        fillPath.lineTo(w - padRight, h - 25);
      } else {
        trends.forEach((t, i) => {
          fillPath.lineTo(getX(i), getY(t.price));
        });
        fillPath.lineTo(getX(trends.length - 1), h - 25);
      }
      fillPath.lineTo(padLeft, h - 25);
      fillPath.closePath();

      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, gradColor);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gradient;
      ctx.fill(fillPath);

      // 描画主折线
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 最后一个点绘制脉冲高亮呼吸圆
      const lastX = getX(trends.length - 1);
      const lastY = getY(trends[trends.length - 1]!.price);

      ctx.fillStyle = lineColor;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lastX, lastY, 6, 0, Math.PI * 2);
      ctx.stroke();

      // 绘制底部时间刻度
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('09:30', padLeft, h - 8);
      ctx.textAlign = 'center';
      ctx.fillText('11:30 / 13:00', padLeft + chartW / 2, h - 8);
      ctx.textAlign = 'right';
      ctx.fillText('15:00', w - padRight, h - 8);

      // 若持有当前标的，在分时图叠加金色虚线持仓成本线
      if (anyHoldingForSymbol && anyHoldingForSymbol.avgCost > 0) {
        const costY = getY(anyHoldingForSymbol.avgCost);
        if (costY >= 14 && costY <= h - 28) {
          ctx.save();
          ctx.strokeStyle = '#f59e0b';
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(padLeft, costY);
          ctx.lineTo(w - padRight, costY);
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(
            `${anyHoldingForSymbol.side === 'short' ? '开空均价' : '持仓成本'} ${anyHoldingForSymbol.avgCost.toFixed(2)}`,
            padLeft + 4,
            Math.max(12, costY - 4),
          );
          ctx.restore();
        }
      }

      ctx.restore();
    } else {
      // ---------- 绘制蜡烛图 K 线 (日K / 周K / 月K / 年K) ----------
      if (klines.length === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('暂无该周期 K 线行情数据', w / 2, h / 2);
        return;
      }

      const highs = klines.map((k) => k.high);
      const lows = klines.map((k) => k.low);
      const minP = Math.min(...lows);
      const maxP = Math.max(...highs);
      const range = Math.max(maxP - minP, maxP * 0.015);

      const klineH = (h - 60) * 0.72;
      const volH = (h - 60) * 0.22;
      const volBaseY = h - 22;

      const getY = (val: number) => {
        return 28 + klineH - ((val - minP) / range) * klineH;
      };

      const maxVol = Math.max(1, ...klines.map((k) => k.volume));
      const getVolH = (vol: number) => {
        return (vol / maxVol) * volH;
      };

      const count = klines.length;
      const availW = chartW;
      const stepX = availW / count;
      const candleW = Math.max(2.5, Math.min(14, stepX * 0.7));

      // 绘制网格参考线
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      [0.25, 0.5, 0.75].forEach((ratio) => {
        const gy = 28 + klineH * ratio;
        ctx.beginPath();
        ctx.moveTo(padLeft, gy);
        ctx.lineTo(w - padRight, gy);
        ctx.stroke();
      });

      // 左侧价格刻度
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(maxP.toFixed(2), padLeft - 6, 32);
      ctx.fillText(((maxP + minP) / 2).toFixed(2), padLeft - 6, 28 + klineH * 0.5 + 3);
      ctx.fillText(minP.toFixed(2), padLeft - 6, 28 + klineH);

      // 逐根绘制蜡烛柱实体与上下影线
      klines.forEach((k, i) => {
        const x = padLeft + i * stepX + stepX / 2;
        const isUp = k.close >= k.open;
        const color = isUp ? '#ff4d4f' : '#22c55e';
        const topY = Math.min(getY(k.open), getY(k.close));
        const bodyH = Math.max(1.5, Math.abs(getY(k.close) - getY(k.open)));

        // 上下影线
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, getY(k.high));
        ctx.lineTo(x, getY(k.low));
        ctx.stroke();

        // 实体矩形
        ctx.fillStyle = color;
        ctx.fillRect(x - candleW / 2, topY, candleW, bodyH);

        // 成交量柱
        const curVolH = getVolH(k.volume);
        ctx.fillStyle = isUp ? 'rgba(255, 77, 79, 0.45)' : 'rgba(34, 197, 94, 0.45)';
        ctx.fillRect(x - candleW / 2, volBaseY - curVolH, candleW, curVolH);
      });

      // 绘制均线 MA5, MA10, MA20
      const drawMaLine = (maKey: 'ma5' | 'ma10' | 'ma20', maColor: string) => {
        ctx.beginPath();
        let started = false;
        klines.forEach((k, i) => {
          const val = k[maKey];
          if (val !== undefined && val > 0) {
            const x = padLeft + i * stepX + stepX / 2;
            const y = getY(val);
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
        });
        ctx.strokeStyle = maColor;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      };
      drawMaLine('ma5', '#facc15');
      drawMaLine('ma10', '#c084fc');
      drawMaLine('ma20', '#38bdf8');

      // 若持有当前标的，在 K 线图叠加持仓成本虚线
      if (anyHoldingForSymbol && anyHoldingForSymbol.avgCost > 0) {
        const costY = getY(anyHoldingForSymbol.avgCost);
        if (costY >= 24 && costY <= 28 + klineH) {
          ctx.save();
          ctx.strokeStyle = '#f59e0b';
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(padLeft, costY);
          ctx.lineTo(w - padRight, costY);
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.font = '10px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(
            `${anyHoldingForSymbol.side === 'short' ? '开空均价' : '持仓成本'} ${anyHoldingForSymbol.avgCost.toFixed(2)}`,
            padLeft + 4,
            Math.max(20, costY - 4),
          );
          ctx.restore();
        }
      }

      // 底部时间刻度
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.font = '9px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(klines[0]?.date || '', padLeft, h - 6);
      ctx.textAlign = 'center';
      ctx.fillText(klines[Math.floor(count / 2)]?.date || '', padLeft + availW / 2, h - 6);
      ctx.textAlign = 'right';
      ctx.fillText(klines[count - 1]?.date || '', w - padRight, h - 6);

      ctx.restore();
    }
  }, [trends, klines, chartPeriod, currentQuote, anyHoldingForSymbol, chartResizeTick]);

  // 计算交易金额预估
  const estimatedPrice = currentQuote?.price || 100;
  const rawTotalCost = Math.round(tradeShares * estimatedPrice);
  const buyFee = Math.max(1, Math.floor(rawTotalCost * 0.0003));
  const estimatedBuyTotal = rawTotalCost + buyFee;

  const sellFee = Math.max(1, Math.floor(rawTotalCost * 0.001));
  const estimatedSellNet = Math.max(0, rawTotalCost - sellFee);

  // 快捷设置买入/卖出数量
  const handleQuickRatio = (ratio: number) => {
    if (tradeMode === 'buy') {
      const maxCanBuy = Math.floor(summary.availableBalance / (estimatedPrice * 1.0003));
      const amount = Math.max(1, Math.floor(maxCanBuy * ratio));
      setTradeShares(amount);
    } else {
      const maxShares = currentHolding?.shares || 0;
      const amount = Math.max(1, Math.floor(maxShares * ratio));
      setTradeShares(amount);
    }
  };

  // 执行市价买入
  const handleBuy = async () => {
    if (!currentMeta) return;
    if (tradeShares <= 0) {
      showToast('⚠️ 买入数量必须大于 0！');
      return;
    }
    if (summary.availableBalance < estimatedBuyTotal) {
      showToast('❌ 可用欢乐豆不足，请调整买入数量或补充筹码！');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.buyStock(currentMeta.symbol, tradeShares, tradeSide);
      if (res && res.ok) {
        audio.play('coin');
        showToast(res.message);
        onBalanceChange?.(res.balanceAfter);
        onUserUpdate?.({ balance: res.balanceAfter });
        void fetchHoldings();
        void fetchOrders();
        void fetchLeaderboard();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : tradeSide === 'short' ? '开空失败' : '买入失败';
      showToast(`❌ ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  // 执行市价卖出 / 平空
  const handleSell = async () => {
    if (!currentMeta) return;
    const holdShares = currentHolding?.shares || 0;
    if (holdShares <= 0) {
      showToast(
        tradeSide === 'short'
          ? `⚠️ 您尚未持有【${currentMeta.name}】空单，无法平空！`
          : `⚠️ 您尚未持有【${currentMeta.name}】，无法卖出！`,
      );
      return;
    }
    if (tradeShares <= 0 || tradeShares > holdShares) {
      showToast(`⚠️ 平仓数量超出持仓（当前最多 ${holdShares} 股/手）！`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.sellStock(currentMeta.symbol, tradeShares, tradeSide);
      if (res && res.ok) {
        audio.play('win');
        showToast(res.message);
        onBalanceChange?.(res.balanceAfter);
        onUserUpdate?.({ balance: res.balanceAfter });
        void fetchHoldings();
        void fetchOrders();
        void fetchLeaderboard();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '平仓失败';
      showToast(`❌ ${msg}`);
    } finally {
      setSubmitting(false);
    }
  };

  // 一键全平单笔持仓
  const handleQuickCloseHolding = async (h: StockHolding) => {
    if (submitting || h.shares <= 0) return;
    setSubmitting(true);
    try {
      const res = await api.sellStock(h.symbol, h.shares, h.side ?? 'long');
      if (res && res.ok) {
        audio.play('win');
        showToast(res.message);
        onBalanceChange?.(res.balanceAfter);
        onUserUpdate?.({ balance: res.balanceAfter });
        void fetchHoldings();
        void fetchOrders();
        void fetchLeaderboard();
      }
    } catch (err: unknown) {
      showToast(`❌ ${err instanceof Error ? err.message : '一键平仓失败'}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stock-modal-backdrop" onClick={onClose}>
      <div className="stock-modal-window" onClick={(e) => e.stopPropagation()}>
        {/* 顶部标题与资产总览卡片群 */}
        <header className="stock-modal-header">
          <div className="stock-header-title-box">
            <div className="stock-title-badge">
              <span className="stock-pulse-dot" />
              <span>真实行情实盘交割</span>
            </div>
            <h2 className="stock-modal-title">📈 改命股市 · 财富重构交易中心</h2>
            <p className="stock-modal-subtitle">
              精选 30 支核心大盘资产与蓝筹龙头 · 真实股市实时数据 · T+0随时买卖改命
            </p>
          </div>

          <div className="stock-header-tools">
            <button
              type="button"
              className={`stock-refresh-btn ${isRefreshing ? 'is-spinning' : ''}`}
              onClick={() => {
                void fetchQuotes();
                void fetchHoldings();
              }}
              title="点击立即强制同步最新行情"
            >
              <span className="refresh-icon">🔄</span>
              <span>{countdown}s 后同步</span>
            </button>
            <button type="button" className="stock-close-btn" onClick={onClose} title="返回大厅">
              ✕
            </button>
          </div>
        </header>

        {/* 玩家资产四维全景卡片 */}
        <section className="stock-portfolio-strip">
          <div className="portfolio-card portfolio-card--primary">
            <div className="card-label">改命总资产 (筹码)</div>
            <div className="card-value card-value--gold">
              {summary.totalAssets.toLocaleString()}
            </div>
            <div className="card-sub">可用余额 + 股票持仓总市值</div>
          </div>

          <div className="portfolio-card">
            <div className="card-label">持仓总市值</div>
            <div className="card-value">
              {summary.totalMarketValue.toLocaleString()}
            </div>
            <div className="card-sub">共持有 {holdings.length} 支标的</div>
          </div>

          <div className="portfolio-card">
            <div className="card-label">可用欢乐豆</div>
            <div className="card-value card-value--cyan">
              {summary.availableBalance.toLocaleString()}
            </div>
            <div className="card-sub">随时可下注或建仓买入</div>
          </div>

          <div className="portfolio-card">
            <div className="card-label">持仓浮动总盈亏</div>
            <div
              className={`card-value ${
                summary.totalFloatingPnl >= 0 ? 'text-gain' : 'text-loss'
              }`}
            >
              {summary.totalFloatingPnl >= 0 ? `+${summary.totalFloatingPnl.toLocaleString()}` : summary.totalFloatingPnl.toLocaleString()}
              <span className="card-percent">
                ({summary.totalFloatingPercent >= 0 ? `+${summary.totalFloatingPercent}%` : `${summary.totalFloatingPercent}%`})
              </span>
            </div>
            <div className="card-sub">
              今日变动: {summary.totalTodayPnl >= 0 ? `+${summary.totalTodayPnl.toLocaleString()}` : summary.totalTodayPnl.toLocaleString()} 豆
            </div>
          </div>
        </section>

        {/* 顶部标签页切换导航 */}
        <nav className="stock-nav-tabs">
          <button
            type="button"
            className={`stock-tab-btn ${activeTab === 'market' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('market')}
          >
            📊 标的行情与交易
          </button>
          <button
            type="button"
            className={`stock-tab-btn ${activeTab === 'holdings' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('holdings')}
          >
            💼 我的持仓 ({holdings.length})
          </button>
          <button
            type="button"
            className={`stock-tab-btn ${activeTab === 'orders' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('orders')}
          >
            📜 交易明细流水
          </button>
          <button
            type="button"
            className={`stock-tab-btn ${activeTab === 'leaderboard' ? 'is-active' : ''}`}
            onClick={() => {
              setActiveTab('leaderboard');
              void fetchLeaderboard();
            }}
          >
            🏆 股神收益榜
          </button>
        </nav>

        {/* 主体内容区 */}
        <div className="stock-modal-body">
          {activeTab === 'market' && (
            <div className="stock-market-layout">
              {/* 左侧：标的分类过滤与列表 */}
              <aside className="stock-sidebar">
                <div className="category-filter-bar">
                  {[
                    { id: 'all', label: `全部(${definitions.length})` },
                    { id: 'metal', label: '贵金属' },
                    { id: 'liquor', label: '白酒消费' },
                    { id: 'ev', label: '新能源' },
                    { id: 'finance', label: '金融' },
                    { id: 'tech', label: '硬科技' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`cat-pill ${categoryFilter === cat.id ? 'is-active' : ''}`}
                      onClick={() => setCategoryFilter(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="stock-items-scroll">
                  {filteredDefinitions.map((item) => {
                    const q = quotes.find((quote) => quote.symbol === item.symbol);
                    const isSelected = item.symbol === selectedSymbol;
                    const price = q ? q.price : 100;
                    const chgPct = q ? q.changePercent : 0;
                    const isUp = chgPct >= 0;
                    const holding = holdings.find((h) => h.symbol === item.symbol);

                    return (
                      <div
                        key={item.symbol}
                        className={`stock-list-item ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedSymbol(item.symbol)}
                      >
                        <div className="item-header">
                          <span className="item-name">{item.name}</span>
                          <span className="item-code">{item.displayCode}</span>
                        </div>
                        <div className="item-body">
                          <span className="item-price">{price.toFixed(2)}</span>
                          <span className={`item-badge ${isUp ? 'is-up' : 'is-down'}`}>
                            {isUp ? `+${chgPct.toFixed(2)}%` : `${chgPct.toFixed(2)}%`}
                          </span>
                        </div>
                        {holding && holding.shares > 0 && (
                          <div className="item-holding-tag">
                            持仓: {holding.shares} {item.unitName}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </aside>

              {/* 中间：行情走势大图与盘口五档 */}
              <main className="stock-chart-panel">
                <div className="chart-header">
                  <div className="stock-spotlight-title">
                    <span className="spotlight-name">{currentMeta?.name}</span>
                    <span className="spotlight-code">{currentMeta?.displayCode}</span>
                    <span className="spotlight-cat-tag">{currentMeta?.categoryLabel}</span>
                  </div>

                  <div className="stock-metrics-row">
                    <div className="metric-box">
                      <span className="lbl">最新价</span>
                      <span
                        className={`val val--large ${
                          (currentQuote?.changePercent ?? 0) >= 0 ? 'text-gain' : 'text-loss'
                        }`}
                      >
                        {currentQuote?.price?.toFixed(2) ?? '--'}
                      </span>
                    </div>
                    <div className="metric-box">
                      <span className="lbl">涨跌额</span>
                      <span
                        className={`val ${
                          (currentQuote?.changeAmount ?? 0) >= 0 ? 'text-gain' : 'text-loss'
                        }`}
                      >
                        {(currentQuote?.changeAmount ?? 0) >= 0
                          ? `+${currentQuote?.changeAmount?.toFixed(2)}`
                          : currentQuote?.changeAmount?.toFixed(2)}
                      </span>
                    </div>
                    <div className="metric-box">
                      <span className="lbl">最高</span>
                      <span className="val text-gain">{currentQuote?.high?.toFixed(2) ?? '--'}</span>
                    </div>
                    <div className="metric-box">
                      <span className="lbl">最低</span>
                      <span className="val text-loss">{currentQuote?.low?.toFixed(2) ?? '--'}</span>
                    </div>
                    <div className="metric-box">
                      <span className="lbl">成交量</span>
                      <span className="val">{currentQuote?.volume?.toLocaleString() ?? '--'} 手</span>
                    </div>
                  </div>
                </div>

                {/* 走势图周期选择工具条：分时、日K、周K、月K、年K */}
                <div className="chart-period-bar">
                  <div className="period-btn-group">
                    {[
                      { id: 'trend', label: '分时' },
                      { id: 'day', label: '日K' },
                      { id: 'week', label: '周K' },
                      { id: 'month', label: '月K' },
                      { id: 'year', label: '年K' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`period-btn ${chartPeriod === p.id ? 'is-active' : ''}`}
                        onClick={() => setChartPeriod(p.id as typeof chartPeriod)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {chartPeriod !== 'trend' && klines.length > 0 && (
                    <div className="ma-indicator-tags">
                      <span className="ma-tag ma-5">
                        MA5: {klines[klines.length - 1]?.ma5?.toFixed(2) ?? '--'}
                      </span>
                      <span className="ma-tag ma-10">
                        MA10: {klines[klines.length - 1]?.ma10?.toFixed(2) ?? '--'}
                      </span>
                      <span className="ma-tag ma-20">
                        MA20: {klines[klines.length - 1]?.ma20?.toFixed(2) ?? '--'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="chart-canvas-container">
                  <div className="chart-overlay-info">
                    <span>
                      {chartPeriod === 'trend'
                        ? '分时走势 · T+0 实盘交割'
                        : chartPeriod === 'day'
                          ? '日K线图 · 蜡烛图与均线'
                          : chartPeriod === 'week'
                            ? '周K线图 · 跨周大势'
                            : chartPeriod === 'month'
                              ? '月K线图 · 中长周期'
                              : '年K线图 · 长期复利'}
                    </span>
                    {loadingChart && <span className="loading-tag">加载行情走势中…</span>}
                  </div>
                  <canvas ref={canvasRef} className="stock-time-canvas" />
                </div>

                {/* 五档盘口明细 */}
                <div className="order-book-strip">
                  <div className="book-col book-col--ask">
                    <span className="book-lbl">卖一</span>
                    <span className="book-price text-loss">
                      {currentQuote?.ask1Price?.toFixed(2) || (currentQuote?.price ? (currentQuote.price + 0.05).toFixed(2) : '--')}
                    </span>
                    <span className="book-vol">{currentQuote?.ask1Volume || 50} 手</span>
                  </div>
                  <div className="book-divider">⚡ 实时撮合</div>
                  <div className="book-col book-col--bid">
                    <span className="book-lbl">买一</span>
                    <span className="book-price text-gain">
                      {currentQuote?.bid1Price?.toFixed(2) || currentQuote?.price?.toFixed(2) || '--'}
                    </span>
                    <span className="book-vol">{currentQuote?.bid1Volume || 50} 手</span>
                  </div>
                </div>

                {/* 标的背景介绍 */}
                <div className="stock-desc-banner">
                  <span className="desc-icon">💡</span>
                  <span className="desc-text">{currentMeta?.description}</span>
                </div>
              </main>

              {/* 右侧：双向做多/融券做空下单柜台 */}
              <aside className="stock-trade-panel">
                <div className="stock-side-switch" role="group" aria-label="交易方向">
                  <button
                    type="button"
                    className={`side-pill side-pill--long ${tradeSide === 'long' ? 'is-active' : ''}`}
                    onClick={() => {
                      setTradeSide('long');
                      setTradeShares(100);
                    }}
                  >
                    📈 做多 (看涨)
                  </button>
                  <button
                    type="button"
                    className={`side-pill side-pill--short ${tradeSide === 'short' ? 'is-active' : ''}`}
                    onClick={() => {
                      setTradeSide('short');
                      setTradeShares(100);
                    }}
                  >
                    📉 融券做空 (看跌)
                  </button>
                </div>

                <div className="trade-mode-toggle">
                  <button
                    type="button"
                    className={`mode-btn mode-btn--buy ${tradeMode === 'buy' ? 'is-active' : ''}`}
                    onClick={() => {
                      setTradeMode('buy');
                      setTradeShares(100);
                    }}
                  >
                    {tradeSide === 'long' ? '市价买入 (开多)' : '融券开空 (看跌)'}
                  </button>
                  <button
                    type="button"
                    className={`mode-btn mode-btn--sell ${tradeMode === 'sell' ? 'is-active' : ''}`}
                    onClick={() => {
                      setTradeMode('sell');
                      setTradeShares(currentHolding?.shares || 100);
                    }}
                  >
                    {tradeSide === 'long' ? '市价卖出 (平多)' : '买券还空 (平空)'}
                  </button>
                </div>

                <div className="trade-form-box">
                  <div className="form-row">
                    <span className="form-lbl">标的名称</span>
                    <span className="form-val">{currentMeta?.shortName}</span>
                  </div>

                  <div className="form-row">
                    <span className="form-lbl">当前成交价</span>
                    <span className="form-val form-val--price">
                      {estimatedPrice.toFixed(2)} 豆/{currentMeta?.unitName}
                    </span>
                  </div>

                  <div className="form-row">
                    <span className="form-lbl">
                      {tradeMode === 'buy' ? '可用欢乐豆' : '当前持有量'}
                    </span>
                    <span className="form-val form-val--highlight">
                      {tradeMode === 'buy'
                        ? `${summary.availableBalance.toLocaleString()} 豆`
                        : `${currentHolding?.shares || 0} ${currentMeta?.unitName}`}
                    </span>
                  </div>

                  {/* 数量输入控件 */}
                  <div className="shares-input-group">
                    <span className="group-lbl">
                      {tradeMode === 'buy' ? '买入数量' : '卖出数量'} ({currentMeta?.unitName})
                    </span>
                    <div className="input-spinner">
                      <button
                        type="button"
                        className="spin-btn"
                        onClick={() => setTradeShares((prev) => Math.max(1, prev - 100))}
                      >
                        -100
                      </button>
                      <button
                        type="button"
                        className="spin-btn"
                        onClick={() => setTradeShares((prev) => Math.max(1, prev - 10))}
                      >
                        -10
                      </button>
                      <input
                        type="number"
                        className="shares-num-input"
                        value={tradeShares}
                        min={1}
                        onChange={(e) => setTradeShares(Math.max(1, parseInt(e.target.value) || 0))}
                      />
                      <button
                        type="button"
                        className="spin-btn"
                        onClick={() => setTradeShares((prev) => prev + 10)}
                      >
                        +10
                      </button>
                      <button
                        type="button"
                        className="spin-btn"
                        onClick={() => setTradeShares((prev) => prev + 100)}
                      >
                        +100
                      </button>
                    </div>
                  </div>

                  {/* 快捷仓位按钮 */}
                  <div className="ratio-quick-btns">
                    <button type="button" onClick={() => handleQuickRatio(0.25)}>
                      1/4 仓
                    </button>
                    <button type="button" onClick={() => handleQuickRatio(0.5)}>
                      半仓
                    </button>
                    <button type="button" onClick={() => handleQuickRatio(0.75)}>
                      3/4 仓
                    </button>
                    <button
                      type="button"
                      className="btn-full-cargo"
                      onClick={() => handleQuickRatio(1.0)}
                    >
                      {tradeMode === 'buy' ? '全仓满进' : '清仓卖出'}
                    </button>
                  </div>

                  {/* 费用明细预估 */}
                  <div className="trade-estimate-box">
                    <div className="est-row">
                      <span>成交货款</span>
                      <span>{rawTotalCost.toLocaleString()} 豆</span>
                    </div>
                    <div className="est-row">
                      <span>{tradeMode === 'buy' ? '交易佣金 (0.03%)' : '印花印费 (0.1%)'}</span>
                      <span>{tradeMode === 'buy' ? buyFee : sellFee} 豆</span>
                    </div>
                    <div className="est-divider" />
                    <div className="est-row est-row--final">
                      <span>{tradeMode === 'buy' ? '预计实扣' : '预计净收'}</span>
                      <span className={tradeMode === 'buy' ? 'text-warn' : 'text-gain'}>
                        {tradeMode === 'buy'
                          ? `${estimatedBuyTotal.toLocaleString()} 豆`
                          : `${estimatedSellNet.toLocaleString()} 豆`}
                      </span>
                    </div>
                  </div>

                  {/* 提交大按钮 */}
                  {tradeMode === 'buy' ? (
                    <button
                      type="button"
                      className="btn-stock-action btn-stock-action--buy"
                      disabled={submitting || tradeShares <= 0 || summary.availableBalance < estimatedBuyTotal}
                      onClick={handleBuy}
                    >
                      {submitting
                        ? '提交建仓中…'
                        : tradeSide === 'short'
                          ? `融券开空 · 冻结 ${estimatedBuyTotal.toLocaleString()} 豆`
                          : `立即买入 · ${estimatedBuyTotal.toLocaleString()} 豆`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-stock-action btn-stock-action--sell"
                      disabled={submitting || tradeShares <= 0 || (currentHolding?.shares || 0) < tradeShares}
                      onClick={handleSell}
                    >
                      {submitting
                        ? '提交平仓中…'
                        : tradeSide === 'short'
                          ? `买券平空 · ${tradeShares} ${currentMeta?.unitName}`
                          : `立即卖出 · 净收 ${estimatedSellNet.toLocaleString()} 豆`}
                    </button>
                  )}
                </div>
              </aside>
            </div>
          )}

          {/* 持仓列表标签页 */}
          {activeTab === 'holdings' && (
            <div className="stock-holdings-view">
              {holdings.length === 0 ? (
                <div className="stock-empty-box">
                  <div className="empty-icon">💼</div>
                  <div className="empty-title">当前尚无任何股票持仓</div>
                  <div className="empty-sub">
                    前往「标的行情」选购黄金、白银、茅台或新能源龙头，开启您的改命之旅！
                  </div>
                  <button
                    type="button"
                    className="btn-go-trade"
                    onClick={() => setActiveTab('market')}
                  >
                    立即去选股建仓
                  </button>
                </div>
              ) : (
                <div className="stock-table-card">
                  <table className="stock-data-table">
                    <thead>
                      <tr>
                        <th>标的代码 / 名称</th>
                        <th>持仓数量</th>
                        <th>成本均价</th>
                        <th>当前市价</th>
                        <th>持仓市值</th>
                        <th>浮动盈亏</th>
                        <th>盈亏率</th>
                        <th>快捷操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {holdings.map((h) => {
                        const isUp = h.floatingPnl >= 0;
                        const hSide: 'long' | 'short' = h.side ?? 'long';
                        return (
                          <tr key={`${h.symbol}-${hSide}`}>
                            <td>
                              <div className="td-stock-cell">
                                <span className="cell-name">
                                  <em className={`stock-side-badge is-${hSide}`}>
                                    {hSide === 'short' ? '空' : '多'}
                                  </em>
                                  {h.stockMeta.name}
                                </span>
                                <span className="cell-code">{h.stockMeta.displayCode}</span>
                              </div>
                            </td>
                            <td>
                              <strong className="cell-shares">
                                {h.shares} {h.stockMeta.unitName}
                              </strong>
                            </td>
                            <td>{h.avgCost.toFixed(2)}</td>
                            <td>{h.currentPrice.toFixed(2)}</td>
                            <td>
                              <strong>{h.marketValue.toLocaleString()} 豆</strong>
                            </td>
                            <td className={isUp ? 'text-gain' : 'text-loss'}>
                              {isUp ? `+${h.floatingPnl.toLocaleString()}` : h.floatingPnl.toLocaleString()} 豆
                            </td>
                            <td className={isUp ? 'text-gain' : 'text-loss'}>
                              {isUp ? `+${h.floatingPnlPercent}%` : `${h.floatingPnlPercent}%`}
                            </td>
                            <td>
                              <div className="td-actions-group">
                                <button
                                  type="button"
                                  className="btn-table-action btn-table-action--add"
                                  onClick={() => {
                                    setSelectedSymbol(h.symbol);
                                    setTradeSide(hSide);
                                    setTradeMode('buy');
                                    setActiveTab('market');
                                  }}
                                >
                                  加仓
                                </button>
                                <button
                                  type="button"
                                  className="btn-table-action btn-table-action--sell"
                                  onClick={() => {
                                    setSelectedSymbol(h.symbol);
                                    setTradeSide(hSide);
                                    setTradeMode('sell');
                                    setTradeShares(h.shares);
                                    setActiveTab('market');
                                  }}
                                >
                                  指定平仓
                                </button>
                                <button
                                  type="button"
                                  className="btn-table-action btn-table-action--quick"
                                  disabled={submitting}
                                  onClick={() => void handleQuickCloseHolding(h)}
                                >
                                  一键全平
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 订单历史明细标签页 */}
          {activeTab === 'orders' && (
            <div className="stock-orders-view">
              {orders.length === 0 ? (
                <div className="stock-empty-box">
                  <div className="empty-icon">📜</div>
                  <div className="empty-title">暂无交易订单记录</div>
                  <div className="empty-sub">您的买入与平仓流水将会详细保存在此，供随时对账。</div>
                </div>
              ) : (
                <div className="stock-table-card">
                  <table className="stock-data-table">
                    <thead>
                      <tr>
                        <th>成交时间</th>
                        <th>标的名称</th>
                        <th>交易方向</th>
                        <th>成交股数</th>
                        <th>成交价格</th>
                        <th>成交金额</th>
                        <th>手续费</th>
                        <th>实现盈亏</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => {
                        const isOpen = o.action === 'buy' || o.action === 'short_open';
                        const isProfit = o.realizedPnl >= 0;
                        const dirLabel =
                          o.action === 'buy'
                            ? '🔴 买入开多'
                            : o.action === 'sell'
                              ? '🟢 卖出平多'
                              : o.action === 'short_open'
                                ? '🔵 融券开空'
                                : '🟣 买券平空';
                        return (
                          <tr key={o.id}>
                            <td className="text-muted">
                              {new Date(o.createdAt).toLocaleString()}
                            </td>
                            <td>
                              <strong>{o.stockName}</strong> ({o.symbol})
                            </td>
                            <td>
                              <span className={`trade-dir-tag ${isOpen ? 'dir-buy' : 'dir-sell'}`}>
                                {dirLabel}
                              </span>
                            </td>
                            <td>{o.shares}</td>
                            <td>{o.price.toFixed(2)}</td>
                            <td>{o.totalAmount.toLocaleString()} 豆</td>
                            <td>{o.fee} 豆</td>
                            <td>
                              {isOpen ? (
                                <span className="text-muted">--</span>
                              ) : (
                                <span className={isProfit ? 'text-gain' : 'text-loss'}>
                                  {isProfit ? `+${o.realizedPnl.toLocaleString()}` : o.realizedPnl.toLocaleString()} 豆
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 股神收益榜标签页 */}
          {activeTab === 'leaderboard' && (
            <div className="stock-orders-view">
              {stockRank.length === 0 ? (
                <div className="stock-empty-box">
                  <div className="empty-icon">🏆</div>
                  <div className="empty-title">股神榜虚位以待</div>
                  <div className="empty-sub">参与股票做多或做空交易即可登榜，角逐全服股市操盘王！</div>
                </div>
              ) : (
                <div className="stock-table-card">
                  <table className="stock-data-table">
                    <thead>
                      <tr>
                        <th>名次</th>
                        <th>操盘手</th>
                        <th>持仓市值</th>
                        <th>当前浮盈</th>
                        <th>累计已实现盈亏</th>
                        <th>综合股神积分</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stockRank.map((entry) => (
                        <tr key={entry.userId} className={entry.userId === user.id ? 'is-me' : ''}>
                          <td>
                            <strong>
                              {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : entry.rank}
                            </strong>
                          </td>
                          <td>
                            <strong>{entry.nickname}</strong>
                          </td>
                          <td>{entry.totalMarketValue.toLocaleString()} 豆</td>
                          <td className={entry.totalFloatingPnl >= 0 ? 'text-gain' : 'text-loss'}>
                            {entry.totalFloatingPnl >= 0
                              ? `+${entry.totalFloatingPnl.toLocaleString()}`
                              : entry.totalFloatingPnl.toLocaleString()}{' '}
                            豆
                          </td>
                          <td className={entry.totalRealizedPnl >= 0 ? 'text-gain' : 'text-loss'}>
                            {entry.totalRealizedPnl >= 0
                              ? `+${entry.totalRealizedPnl.toLocaleString()}`
                              : entry.totalRealizedPnl.toLocaleString()}{' '}
                            豆
                          </td>
                          <td className={entry.totalStockScore >= 0 ? 'text-gain' : 'text-loss'}>
                            <strong>
                              {entry.totalStockScore >= 0
                                ? `+${entry.totalStockScore.toLocaleString()}`
                                : entry.totalStockScore.toLocaleString()}{' '}
                              豆
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 底部悬浮提示浮层 */}
        {toastMsg && <div className="stock-toast-float">{toastMsg}</div>}
      </div>
    </div>
  );
}
