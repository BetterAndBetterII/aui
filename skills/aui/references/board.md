# Board / BoardDeck / FlowSheet — 白板式架构画板与交互汇报（v0.4）

都从 `"aui"` 导入：`Board`、`BoardDeck`、`FlowSheet`、`lintBoard`、`layoutBoard`、`type BoardSpec`（以及 `BoardNode` / `BoardEdge` / `BoardZone` / `BoardPane` / `BoardDetail`）。
演示页：`examples/board-demo.tsx`（这个 skill 目录里，6 类构图 + 下钻 + 详情抽屉 + 图层，可以照抄结构）。
新建：`aui new weekly --template brief --dir ~/aui-pages`。检查：`aui check page.tsx --width 390,1440 --strict`（会打印每张画板的 lint）。

**什么时候用**：给人讲清楚「系统长什么样 / 谁连谁 / 这周动了哪」——架构全景、数据链路、流程泳道、主数据、路线图、周报汇报。
要人做决定用 `Decision`；只是一棵依赖图用 `Graph`（自动分层布局、语义缩放）。Board 是**你来摆格子**、引擎负责尺寸 / 间距 / 走线 / 胶囊 / 图例 / 检查。

---

## 1. 一张画板 = `BoardSpec`

```tsx
const arch: BoardSpec = {
  rows: [                                  // 网格：每行一个数组，按列写节点 id；null / "" 空格；同一 id 连续出现 = 跨格
    ["web", "app", "api"],
    [null, "gateway", null],
    ["auth", "order", "billing"],
    ["db", "db", "oss"],                    // db 横跨两列
  ],
  nodes: [
    { id: "gateway", label: "API 网关", kind: "st", lines: ["鉴权 · 限流"], num: 1, detail: "gw" },
    { id: "order", label: "订单中心", kind: "core", drill: "order-flow", badge: "改造中", badgeTone: "warn" },
    { id: "db", label: "主数据库", shape: "database" },
    // …
  ],
  edges: [
    { from: "web", to: "gateway", junction: "in" },      // 同 junction + 同终点 → 汇合圆点
    { from: "app", to: "gateway", junction: "in" },
    { from: "gateway", to: "order", label: "下单请求" },  // 线上文字进胶囊
    { from: "billing", to: "order", route: "loop", label: "回调" },
  ],
  zones: [{ id: "svc", label: "业务服务", nodes: ["auth", "order", "billing"] }],   // 分组框；nodes 里可以写别的 zone id（嵌套）
  conclusion: "一句绿色结论，写在图例下面。",
};
```

### 节点 `BoardNode`

| 字段 | 说明 |
|---|---|
| `kind` | 配色语义（固定，深色模式自动换一套）：`st` 主角（每图 ≤ 1，浅绿底绿框 15px 粗体）· `core` 核心平台（每图 1–2，砖红底白字 17px）· `plain` 外部 / 已有（默认，白底蓝框）· `green` 和主角直接交互（白底绿框）· `todo` 未做 / 可选 / 待定（黄底）· `salmon` 次要模块组 / 执行器 / 合作方（浅橙底） |
| `shape` | `rounded`（默认）· `database` 圆柱（存储，13px）· `diamond` 菱形（判断，13px） |
| `lines` | 要点，≤ 5 行，按中英文字宽自动换行，**不会截断**（框会变高） |
| `num` | 左上角圈号 ①… |
| `badge` + `badgeTone` | 顶边小胶囊：状态（`good` 绿 / `warn` 黄 / `bad` 红 / `info` 蓝 / `neutral` 灰）；`"★"` 自动金色 |
| `icon` / `avatar` | 标题前的 lucide 图标 / 人名头像（首字母 + 稳定颜色） |
| `drill` | BoardDeck 里点它下钻到这个 pane（右下角蓝色 `+`） |
| `detail` | 点它滑出这个详情抽屉（右下角灰色 `›`）；单独的 `<Board>` 要自己放 `<Push param="detail" id>` |
| `href` | 点它新标签打开链接 |
| `layers` | 只在这些图层出现（见 §4），不写 = 所有图层 |
| `change` | `added` 新增 / `changed` 变更 / `removed` 下线：底边小标签；「仅变更」时保持高亮 |
| `w` / `maxW` | 固定宽度 / 换行宽度（默认 196） |
| `tip` | 悬停提示 |

### 连线 `BoardEdge`

- 颜色自动：**一端是 st → 绿色实线**，其余蓝色虚线；`color: "green" | "blue"`、`dashed` 可覆盖。
- 只走横竖线：对齐的直接直连，不对齐走直角折线；挡路的框 / 分组标题 / 别的线的胶囊会绕开；`route: "loop"` 从 `loopSide`（默认 bottom）外圈回流；`fromSide` / `toSide` 强制出入边。
- `label` 放进白底圆角胶囊（≥ 32px 高、11px 字、边框同线色），**线在胶囊处断开**：A — 胶囊（无箭头）、胶囊 → B（箭头）；长标签自动折成两行。`todo: true` 胶囊用黄底。`both: true` 双箭头。
- `junction: "x"`：同一个 id、同一个终点的几条线在终点前汇合到一个圆点再进框（或同一个起点分叉）。
- `layers` / `change` 同节点。

### 分组框 `BoardZone`

暖灰底蓝框，标题 12px 灰字在左上角（`pos: "bottom"` 放左下角——线从上面进来时用）。框里的节点离框边 ≥ 30px、离标题 ≥ 8px，嵌套框逐层再留 30px；有框 / 有标签的列间距自动加宽（一般 110–150px）。分组框也可以 `drill` / `detail`。

### 自动生成

- **尺寸**：同一行同高、中心对齐；同一列同宽、中心对齐（圆柱 / 菱形保持自身大小居中）；宽度按文字算。
- **间距**：基础列距 80 / 行距 56（`gap: { col, row }` 可改），有框加框的内边距，相邻两框之间有带标签的线时加到「胶囊宽 + 24」以上。
- **图例**：底部一行，只列图里用到的颜色 / 形状 / 线型 / 变更标记（`legend: { st: "本人", plain: "进行中" }` 改名，`legend: false` 关掉）；`conclusion` 一句绿字。
- 胶囊放不下 / 线找不到干净路线时会自动加宽间距重排一次。

## 2. `lintBoard()` 与 `aui check`

`lintBoard(spec)` 返回 `{ level: "error" | "warn" | "info", code, msg }[]`。`aui check` 会把页面上每张画板的结果打出来：

```
boards  6 board(s), 60 box(es): 0 error(s), 0 warning(s)
```

| code | 级别 | 含义 |
|---|---|---|
| `diagonal` | error | 出现斜线 |
| `node-overlap` / `zone-overlap` | error | 框重叠 / 不嵌套的分组框重叠 |
| `edge-through-node` | error | 线穿过别的框 |
| `no-route` | error | 两点之间找不到不穿框的路线（换位置 / 放宽 gap） |
| `unknown-id` / `not-placed` / `duplicate-id` / `span-gap` / `zone-tree` | error | 写错 id、节点没放进 rows、跨格不是矩形、分组框循环 |
| `drill-target` / `detail-target` | error | BoardDeck 里下钻 / 详情指向不存在的 pane / detail |
| `edge-through-title` / `edge-through-capsule` | warn | 线穿过分组标题 / 别的线的胶囊 |
| `capsule-overlap` / `capsule-on-border` / `capsule-fit` | warn | 胶囊压框、压分组框边、没有够长的线段放胶囊 |
| `edge-overlap` | warn | 两条线（非汇合）共用一段 |
| `text-dense` / `text-overflow` | warn | 要点换行后 > 5 行 / 标题 > 2 行 / 固定宽度装不下一个词（文字截断风险） |
| `multi-st` / `too-many-core` | warn | 主角 > 1 / 核心 > 2 |
| `zone-stray` | warn | 不属于这个分组的框落在框里 |
| `orphan-pane` | warn | 没有任何框下钻到这个 pane（只能从跳转下拉进） |
| `too-many-nodes` | info | 一张图 > 40 个框：拆子板 |

`--strict` 让 warning 也算失败。**交付前要 0 error 0 warning**，再看 390 / 1440 截图。

## 3. `<Board>` 单张画板

```tsx
<Board {...arch} id="arch" height={560} />                  // 在可拖拽缩放的画布里（PanZoom），手机上贴顶适配宽度
<Board {...arch} zoom={false} />                              // 原尺寸 + 横向滚动
<Board {...arch} onNode={(id) => picked.set(id)} />          // 点框 = 服务端动作（记入动作日志，name "node"）
<Board {...arch} layerItems={[{ id: "now", label: "现状" }, { id: "target", label: "目标" }, { id: "chg", label: "仅变更", changes: true }]} />
```

在 `<Stage>` 里全屏：`<Board fill id="x" …/>`。

## 4. `<BoardDeck>` 交互汇报壳

```tsx
<BoardDeck
  title="平台架构"                               // 导出 SVG 的文件名 / 打印标题
  views={[                                        // 顶部 Seg：多视角（3 个以内最好）
    { id: "overview", title: "全景", sub: "点框下钻", board: arch },
    { id: "roadmap", title: "路线", board: roadmap },
  ]}
  panes={[                                        // 下钻目标：子画板或任意内容（常用 FlowSheet）
    { id: "order-flow", title: "下单流程", board: orderFlow },          // parent 自动推断（哪个框 drill 到它）
    { id: "billing", title: "计费改造", parent: "overview", content: <FlowSheet … /> },
  ]}
  details={[{ id: "gw", title: "API 网关", body: <KV items={…} /> }]}   // 框的 detail → 侧滑抽屉（手机全屏子页）
  layers={[{ id: "now", label: "现状" }, { id: "target", label: "目标" }, { id: "chg", label: "仅本周变更", changes: true }]}
/>
```

- **下钻**：点带 `drill` 的框 / 分组框（或大纲里的「展开 ›」），当前画板以点击处为中心放大淡出、子画板从那一点长出来；返回时反向缩回。纯浏览器状态，不走服务器。
- **返回上层**：面包屑上的「‹ 返回上层」、面包屑里的上级名字、**Esc**、浏览器后退都行；地址栏 `#board=<pane id>` 深链直达（`id` 改 hash 键名，图层在 `#<id>-layer=`）。
- **详情**：点带 `detail` 的框 → `#detail=<id>` 打开 `<Push>` 抽屉（桌面 480px 右侧，手机全屏子页）；Esc 先关抽屉再回上层。放 KV、链接（`Items` + `Item href`）、`Decision` 待拍板卡都行。
- **工具**：跳转菜单（按钮显示当前画板名；按视角分组，视角本身是组内第一行，子板按 `parent` 层级缩进，当前项打勾；↑↓ / Home / End / Enter 可选，Esc 只关菜单；按钮靠右时菜单向左展开）、图层过滤、`− 适应 +`、全屏、打印（横向，只打当前画板）、导出 SVG（当前图层，颜色内联，可单独打开）。手机上收进右上角 ⚙ 面板，缩放按钮在画布右下角。
- **画板 / 大纲**：大纲把画板按分组框和阅读顺序列成卡片（要点、徽章、展开 / 详情按钮、连线清单），手机好读。`phone="auto"`（默认）在第一张画板缩到一半以下时手机先显示大纲；`"board"` / `"outline"` 固定。选择记在本标签页。
- `fill`（默认 true）占满顶栏下方整屏；`fill={false}` 是页面里的一块（78vh）。

## 5. `<FlowSheet>` 高可读子板

```tsx
<FlowSheet
  tag="计费服务" tagTone="warn"                     // 分类胶囊
  title="一张账单现在怎么出来？"                       // 问题式标题
  desc="一句说明。"
  steps={[{ title: "用量上报", sub: "…", icon: "activity" }, { title: "异步汇总", tone: "good", avatar: "Ann" }]}   // 3–4 步横向流程卡（手机竖排）
  rows={[{ label: "计费服务", role: "汇总 + 出账", detail: "…", tag: "改造中", tagTone: "warn", push: ["detail", "billing"] }]}   // 职责 / 明细表（手机变成块）
  columns={["模块", "职责", "明细"]}
  conclusion="改造后计费不再拖慢下单。" conclusionTone="good"   // 底部带色条的结论
/>
```

暖纸底（#FAF9F5，深色自动）。桌面三列表 + 横排步骤，390px 下步骤竖排、表格每行一块。行可以 `push` 打开详情抽屉或 `href` 外链。

## 6. 6 类经典构图怎么摆格子

| 构图 | rows 怎么写 |
|---|---|
| 分层主链 | 一行一层（接入 / 网关 / 服务 / 存储），每层一个 zone；主角放中间列 |
| 双泳道流程 | 两行两个 zone（用户侧 / 平台侧），步骤按列推进，判断用 `diamond`，`num` 标顺序 |
| 横向链路 + 下方圆柱 | 第一行是链路，第二行在对应列下放 `database` |
| 多行系统关系 | 3×3 左右，主角居中，外部系统一个 zone 放最上面一行 |
| 并列 SOT 列 | 每列一个 zone（来源 → 主数据圆柱 → 使用方），跨列的线只连中间列 |
| 阶段 × 模块路线图 | 首行阶段、首列模块，格子里是事项；`layers` 区分现状 / 目标，`change` 标本周变化 |

## 7. 写好一张图的规则

1. 先一句结论（`conclusion`），再画图；一张图 ≤ 20 个框为宜，> 40 必须拆子板（drill）。
2. 只有一个 `st`；`core` 1–2 个；没做的用 `todo`，别用红色表示「未做」。
3. 线上文字 ≤ 8 个字；超过就放进节点 `lines` 或详情抽屉。
4. 节点 `lines` ≤ 2–3 行；更多内容进 `detail` 抽屉或下钻的 `FlowSheet`。
5. 交付前：`aui check --width 390,1440 --strict` 0 告警，看四张截图（浅 / 深 × 手机 / 桌面），再点一遍下钻和抽屉。
