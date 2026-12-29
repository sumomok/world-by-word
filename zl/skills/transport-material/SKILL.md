---
name: transport-material
description: 万言界河谷沙盘 · 将已备好的木料从料场送到工地
---

# 运输材料

## 前置条件

备料与到货总量满足需求。

## 执行

把 stock 移到工地 delivered，清空料场。

调用游戏引擎的 `execute(world, { id: "transport-material", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

报告工地实收数量，缺料时返回采集步骤。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
