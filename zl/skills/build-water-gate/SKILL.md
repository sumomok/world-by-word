---
name: build-water-gate
description: 万言界河谷沙盘 · 安装可升降的闸板，调节上游水位
---

# 建造水门

## 前置条件

选择 gate 工地，完成连接。

## 执行

安装升降闸板并设置初始关闭状态。

调用游戏引擎的 `execute(world, { id: "build-water-gate", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

标记 built，等待验收。上游水位为示意，开启后恢复通船条件。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
