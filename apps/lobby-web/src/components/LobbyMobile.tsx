import { useMemo, useState } from 'react';
import { computeLevelInfo, levelTitleFor, type GameMeta } from '@cc/protocol';
import { fantasyClawOAuthStartUrl, type GameCategoryDef, type User } from '../api';
import { audio } from '../audio';
import { GAME_ART, isPersistentGame, STAKES_MAP } from '../game-registry';
import { gameStatusBadge, gameUnavailableToast, isGameJoinable } from '../gameAvailability';
import { AvatarFrameModal } from './AvatarFrameModal';
import { AvatarWithFrame } from './AvatarWithFrame';
import { Chip } from './Chip';
import { DealerWardrobeModal } from './DealerWardrobeModal';
import { FeedbackModal } from './FeedbackModal';
import {
  IconCrown,
  IconFriends,
  IconGift,
  IconMail,
  IconMusic,
  IconNext,
  IconNotice,
  IconRules,
  IconSound,
  IconTrophy,
  IconUser,
} from './Icons';
import { LuxurySlotsModal } from './LuxurySlotsModal';
import { StockMarketModal } from './StockMarketModal';
import '../portrait-h5.css';

interface Props {
  user: User | null;
  games: GameMeta[];
  categories: GameCategoryDef[];
  activeTab: string;
  onTab: (key: string) => void;
  onEnter: (game: GameMeta) => void;
  onQuickPlay: (game: GameMeta) => void;
  onLogin: () => void;
  onRegister?: () => void;
  onTasks: () => void;
  onFriends?: () => void;
  onLeaderboard: () => void;
  onProfile: () => void;
  onNotices: () => void;
  onMail?: () => void;
  onRules: () => void;
  onLogout?: () => void;
  onBalanceChange?: (newBalance: number) => void;
  onUserUpdate?: (patch: Partial<User>) => void;
  mailAlert: number;
  friendAlert: number;
  ticketUnread?: number;
  liveSummary?: Record<string, { rooms: number; humans: number; bots: number; spectators: number }>;
}

/** 去掉文案前面的装饰 emoji，保留清晰简洁的手机卡片副标题 */
function stakeLine(gameId: string): string {
  const raw = STAKES_MAP[gameId] ?? '';
  return raw.replace(/^[^\u4e00-\u9fffA-Za-z0-9]+/, '').trim();
}

/**
 * 手机竖屏大厅（H5 Grand Obsidian & Liquid Gold 风格）
 * - 顶栏呈现等级名片 + 筹码钱包 + 救济提醒
 * - 热门功能横条一键直达改命股市、老虎机、福利、衣柜与荷官装扮
 * - 双列 3:4 奢华游戏海报卡片（含实时桌台角标与右下「选台」钮）
 * - 底部 5 键矢量金标 Dock 栏；「我的」页配备 VIP 等级卡、九宫功能卡与完善设置列表
 */
export function LobbyMobile({
  user,
  games,
  categories,
  activeTab,
  onTab,
  onEnter,
  onQuickPlay,
  onLogin,
  onRegister,
  onTasks,
  onFriends,
  onLeaderboard,
  onProfile,
  onNotices,
  onMail,
  onRules,
  onLogout,
  onBalanceChange,
  onUserUpdate,
  mailAlert,
  friendAlert,
  ticketUnread = 0,
  liveSummary = {},
}: Props) {
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [stocksOpen, setStocksOpen] = useState(false);
  const [framesOpen, setFramesOpen] = useState(false);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [musicOn, setMusicOn] = useState(audio.musicOn);
  const [sfxOn, setSfxOn] = useState(audio.sfxOn);
  const [trackName, setTrackName] = useState(audio.trackName);
  const [dock, setDock] = useState<'hall' | 'mine'>('hall');
  const [localToast, setLocalToast] = useState<string | null>(null);

  const levelInfo = useMemo(
    () => computeLevelInfo(user?.level, user?.xp, user?.rewardedLevel),
    [user?.level, user?.xp, user?.rewardedLevel],
  );
  const mineBadge = mailAlert + friendAlert + ticketUnread;
  const isLowBalance = Boolean(user && user.balance < 100);

  const showToast = (msg: string) => {
    setLocalToast(msg);
    window.setTimeout(() => setLocalToast(null), 2600);
  };

  return (
    <div className="h5-lobby">
      {/* 1. 曜金顶栏 */}
      <header className="h5-top">
        <button type="button" className="h5-user" onClick={() => (user ? onProfile() : onLogin())}>
          <AvatarWithFrame
            nickname={user?.nickname ?? '牌友'}
            avatar={user?.avatar}
            frameId={user?.equippedFrame || 'frame_default'}
            size={36}
          />
          <div className="h5-user__meta">
            <span className="h5-user__name">{user ? user.nickname : '点击登录 / 注册'}</span>
            {user && (
              <span className="h5-user__lv">
                Lv.{levelInfo.level} · {levelTitleFor(levelInfo.level)}
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          className={`h5-coin${isLowBalance ? ' is-low' : ''}`}
          onClick={() => (user ? onTasks() : onLogin())}
        >
          <Chip size={17} />
          <strong>{user ? user.balance.toLocaleString() : '领体验豆'}</strong>
          <span className="h5-coin__plus">{isLowBalance ? '救' : '+'}</span>
        </button>
      </header>

      {/* 未登录欢迎引导条 / 低余额救济提示 */}
      {dock === 'hall' && !user && (
        <div className="h5-guest-bar">
          <div className="h5-guest-bar__info">
            <strong>🎁 注册即送体验筹码</strong>
            <span>绑定邮箱或奇幻维度永久保存战绩</span>
          </div>
          <div className="h5-guest-bar__btns">
            <button
              type="button"
              className="h5-btn-oauth"
              onClick={() => {
                audio.play('click');
                window.location.href = fantasyClawOAuthStartUrl();
              }}
            >
              🌌 奇幻登录
            </button>
            <button
              type="button"
              className="h5-btn-gold"
              onClick={() => {
                audio.play('click');
                (onRegister ?? onLogin)();
              }}
            >
              立即登录
            </button>
          </div>
        </div>
      )}

      {dock === 'hall' && isLowBalance && (
        <button type="button" className="h5-relief-bar" onClick={onTasks}>
          <span>🆘 筹码不足 100 · 点击免费领取每日救济金</span>
          <strong>去领取 ›</strong>
        </button>
      )}

      {/* 大厅页：快捷金刚横条 + 分类栏 */}
      {dock === 'hall' && (
        <>
          <div className="h5-quick-strip" role="region" aria-label="热门功能入口">
            <button
              type="button"
              className="h5-quick-pill is-stocks"
              onClick={() => {
                audio.play('click');
                if (user) setStocksOpen(true);
                else onLogin();
              }}
            >
              <span>📈</span>
              <span>改命股市</span>
              <em>HOT</em>
            </button>
            <button
              type="button"
              className="h5-quick-pill is-slots"
              onClick={() => {
                audio.play('click');
                if (user) setSlotsOpen(true);
                else onLogin();
              }}
            >
              <span>🎰</span>
              <span>老虎机</span>
            </button>
            <button
              type="button"
              className="h5-quick-pill"
              onClick={() => {
                audio.play('click');
                if (user) setFramesOpen(true);
                else onLogin();
              }}
            >
              <span>🖼️</span>
              <span>头像框</span>
            </button>
            <button
              type="button"
              className="h5-quick-pill"
              onClick={() => {
                audio.play('click');
                if (user) setWardrobeOpen(true);
                else onLogin();
              }}
            >
              <span>👘</span>
              <span>荷官换装</span>
            </button>
            <button
              type="button"
              className="h5-quick-pill"
              onClick={() => {
                audio.play('click');
                onNotices();
              }}
            >
              <span>📢</span>
              <span>平台公告</span>
            </button>
          </div>

          <div className="h5-tabs" role="tablist">
            {categories.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                className={`h5-tab${activeTab === tab.key ? ' is-on' : ''}`}
                onClick={() => onTab(tab.key)}
              >
                <span className="h5-tab__ico" aria-hidden>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* 主滚动内容区 */}
      <main className="h5-scroll">
        {dock === 'mine' ? (
          <section className="h5-mine" aria-label="个人中心与设置">
            {/* VIP 身份总览金卡 */}
            <div
              className="h5-vip-card"
              onClick={() => (user ? onProfile() : onLogin())}
              role="button"
              tabIndex={0}
            >
              <div className="h5-vip-card__top">
                <AvatarWithFrame
                  nickname={user?.nickname ?? '牌友'}
                  avatar={user?.avatar}
                  frameId={user?.equippedFrame || 'frame_default'}
                  size={56}
                />
                <div className="h5-vip-card__id">
                  <div className="h5-vip-card__name">
                    <strong>{user ? user.nickname : '登录 / 注册'}</strong>
                    {user && <span className="h5-vip-badge">Lv.{levelInfo.level} {levelTitleFor(levelInfo.level)}</span>}
                  </div>
                  <p>{user ? '点击查看个人资料、战绩胜率与修改头像 ›' : '登录后同步资产、经验等级与历史战绩 ›'}</p>
                </div>
              </div>
              {user && (
                <div className="h5-vip-card__xp">
                  <div className="h5-vip-xp-head">
                    <span>升级经验 {levelInfo.xpFormatted} / {levelInfo.requiredXpFormatted}</span>
                    <b>{levelInfo.isMax ? '满级' : `${levelInfo.percent}%`}</b>
                  </div>
                  <div className="h5-vip-xp-track">
                    <i style={{ width: `${Math.min(100, Math.max(4, levelInfo.percent))}%` }} />
                  </div>
                </div>
              )}
            </div>

            {!user && (
              <div className="h5-mine-auth-row">
                <button type="button" className="h5-mine__register" onClick={() => (onRegister ?? onLogin)()}>
                  注册账号领 1,000 欢乐豆
                </button>
              </div>
            )}

            {/* 常用功能 3x2 瓷砖区 */}
            <div className="h5-mine-tiles">
              <button
                type="button"
                className="h5-tile"
                onClick={() => (user ? setFramesOpen(true) : onLogin())}
              >
                <IconCrown size={22} />
                <span>头像框衣柜</span>
              </button>
              <button
                type="button"
                className="h5-tile"
                onClick={() => (user ? setWardrobeOpen(true) : onLogin())}
              >
                <span className="h5-tile__emoji">👘</span>
                <span>荷官换装</span>
              </button>
              <button
                type="button"
                className="h5-tile"
                onClick={() => (user ? setStocksOpen(true) : onLogin())}
              >
                <span className="h5-tile__emoji">📈</span>
                <span>改命股市</span>
              </button>
              <button type="button" className="h5-tile" onClick={onTasks}>
                <IconGift size={22} />
                <span>福利救济</span>
              </button>
              {onMail && (
                <button type="button" className="h5-tile" onClick={onMail}>
                  <IconMail size={22} />
                  <span>个人信箱</span>
                  {mailAlert > 0 && <i className="h5-tile__badge">{mailAlert > 99 ? '99+' : mailAlert}</i>}
                </button>
              )}
              {onFriends && (
                <button type="button" className="h5-tile" onClick={onFriends}>
                  <IconFriends size={22} />
                  <span>好友牌局</span>
                  {friendAlert > 0 && <i className="h5-tile__badge">{friendAlert > 99 ? '99+' : friendAlert}</i>}
                </button>
              )}
            </div>

            {/* 平台服务与声音设置列表 */}
            <div className="h5-mine__group">
              <button type="button" className="h5-row" onClick={onProfile}>
                <span className="h5-row__left">
                  <IconUser size={18} />
                  <span>个人资料与战绩明细</span>
                </span>
                <span className="h5-row__right">›</span>
              </button>
              <button type="button" className="h5-row" onClick={onNotices}>
                <span className="h5-row__left">
                  <IconNotice size={18} />
                  <span>平台公告与活动</span>
                </span>
                <span className="h5-row__right">›</span>
              </button>
              <button type="button" className="h5-row" onClick={onRules}>
                <span className="h5-row__left">
                  <IconRules size={18} />
                  <span>全游戏玩法规则</span>
                </span>
                <span className="h5-row__right">›</span>
              </button>
              <button
                type="button"
                className="h5-row"
                onClick={() => (user ? setFeedbackOpen(true) : onLogin())}
              >
                <span className="h5-row__left">
                  <span className="h5-row__ico">💬</span>
                  <span>问题反馈与工单</span>
                </span>
                <span className="h5-row__right">
                  {ticketUnread > 0 && <i className="h5-row__badge">{ticketUnread}</i>}
                  <span>›</span>
                </span>
              </button>
              <button type="button" className="h5-row" onClick={() => setMusicOn(audio.toggleMusic())}>
                <span className="h5-row__left">
                  <IconMusic on={musicOn} size={18} />
                  <span>背景音乐</span>
                </span>
                <span className="h5-row__right">
                  <em className={`h5-switch-pill ${musicOn ? 'is-on' : ''}`}>{musicOn ? '开启' : '关闭'}</em>
                </span>
              </button>
              <button type="button" className="h5-row" onClick={() => setTrackName(audio.nextTrack())}>
                <span className="h5-row__left">
                  <IconNext size={17} />
                  <span>切换曲目</span>
                </span>
                <span className="h5-row__right">
                  <em>{trackName}</em>
                </span>
              </button>
              <button type="button" className="h5-row" onClick={() => setSfxOn(audio.toggleSfx())}>
                <span className="h5-row__left">
                  <IconSound on={sfxOn} size={18} />
                  <span>牌桌与按键音效</span>
                </span>
                <span className="h5-row__right">
                  <em className={`h5-switch-pill ${sfxOn ? 'is-on' : ''}`}>{sfxOn ? '开启' : '关闭'}</em>
                </span>
              </button>
            </div>

            {user && onLogout && (
              <button type="button" className="h5-logout-btn" onClick={onLogout}>
                退出当前账号 / 切换登录
              </button>
            )}
          </section>
        ) : (
          <div className="h5-grid">
            {games.map((game, index) => {
              const joinable = isGameJoinable(game);
              const art = GAME_ART[game.gameId];
              const maint = gameStatusBadge(game);
              const live = liveSummary[game.gameId];
              const persistent = isPersistentGame(game);
              const statusTag = !joinable
                ? maint || '维护中'
                : live && live.rooms > 0
                  ? `${live.rooms}桌热战`
                  : persistent
                    ? '百人即开'
                    : `${game.minPlayers}-${game.maxPlayers}人桌`;
              return (
                <div
                  key={game.gameId}
                  className={`h5-card${joinable ? '' : ' is-off'}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    if (!joinable) {
                      audio.play('alert');
                      showToast(gameUnavailableToast(game));
                      return;
                    }
                    audio.play('click');
                    onQuickPlay(game);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    if (joinable) onQuickPlay(game);
                    else showToast(gameUnavailableToast(game));
                  }}
                >
                  {art ? (
                    <img src={art} alt={game.name} draggable={false} loading={index < 4 ? 'eager' : 'lazy'} />
                  ) : (
                    <span className="h5-card__fallback">{game.icon}</span>
                  )}
                  <span className={`h5-card__tag ${persistent ? 'is-live' : ''}`}>{statusTag}</span>
                  <div className="h5-card__veil">
                    <div className="h5-card__info">
                      <h3>{game.name}</h3>
                      <p>{joinable ? stakeLine(game.gameId) : maint || '维护中'}</p>
                    </div>
                    {joinable && (
                      <button
                        type="button"
                        className="h5-card__desk"
                        onClick={(event) => {
                          event.stopPropagation();
                          audio.play('click');
                          onEnter(game);
                        }}
                      >
                        选台 ›
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {localToast && <div className="h5-inline-toast">{localToast}</div>}

      {/* 底部 5 键奢华矢量导航栏 */}
      <nav className="h5-dock" aria-label="底部导航">
        <button
          type="button"
          className={`h5-dock__item${dock === 'hall' ? ' is-on' : ''}`}
          onClick={() => {
            audio.play('click');
            setDock('hall');
          }}
        >
          <IconCrown size={20} />
          <span>大厅</span>
        </button>
        <button
          type="button"
          className="h5-dock__item"
          onClick={() => {
            audio.play('click');
            onTasks();
          }}
        >
          <IconGift size={20} />
          <span>福利</span>
        </button>
        <button
          type="button"
          className="h5-dock__item h5-dock__item--center"
          onClick={() => {
            audio.play('click');
            if (user) setSlotsOpen(true);
            else onLogin();
          }}
        >
          <span className="h5-dock-center-orb" aria-hidden>🎰</span>
          <span>老虎机</span>
        </button>
        <button
          type="button"
          className="h5-dock__item"
          onClick={() => {
            audio.play('click');
            onLeaderboard();
          }}
        >
          <IconTrophy size={20} />
          <span>榜单</span>
        </button>
        <button
          type="button"
          className={`h5-dock__item${dock === 'mine' ? ' is-on' : ''}`}
          onClick={() => {
            audio.play('click');
            setDock('mine');
          }}
        >
          <IconUser size={20} />
          <span>我的</span>
          {mineBadge > 0 && <i className="h5-dock__badge" />}
        </button>
      </nav>

      {slotsOpen && user && (
        <LuxurySlotsModal
          user={user}
          onBalanceChange={(balance) => onBalanceChange?.(balance)}
          onUserUpdate={(patch) => onUserUpdate?.(patch)}
          onClose={() => setSlotsOpen(false)}
        />
      )}
      {stocksOpen && user && (
        <StockMarketModal
          user={user}
          onBalanceChange={onBalanceChange}
          onUserUpdate={onUserUpdate}
          onClose={() => setStocksOpen(false)}
        />
      )}
      {framesOpen && user && (
        <AvatarFrameModal
          user={user}
          onUserUpdate={(patch) => onUserUpdate?.(patch)}
          onClose={() => setFramesOpen(false)}
        />
      )}
      {wardrobeOpen && user && (
        <DealerWardrobeModal
          user={user}
          onUserUpdate={(patch) => onUserUpdate?.(patch)}
          onClose={() => setWardrobeOpen(false)}
        />
      )}
      {feedbackOpen && user && (
        <FeedbackModal user={user} onUnreadChange={() => {}} onClose={() => setFeedbackOpen(false)} />
      )}
    </div>
  );
}
