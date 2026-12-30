---
name: shared-building
description: 为万言界和万象爆破空间制作共用的分件建筑。适用于把一栋建筑做成带真开口、独立屋顶与梁柱的可拆模型，复用写实材质，导出 GLB、构件表和 Three.js 资产，或复验赤沙议价厅样板。
---

# 共用建筑

用同一张 JSON 图纸向两个游戏提供几何。先判断哪些物件应该同时消失，再决定怎样分组。例如窗格和玻璃可以作为整窗，窗楣和窗台应留给相邻墙体。

## 生成或复验

在本仓库的 `zl/` 下运行，使用已安装依赖的 Node.js 22.12 或更新版本。首次运行可用 `npm ci`。命令在本地生成资产，无需使用模型服务。

```sh
node skills/shared-building/scripts/build.mjs - .runtime/hall
node --test tests/shared-building.test.js
```

`-` 复用 [赤沙街区](../model-town/assets/street-dune.json) 的首栋建筑和 [分件设计](../../sandbox/shared-building.js)。不传参数会重建本技能 assets 下的样板。修改时可先复制 [完整图纸](assets/dune-hall.drawing.json)，之后执行以下命令，输出目录内的同名生成文件会被替换。

```sh
node skills/shared-building/scripts/build.mjs my-building.json .runtime/my-building
```

## 交给任意模型的输入约定

只生成 `wbw.shared-building` 第 1 版 JSON。每个构件给出不随排序变化的 `id`、短名称 `label`、`role` 与组成它的 `pieces`。沿用原部件编号，新增部件取新编号。不同立面的窗、相邻的柱、梁和柱各用独立 id。以下示例是一个落地小门架。

```json
{
  "schema": "wbw.shared-building",
  "version": 1,
  "id": "market-entry",
  "label": "市集门架",
  "parts": [
    {"id":"west-post","role":"column","label":"西柱","pieces":[["pillar","#DDA760",-48,0,0,14,116,14,"stone"]]},
    {"id":"east-post","role":"column","label":"东柱","pieces":[["pillar","#DDA760",48,0,0,14,116,14,"stone"]]},
    {"id":"lintel","role":"beam","label":"门楣","pieces":[["box","#874A2A",0,116,0,116,14,17,"wood"]]}
  ]
}
```

- `id` 为最多 63 字符的小写 ASCII 字母、数字或短横线，以字母开头。整栋楼和拆分后各件都要唯一。名称限 80 字符。每张图允许 1 至 192 个构件，共计最多 256 个零件，至少一件接地。
- `role` 取 `roof` 屋顶、`beam` 梁、`column` 柱、`wall` 墙、`door` 门、`window` 窗、`base` 台基或 `detail` 陈设。
- `pieces` 的每行沿用 [四境零件目录和校验](../../skill-engine/town-plan.js) 的 `[形状, "#RRGGBB", 中心X, 底部Y, 中心Z, 宽, 高, 深, 材质, 可选绕Y转角]`，整数厘米和整数度。正面朝 +Z，向上为 +Y。旋转后仍需在 X/Z 各 ±130、Y 为 0 至 450 的地块内。常用形状包括 `box`、`door`、`pillar`、`lattice`、`shutter`。
- 在窗的两侧、上方和下方分别建薄墙。门后保持中空，梁柱沿边界相接。做成实心楼块会让门窗消失后仍堵住通道。
- 可选 `cut` 用于自带接缝的写实零件。一个构件内仅放一件，材质选 `stone` 或 `ceramic`，转角为零。`arcade` 配 `"cut":"bays"` 会沿起拱线和檐口拆成多柱、多拱及一根檐梁。`ribDome` 配 `"cut":"quarters"` 会沿肋缝拆成四瓣。以导出清单里的最终 id 为准。
- 修改图纸后用脚本执行一次，检查清单的数量和部件边界。游戏中移走一个窗子，检查同墙相邻窗仍在、开口能看到室内。再验证单根檐柱和一瓣屋顶，复位后确认材质和其余部件均恢复。

## 连接两端

`.glb` 可直接交给三维工具。GLB 根节点下每个构件单独一组，保留纹理、顶点色、法线及原有切线，`extras` 内带 `id`、`role` 和 `label`。`.manifest.json` 给出同一编号下的局部包围盒与三角面数，单位为米。包围盒用于初筛，开口和拱券的精确选取要检测网格。`.drawing.json` 用于继续编辑。

万言界使用 `buildSharedBuilding()` 或传入经过脚本校验的图纸，返回的 `Group.children` 可独立控制。万象联调版读取 `.object.json.gz`，解压为 Three.js ObjectLoader 数据。命中网格后向上找到带 `userData.id` 的构件，按编号更新显示和碰撞。多个部件共享材质，局部着色前应克隆材质。

[赤沙议价厅 V1 蓝图](assets/dune-hall.wanxiang.json) 负责匹配本机联调版里的已编译模型。重建样板后在该联调版目录执行 `node 源码/hall-refresh.mjs /绝对路径/到/assets`。原版 P88 单独读取 V1 时会生成默认楼型。其他建筑需要在目标游戏注册自己的蓝图与对应资产。本仓库只含生成器、模型和入口蓝图，不含游戏运行时。
