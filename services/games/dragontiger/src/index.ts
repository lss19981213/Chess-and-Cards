import type { GameMeta, GameSnapshot } from '@cc/protocol';
import type { GameIntent, PlayerContext, RoomContext, SettlementInput } from '@cc/game-sdk';
import {
  BET_LIMITS,
  BaseGamePlugin,
  TicketBook,
  assertBetAmount,
  createCardDeck,
  shuffleWithSeed,
  type Card,
} from '@cc/game-sdk';

/**
 * 龙虎斗（百人竞技常驻版）
 * - 使用 8 副扑克牌（去大小王，共 416 张），每局龙 / 虎各发 1 张明牌直接比点数
 * - 点数顺序：A(1) < 2 < 3 < ... < 10 < J(11) < Q(12) < K(13)，主区只比点数不比花色
 * - 赔率：
 *   1. 龙 (dragon) / 虎 (tiger)：1 : 1；若开出和局，退还 50% 本金（净亏 50%）
 *   2. 和 (tie)：1 : 8
 *   3. 同花和 (suited_tie)：1 : 50（点数与花色均完全相同）
 *   4. 龙大/龙小、虎大/虎小：1 : 1（大=8~K，小=A~6；开出 7 点时大小通杀）
 * - 常驻运行节奏：24 秒下注 + 8 秒开牌特效展示 + 3 秒间隔
 */

const BET_MS = 24_000;
const REVEAL_MS = 8_000;
const IDLE_MS = 3_000;

const { minBet: MIN_BET, maxBet: MAX_BET, maxTotal: MAX_TOTAL } = BET_LIMITS;
const HISTORY_LIMIT = 40;
const DECK_COUNT = 8;

const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export type DragonTigerArea =
  | 'dragon'
  | 'tiger'
  | 'tie'
  | 'suited_tie'
  | 'dragon_big'
  | 'dragon_small'
  | 'tiger_big'
  | 'tiger_small';

type Phase = 'bet' | 'reveal' | 'idle';
export type DragonTigerOutcome = 'dragon' | 'tiger' | 'tie';

type PlayerBet = Record<DragonTigerArea, number>;

interface RoundResult {
  playerId: string;
  nickname: string;
  delta: number;
  detail: string;
}

interface HistoryItem {
  round: number;
  dragonPoints: number;
  dragonSuit: string;
  tigerPoints: number;
  tigerSuit: string;
  outcome: DragonTigerOutcome;
  suitedTie: boolean;
}

interface BotPlan {
  playerId: string;
  area: DragonTigerArea;
  amount: number;
  at: number;
  done: boolean;
}

interface State {
  phase: Phase;
  phaseEndsAt: number;
  dragonCard: Card | null;
  tigerCard: Card | null;
  dragonPoints: number;
  tigerPoints: number;
  outcome: DragonTigerOutcome | null;
  suitedTie: boolean;
  bets: Map<string, PlayerBet>;
  results: RoundResult[];
  history: HistoryItem[];
  roundNo: number;
  streaks: Map<string, number>;
  botPlans: BotPlan[];
  /** 真人下注即时扣款凭证（支持单区撤注与全撤） */
  tickets: TicketBook;
}

const VALID_AREAS: readonly DragonTigerArea[] = [
  'dragon',
  'tiger',
  'tie',
  'suited_tie',
  'dragon_big',
  'dragon_small',
  'tiger_big',
  'tiger_small',
];

function emptyBet(): PlayerBet {
  return {
    dragon: 0,
    tiger: 0,
    tie: 0,
    suited_tie: 0,
    dragon_big: 0,
    dragon_small: 0,
    tiger_big: 0,
    tiger_small: 0,
  };
}

/** 龙虎斗点数映射：A(rank=14) 为 1 点最小，2-10 按面值，J=11、Q=12、K=13 */
export function dragonTigerPoints(rank: number): number {
  return rank === 14 ? 1 : rank;
}

function emptyState(): State {
  return {
    phase: 'bet',
    phaseEndsAt: 0,
    dragonCard: null,
    tigerCard: null,
    dragonPoints: 0,
    tigerPoints: 0,
    outcome: null,
    suitedTie: false,
    bets: new Map(),
    results: [],
    history: [],
    roundNo: 0,
    streaks: new Map(),
    botPlans: [],
    tickets: new TicketBook(),
  };
}

export class DragonTigerPlugin extends BaseGamePlugin {
  override readonly commands = ['bet', 'clear'] as const;

  override readonly meta: GameMeta = {
    gameId: 'dragontiger',
    name: '龙虎斗',
    description: '一牌定乾坤！押龙、押虎或同花和 50 倍大奖，和局退还龙虎一半本金',
    version: '1.0.0',
    clientBundle: '',
    minPlayers: 1,
    maxPlayers: 5,
    tags: ['牌类', '常驻', '下注', '极速'],
    category: 'live',
    persistent: true,
    icon: '🐉',
  };

  private state: State = emptyState();

  override onRoomCreate(_ctx: RoomContext): void {
    this.state = emptyState();
  }

  override onRoundStart(ctx: RoomContext): void {
    const deck = shuffleWithSeed(
      Array.from({ length: DECK_COUNT }, () => createCardDeck(RANKS, false)).flat(),
      `${ctx.config.seed}:${ctx.config.round}`,
    );

    const dragonCard = deck[0]!;
    const tigerCard = deck[1]!;

    this.state = {
      ...emptyState(),
      phase: 'bet',
      phaseEndsAt: Date.now() + BET_MS,
      dragonCard,
      tigerCard,
      dragonPoints: dragonTigerPoints(dragonCard.rank),
      tigerPoints: dragonTigerPoints(tigerCard.rank),
      roundNo: ctx.config.round,
      // 保留跨局路单与连胜记录
      history: this.state.history,
      streaks: this.state.streaks,
    };

    this.planBotBets(ctx);
  }

  /** 机器人拟真下注计划：按难度分配龙虎主区与边注比例 */
  private planBotBets(ctx: RoomContext): void {
    const now = Date.now();
    const plans: BotPlan[] = [];
    for (const bot of ctx.players) {
      if (!bot.isBot) continue;
      if (Math.random() > 0.68) continue;
      const diff = bot.botDifficulty ?? 'medium';
      const betCount = Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < betCount; i += 1) {
        const r = Math.random();
        let area: DragonTigerArea;
        if (diff === 'high') {
          area = r < 0.48 ? 'dragon' : r < 0.96 ? 'tiger' : 'tie';
        } else if (diff === 'low') {
          const pool: DragonTigerArea[] = [
            'dragon',
            'tiger',
            'tie',
            'suited_tie',
            'dragon_big',
            'dragon_small',
            'tiger_big',
            'tiger_small',
          ];
          area = pool[Math.floor(Math.random() * pool.length)]!;
        } else {
          area =
            r < 0.42
              ? 'dragon'
              : r < 0.84
                ? 'tiger'
                : r < 0.92
                  ? 'tie'
                  : r < 0.95
                    ? 'dragon_big'
                    : r < 0.98
                      ? 'tiger_small'
                      : 'suited_tie';
        }
        const amounts = diff === 'high' ? [50, 100, 500] : diff === 'low' ? [10, 20, 50] : [10, 50, 100, 200];
        plans.push({
          playerId: bot.playerId,
          area,
          amount: amounts[Math.floor(Math.random() * amounts.length)]!,
          at: now + 500 + Math.random() * (BET_MS - 3600),
          done: false,
        });
      }
    }
    this.state.botPlans = plans;
  }

  override async onIntent(ctx: RoomContext, playerId: string, intent: GameIntent): Promise<void> {
    if (this.state.phase !== 'bet') throw new Error('本局已封盘，请等待下一局');

    // 撤注：先按凭证全额退还扣款，再更新下注账本
    if (intent.cmd === 'clear') {
      const area = String(intent.payload?.area ?? '');
      if (area && !VALID_AREAS.includes(area as DragonTigerArea)) {
        throw new Error('撤注区域不合法');
      }
      const dropped = this.state.tickets.peek(playerId, area || undefined);
      for (const ticket of dropped) await ctx.refund(playerId, ticket.ref);
      this.state.tickets.take(playerId, area || undefined);

      if (!area) {
        this.state.bets.delete(playerId);
      } else {
        const bet = this.state.bets.get(playerId);
        if (bet) {
          for (const ticket of dropped) {
            bet[ticket.area as DragonTigerArea] -= ticket.amount;
          }
          if (bet[area as DragonTigerArea] < 0) bet[area as DragonTigerArea] = 0;
        }
      }
      ctx.markDirty();
      return;
    }

    if (intent.cmd !== 'bet') throw new Error(`不支持的操作: ${intent.cmd}`);

    const area = String(intent.payload?.area ?? '') as DragonTigerArea;
    if (!VALID_AREAS.includes(area)) throw new Error('下注区域不合法');

    const amount = assertBetAmount(intent.payload?.amount);
    const isBot = ctx.getPlayer(playerId)?.isBot === true;
    const roundBefore = this.state.roundNo;
    const ref = isBot ? '' : await ctx.charge(playerId, amount);

    // 并发防护：异步扣款期间若已封盘或跨局，立即退回迟到下注
    if (this.state.roundNo !== roundBefore || this.state.phase !== 'bet') {
      if (ref) await ctx.refund(playerId, ref);
      throw new Error('本局已封盘，请等待下一局');
    }

    const current = this.state.bets.get(playerId) ?? emptyBet();
    current[area] += amount;
    this.state.bets.set(playerId, current);
    if (ref) this.state.tickets.add(playerId, { ref, area, amount });
    ctx.markDirty();
  }

  override onTick(ctx: RoomContext): void {
    const now = Date.now();

    if (this.state.phase === 'bet') {
      let changed = false;
      for (const plan of this.state.botPlans) {
        if (plan.done || plan.at > now) continue;
        plan.done = true;
        const bet = this.state.bets.get(plan.playerId) ?? emptyBet();
        bet[plan.area] += plan.amount;
        this.state.bets.set(plan.playerId, bet);
        changed = true;
      }
      if (changed) ctx.markDirty();
    }

    if (now < this.state.phaseEndsAt) return;

    if (this.state.phase === 'bet') {
      this.reveal(ctx);
      return;
    }
    if (this.state.phase === 'reveal') {
      this.state.phase = 'idle';
      this.state.phaseEndsAt = now + IDLE_MS;
      ctx.markDirty();
      return;
    }
    ctx.beginRound();
  }

  private reveal(ctx: RoomContext): void {
    const dCard = this.state.dragonCard;
    const tCard = this.state.tigerCard;
    const dp = this.state.dragonPoints;
    const tp = this.state.tigerPoints;

    const outcome: DragonTigerOutcome = dp > tp ? 'dragon' : tp > dp ? 'tiger' : 'tie';
    const suitedTie = outcome === 'tie' && Boolean(dCard && tCard && dCard.suit === tCard.suit);

    this.state.outcome = outcome;
    this.state.suitedTie = suitedTie;

    const entries: SettlementInput['entries'] = [];
    const results: RoundResult[] = [];

    for (const [playerId, bet] of this.state.bets) {
      let delta = 0;
      const hits: string[] = [];

      // 1. 押龙 / 押虎：胜 1:1；和局退一半本金（仅扣 50%）；负全扣
      if (bet.dragon > 0) {
        if (outcome === 'dragon') {
          delta += bet.dragon;
          hits.push(`龙+${bet.dragon}`);
        } else if (outcome === 'tie') {
          const lossHalf = Math.floor(bet.dragon / 2);
          delta -= lossHalf;
          hits.push(`龙和退半-${lossHalf}`);
        } else {
          delta -= bet.dragon;
        }
      }

      if (bet.tiger > 0) {
        if (outcome === 'tiger') {
          delta += bet.tiger;
          hits.push(`虎+${bet.tiger}`);
        } else if (outcome === 'tie') {
          const lossHalf = Math.floor(bet.tiger / 2);
          delta -= lossHalf;
          hits.push(`虎和退半-${lossHalf}`);
        } else {
          delta -= bet.tiger;
        }
      }

      // 2. 押和 1:8
      if (bet.tie > 0) {
        if (outcome === 'tie') {
          const win = bet.tie * 8;
          delta += win;
          hits.push(`和+${win}`);
        } else {
          delta -= bet.tie;
        }
      }

      // 3. 押同花和 1:50
      if (bet.suited_tie > 0) {
        if (suitedTie) {
          const win = bet.suited_tie * 50;
          delta += win;
          hits.push(`同花和+${win}`);
        } else {
          delta -= bet.suited_tie;
        }
      }

      // 4. 大小盘口：8~K 为大，A~6 为小，7 点通杀
      if (bet.dragon_big > 0) {
        if (dp >= 8) {
          delta += bet.dragon_big;
          hits.push(`龙大+${bet.dragon_big}`);
        } else {
          delta -= bet.dragon_big;
        }
      }
      if (bet.dragon_small > 0) {
        if (dp <= 6) {
          delta += bet.dragon_small;
          hits.push(`龙小+${bet.dragon_small}`);
        } else {
          delta -= bet.dragon_small;
        }
      }
      if (bet.tiger_big > 0) {
        if (tp >= 8) {
          delta += bet.tiger_big;
          hits.push(`虎大+${bet.tiger_big}`);
        } else {
          delta -= bet.tiger_big;
        }
      }
      if (bet.tiger_small > 0) {
        if (tp <= 6) {
          delta += bet.tiger_small;
          hits.push(`虎小+${bet.tiger_small}`);
        } else {
          delta -= bet.tiger_small;
        }
      }

      // 真人持即时扣款凭证时即使净盈亏为 0 也必须入结算账本以归还本金
      const staked = this.state.tickets.peek(playerId).length > 0;
      if (delta === 0 && hits.length === 0 && !staked) continue;

      const streak = delta > 0 ? (this.state.streaks.get(playerId) ?? 0) + 1 : 0;
      this.state.streaks.set(playerId, streak);

      const nickname = ctx.getPlayer(playerId)?.nickname ?? '玩家';
      results.push({
        playerId,
        nickname,
        delta,
        detail: hits.join(' ') || (dp === 7 || tp === 7 ? '开7未中' : '未命中'),
      });

      if (staked && ctx.getPlayer(playerId)?.isBot !== true) {
        entries.push({ playerId, currency: 'coin', delta, reason: 'game.dragontiger' });
      }
    }

    this.state.results = results;
    this.state.history = [
      ...this.state.history,
      {
        round: this.state.roundNo,
        dragonPoints: dp,
        dragonSuit: dCard?.suit ?? 'S',
        tigerPoints: tp,
        tigerSuit: tCard?.suit ?? 'H',
        outcome,
        suitedTie,
      },
    ].slice(-HISTORY_LIMIT);

    this.state.phase = 'reveal';
    this.state.phaseEndsAt = Date.now() + REVEAL_MS;
    ctx.markDirty();

    ctx.settle({
      winners: results.filter((row) => row.delta > 0).map((row) => row.playerId),
      entries,
    });
  }

  override getSnapshot(ctx: RoomContext, viewerId: string | null): GameSnapshot {
    const revealed = this.state.phase !== 'bet';
    const zoneTotals: PlayerBet = emptyBet();

    for (const bet of this.state.bets.values()) {
      for (const area of VALID_AREAS) {
        zoneTotals[area] += bet[area] ?? 0;
      }
    }

    const myBet = viewerId ? (this.state.bets.get(viewerId) ?? emptyBet()) : emptyBet();
    const mapCard = (card: Card | null) =>
      revealed && card ? { id: card.id, rank: card.rank, suit: card.suit } : null;

    return {
      phase: this.state.phase,
      round: this.state.roundNo,
      remainMs: Math.max(0, this.state.phaseEndsAt - Date.now()),
      phaseDurationMs:
        this.state.phase === 'bet' ? BET_MS : this.state.phase === 'reveal' ? REVEAL_MS : IDLE_MS,
      dragon: {
        points: revealed ? this.state.dragonPoints : null,
        card: mapCard(this.state.dragonCard),
      },
      tiger: {
        points: revealed ? this.state.tigerPoints : null,
        card: mapCard(this.state.tigerCard),
      },
      outcome: revealed ? this.state.outcome : null,
      suitedTie: revealed ? this.state.suitedTie : false,
      myBet,
      zoneTotals,
      myStreak: viewerId ? (this.state.streaks.get(viewerId) ?? 0) : 0,
      results: this.state.results,
      history: this.state.history,
      limits: { min: MIN_BET, max: MAX_BET, total: MAX_TOTAL },
      players: ctx.players.map((p: PlayerContext) => ({
        playerId: p.playerId,
        nickname: p.nickname,
        isBot: p.isBot,
      })),
    };
  }

  override getCurrentActor(): string | null {
    return null;
  }
}
