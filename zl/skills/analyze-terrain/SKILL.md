---
name: analyze-terrain
description: 万言界河谷沙盘 · 测量当前工地的跨度与岸高
---

# 分析地形

## 前置条件

确定当前目标是桥梁还是水门。

## 执行

查询工地的 width，记录 terrain。下游可选 11 处桥址，实测宽度为 6 至 10 米，上游闸址宽 6 米。

调用游戏引擎的 `execute(world, { id: "analyze-terrain", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

返回跨度及岸线特征。桥址改变后需要重新分析。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
