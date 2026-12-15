# Implementation Plan: 手机竖屏皮肤

## Overview

按 [docs/手机竖屏皮肤方案.md](../docs/手机竖屏皮肤方案.md) 给大厅前端加一套手机竖屏皮。电脑、平板、手机横屏继续用现有横屏皮。规则插件与协议不动。

本文件只排落地顺序。排布、分档条件和验收以方案文档为准。

## Architecture Decisions

- 皮肤开关是 `<html data-device data-skin>`，竖屏 CSS 一律写在 `html[data-skin="portrait"]` 下。
- 分档看 UA + 粗指针 + `screen` 短边，不看 `innerWidth`。短边分界 480。平板留在横屏皮。
- `index.html` 在 React 之前写属性，避免首屏闪横屏。
- 座位内联坐标由 `TableStage` 按皮肤换表。其余对局尽量只加 CSS。
- 竖屏样式拆到 `portrait-*.css`，不写入 `styles.css` / `theme.css` 正文。
- 曜金黑金主题不变。

## Task List

任务正文在 [tasks/todo.md](todo.md)。

### Phase 1: 分档与壳

- [ ] Task 1: 设备分档与防闪烁
- [ ] Task 2: 竖屏大厅壳，去掉「建议横屏」
- [ ] Task 3: 房间顶栏、荷官细条、结算与弹层
- [ ] Task 4: 登录与全屏子页、选台

### Checkpoint: 壳层

- [ ] 电脑宽窗与窄窗仍是横屏大厅
- [ ] 手机竖屏能从大厅进到选台
- [ ] 旋转不重载页面

### Phase 2: 对局

- [ ] Task 5: `TableStage` 竖屏座位
- [ ] Task 6: 百家乐、龙虎斗、推筒子
- [ ] Task 7: 骰宝、斗牛、21 点
- [ ] Task 8: 斗地主、跑得快
- [ ] Task 9: 翻金花、梭哈
- [ ] Task 10: 德州扑克
- [ ] Task 11: 五子棋、象棋、国际象棋
- [ ] Task 12: 麻将五变体
- [ ] Task 13: 老虎机

### Checkpoint: 全部 gameId

- [ ] GAME_MAP 每个 gameId 在 390×844 能完成一次操作
- [ ] 局内旋转回横屏，连接与局面还在

### Phase 3: 收口

- [ ] Task 14: 把方案文档状态改为已落地，并补 GAME_MAP 的 CSS 路径

### Checkpoint: Complete

- [ ] 方案文档「验收」六条都有记录
- [ ] 新增 CSS 单文件不超过 1500 行

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| 桌面缩窗被误判成手机 | 高 | 用 `screen` 短边和 UA，验收包含把桌面拖到宽 400 |
| `TableStage` 内联座位盖住竖屏 CSS | 高 | Task 5 先换座位表，扑克类任务依赖它 |
| 竖屏 CSS 写进 1.4 万行的 `styles.css` 后无法检索 | 高 | 独立 `portrait-*.css`，选择器带 `html[data-skin="portrait"]` |
| 麻将透视桌在窄屏上挤没手牌 | 中 | 舞台 58% / 手牌 42% 写死比例，手牌区允许横向滚动 |
| 首屏先横后竖 | 中 | `index.html` 同步脚本与 `device-skin.ts` 使用同一条件 |

## Open Questions

- 平板竖屏暂不单做。若以后要支持，再加 `data-device="tablet"`，不回头改手机短边分界。
- 已按本顺序接入。牌桌实机点击受登录验证码限制，还要在已登录手机上再走一遍 GAME_MAP。
