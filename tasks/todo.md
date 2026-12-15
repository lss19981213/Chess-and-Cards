# 手机竖屏皮肤任务

设计依据：[docs/手机竖屏皮肤方案.md](../docs/手机竖屏皮肤方案.md)。

状态：Task 1–13 已实现。浏览器核对过：桌面窄高窗口仍是横屏皮；手机模拟竖屏为两列大厅；转到横屏后回到横屏皮。对局样式用计算样式抽查了百人、扑克手牌、麻将舞台和弹层。登录验证码拦住了真机进房点击，牌桌实机走查还要补一次。

## Task 1: 设备分档与防闪烁

**Description:** 抽出电脑 / 手机判定，把 `data-device` 与 `data-skin` 写到 `<html>`。React 启动前在 `index.html` 跑同一套条件。旋转只改属性。

**Acceptance criteria:**

- [ ] 手机竖屏得到 `data-device="phone"` 且 `data-skin="portrait"`
- [ ] 手机横屏得到 `data-skin="landscape"`
- [ ] 桌面窗口宽 400 时仍是 `data-device="desktop"`
- [ ] 刷新手机竖屏页时，第一帧已经是 portrait 属性

**Verification:**

- [ ] `pnpm --filter @cc/lobby-web exec tsc --noEmit` 通过
- [ ] 手动：桌面窄窗、手机竖屏、手机横屏三种属性正确

**Dependencies:** None

**Files likely touched:**

- `apps/lobby-web/src/device-skin.ts`
- `apps/lobby-web/index.html`
- `apps/lobby-web/src/main.tsx`

**Estimated scope:** Medium

## Task 2: 竖屏大厅壳

**Description:** 在 portrait 属性下把大厅改成顶栏、功能横滑、分类横滑、两列游戏卡，荷官改为右下角悬浮。去掉「建议横屏游玩」条。

**Acceptance criteria:**

- [ ] 390×844 大厅不再左右三栏，游戏卡两列可滚动可点击
- [ ] 桌面大厅布局与改前一致
- [ ] 竖屏不出现「建议横屏游玩」

**Verification:**

- [ ] 浏览器分别打开桌面宽度与 390×844，走一遍打开大厅
- [ ] `portrait-shell.css` 行数 < 1500

**Dependencies:** Task 1

**Files likely touched:**

- `apps/lobby-web/src/portrait-shell.css`
- `apps/lobby-web/src/main.tsx`
- `apps/lobby-web/src/App.tsx`

**Estimated scope:** Medium

## Task 3: 房间壳与弹层

**Description:** 竖屏房间顶栏一行、荷官改细条、结算气泡贴底。规则、衣柜、股市、名片、邀请、维护改为贴底全宽层。

**Acceptance criteria:**

- [ ] 顶栏、细条、牌桌区同时可见，细条默认不挡牌
- [ ] 结算气泡的继续 / 离开落在拇指区，且在底部安全区内
- [ ] 任一弹层可关闭，正文可滚动

**Verification:**

- [ ] 进一局百人房，打开规则，触发或查看结算气泡位置
- [ ] 桌面房间壳无变化

**Dependencies:** Task 2

**Files likely touched:**

- `apps/lobby-web/src/portrait-shell.css`
- `apps/lobby-web/src/components/Room.tsx`

**Estimated scope:** Medium

## Task 4: 子页面与选台

**Description:** 登录、任务、榜单、好友、资料、公告、邮件、规则、选台在竖屏下全屏纵向滚动，顶栏吸顶。

**Acceptance criteria:**

- [ ] 上述页面在 390×844 可滚动到末尾，返回按钮始终可点
- [ ] 选台卡片纵排，能进房
- [ ] 桌面这些页面无变化

**Verification:**

- [ ] 手机宽度下逐个打开子页面并返回大厅
- [ ] `portrait-views.css` 行数 < 1500

**Dependencies:** Task 2

**Files likely touched:**

- `apps/lobby-web/src/portrait-views.css`
- `apps/lobby-web/src/main.tsx`

**Estimated scope:** Medium

## Checkpoint: 壳层

- [ ] 电脑宽窗与窄窗仍是横屏大厅
- [ ] 手机竖屏能从大厅进到选台
- [ ] 旋转不重载页面

## Task 5: TableStage 竖屏座位

**Description:** `TableStage` 在 portrait 皮肤下使用方案文档里的竖屏座位百分比。横屏 `SLOTS` 不改。

**Acceptance criteria:**

- [ ] 竖屏 2 名对手都落在舞台上方，不与底部手牌重叠
- [ ] 横屏座位坐标与改前一致
- [ ] 局内旋转后座位随皮肤切换

**Verification:**

- [ ] 打开斗地主竖屏与横屏各看一次座位
- [ ] 类型检查通过

**Dependencies:** Task 1

**Files likely touched:**

- `apps/lobby-web/src/components/TableStage.tsx`

**Estimated scope:** Small

## Task 6: 百家乐、龙虎斗、推筒子

**Description:** 三款明牌百人局改成上舞台、下三门（或四门）大键，路单默认细条。

**Acceptance criteria:**

- [ ] 三款在 390×844 一屏内能看到牌面和下注键
- [ ] 下注键热区 ≥ 44px，倒计时仍可见
- [ ] 路单可点开并关闭

**Verification:**

- [ ] 三款各下一注并等到阶段切换
- [ ] 桌面三款布局无变化

**Dependencies:** Task 3

**Files likely touched:**

- `apps/lobby-web/src/portrait-live.css`
- `apps/lobby-web/src/main.tsx`

**Estimated scope:** Medium

## Task 7: 骰宝、斗牛、21 点

**Description:** 补齐其余三款百人局：骰子与点数区在上，押注或要牌动作在下。

**Acceptance criteria:**

- [ ] 骰宝大小单双 2×2 可点，和值区在内部滚动
- [ ] 斗牛五张牌完整可见，牛型列表可滚动
- [ ] 21 点要牌 / 停牌 / 双倍固定在底栏

**Verification:**

- [ ] 三款各完成一次下注或要牌
- [ ] `portrait-live.css` 行数 < 1500

**Dependencies:** Task 6

**Files likely touched:**

- `apps/lobby-web/src/portrait-live.css`

**Estimated scope:** Medium

## Task 8: 斗地主、跑得快

**Description:** 在竖屏座位表上排对手与出牌区，手牌与提示 / 不出 / 出牌贴底。

**Acceptance criteria:**

- [ ] 两款都能看清上一手出牌和自己的手牌
- [ ] 三个主按钮不与手牌重叠，且在安全区内
- [ ] 横屏出牌区无变化

**Verification:**

- [ ] 两款各出一张牌或点一次不出

**Dependencies:** Task 5

**Files likely touched:**

- `apps/lobby-web/src/portrait-cards.css`
- `apps/lobby-web/src/main.tsx`

**Estimated scope:** Medium

## Task 9: 翻金花、梭哈

**Description:** 底池在上，对手横排，自己的牌与跟注 / 加注 / 弃牌在底部。翻金花看牌、闷抓进同一底栏。

**Acceptance criteria:**

- [ ] 两款底池数字始终可见
- [ ] 加注金额条不盖住自己的牌
- [ ] 梭哈街标在窄宽下可横滑

**Verification:**

- [ ] 两款各执行一次跟注或看牌

**Dependencies:** Task 8

**Files likely touched:**

- `apps/lobby-web/src/portrait-cards.css`

**Estimated scope:** Medium

## Task 10: 德州扑克

**Description:** 五张公共牌固定在呢面中央，底牌与动作在拇指区，加注滑条不盖公共牌。

**Acceptance criteria:**

- [ ] 翻牌后五张公共牌同时完整可见
- [ ] 跟、加、弃、全压都可点
- [ ] 对手座位使用 Task 5 的竖屏表

**Verification:**

- [ ] 打到翻牌并加注一次

**Dependencies:** Task 5、Task 9

**Files likely touched:**

- `apps/lobby-web/src/portrait-cards.css`

**Estimated scope:** Medium

## Task 11: 五子棋、象棋、国际象棋

**Description:** 棋盘按宽度撑满并垂直居中，一屏看全。国际象棋升变贴底四选一。

**Acceptance criteria:**

- [ ] 三款棋盘不需要滚动就能看全
- [ ] 五子棋可落子，象棋可走子
- [ ] 国际象棋升变按钮 ≥ 44px

**Verification:**

- [ ] 三款各走一步
- [ ] 新建 `portrait-board.css` 并在 `main.tsx` 引入

**Dependencies:** Task 5（五子棋用 TableStage）

**Files likely touched:**

- `apps/lobby-web/src/portrait-board.css`
- `apps/lobby-web/src/main.tsx`

**Estimated scope:** Medium

## Task 12: 麻将五变体

**Description:** 一套样式覆盖 `CsMahjong.tsx`：舞台约 58%，手牌区约 42%，操作条在手牌上方。

**Acceptance criteria:**

- [ ] 长沙、四川竖屏能看清牌河和自己的手牌
- [ ] 胡 / 碰 / 杠 / 吃 / 过或定缺按钮可点
- [ ] 手牌过多时区域横向滚动，牌面仍可点
- [ ] 广东、国标、红中无需另写布局

**Verification:**

- [ ] 长沙走一步吃碰或出牌；四川打开定缺按钮
- [ ] `portrait-board.css` 行数 < 1500

**Dependencies:** Task 3

**Files likely touched:**

- `apps/lobby-web/src/portrait-board.css`

**Estimated scope:** Medium

## Task 13: 老虎机

**Description:** 大厅老虎机与房间老虎机共用竖屏：转轮在上，旋转与下注在底，赔率表贴底展开。

**Acceptance criteria:**

- [ ] 两个入口在 390×844 都能看到转轮和旋转按钮
- [ ] 旋转请求仍走原接口
- [ ] 赔率表可开可关

**Verification:**

- [ ] 大厅入口转一次
- [ ] `portrait-board.css` 或独立段仍低于 1500 行；若会超，把老虎机拆到该文件末尾并在索引标明，仍超则停下来拆文件

**Dependencies:** Task 4

**Files likely touched:**

- `apps/lobby-web/src/portrait-board.css`

**Estimated scope:** Small

## Checkpoint: 全部 gameId

- [ ] GAME_MAP 每个 gameId 在 390×844 能完成一次操作
- [ ] 局内旋转回横屏，连接与局面还在
- [ ] 桌面 1440×900 抽查大厅、百家乐、斗地主、麻将，布局与改前一致

## Task 14: 文档收口

**Description:** 实现完成后，把方案文档状态改为已落地，在 GAME_MAP、GAME_FAMILIES、styles/theme 顶部索引写上实际 CSS 路径。

**Acceptance criteria:**

- [ ] 方案文档状态与仓库里真实文件一致
- [ ] GAME_MAP 能跳到每个竖屏 CSS 文件

**Verification:**

- [ ] 对照 `main.tsx` 的 import 与文档路径一致

**Dependencies:** Task 13

**Files likely touched:**

- `docs/手机竖屏皮肤方案.md`
- `docs/GAME_MAP.md`
- `docs/GAME_FAMILIES.md`
- `apps/lobby-web/src/styles.css`（仅顶部索引）
- `apps/lobby-web/src/theme.css`（仅顶部索引）

**Estimated scope:** Small

## Checkpoint: Complete

- [ ] 方案文档「验收」六条都有记录
- [ ] 新增 CSS 单文件不超过 1500 行
