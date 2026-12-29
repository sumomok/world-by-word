---
name: gather-material
description: 万言界河谷沙盘 · 优先回收旧木，按缺口采伐林木
---

# 采集材料

## 前置条件

工地有已核准的 plan。

## 执行

扣除已备料和到货数量，先用 salvage，再按保护要求决定是否允许扣减 forest。

调用游戏引擎的 `execute(world, { id: "gather-material", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

补齐 stock，不重复采集。缺少旧木时重新规划，禁止擅自取消护林。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
