# Agent Arena · G0 训练场

在 `world-by-word/zl` 使用 Node 22+。首次运行用 `npm ci` 安装已锁定的依赖，之后 `npm start`，进入 [本机训练场](http://127.0.0.1:8787/arena)。不需要 API 密钥，不联网调用模型。新入口与 [三重潮防](http://127.0.0.1:8787/duel) 共用 HTTP 服务。旧对战协议和旧策略未修改。

## 第一场

1. 看第 6 回合决策自述与地图。自述用行动前的情报，地图是结算后的耐久。可从头播放、逐回合走、查看战报、点击资源曲线定位。
2. 写一句战术，或在战术板只改一个值，先看解释再决定是否试训。支持增援、加固、出击、重点防线、反夺。相对词“晚一点”默认将增援线下调 20 个百分点。输入“低于 20%”严格按整数 ≤19% 处理。无法解析和越权的指令会被拒绝。
3. 可勾选先盲测再看结果。预测行动是否改变，分别从新旧选手版本、新版和另一人的首发中认出目标。片段来自其他条件下实际发生的分歧。写下行动依据，再查看结果。若没有足够可辨认的片段，界面如实减少或取消题目。
4. 两版用相同攻方策略、相同潮相独立重演，进攻代理也会重新决策。时间轴默认停在首次行动分歧。若某一侧先结束，则保持它的终局画面。在下方的 24 个格子中挑任意一场重看。选择首发或从任一历史版本继续分支。
5. 另试自主训练。指定唯一允许调整的参数，以守城胜场为目标。3 种固定陪练 × 4 个偶数潮相用来筛选最多 5 个候选。按胜场、改动距离及稳定顺序排序。原版和最优候选在 12 组奇数潮相复测。两部分都提高才建议试用，玩家决定是否晋升。候选不是模型权重更新。

## 第一阶段如何判断

首次接触到完成自测以 8 分钟为参考。记录两次预测、辨认、依据和是否需要帮助。自测的匿名化指片段隐藏身份，浏览器内的选手档案仍含本地命名。导出前注意检查自己输入的内容。没有自动上传、账号或后台遥测。玩家档案按浏览器和端口保存在 localStorage，仍需使用相同浏览器访问。最近 150 次训练记录、策略版本和盲测记录可在选手档案导出，战报另可导出逐回合 JSON。版本回滚不删除历史。导出仅供核验，没有实现从外部导入。

12 人首次测试需要独立的干净浏览器档案，区分 RTS 经验。9 人通过且两个 6 人小组各有至少 4 人通过才建议继续评审。需核看书面依据、计时、独立操作情况。单人自测和自动化用例都不能替代这个门槛。重复复测会复用条件，不可把固定的 24 个场景当作独立泛化证据。

## 开发与核验

- `npm run arena:verify` 检查教练指令、独立触发阈值、正反例、越权、版本树、盲测、评估与路由。运行 `npm test` 做整个项目回归。
- `sim.js` 使用原 `duel/engine.js` 结算，复用原进攻策略。双方只在局部观察上选择行动，战后帧才拼接双方动作、说明与补给。守方新策略拆分了原版共用的触发线。档案固定规则版本，规则变动时需另做版本迁移。
- `language.js` 是受控语法。 `club.js` 管理选手、版本、试训记录、盲测配对。 `app.js` 负责交互。 `field.js` 将裁判数据画为二维战图。军阵、波浪和航迹是局势示意，没有逐兵运动、混编军团或真实水动力模拟。训练和回放在本机完成，不能作为防作弊的正式线上裁判。
- 原始选手与测试素材均为本项目内容。[双人肖像](commanders.png) 用内置图像生成工具制作，美术输入见下。构图作为一张二人图集由样式分区展示，地图和动画由 Canvas 绘制。

<details>
<summary>指挥官肖像生成提示词</summary>

Produce a single 2:1 wide game portrait atlas, two distinct equally sized square panels edge-to-edge, exactly at 50% vertical split. NO lettering, no dividers, no ornaments on the frame. Original Chinese ancient strategy game, two adult Chinese commanders as rich painterly gouache and ink illustrations. Very beautiful premium game card portraits, cinematic directional light, expressive handsome faces and realistic proportions, exquisite crisp brush marks with high contrast against pale parchment and misty celadon mountain ink wash background. Left half portrait: formidable 28-year-old female naval commander, confident looking left in 3/4 view, black windswept hair up into a distinctive high topknot with a fine gold hairpin and jade green ribbon, ink black and dark teal lamellar armor with ornate bronze shoulder and elegant teal collar, a vermilion tassel. Right half portrait: stern battle-worn male naval commander aged 40, short clipped beard, black swept back tied hair with silver clasp, 3/4 view to left, charcoal and dull gold armor and red scarf. Both faces clearly distinct. Oversized head and shoulder busts, faces at precisely 25% and 75% of the whole image width, eyes at 44% height, both full hair tops visible and shoulders cut by bottom. Background melts into ivory rice paper. No text, no frame, no stamp, no modern elements, no interface. Original characters.

</details>
