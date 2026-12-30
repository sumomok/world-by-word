# 四境营造 · 模型下载

每个 GLB 都内嵌所需几何和纹理，下载后无需额外素材。四境合集和陈塘关采用 Draco 压缩，查看器须支持 `KHR_draco_mesh_compression`。议价厅单栋使用普通 GLB。

## 陈塘关 · 九湾入海

![江南白墙青瓦与九湾河、总兵府、临海水关及船埠](chentang.jpg)

[下载陈塘关全景 GLB](chentang.glb) · [本机游览](http://127.0.0.1:8787/pass) · [暮色](http://127.0.0.1:8787/pass?time=dusk) · [水淹陈塘关](http://127.0.0.1:8787/flood)

本场景参考《封神演义》里李靖镇守的关城、关外垂柳与九湾河入东海的描写。城墙走向、聚落、山形和建筑为原创设计。[《封神演义》第十二回](https://zh.wikisource.org/zh-hans/封神演義/卷012)

平潮全景 GLB 约 14.6 MiB，内嵌 36 张纹理，114 个街区地块与 24 处地标分别成组。按场景中各网格实际摆放次数统计，解码后共有 3,444,780 个三角面。可在六台相机之间切换，查看全景、关楼、九湾河、总兵府、镇海塔和东海口。

街区里有 95 座里宅，共用六种江南原型。近看可以辨认曲瓦、阶梯马头墙、花格窗、茶楼和布庄招幌、晾布与花盆。水关门楼挂着「镇海」匾，南门的拱券上方饰有圆形水波纹。GLB 保留开放的门洞，适合单独查看或移动建筑。

[平潮游览](http://127.0.0.1:8787/pass) 提供实时倒影、行人与船只运动、光照切换和静态潮位预览。[洪水推演](http://127.0.0.1:8787/flood) 另行装配闸木与门扇，计算海涌、破门、构件失托与漂浮碰撞。这些动态效果由沙盘运行时生成。

## 赤沙议价厅 · 分件样板

![议价厅及构件目录](dune-hall.jpg)

[下载单栋 GLB](../skills/shared-building/assets/dune-hall.glb) · [构件清单](../skills/shared-building/assets/dune-hall.manifest.json) · [可编辑图纸](../skills/shared-building/assets/dune-hall.drawing.json) · [共用 Skill](../skills/shared-building/SKILL.md) · [本机构件展厅](http://127.0.0.1:8787/hall)

保留 95 个具名构件、19,662 个三角面和 22 张纹理。每个构件节点的 `extras` 提供编号、类别和名称。四瓣穹顶、檐梁、立柱、薄墙及门窗可以分别选取。此分件版来自赤沙街区示例，与下方四境合集的标准建筑使用不同的分组方式。

爆破空间联调版用 [入口蓝图](../skills/shared-building/assets/dune-hall.wanxiang.json) 匹配 [精模包](../skills/shared-building/assets/dune-hall.object.json.gz)。原版游戏只导入小蓝图会按原生参数楼型生成。万象运行时和物理逻辑保留在独立游戏项目中。

## 四境 · 12 个建筑合集

每个文件包含对应场景的 24 栋建筑，可在模型树中分别选择。保留地块编号、转向及活动机构的动画轨道，场景的道路、水面与背景由沙盘另行渲染。只有上方的议价厅样板配有独立破坏的构件定义。

| 场景 | 微缩绘本 | 近未来工造 | 写实微缩 |
|---|---|---|---|
| 江南水乡 | [GLB](river-storybook.glb) | [GLB](river-tech.glb) | [GLB](river-real.glb) |
| 赤沙绿洲 | [GLB](dune-storybook.glb) | [GLB](dune-tech.glb) | [GLB](dune-real.glb) |
| 雪岭矿镇 | [GLB](snow-storybook.glb) | [GLB](snow-tech.glb) | [GLB](snow-real.glb) |
| 云海仙山 | [GLB](sky-storybook.glb) | [GLB](sky-tech.glb) | [GLB](sky-real.glb) |

## 从源代码生成

在仓库根目录执行。模型压缩依赖位于本目录，日常启动沙盘无需安装这些依赖。建议使用标准 Node.js 22.12+ 或 24。脚本会更新同名模型。

```sh
cd zl
npm ci
npm run building
npm ci --prefix models
npm run build --prefix models
```

单独重建陈塘关用 `npm run pass --prefix models`。打包脚本会重新解码并检查模型。提取单栋未经 Draco 压缩的四境模型，可使用 [model-town](../skills/model-town/SKILL.md) 的 `glb` 命令和 `--plot` 参数。

模型和代码适用[仓库许可证](../../LICENSE)。
