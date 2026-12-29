---
name: survey-resources
description: 万言界河谷沙盘 · 清点林木、旧料与可用石材
---

# 调查资源

## 前置条件

准备规划、资源短缺或需要核对材料时。

## 执行

清点 forest、salvage、stone 并标记 surveyed。

调用游戏引擎的 `execute(world, { id: "survey-resources", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

分别报告林木、旧木及石料。查询不会消耗材料。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
