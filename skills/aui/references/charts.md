# aui 图表 API（F1 · K-01 / K-02）

场景页作者写图表只看这份。全部从 `"aui"` 导入：

```tsx
import { Gauge, GaugeRow, Donut, HBars, VBars, LineChart, Sparkline, Funnel, Treemap, Sankey, Legend, seriesColor } from "aui";
```

## 所有图共用的规矩

- **任意宽度**：图横向铺满父容器（Gauge、Donut 除外，它们是固定像素的方块）。不用传 `w`。
- **字固定像素**：图上所有字（轴、数值、标签）都是 HTML，最小 12 px，不随缩放变大变糊。SVG 里没有 `<text>`。
- **深浅色**：颜色只用 `var(--aui-*)`，深色自动换。
- **系列色**：`seriesColor(i)` 固定顺序：蓝 s1、橙 s2、青 s3、琥珀 s4、紫 s7、粉 s5，绿 s6 和红 s8 排最后（避免看成「正常 / 出错」）。同一个含义在所有图里用同一个颜色：自己传 `color: "var(--aui-s2)"`。「其他」统一灰色 `var(--aui-fg3)`。
- **`tone`**：`"good" | "warn" | "bad" | "info" | "neutral"`。红 / 黄只给要处理的东西。
- **`format`**：`(n: number) => string`，所有图都有，默认 `fmt(n)`（千分位）。例：`const usd = (n) => n >= 1000 ? \`$${(n / 1000).toFixed(1)}k\` : \`$${Math.round(n)}\``。
- **缺值**：`null` 一律显示「—」，不画条 / 弧。
- **提示（Tip）**：每个柱、块、点、弧都有 `data-tip`。手机：点一下出浮动气泡（第一行粗体），再点同一个或点别处收起；桌面：悬停出现。被点的那个保持亮，同一张图其余变淡。默认文字已经写好（名字 · 值 · 占比 / 各系列），要改就传 `tip` / `tips`。**任何元素**（不只是图）写 `data-tip="第一行\n第二行"` 都能用同一个气泡。
- **数据变化**：服务端只推新值，浏览器平滑过渡（条 / 块 / 线 400 ms，仪表 600 ms，ease-out；仪表数字跟着数，跨过阈值那一帧换颜色）。`prefers-reduced-motion` 时不动。
- **动作日志**：图表本身只是看，不写动作日志（点按出提示纯在浏览器里）。要「点一个柱就打开详情」请在图外放按钮 / 列表行，或用 `Heatmap onPick`。
- **「图上只标 1–2 个值，其余点按看」**：VBars 用 `mark` 选 1–2 根标值；LineChart 用 `endLabel` 只标末端；Treemap / Sankey 小块不写字。

---

## Gauge — 拱形仪表（占用 / 额度 / 状态）

240° 拱形：灰底轨 + 外圈细线分出 绿 / 黄（≥ `warn`）/ 红（≥ `bad`）三段；当前值是粗弧 + 圆点指针，颜色随所在段；黄 / 红时中间数字也变色。只用于「占用 / 额度 / 状态」（CPU、内存、磁盘、额度），**趋势不用它**（用 LineChart / Sparkline）。

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `value` | `number \| null` | — | `null` → 中间「—」，不画弧 |
| `max` | number | 100 | 满格值（超过按满格画） |
| `warn` / `bad` | number | — | 阈值，和 `value` 同单位。都不给 → 蓝色弧、无分段 |
| `invert` | boolean | false | 越低越坏（剩余空间、电量、空闲额度）：≤ `bad` 红、≤ `warn` 黄 |
| `label` | string | — | 下方短标签（≤ 4 字最好） |
| `show` | string | 值（< 10 留 1 位小数，否则取整） | 中间显示的字，如 `"16"`、`"0.1"` |
| `unit` | string | — | 小号单位：`"%"`、`"G"`、`"°"` |
| `size` | `"sm" \| "lg" \| "mini"` | `"sm"` | sm 78 px（390 卡片内一行 4 个）；lg 148 px（详情 / 桌面）；mini 28 px 无字（正常机器折成一行） |
| `mute` | boolean | false | 已静音：整只变灰 + 标签前 `bell-off` |
| `tip` | string | 「CPU 19%\n黄线 70% · 红线 90%」 | 点按提示 |

```tsx
<GaugeRow>
  <Gauge label="CPU" value={19} warn={70} bad={90} unit="%" />
  <Gauge label="内存" value={84} warn={62} bad={81} unit="%" />
  <Gauge label="Swap" value={16.2} max={20} warn={4} bad={8} unit="G" />
  <Gauge label="磁盘" value={98.6} warn={90} bad={97} unit="%" mute />
</GaugeRow>
<Gauge size="lg" label="空闲额度" value={8} warn={30} bad={10} invert unit="%" />
<GaugeRow mini>{machines.map((m) => <Gauge size="mini" label={m.name} value={m.cpu} warn={70} bad={90} unit="%" />)}</GaugeRow>
```

- 颜色不单独表达：卡片标题行仍要写「Swap 到红线」之类的字（`Badge` / 胶囊）。
- 渲染出的根元素带 `data-zone="good|warn|bad|neutral|muted"`，页面 CSS / 测试可用。

**GaugeRow**：`{ children, cols = 4, wide = 5, mini?, class? }`。按**自身宽度**排：< 416 px 一行 `cols` 个（手机卡片 4 个），≥ 416 px 一行 `wide` 个（桌面宽卡片 5 个，可放第 5 个温度）；所以窄卡片在宽屏上也不会挤。`mini` = 紧凑换行（mini 仪表用）。

- 手机：390 卡片内 4 个一行，第 5 个会折到第二行（手机上只放 4 个，温度进标题胶囊）。
- 桌面：宽卡片 5 个一行；`lg` 适合详情页 2 个一行。

---

## Donut — 环形（构成 ≤ 5 块）

中心写总额（或最大块占比），≤ `max` 块；多了按大小取前 `max − 1` 块 + 灰色「其他（N 项）」（提示里列出被折的前 4 项）。

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `parts` | `{ label, value, color?, tone?, tip? }[]` | — | `value ≤ 0` 的块忽略 |
| `center` | any | — | 中心大字，如 `"$8.9k"`、`"62%"` |
| `sub` | any | — | 中心小字，如 `"7 天"` |
| `size` | number | 132 | 环的直径 px（手机卡片里 120 正好） |
| `legend` | `"right" \| "below" \| "none"` | `"right"` | 图例在右 / 在下 / 不要 |
| `pct` | boolean | false | 图例多一列占比 |
| `max` | number | 5 | 最多几块 |
| `format` | fn | `fmt` | 图例里的值 |

```tsx
<Donut center="$8.9k" sub="7 天" size={120} format={usd}
  parts={[{ label: "缓存读", value: 5020 }, { label: "缓存写", value: 2563 }, { label: "输出", value: 1291 }, { label: "新输入", value: 36 }]} />
```

- 手机：环 120 px 在左、图例（色块 + 名字 + 值）在右；块多或名字长用 `legend="below"`。
- 桌面：同样，卡片宽时图例右侧更舒展。点环上的一段或图例一行都出「名字 · 值 · 占比」。

---

## HBars — 横向柱（排行前 5 / 每项占用）

手机排版：一行「名字（+ 灰色 sub）（+ 火花线）+ 值」，下面一根整宽细条（左右对齐）。

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `rows` | `{ label, value: number\|null, sub?, tone?, color?, spark?: number[], tip? }[]` | — | **按你给的顺序画**（排行请先排好序） |
| `top` | number | 5 | 只画前几行（「全部 N 个 ›」由页面放） |
| `max` | number | 最大值 / 刻度 | 满条对应的值（百分比类传 100） |
| `highlight` | `number \| string` | — | 行号或 label：加粗 |
| `marks` | `{ at, tone?, label? }[]` | — | 阈值刻度画在每根条上；**过了刻度的条自动变成该刻度的颜色**（除非行自己给了 tone）；有 label 的在底部列一行图例 |
| `avg` | `{ value, label? }` | — | 虚线刻度 + 底部「平均 $512」 |
| `format` | fn | `fmt` | |

```tsx
<HBars format={usd} highlight={0} rows={top5} />
<HBars max={100} format={(n) => `${n}%`} marks={[{ at: 80, tone: "warn", label: "黄线 80%" }, { at: 90, tone: "bad", label: "红线 90%" }]}
  rows={[{ label: "/", value: 93, sub: "devbox" }, { label: "/data", value: 84, sub: "edge-1" }, { label: "/backup", value: null, sub: "nas" }]} />
```

- 手机 / 桌面一样：每行约 36 px 高，条 8 px。`spark` 在值左边画 56 px 的行内火花线。

---

## VBars — 竖向柱（每天 / 每小时，堆叠或分组）

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `labels` | string[] | — | x 轴（≤ 8 根全写；多了每隔几根写一个 + 最后一根） |
| `series` | `{ name, data: (number\|null)[], color?, tone? }` 或数组 | — | 多个系列 = 按系列堆叠 |
| `stacked` | boolean | true | 堆叠 |
| `grouped` | boolean | false | 并排（如本周 vs 上周） |
| `height` | number | 150 | 柱区高度 px（不含 x 轴字） |
| `mark` | number[] | [] | 哪几根柱顶写总额（只给 1–2 根：最高那天、今天） |
| `baseline` | `{ value?: number, data?: (number\|null)[], label, color? }` | — | 虚线基线：一个值（「上旬日均」）或每根一个（「上周」）；名字和值写进图例 |
| `current` | number | — | 这根保持亮，其余变淡（今天 / 选中天）；x 轴字加粗 |
| `legend` | boolean | true | 多系列或有基线时出图例（`false` 时基线名字写在线的右端） |
| `tips` | string[] | 「27 · $1.7k\ndevbox $1.0k · gpu $405 …\n上旬日均 $1.1k」 | 每根柱的点按文字 |
| `max` | number | 自动 | y 轴上限 |

```tsx
<VBars labels={["23", "24", "25", "26", "27", "28", "29"]} format={usd} mark={[4]} current={6}
  series={[{ name: "devbox", data: [...] }, { name: "gpu-box", data: [...] }, { name: "studio", data: [...] }, { name: "其他", data: [...], color: "var(--aui-fg3)" }]}
  baseline={{ value: 1128, label: "上旬日均" }} />
```

- 手机：7 根柱宽 26 px，点一根出「日期 · 总额 / 各机器」气泡，其余变淡；24 根也放得下（细柱）。
- 桌面：柱子最宽 26 px（分组 36 px）居中，宽卡片里间隔变大。

---

## LineChart — 折线 / 面积（趋势），旧用法不变

新增：`baseline`（虚线参考系列）、`stacked`（堆叠面积）、`endLabel`（右端写值）、`tips`；`area` 现在多系列也能填色。

| prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `series` | `{ name, data, color?, dashed? }` 或数组 | — | `dashed: true` = 虚线、无填色无末端点 |
| `labels` | string[] | — | x 轴（只写首、中、尾） |
| `height` | number | 150 | |
| `area` | boolean | false | 线下浅色填充 |
| `stacked` | boolean | false | 多系列堆叠成面积（构成随时间）；末端只标总额 |
| `baseline` | `{ name, data: number \| (number\|null)[], color? }` 或数组 | — | 「平均」「上周」「11 月上旬日均」 |
| `endLabel` | boolean | false | 每条线右端写最后一个值（自动错开不重叠；开了它图例就不再重复写值） |
| `marks` | `{ value, label?, tone? }[]` | — | 水平阈值虚线（红线 / 预算） |
| `min` / `max` | number | 自动 | y 轴范围 |
| `tips` | string[] | 「11-27\n每天 $1.7k\n平均 $3.1k」 | 每个点的提示 |

```tsx
<LineChart labels={days} format={usd} area endLabel series={{ name: "每天", data: total }} baseline={{ name: "11 月上旬日均", data: 3128 }} height={130} />
<LineChart labels={times} series={[{ name: "内存", data: mem }]} marks={[{ value: 81, label: "红线", tone: "bad" }]} />
```

- 手机：左侧 y 轴 12 px 字，右侧末端值；点任意位置出该时刻所有系列的值 + 竖线。
- 桌面：同样，悬停出提示。

---

## Sparkline — 火花线（只看趋势，无轴）

`{ data: number[], height = 26, tone?, width?, dot = true, tip?, class? }`。不给 `width` = 铺满父容器（Metric 里那种）；给 `width` = 固定像素、行内（列表行右侧）。末端一个点。`tone="info"` 蓝，`"warn"` 黄，默认灰。

```tsx
<Item title="评分开关验收" right={<span class="flex items-center gap-2"><Sparkline data={[40, 60, 120, 210, 160]} width={64} height={22} tone="warn" />$960</span>} />
```

---

## Funnel — 漏斗（转化）

每步一根居中的条（值写在条里），右侧「比上一步 %」。

`{ steps: { label, value?: number|null, tone?, pending?: string }[], format? }` — `pending` = 这一步还没数据：画虚线框写这句话，不画数，下一步的转化率跟再上一步比。

```tsx
<Funnel steps={[{ label: "会话", value: 30 }, { label: "有提交", pending: "要新数据（会话 → 提交）" }, { label: "开 PR", value: 17 }, { label: "合入", value: 16 }]} />
```

- 手机：左边 72 px 步骤名（长了截断，点按看全），中间条高 40，右边百分比。桌面一样。

---

## Treemap — 矩形树图（多块的构成）

squarified 布局，块按大小从左上排起。**小块不写字**（按块自己的实际尺寸自动判断，窄屏 / 宽屏都对），点按出「名字 · 值 · 占比」。超过 `max` 块折「其他」。前 6 块用系列色，之后用灰阶（不出现红 / 绿）。

`{ parts: { label, value, color?, tone?, tip? }[], height = 200, format?, ratio = 1.8, max = 8 }` — `ratio` = 预计宽 / 高，只影响块的形状（手机卡片 326×180 ≈ 1.8；桌面宽卡片可传 3）。

```tsx
<Treemap height={180} format={usd} parts={projects} />
```

---

## Sankey — 桑基（流向：机器 → 项目 → 模型）

`{ columns: string[][], flows: [from, to, value][], height = 220, format?, colors?: Record<id, color> }`

- `columns` 每列一组节点 id（从上到下的顺序）；`flows` 只连**相邻两列**（跨列的会被忽略）。节点值 = max(流入, 流出)。
- 第一列节点用系列色，其余灰；带子颜色跟着它在第一列的来源。
- 节点名 + 值写在节点旁（第一列在右侧、最后一列在左侧），太矮的节点只能点按看。点带子出「devbox → Atlas · $4.2k」。

```tsx
<Sankey height={170} format={usd} columns={[["devbox", "gpu-box", "studio"], ["Atlas", "评测", "Beacon", "其他"]]}
  flows={[["devbox", "Atlas", 4158], ["devbox", "其他", 625], ["gpu-box", "评测", 1352], ["gpu-box", "其他", 271], ["studio", "Beacon", 971], ["studio", "其他", 419]]} />
```

- 手机：两列最好；三列时中间列和最后一列的名字共用中间空隙，名字要短（≤ 6 字）。桌面三列宽松。

---

## Legend

`{ items: { name, color?, dashed?, value? }[] }` — 色块（或虚线）+ 名字（+ 值），各图内部用的同一个；自己拼图时用。

## 其他已有组件（这轮只改了字号 / 提示）

- `BarChart`（旧）：照旧可用；轴字 12 px，`title` 换成点按提示。新页面用 `HBars` / `VBars`。
- `Metric`、`Progress`：没有 < 12 px 的字；`Metric spark` 末端多一个点。
- `Heatmap`：列标 12 px（24 列时传 `colEvery={3}` 之类），格子点按出提示；`onPick` 仍记动作。
- `SegmentBar`：块和图例支持 `tone` / `tip`；只剩 1 块时不再折成「其他（1 项）」。新页面构成用 `Donut`。
- `WeekView`：所有字提到 12 px。

## 工具函数（测试 / 自己拼图用）

`gaugeZone(value, { warn, bad, invert })` → `"good"|"warn"|"bad"|"neutral"`；`foldParts(parts, max, format)`；`partColor(part, i)`；`squarify(values, w, h)`；`sankeyLayout(columns, flows, height)`；`NO_VALUE`（「—」）。

---

## 要并进 skill 的段落

### 选图

| 要回答的问题 | 用 | 写法要点 |
|---|---|---|
| 趋势（在涨还是降） | 列表行 / 卡片里：`Sparkline`；单独一张：`LineChart area` | 对比用 `baseline`（「上周」「平均」）；只用 `endLabel` 标最后一个值 |
| 构成（钱花在哪） | ≤ 5 块：`Donut`（中心写总额）；更多块：`HBars` 前 5 +「全部 N 个 ›」，看全貌放 `Treemap` | 多于 5 块自动折「其他」；不要用 SegmentBar 新写 |
| 排行（谁最多） | `HBars`（前 5） | 先排好序；`highlight` 第一名 |
| 每天 / 每小时多少 | `VBars`（按来源堆叠） | `mark` 只标 1–2 根（最高、今天），`current` 指今天，`baseline` 画日均 |
| 状态 / 占额度（离红线多远） | `Gauge`（4 个一行，`GaugeRow`）；一大片正常的折成 `size="mini"` 一行；只有好坏没有数值时用红黄绿点（`Status`） | 阈值 `warn` / `bad` 由页面给；越低越坏加 `invert`；静音 `mute`。趋势不用仪表 |
| 时间分布（几点忙） | `Heatmap` | 列多时 `colEvery` |
| 转化（多少走到下一步） | `Funnel` | 没数据的步骤用 `pending` 写明，不编数 |
| 流向（从哪到哪） | `Sankey` | 手机两列；名字短 |

- 图上只标 1–2 个值，其余点按看（所有图自带点按提示；手机点、桌面悬停）。
- 数值统一取整、带单位（`format`），缺值显示「—」。
- 同一含义同一颜色（同一台机器在所有图里同色：传 `color`），「其他」灰色；红 / 黄只给要处理的。
- 服务端推新值即可，图自己平滑过渡；不要为了动画自己做循环刷新。

### 每个组件一行

- `Gauge({ label, value, warn, bad, unit, max?, invert?, show?, size?: "sm"|"lg"|"mini", mute? })` — 拱形仪表，状态 / 占额度；放进 `GaugeRow`（手机 4 个一行）。
- `Donut({ parts, center, sub?, size?, legend?: "right"|"below"|"none", pct?, format? })` — 环形构成，≤ 5 块，多了折「其他」。
- `HBars({ rows: {label, value, sub?, spark?, tone?}[], top?: 5, marks?, avg?, highlight?, max?, format? })` — 横向柱排行 / 每项占用，过阈值刻度自动变色。
- `VBars({ labels, series, stacked?, grouped?, mark?: [i], current?, baseline?: {value|data, label}, height?, format? })` — 竖向柱，每天 / 每小时。
- `LineChart({ series, labels, area?, stacked?, baseline?, endLabel?, marks?, height?, format? })` — 折线 / 面积趋势。
- `Sparkline({ data, width?, tone? })` — 行内趋势，无轴。
- `Funnel({ steps: {label, value | pending}[] })` — 转化。
- `Treemap({ parts, height?, ratio? })` — 多块构成全貌，小块点按看。
- `Sankey({ columns, flows: [from, to, value][], height? })` — 流向。
- 任何元素加 `data-tip="第一行\n第二行"` 就有点按 / 悬停提示。
