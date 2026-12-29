---
name: verify-construction
description: 万言界河谷沙盘 · 检查基础、连接、材料与通行条件
---

# 建造验收

## 前置条件

目标工程已完成。

## 执行

检查基槽、材料、部件连接和完工标记，对照游戏配方检查材料与通行参数。

调用游戏引擎的 `execute(world, { id: "verify-construction", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

成功写入 verified。失败时保留现场，不开放通行或操作水门。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
