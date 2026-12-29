---
name: observe-world
description: 万言界河谷沙盘 · 查看两岸、河水与工地现状
---

# 观察世界

## 前置条件

初到河谷或需要重新确认两处工地时。

## 执行

读取水门是否建成和 opened 开闭状态，标记 observed。

调用游戏引擎的 `execute(world, { id: "observe-world", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

报告可用工地与河道状态，保留用户的目标。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
