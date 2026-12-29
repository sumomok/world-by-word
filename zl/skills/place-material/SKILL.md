---
name: place-material
description: 万言界河谷沙盘 · 铺设石基，将木梁与板材就位
---

# 放置材料

## 前置条件

基槽就绪且木料已运到。

## 执行

检查石料，扣减石料，把计划用木转为在建用料，多余部分退回旧料库。

调用游戏引擎的 `execute(world, { id: "place-material", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

标记 placed。重复放置会被拒绝。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
