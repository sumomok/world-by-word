---
name: connect-parts
description: 万言界河谷沙盘 · 将承重部件固定在两岸基座上
---

# 连接部件

## 前置条件

两岸材料已放置。

## 执行

桥梁连接桥台和横梁，水门连接滑槽、支架和升降杆。

调用游戏引擎的 `execute(world, { id: "connect-parts", kind, options })`。工地 kind 取 bridge 或 gate。需要补齐前置步骤时先调用 `sequence`，逐步提交，每步读取最新状态。

## 完成与恢复

写入 joined，缺少支座时返回放置步骤。

[引擎实现](../../skill-engine/engine.js) · [调用约定](../../README.md)
