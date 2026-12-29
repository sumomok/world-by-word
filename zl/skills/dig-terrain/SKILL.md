---
name: dig-terrain
description: 万言界河谷沙盘 · 在两岸开挖基础槽，准备安装支座
---

# 开挖地基

## 前置条件

已选定两岸位置并完成规划。

## 执行

在两个预设支点标记 dug，显示 0.6 米基槽的地表轮廓。

调用游戏引擎的 `execute(world, { id: "dig-terrain", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

检查两岸基础状态。此原型不支持自由高度场编辑。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
