---
name: plan-construction
description: 万言界河谷沙盘 · 按场地、通行条件和资源生成方案
---

# 规划建造

## 前置条件

先分析地形和调查资源。

## 执行

根据跨度及 cart、boat、protect 计算配方。马车和通船可同时启用。

调用游戏引擎的 `execute(world, { id: "plan-construction", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

保存 plan。缺料就停下说明原因，放置后改图必须先回收。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
