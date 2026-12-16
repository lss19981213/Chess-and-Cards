import { randomInt } from 'node:crypto';

export interface SlotSymbolDef {
  id: string;
  name: string;
  icon: string;
  tier: 'jackpot' | 'fruit';
  /** 中间主线三连赔率（按总押注倍乘） */
  payout3: number;
  weight: number;
}

/**
 * 经典三列单线老虎机 6 大符号：
 * - 777：三连即触发超级大奖（×100）
 * - 西瓜 / 葡萄 / 橙子 / 柠檬 / 樱桃：三个相同水果即为小奖（×3 ~ ×10）
 */
export const SLOT_SYMBOLS: readonly SlotSymbolDef[] = [
  { id: '777', name: '777大奖', icon: '7️⃣', tier: 'jackpot', payout3: 100, weight: 4 },
  { id: 'watermelon', name: '好运西瓜', icon: '🍉', tier: 'fruit', payout3: 10, weight: 8 },
  { id: 'grape', name: '幸运葡萄', icon: '🍇', tier: 'fruit', payout3: 8, weight: 12 },
  { id: 'orange', name: '香甜橙子', icon: '🍊', tier: 'fruit', payout3: 6, weight: 17 },
  { id: 'lemon', name: '黄金柠檬', icon: '🍋', tier: 'fruit', payout3: 5, weight: 25 },
  { id: 'cherry', name: '红火樱桃', icon: '🍒', tier: 'fruit', payout3: 3, weight: 38 },
];

export const SLOT_BET_OPTIONS = [10, 50, 100, 500, 1000, 5000] as const;

/** 经典三列单线：中间水平一排 [row1, row1, row1] */
export const SLOT_PAYLINES: readonly (readonly number[])[] = [[1, 1, 1]];

/** 经典三列老虎机配置版本号：用于避免旧 25 线高命中配置误套用到单线高倍规则 */
export const SLOTS_CONFIG_VERSION = 2;

/** GM 端可实时调控的老虎机中奖概率参数 */
export interface SlotsConfig {
  /** 配置版本（经典三列版 = 2） */
  engineVersion?: number;
  /** 水果三连小奖概率 (0~60%，默认 18%) */
  hitRatePercent: number;
  /** 派彩倍率系数 (0.2~3.0，默认 1.0) */
  payoutMultiplier: number;
  /** 777 超级大奖触发概率 (0~10%，默认 0.25%) */
  jackpotRatePercent: number;
}

export const DEFAULT_SLOTS_CONFIG: SlotsConfig = {
  engineVersion: SLOTS_CONFIG_VERSION,
  hitRatePercent: 18,
  payoutMultiplier: 1.0,
  jackpotRatePercent: 0.25,
};

export function sanitizeSlotsConfig(raw?: Partial<SlotsConfig> | null): SlotsConfig {
  // 旧 25 线版本曾把 hitRatePercent 默认设为 50%；若直接沿用到单线水果机（最低 3 倍）会导致理论 RTP 超过 250%
  const isLegacyUnmigrated =
    Boolean(raw) &&
    Number(raw?.engineVersion ?? 1) < SLOTS_CONFIG_VERSION &&
    Number(raw?.hitRatePercent ?? 0) > 35;

  const source = isLegacyUnmigrated ? DEFAULT_SLOTS_CONFIG : raw;
  const hit = Number(source?.hitRatePercent);
  const mult = Number(source?.payoutMultiplier);
  const jp = Number(source?.jackpotRatePercent);

  return {
    engineVersion: SLOTS_CONFIG_VERSION,
    hitRatePercent: Number.isFinite(hit)
      ? Math.round(Math.min(60, Math.max(0, hit)) * 10) / 10
      : DEFAULT_SLOTS_CONFIG.hitRatePercent,
    payoutMultiplier: Number.isFinite(mult)
      ? Math.round(Math.min(3.0, Math.max(0.2, mult)) * 100) / 100
      : DEFAULT_SLOTS_CONFIG.payoutMultiplier,
    jackpotRatePercent: Number.isFinite(jp)
      ? Math.round(Math.min(10, Math.max(0, jp)) * 100) / 100
      : DEFAULT_SLOTS_CONFIG.jackpotRatePercent,
  };
}

const FRUIT_SYMBOLS = SLOT_SYMBOLS.filter((s) => s.tier === 'fruit');
const TOTAL_WEIGHT = SLOT_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);
const TOTAL_FRUIT_WEIGHT = FRUIT_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);

function pickWeightedSymbol(pool: readonly SlotSymbolDef[] = SLOT_SYMBOLS, totalWeight = TOTAL_WEIGHT): string {
  let r = randomInt(totalWeight);
  for (const sym of pool) {
    if (r < sym.weight) return sym.id;
    r -= sym.weight;
  }
  return pool[pool.length - 1]!.id;
}

/** 生成与中线图标错开的装饰性上下格图标，呈现真实机械滚轮感 */
function pickNeighborSymbol(centerId: string): string {
  const candidates = SLOT_SYMBOLS.filter((s) => s.id !== centerId);
  return candidates[randomInt(candidates.length)]!.id;
}

/** 生成一盘未中奖的经典 3 列 × 3 行网格（确保中间一排不会出现三相同） */
function buildLosingGrid(): string[][] {
  const s0 = pickWeightedSymbol();
  const s1 = pickWeightedSymbol();
  let s2 = pickWeightedSymbol();
  if (s0 === s1 && s1 === s2) {
    const others = SLOT_SYMBOLS.filter((s) => s.id !== s0);
    s2 = others[randomInt(others.length)]!.id;
  }
  return [
    [pickNeighborSymbol(s0), s0, pickNeighborSymbol(s0)],
    [pickNeighborSymbol(s1), s1, pickNeighborSymbol(s1)],
    [pickNeighborSymbol(s2), s2, pickNeighborSymbol(s2)],
  ];
}

/** 生成一盘指定三连中奖结果的经典 3 列 × 3 行网格 */
function buildWinningGrid(forceJackpot: boolean): string[][] {
  const winId = forceJackpot ? '777' : pickWeightedSymbol(FRUIT_SYMBOLS, TOTAL_FRUIT_WEIGHT);
  return [
    [pickNeighborSymbol(winId), winId, pickNeighborSymbol(winId)],
    [pickNeighborSymbol(winId), winId, pickNeighborSymbol(winId)],
    [pickNeighborSymbol(winId), winId, pickNeighborSymbol(winId)],
  ];
}

function evaluateGrid(
  reels: string[][],
  safeBet: number,
  payoutMultiplier: number,
): {
  winAmount: number;
  winningLines: number[];
  isJackpot: boolean;
  winTier: 'jackpot' | 'small' | null;
  winSymbol: string | null;
  winMultiplier: number;
} {
  const c0 = reels[0]?.[1];
  const c1 = reels[1]?.[1];
  const c2 = reels[2]?.[1];

  if (!c0 || c0 !== c1 || c1 !== c2) {
    return {
      winAmount: 0,
      winningLines: [],
      isJackpot: false,
      winTier: null,
      winSymbol: null,
      winMultiplier: 0,
    };
  }

  const def = SLOT_SYMBOLS.find((s) => s.id === c0);
  if (!def) {
    return {
      winAmount: 0,
      winningLines: [],
      isJackpot: false,
      winTier: null,
      winSymbol: null,
      winMultiplier: 0,
    };
  }

  const isJackpot = def.id === '777';
  const winMultiplier = Math.round(def.payout3 * payoutMultiplier * 100) / 100;
  const winAmount = Math.max(0, Math.round(def.payout3 * safeBet * payoutMultiplier));
  return {
    winAmount,
    winningLines: winAmount > 0 ? [0] : [],
    isJackpot,
    winTier: isJackpot ? 'jackpot' : 'small',
    winSymbol: def.id,
    winMultiplier,
  };
}

export interface ComputedSlotSpin {
  reels: string[][];
  betPerLine: number;
  lines: number;
  totalBet: number;
  winAmount: number;
  netDelta: number;
  winningLines: number[];
  isJackpot: boolean;
  winTier: 'jackpot' | 'small' | null;
  winSymbol: string | null;
  winMultiplier: number;
}

/**
 * 服务端权威经典三列老虎机摇奖引擎：
 * - 3 列 × 3 行视窗，聚焦中间唯一主奖线
 * - 3 个 777 = 超级大奖（×100）；3 个相同水果 = 水果小奖（×3 ~ ×10）
 * - 支持 GM 实时调整小奖率、派彩倍率与 777 大奖率，展示与结算 100% 一致
 */
export function rollSlots(
  betPerLine: number,
  _lines = 1,
  rawConfig?: Partial<SlotsConfig> | null,
): ComputedSlotSpin {
  const safeBet = Math.max(10, Math.floor(betPerLine));
  const cfg = sanitizeSlotsConfig(rawConfig);

  const jackpotRoll = randomInt(10000) < Math.round(cfg.jackpotRatePercent * 100);
  const fruitRoll = !jackpotRoll && randomInt(10000) < Math.round(cfg.hitRatePercent * 100);

  const reels = jackpotRoll
    ? buildWinningGrid(true)
    : fruitRoll
      ? buildWinningGrid(false)
      : buildLosingGrid();

  const finalEval = evaluateGrid(reels, safeBet, cfg.payoutMultiplier);
  const totalBet = safeBet;
  const netDelta = finalEval.winAmount - totalBet;

  return {
    reels,
    betPerLine: safeBet,
    lines: 1,
    totalBet,
    winAmount: finalEval.winAmount,
    netDelta,
    winningLines: finalEval.winningLines,
    isJackpot: finalEval.isJackpot,
    winTier: finalEval.winTier,
    winSymbol: finalEval.winSymbol,
    winMultiplier: finalEval.winMultiplier,
  };
}
