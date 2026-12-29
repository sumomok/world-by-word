---
name: build-bridge
description: 万言界河谷沙盘 · 完成桥面、护栏及两岸引道
---

# 建造桥梁

## 前置条件

选择 bridge 工地，完成连接。

## 执行

根据方案宽度和净空架设桥面、栏杆。

调用游戏引擎的 `execute(world, { id: "build-bridge", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

标记 built，继续独立验收。未通过验收不得进行通行试验。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
