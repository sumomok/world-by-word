# 万言界 · 河谷沙盘

单人三维原型，包含 12 个可组合的游戏技能。在两处固定工地建造木桥和水门，比较护林、通车、通船对方案与库存的影响。内置关键词解析，不需要模型或 API 密钥。

## 启动

需要 Node.js 22+、npm 和支持 WebGL 2 的浏览器。macOS 可双击 `启动沙盘.command`。也可以在仓库根目录执行以下命令。

```sh
cd zl
npm ci
npm start
```

访问 [本机沙盘](http://127.0.0.1:8787/)。端口被占用时可用 `PORT=8790 npm start`。服务只监听本机地址，不提供联机或公网访问。依赖安装完成后可离线启动。

## 三个实验

1. 输入「帮我到河对岸，不要砍树」。桥址宽 8 米，旧木刚好够造一座人行桥。验收后点「通行试验」，对比行人和货车。
2. 拆除桥梁后输入「造一座能过马车、能通船的桥」。暂停后可以逐步查看施工。造好后分别让车和船通过。建造水门再尝试行船，打开闸门后重试。
3. 重置后先修水门，再输入「不砍树，帮我建桥」。检查缺料提示、库存及执行记录。输入「允许砍树，继续建桥」可重新规划。

拖动旋转、右键平移、滚轮缩放。点工地标记切换目标，点左侧技能执行到指定步骤。新指令会替换当前任务。材料放置之前可改要求，放置后需确认拆除再建。拆除将木材转为旧木，石料退库。右上角可查看最近 36 步记录、重置或打开帮助。

进度保存在当前浏览器、当前地址的 localStorage。刷新后保留已完成步骤，未执行的队列不会自动继续。更换地址或设备不会同步。

## 引擎接口

- [引擎](skill-engine/engine.js) 维护注册表、配方、前置条件、状态变更、验收和通行规则。各技能的使用说明位于 [skills](skills/) 下，与注册表同名。执行逻辑使用 JavaScript，Markdown 供阅读，不会从文档动态加载代码。
- [交互层](sandbox/app.js) 负责命令、队列、暂停、续建和本地存档。[场景](sandbox/scene.js) 用 Three.js 绘制地貌、设施和试行过程。
- [静态服务](server.js) 只提供界面和本地依赖。世界状态现由浏览器维护，未实现账号、服务器权威或多端同步。

在 zl 目录的 Node.js ES 模块中可以独立调用引擎。

```js
import { initial, parse, sequence, execute, passage } from './skill-engine/engine.js'

let world = initial()
const q = parse('造一座能通船的桥', 'bridge')
for (const id of sequence(world, q.kind, q.id, q.options)) {
  const step = execute(world, { ...q, id })
  world = step.world
  console.log(id, step.result)
}
console.log(passage(world, 'boat'))
```

`kind` 取 `bridge` 或 `gate`。选项包括 `protect`（禁止采伐）、`cart`（货车通行）、`boat`（提高净空）。`sequence` 只列出缺少的步骤，`execute` 每次返回一份新状态和一段说明。失败抛出异常，调用方保留上一次成功状态。水门开闭使用 `toggle`，拆除使用 `dismantle`。

## 范围

固定河谷与预设跨度。开挖、运输和拼装按离散状态执行。蓄水与通行采用游戏规则及动画，未模拟流体、连续碰撞或实际工程承重。当前版本只理解有限的关键词，不具备自由对话与自主学习能力。第一阶段的 12 项技能可用 `npm test` 检查，覆盖资源守恒、验收拒绝及改图续建等场景。
