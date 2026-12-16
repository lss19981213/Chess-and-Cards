import type { GameMeta, GameSnapshot, SettlementEntry } from '@cc/protocol';
import type { GameIntent, RoomContext } from '@cc/game-sdk';
import { BaseGamePlugin } from '@cc/game-sdk';

export type SlotSymbol =
  | '777'
  | 'WATERMELON'
  | 'GRAPE'
  | 'ORANGE'
  | 'LEMON'
  | 'CHERRY';

export interface PaylineWin {
  lineIndex: number;
  symbol: SlotSymbol;
  count: number;
  payout: number;
  tier: 'jackpot' | 'small';
}

export const PAYTABLE: Record<SlotSymbol, Record<number, number>> = {
  '777': { 3: 100 },
  WATERMELON: { 3: 10 },
  GRAPE: { 3: 8 },
  ORANGE: { 3: 6 },
  LEMON: { 3: 5 },
  CHERRY: { 3: 3 },
};

/** 经典三列单中奖线：中间水平一排 */
export const PAYLINES: number[][] = [[1, 1, 1]];

const WEIGHTED_REEL: SlotSymbol[] = [
  'CHERRY', 'CHERRY', 'CHERRY', 'CHERRY', 'CHERRY',
  'LEMON', 'LEMON', 'LEMON', 'LEMON',
  'ORANGE', 'ORANGE', 'ORANGE',
  'GRAPE', 'GRAPE', 'GRAPE',
  'WATERMELON', 'WATERMELON',
  '777',
];

interface SpinResult {
  playerId: string;
  grid: SlotSymbol[][]; // 3 reels x 3 rows
  totalBet: number;
  totalWin: number;
  wins: PaylineWin[];
  jackpotHit: boolean;
}

interface State {
  grid: SlotSymbol[][];
  lastSpin: SpinResult | null;
  jackpot: number;
  history: SpinResult[];
}

function randomSymbol(): SlotSymbol {
  return WEIGHTED_REEL[Math.floor(Math.random() * WEIGHTED_REEL.length)]!;
}

function generateRandomGrid(): SlotSymbol[][] {
  const grid: SlotSymbol[][] = [];
  for (let r = 0; r < 3; r++) {
    grid.push([randomSymbol(), randomSymbol(), randomSymbol()]);
  }
  return grid;
}

export class SlotsPlugin extends BaseGamePlugin {
  override readonly meta: GameMeta = {
    gameId: 'slots',
    name: '经典老虎机',
    description: '经典三列水果 777 老虎机：777 三连超级大奖 ×100，相同水果三连即赢小奖',
    icon: '🎰',
    minPlayers: 1,
    maxPlayers: 5,
    version: '2.0.0',
    clientBundle: '',
    tags: ['老虎机', '娱乐', '常驻', '单人/多人', '下注'],
    category: 'slots',
    persistent: true,
  };

  override readonly commands = ['spin'] as const;

  private state: State = {
    grid: generateRandomGrid(),
    lastSpin: null,
    jackpot: 888888,
    history: [],
  };

  override onRoomCreate(_ctx: RoomContext): void {
    this.state = {
      grid: generateRandomGrid(),
      lastSpin: null,
      jackpot: 888888,
      history: [],
    };
  }

  override onRoundStart(_ctx: RoomContext): void {
    // 独立即时旋转玩法，状态持久化
  }

  override async onIntent(ctx: RoomContext, playerId: string, intent: GameIntent): Promise<void> {
    if (intent.cmd !== 'spin') throw new Error(`不支持的操作: ${intent.cmd}`);

    const totalBet = Math.max(10, Math.floor(Number(intent.payload?.bet ?? intent.payload?.betPerLine ?? 100)));

    const isBot = ctx.getPlayer(playerId)?.isBot === true;
    if (!isBot) {
      await ctx.charge(playerId, totalBet);
    }

    // 随机摇奖 3 列 x 3 行，判定中间一排三个相同图案
    const grid = generateRandomGrid();
    const c0 = grid[0]![1]!;
    const c1 = grid[1]![1]!;
    const c2 = grid[2]![1]!;

    const wins: PaylineWin[] = [];
    let totalWin = 0;
    let jackpotHit = false;

    if (c0 === c1 && c1 === c2) {
      const mult = PAYTABLE[c0]?.[3] ?? 0;
      if (mult > 0) {
        totalWin = totalBet * mult;
        jackpotHit = c0 === '777';
        wins.push({
          lineIndex: 0,
          symbol: c0,
          count: 3,
          payout: totalWin,
          tier: jackpotHit ? 'jackpot' : 'small',
        });
      }
    }

    const netDelta = totalWin - totalBet;
    this.state.jackpot += Math.floor(totalBet * 0.05);

    const spinResult: SpinResult = {
      playerId,
      grid,
      totalBet,
      totalWin,
      wins,
      jackpotHit,
    };

    this.state.grid = grid;
    this.state.lastSpin = spinResult;
    this.state.history = [spinResult, ...this.state.history].slice(0, 20);

    ctx.markDirty();

    if (!isBot) {
      const entries: SettlementEntry[] = [
        {
          playerId,
          currency: 'coin' as const,
          delta: netDelta,
          reason: jackpotHit ? 'slots.jackpot' : 'slots.spin',
        },
      ];
      ctx.settle({
        entries,
        winners: totalWin > 0 ? [playerId] : [],
      });
    }
  }

  override getSnapshot(ctx: RoomContext, _viewerId: string | null): GameSnapshot {
    return {
      phase: 'ready',
      round: ctx.config.round,
      grid: this.state.grid,
      lastSpin: this.state.lastSpin,
      jackpot: this.state.jackpot,
      paylines: PAYLINES,
      paytable: PAYTABLE,
      players: ctx.players.map((p) => ({
        playerId: p.playerId,
        nickname: p.nickname,
        isBot: p.isBot,
      })),
      history: this.state.history.slice(0, 10),
    };
  }

  override getCurrentActor(): string | null {
    return null;
  }
}

export default SlotsPlugin;
