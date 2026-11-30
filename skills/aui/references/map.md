# F3 地图与缩放：场景页 API（MapView / ZoomButtons / PanZoom / Graph / ClassDiagram / Sequence）

所有组件都从 `"aui"` 导入。总原则：**服务端只给数据**（中心 / 范围 / 标记 / 路线 / 节点），**镜头（平移、缩放）是浏览器状态**。服务端重绘（`every`、`state.set`、别人点了按钮）不会让镜头跳回去。只有页面**改了** `fit` / `center` / `zoom` / `focus` 的值，镜头才会飞过去（600 ms，先略缩小再放大；系统开了「减少动态效果」就直接跳过去）。

手势对地图和图表都一样：单指拖动（带惯性）、双指缩放、双击 / 双点放大 2 倍、按钮 + / − / 适应。滚轮缩放只在按住 ctrl / ⌘ 时生效（触控板双指捏合也算）。`fill` 模式（全屏 Stage）里直接滚轮就能缩放。行内卡片里的地图不加 ctrl 时，滚轮照常滚页面。

---

## MapView：真瓦片地图

用途：路线、地点、行程。缩放时会换成对应级别的 OSM 瓦片（2x 屏用 z+1），所以一直是清楚的。标记、站名、线宽固定像素：圆标 28 px，标签 14 px，线宽 4 px（暗掉的线 3 px、35 % 透明度）。左下角有比例尺和「© OpenStreetMap」。

```tsx
<MapView
  markers={[{ at: [48.8675, 2.3637], n: "起", tone: "accent", label: "酒店", id: "hotel" },
            { at: [48.8809, 2.3553], n: "", color: "var(--aui-s1)", label: "北站" }]}
  routes={[{ points: osrm.points, color: "var(--aui-s1)", width: 5 },
           { points: taxi.points, color: "var(--aui-s2)", dim: true }]}
  height={420} />
```

### Props（旧 props 都还能用）

| prop | 说明 |
|---|---|
| `markers?: MapMarker[]` | `{ at: [lat, lon], label?, n?, tone?, color?, dim?, id? }`。`n` 是 28 px 圆标里的字：`"1"`、`"起"`，`""` 表示空心圆点。不给 `n` 就画 16 px 小圆点。`dim` 是 45 % 透明。`id` 是点按时传给 `onPick` 的值（默认用下标）。`icon` 保留但不画。 |
| `routes?: MapRoute[]` | `{ points: [lat, lon][], color?, dashed?, width?, dim?, label? }`。`width` 按屏幕像素算，默认 4。`dashed` 是圆点虚线（适合轨道段 / 步行）。`dim` 是 35 % 透明、默认 3 px，画在下层。**只亮一条**：选中那条不加 `dim`（可以设 `width: 5`），其余都设 `dim: true`。线宽和透明度变化有 200 ms 过渡。 |
| `height?: number` | 行内高度，默认 420。实际取 `min(height, 75vh)`。用了 `fill` 就忽略这个。 |
| `fill?: boolean` | 宽高都 100 %，用来铺满 Stage 主区（父元素要有确定的高度）。最小高 240。 |
| `fit?: LatLon[]` | 首屏要装下这些点（默认装下所有标记和路线）。**改值时镜头会飞过去**，例如一日游换了打卡点、或切到「看步行段」。 |
| `center?: LatLon` + `zoom?: number` | 首屏中心和级别。zoom 可以是小数，范围 3–18。只给 `zoom` 不给 `center` 时，用 fit 的中心配这个级别。改值时同样会飞过去。 |
| `minZoom?` / `maxZoom?` | 默认 3 / 18。自动适应最多放大到 17。 |
| `padding?: number \| [上, 右, 下, 左]` | 适应时四周留出的像素，默认 40。在 Stage 里，被面板、顶栏盖住的部分（`--aui-cover-*`，见下文「需要 F2 配合」）会自动加进去。 |
| `controls?: boolean` | 内置的 + / − / 定位按钮，默认 true，44 px，放在右下，会避开 `--aui-cover-bottom`。在 Stage 里请关掉它，改在 `float` 里放 `<ZoomButtons target=…>`。 |
| `scale?: boolean` | 比例尺，默认 true。 |
| `onPick?: (id, ev) => …` | 点了一个标记（点圆点或标签都算）。 |
| `name?: string` | 动作日志里的名字，默认 `"map"`。 |
| `id?: string` | DOM id，`ZoomButtons target` 用它找地图。页面结构变了也靠它保住镜头。 |
| `width` / `viewHeight` | 已弃用：`width` 被忽略，`viewHeight` 当作 `height`。 |

**动作日志**：`onPick` 记一条 `kind=change name=<name> value=<marker id> valueLabel=<label>`。

**手机和桌面长什么样**：都是同一个瓦片层，没有分别渲染两份。手机 390 宽首屏大约 z8.8（市中心到机场约 60 km 全程），双指放大到 z12–14 能看清站内步行路线。桌面 1440 首屏高约一级（z9.6），比例尺写「10 km」。深色模式下瓦片调暗（brightness .62）而不是反色，标签变成深底浅字。

**标签避让**：顺序是先放在点上方，不行就放右边，再不行放左边，放不下就隐藏。不会遮住别的标签和圆点；暗掉的标记最后放。停手后（160 ms）重新排一次。

**瓦片**：只经 `/_tiles/z/x/y.png` 走 aui 服务端代理和本机缓存（`~/.aui/tiles`），手机不直连 OSM。服务端渲染时根据 `data-warm` 预取首屏瓦片（手机 390 宽和桌面 1100 宽各一份，2x 屏）。上游最多同时 6 个请求。拖动时按需取当前级别的瓦片；缩放过程中先把当前瓦片用 CSS 放大跟手，停手后换成清晰的那一级，新瓦片淡入 150 ms，旧级别在新瓦片到齐前一直垫在下面。

可以直接用的数学函数（服务端也能用，例如自己算首屏）：`lon2x / lat2y / x2lon / y2lat(…, z)`、`fitView(points, W, H, padding) → { cam, zoom, center }`、`centerView`、`project(cam, latlon) → [x, y]`、`tileLevel(zoom, dpr)`、`tileRange`、`scaleBar(lat, k)`、`metersPerPx`，以及原有的 `distanceKm`、`gcjToWgs`。

---

## ZoomButtons：圆角 44 px 按钮组（+ / − / 适应）

```tsx
<Stage float={<ZoomButtons target="trip" fit="locate-fixed" />} panel={<Panel …/>}>
  <MapView fill id="trip" controls={false} … />
</Stage>
```

- `target?: string`：要控制的 MapView / PanZoom / Graph 的 `id`。`Graph dir="auto"` 会生成 `id` 和 `id-wide` 两份，按钮自动控制看得见的那份。不给 `target` 时，控制同一个 Stage 里（没有 Stage 就是整页）第一个看得见的地图或图。
- `fit?: string | false`：「适应」按钮的 lucide 图标，默认 `"scan"`；地图建议用 `"locate-fixed"`。传 `false` 不显示这个按钮。
- 点 + / − 是以可见区域中心为准、250 ms 内缩放 2 倍。点「适应」：图有 `focus` 时，先回到这一步（「回到这一步」）；已经在这一步时再点，就看全图。没有 `focus` 时直接看全部。

---

## PanZoom：可平移缩放的面

```tsx
<PanZoom width={W} contentHeight={H} height={360}>{任意内容}</PanZoom>           // 旧用法不变
<PanZoom width={W} contentHeight={H} fill semantic kMin={0.9} focus={[x, y, w, h]} id="g">
  <svg data-sem width={W} height={H}><g data-cam>…</g></svg>
</PanZoom>
```

| prop | 说明 |
|---|---|
| `width` / `contentHeight` | 内容的自然尺寸（px）。 |
| `height` | 最大可见高度，默认 360。不加 `fixed` 时，面板会缩到刚好装下适应后的内容（最小 160）。 |
| `fixed` / `fill` | 固定高度；或铺满父容器（给 Stage 用，同时开启直接滚轮缩放）。 |
| `semantic` | 内容是语义 SVG（见下文协议）。缩放时位置和框变大，字和线宽保持像素大小。 |
| `kMin` | 首屏适应时 k 的下限，保证字可读。用户仍然可以捏得更小：小于 `kMin` 后整体等比缩小（变成概览）。 |
| `focus?: [x, y, w, h] \| null` | 内容坐标里的目标框。**值变了**镜头就飞过去（600 ms，带缩放下沉）。首次渲染时直接以它为首屏。 |
| `controls` | 内置 ZoomButtons，默认 true，右下角。 |
| `id` | DOM id，给 ZoomButtons 用，也用来保住镜头。 |

普通内容（非 semantic）仍然是整体 CSS 缩放，当前缩放值写在 CSS 变量 `--k` 上，页面 CSS 可以用。内部任何元素都可以写 `data-zoom-min="1.4"`：k 小于这个值时隐藏。

### 语义 SVG 协议（自己画图时用；Graph / ClassDiagram / Sequence 已经按这个协议输出）

```
<svg data-sem width=W height=H>               不写 viewBox，svg 和屏幕 1:1
  <g data-cam>                                浏览器在这一层设 translate + scale(k)
    普通图形（world px）                       位置随缩放变；线宽不变（vector-effect: non-scaling-stroke）
    <g data-at="x y">…</g>                    以 (0,0) 为中心画；放在 world (x,y)，屏幕上保持原大小（文字、标签、箭头）
    <g data-at="x y" data-rot="90">           同上，再旋转
    <g data-at="x y" data-stick>              同上，并且停在可视区顶部（时序图的泳道名）
    <… data-zoom-min="1.4">                   k ≥ 1.4 才显示
```

---

## Graph / ClassDiagram / Sequence：语义缩放

用途：架构图、依赖图、类图、时序图。字永远是 13 px（节点名）/ 12 px（文件数、边标签、类成员、时序标签），线宽不变。放大时节点位置按 k 拉开，框按 `0.7 + 0.3k` 慢慢变大。背景点阵随 k 变疏，用来提示「我在放大」。整个库里已经没有小于 12 px 的字了。

```tsx
// 全屏导览：每一步换 highlight + focus，镜头飞过去，高亮交叉淡入
<Stage float={<ZoomButtons target="arch" />} panel={<Panel …/>}>
  <Graph fill id="arch" dir="TB" nodes={N} edges={E} highlight={step.ids} focus={step.ids}
         subZoom={1.4} onNode={(id) => drill.set(id)} legend={false} controls={false} />
</Stage>

// 进入一个包 / 退回全局（同一个 id，换掉 nodes / edges）
<Graph fill id="arch" nodes={sub.nodes} edges={sub.edges} enter="api" />   // 子图从 api 的框里展开（700 ms）
<Graph fill id="arch" nodes={N} edges={E} leave="api" />                   // 回全局：从 api 的框里拉远
```

### Graph 新 props（旧 props 不变：`nodes, edges, dir ("LR"|"TB"|"auto"), highlight, diff, run, height, groups, legend, class`）

| prop | 说明 |
|---|---|
| `fill` | 铺满 Stage。图例（≥ 2 组时）浮在左上角；想自己把图例放进面板，就传 `legend={false}`。 |
| `focus?: string[] \| [x, y, w, h] \| null` | 一组节点 id（推荐写法），或者一个内容框。值变了镜头飞过去，框会放进被面板盖住部分以外的区域里，k 在 [kMin, 2.2] 之间。 |
| `highlight?: string[]` | 不在其中的节点降到 20 % 透明度、边降到 8 %，600 ms 交叉淡入。 |
| `subZoom?: number` | 节点的 `sub` 行（文件数等）只在 k ≥ subZoom 时出现，建议 1.4。不出现时框会变矮、名字居中。不给就一直显示（旧行为）。 |
| `onNode?: (id, ev) => …` | 点了一个节点。动作日志记 `kind=change name=node value=<id> valueLabel=<节点名>`。拖动不算点。 |
| `enter?: string` / `leave?: string` | 过渡提示：新图是上一张图里节点 `enter` 的内部（镜头从那个框放大展开，外框一起撑开并淡出，700 ms）；或者上一张图是本图节点 `leave` 的内部（镜头从那个框往外拉）。节点集合变化时才生效。 |
| `id` / `controls` | 同 PanZoom。 |

- `ClassDiagram` 新增：`fill, highlight, focus, onNode, id`，`dir` 也接受 `"auto"`。
- `Sequence` 新增：`fill, focus?: number[]`（消息下标，镜头飞到这几步）、`id`。手机（< 640 px）仍然是编号步骤列表。
- 工具函数：`layout(nodes, edges, dir)` 现在还返回 `kMin`（框不相碰的最小 k）和 `dir`；`graphBox(L, ids, pad = 16) → [x, y, w, h]`，算出一组节点在 Graph 内容坐标里的外框，可以直接传给 PanZoom 的 `focus`；`edgePath(a, b, dir)`。

**手机和桌面长什么样**：手机 390 宽、TB 方向、18 个包时，首屏 k ≈ 0.86–0.93（= kMin），字 13 px，宽出屏幕的部分拖过去看。双指放大到 k 2 左右时框变大、文件数出现，字仍然 13 px。桌面 1440 一屏装得下全图，k 最大 1.25。深色模式卡片是深底，线条和点阵是浅灰。

---

## 哪些是浏览器状态

- 每个 MapView / PanZoom / Graph 的镜头（k, x, y）只存在浏览器内存里，按 `id`（或者页面里的顺序）记住。服务端重绘保留镜头，刷新页面后回到首屏。
- 动作日志不记录镜头和缩放。只有 `onPick`（标记）和 `onNode`（节点）会发动作。
- 想让镜头跟着服务端走（导览第 N 步、选了某个方案后看某一段），就改 `focus` / `fit` / `center` / `zoom` 的值。不改就不会动。

## 需要 F2（Stage / Panel）配合

1. **被遮挡区域**：请在 `.aui-stage`（或 `.aui-stage-main`）上设置 CSS 变量 `--aui-cover-bottom: <当前面板露出的高度 px>`（拖动面板时实时更新），有浮在地图上的顶栏 / 分段时再设 `--aui-cover-top`；桌面左侧 400 px 面板如果叠在主视图上就设 `--aui-cover-left`，并排放就不用。地图、图的适应和 focus 会避开这些区域；比例尺、版权和内置按钮会跟着 `--aui-cover-bottom` 上移。没有这些变量时按 0 处理。
2. **主区要有确定的高度**（absolute inset 或 flex + height），`fill` 用的是 `height: 100%`。
3. `float` 里放 `<ZoomButtons target="…">` 就行，它本身就是 44 px 的圆角按钮组，不需要再包一层。

---

## 并进 skill 的段落（地图 / 大图）

### 地图和大图（手机写法）

- **全屏主视图 + 底部面板**：地图、架构图都放进 `<Stage panel={<Panel …>} float={<ZoomButtons target="x" />}>`，用 `<MapView fill id="x" controls={false} …>` 或 `<Graph fill id="x" controls={false} …>`。结论、方案、图例放面板里，不要放在图的上下方。
- **标记、字、线宽都是固定像素**：放大时地图换成更清晰的瓦片，架构图的框和间距变大，字始终 13 / 12 px。不要为了让手机看清而把字体调大，也不要做 CSS 整体缩放。
- **只亮一条 / 只亮几个**：地图上选中的路线不加 `dim`（可以设 `width: 5`），其余都设 `dim: true`；只给选中方案的换乘站画标记。图用 `highlight={ids}`，其余自动变淡。
- **镜头是浏览器状态**：用户拖过、放大过之后，服务端重绘不会让它跳回去。要让镜头跟着导览走，就改 `focus={ids}`（图）或 `fit={points}`（地图）；值变了才会飞过去。
- **语义缩放**：文件数这类细节用 `subZoom={1.4}`，放大后才出现。点节点用 `onNode`（动作名 `node`），点地图标记用 `onPick`（动作名默认 `map`，值为 marker 的 `id`）。
- **进入子图**：同一个 `id` 的 Graph 换成子图的 `nodes / edges`，并加 `enter="<父节点 id>"`；回到全局时加 `leave="<父节点 id>"`。
- **行内小地图**：卡片里用 `<MapView height={340} padding={20} …>`，内置按钮在右下，ctrl / ⌘ + 滚轮缩放，单指拖动。
- 坐标用 WGS-84（OSM）；高德 / 腾讯的 GCJ-02 坐标先用 `gcjToWgs()` 转换。瓦片只经 aui 的 `/_tiles` 代理和缓存。
