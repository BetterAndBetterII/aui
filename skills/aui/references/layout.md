# aui 布局组件（F2 · K-03）— 场景页作者用

全部从 `"aui"` 导入：`Tabs, Tab, Seg, SegPane, Push, PushLink, Stage, Panel, Menu, Swipe, Dock, Lead, Big, Item, Items, MoreLink, InfoLink, SnapTag`（`Card` 新增 `push` / `menu` 两个 prop）。

总规则：

- 服务端一次渲染所有内容（所有分区、所有子页、所有分段内容），浏览器只决定**显示哪一块**。
- **浏览器状态**（不发请求、不进动作日志、服务端重绘不跳回）：当前分区、分段（无 `onPick` 时）、子页开 / 关、面板档位、每个分区的滚动位置、左滑打开的行、菜单开 / 关。它们存在 URL hash（`#tab=machines&machine=edge-2&sheet=half`）和 sessionStorage 里，每个浏览器各自一份；手机和桌面不会互相抢。
- **进动作日志**（普通 action，`aui wait` / `aui actions` 照旧能看到）：`Seg` 带 `onPick` 时的每次选择、`Menu` 的菜单项、`Swipe` 露出的按钮、`Item` / `MoreLink` 的 `onPress`、`Dock` 里放的按钮。动作名 = `action` prop，没给就是按钮文字。
- 断点：< 1024 px 是手机布局（底部选择栏、整页子页、底部面板），≥ 1024 px 是桌面布局（左侧 Sidebar、右侧抽屉、左侧面板列）。菜单 ≥ 641 px 变浮层。
- 一个页面只放一个 `<Tabs>`，作为页面最外层（`export default` 直接返回它）。`<Push>` 放在 `<Tab>` 顶层或页面顶层；**不要**放进 `<Panel>` / `<Swipe>` 里（它们带 transform，固定定位会失效）。

---

## Tabs / Tab — 分区（底部选择栏 / 桌面 Sidebar）

用途：把一页拆成 3–5 个分区，每区 1–2 屏。

```tsx
<Tabs initial="machines" tabs={[
  { id: "machines", label: "机器", icon: "monitor" },
  { id: "clusters", label: "集群", icon: "boxes" },
  { id: "alerts", label: "告警", icon: "siren", badge: live.length },          // 0 / null 不显示
  { id: "due", label: "截止", icon: "calendar-clock", badge: 2, badgeTone: "warn" },
]}>
  <Tab id="machines">…</Tab>
  <Tab id="clusters">…</Tab>
  <Tab id="alerts">…</Tab>
  <Tab id="due">…</Tab>
</Tabs>
```

| prop | 说明 |
|---|---|
| `tabs` | `{ id, label, icon, badge?, badgeTone?: "bad" \| "warn" }[]`；`label` ≤ 4 字；`icon` 是 lucide 名 |
| `initial?` | 没有 `#tab=`、这个浏览器标签页也没记过时显示哪一区（默认第一个） |
| `name?` | hash 键名，默认 `"tab"` |
| `Tab.id` | 对应 `tabs[].id` |

- 手机：底部固定选择栏，56 px + 底部安全区，图标 24 + 12 px 字，选中蓝色；角标在图标右上（红 = 要处理，黄 = 快到期）。内容底部自动留出选择栏的空间。再点当前分区 = 滚回顶部。
- 桌面 ≥ 1024：同一组分区变左侧 224 px Sidebar（顶栏下面），角标在行尾；内容区最宽 64 rem 居中。
- 浏览器状态：选中哪区（`#tab=<id>`，替换历史不新增）；每区滚动位置；无 hash 时 sessionStorage 记住上次。服务端重绘不会跳回。切换不发任何请求。
- 深链：`/p/<page>#tab=alerts` 直接打开告警分区。

## Seg / SegPane — 分段控件

用途：分区内顶部「今天 / 3 天 / 7 天」「未静音 / 已静音」。整行平分，每段 ≥ 44 px 高。

浏览器切换（不发请求）：

```tsx
<Seg name="alert-seg" items={[{ id: "live", label: "未静音", badge: 12 }, { id: "muted", label: "已静音", badge: 1 }]}>
  <SegPane id="live">…</SegPane>
  <SegPane id="muted">…</SegPane>
</Seg>
```

服务端动作（数据要按范围重算时用；等价旧 `Choice variant="segmented"`）：

```tsx
<Seg name="range" value={range.value} onPick={(v) => range.set(v)} items={[{ id: "today", label: "今天" }, { id: "3d", label: "3 天" }, { id: "7d", label: "7 天" }]} />
```

| prop | 说明 |
|---|---|
| `items` | `(string \| { id, label?, badge? })[]`；字符串时 id = label |
| `value?` | 当前值（`onPick` 模式必给；浏览器模式 = 初始段） |
| `onPick?` | `(value, ev) => …`：给了就是服务端动作，动作名 = `name`（默认 `"seg"`），日志里 `value` = 段 id |
| `name?` | 浏览器模式下用它在 sessionStorage 记住选择 |
| children | 浏览器模式的 `<SegPane id>`（id 对应 items） |

- 手机 / 桌面一样：灰底圆角条，选中段白底（深色 #3a3a40）+ 细阴影，14 px 字；角标数字灰色跟在字后。
- 浏览器模式的选择是浏览器状态（重绘不跳回）；`onPick` 模式进动作日志。

## Push / PushLink — 子页（手机整页推进 / 桌面右抽屉）

用途：点卡片 / 行看详情（机器详情、集群详情、「全部 N 个」列表）。

```tsx
// 入口（三选一）
<Card push={["machine", m.id]} title={m.name}>…</Card>
<Item push={["machine", m.id]} title={m.name} sub="…" />
<PushLink param="machine" id={m.id}>看详情</PushLink>

// 子页本体（和入口放同一个 Tab 里，或页面顶层）
<Push param="machine" id={m.id} title={m.name} back="机器" aside={<Menu id={`d-${m.id}`} items={…} />}>
  <Lead tone="bad">内存只剩 2.6 GB</Lead>
  …
  <Dock><Button tone="primary" icon="bell-off" name={`mute ${m.id}:*`} onPress={…}>静音 1 小时</Button></Dock>
</Push>
```

| prop | 说明 |
|---|---|
| `param`, `id` | URL hash 里有 `param=id` 时打开（`#tab=machines&machine=edge-2`） |
| `title?` | 子页顶栏标题 |
| `back?` | 返回按钮文字，写上一级分区名（默认「返回」） |
| `aside?` | 顶栏右侧，一般放 `<Menu>`（「…」） |

- 手机：从右滑入（280 ms），盖住整个屏幕（含 aui 顶栏和选择栏），自带 52 px 顶栏「‹ 机器 · 标题 · …」；子页自己滚动，下面的页面滚动位置不动。返回 = 浏览器后退（点「‹」、手势返回、Esc 都行），回到原来的滚动位置。
- 桌面 ≥ 1024：右侧 480 px 抽屉 + 半透明遮罩，顶栏右边「×」；点遮罩 / Esc 关闭。
- 浏览器状态：开关在 hash 里（点入口 = 新增一条历史，所以后退能关）；直接打开带 `#machine=…` 的链接也能直达；子页所在的分区不是当前分区也照样打开，关掉后还在原分区。子页内容是服务端实时渲染的，开着时数据照常更新。
- 不进动作日志（只是看）。

## Stage / Panel — 全屏主视图 + 三档底部面板

用途：地图、架构图这类「图是主角」的分区。

```tsx
<Tab id="route">
  <Stage
    float={<ZoomButtons target="trip" fit="locate-fixed" />}
    panel={
      <Panel id="sheet" detent="peek" peek={148} title="A 高铁 · 19:43 到" aside={<SnapTag icon="circle-check">来得及</SnapTag>}>
        <Seg items={["A 高铁", "B 打车", "C 城际"]} name="plan">…</Seg>
        <Items>…</Items>
      </Panel>
    }>
    <MapView fill id="trip" controls={false} … />   {/* F3：填满 Stage；内置按钮关掉，改用 float 里的 ZoomButtons */}
  </Stage>
</Tab>

// 架构图导览：每一步换 focus，镜头飞过去且避开面板
<Stage float={<ZoomButtons target="arch" />} panel={<Panel id="tour" detent="half" title={…}>…</Panel>}>
  <Graph fill id="arch" controls={false} legend={false} nodes={N} edges={E} highlight={step.ids} focus={step.ids} />
</Stage>
```

| Stage prop | 说明 |
|---|---|
| children | 主视图：`MapView fill` / `Graph fill` / `PanZoom fill`（它们不出内联高度，Stage 主区是 absolute inset 0，子元素 100% 宽高） |
| `panel?` | 一个 `<Panel>` |
| `float?` | 浮动按钮组，一般放 `<ZoomButtons target="<地图或图的 id>">`（F3）；有 panel 时贴着面板上沿走（间距 12），面板全屏时隐藏；没有 panel 时在右下。自己画按钮可用 `class="aui-fab"`（44×44 竖排圆角组） |

**被遮挡区域（给 F3 的地图 / 图读）**：浏览器在 `.aui-stage` 上实时设 `--aui-cover-top`（目前恒为 0，顶栏在 Stage 外）、`--aui-cover-bottom`（手机：面板当前露出的高度，拖动 / 弹簧动画中逐帧更新；全屏档 = 面板高）、`--aui-cover-left`（桌面 400，手机 0）。地图 / 图的适应、`focus`、比例尺、版权、内置按钮都避开这些区域，所以面板拖到半屏时比例尺跟着上移，导览镜头落在面板以外。

| Panel prop | 说明 |
|---|---|
| `detent?` | 初始档：`"peek"`（露出 `peek` px）/ `"half"`（半屏）/ `"full"`（顶到 aui 顶栏下）。默认 half |
| `peek?` | peek 档露出的高度，默认 148 px（把手 + 标题 + 一行） |
| `id?` | 给了就把档位写进 hash（`#sheet=half`），刷新 / 分享链接能还原 |
| `title?`, `aside?` | 面板标题行 |

- 手机：Stage 填满 aui 顶栏以下、选择栏以上，页面本身不滚。面板拖把手 / 标题（非全屏时拖内容也行）跟手走，松手按位置 + 速度吸附到最近的档（最多跨一档，弹簧 stiffness 1200 / damping 80 / mass 3，约 0.3 s，带一点回弹）；点把手按 peek → half → full → peek 轮换。只有 full 档面板内容能滚动。
- 桌面 ≥ 1024：面板变成左侧 400 px 列（一直全高、能滚），浮在主视图左边上（地图铺满整个 Stage、从面板底下延伸出去，`--aui-cover-left: 400px` 让适应 / focus 落在面板右边）；浮动按钮在面板右侧上方。
- 浏览器状态：档位（owned + 可选 hash），服务端重绘不跳回。拖动不发请求。

## Menu — 「…」/ 长按 / 右键菜单

用途：把每行 / 每卡重复的按钮收进一个菜单（静音这台、只静音某项、看曲线、重启）。

```tsx
<Card title={m.name} menu={`m-${m.id}`} push={["machine", m.id]}
  aside={<Menu id={`m-${m.id}`} title={`${m.name} · 1 小时内不提醒`} items={[
    { label: "静音这台 1 小时", icon: "bell-off", action: `mute ${m.id}:*`, onPress: () => mute(`${m.id}:*`) },
    { label: "只静音 Swap 1 小时", icon: "bell-minus", action: `mute ${m.id}:swap`, onPress: () => mute(`${m.id}:swap`) },
    { label: "重启 agent", icon: "rotate-ccw", tone: "bad", confirm: "重启 Mac mini 上的 agent？", onPress: restart },
  ]} />}>…</Card>
```

| prop | 说明 |
|---|---|
| `id` | 页面内唯一；任何元素写 `menu="<id>"`（或 `Card` / `Item` 的 `menu` prop，渲染成 `data-aui-menu`）就能长按 / 右键打开同一个菜单 |
| `items` | `{ label, icon?, tone?, onPress, confirm?, danger?, action? }[]`；`tone: "bad"` 红字 + 确认按钮红色 |
| `title?` | 菜单头一行灰字（说明作用范围） |
| `trigger?` | `true`（默认）渲染 44×44「…」按钮；`false` 不渲染（只靠长按 / 右键）；或给自定义按钮内容 |
| `label?` | 「…」按钮的无障碍名（默认「更多操作」） |

- 手机：底部动作表（左右 8 px、圆角 16、每项 52 px 高，最下面「取消」）；长按 500 ms 时那张卡片浮起（放大 2%、阴影）在变暗的页面上，松手菜单留着，不会误触发卡片本身的点击。
- 桌面 / ≥ 641：浮层菜单（264 px 宽），点「…」贴着按钮出，右键贴着鼠标出；Esc / 点外面关闭。
- 菜单项是普通 action：进动作日志（名字 = `action` ?? `label`），`confirm` 先弹确认框；点了菜单就关。打开 / 关闭菜单本身不进日志。

## Swipe — 左滑露出按钮

用途：列表里每行都要的同一个动作（告警列表左滑「静音」）。

```tsx
<Card>
  <Items>
    {live.map((a) => (
      <Swipe actions={[{ label: "静音", icon: "bell-off", tone: "warn", action: `mute ${a.key}`, onPress: () => mute(a.key) }]}>
        <Item icon="circle-x" iconTone="bad" title={a.title} sub={a.sub} />
      </Swipe>
    ))}
  </Items>
</Card>
```

| prop | 说明 |
|---|---|
| `actions` | `{ label, icon?, tone?, onPress, confirm?, danger?, action? }[]`，1–2 个；每个 76 px 宽 |
| children | 行内容（一般是 `Item`） |

- 手机：行左滑跟手，过按钮总宽 30 % 松手吸附打开，否则回弹；同时只开一行；点别处 / 点这一行收回；在 `Card` 里的 `Items` 中，按钮贴到卡片边缘。纵向滑动照常滚页面。
- 桌面（鼠标）：悬停行时右侧出现同样的按钮（小圆角按钮），不用滑。
- 按钮是普通 action，进动作日志；点了自动收回。滑开 / 收回是浏览器状态。

## Dock — 底部拇指区主按钮

用途：一屏一个实心主按钮（「开始（11 件）」「静音 1 小时」「全部静音」）。

```tsx
<Dock><Button tone="primary" icon="play" name="start" onPress={start}>开始（11 件）</Button></Dock>
```

- 手机：固定在屏幕底部、选择栏上方（没有选择栏时贴底 + 安全区），按钮整宽 52 px 高、圆角 14；内容自动在底部留出 Dock 的高度，不会被挡。多个子元素平分一行（最多 2 个）。在 `Push` 子页里则贴子页底部。
- 桌面 ≥ 1024：放回内容末尾、右对齐（最小 200 px 宽），在抽屉里仍贴底整宽。
- Dock 本身不进日志；里面的按钮照常。

## Lead — 页首一句结论

```tsx
<Lead tone="bad" icon="siren" sub="2 台离线超过 1 小时">4 台机器有问题</Lead>
```

- props：`children`（一句 ≤ 20 字、≤ 1 个数字），`tone?`（有颜色时默认配图标：bad ⊗ / warn △ / good ✓ / info ⓘ），`icon?`（lucide 名，覆盖默认），`sub?`（下面一行 14 px 灰字）。
- 22 px 粗体（`text-title`），手机 / 桌面一样。

## Big — 关键数字

```tsx
<Big label="今天" value="$692" delta={{ text: "12% 比昨天", tone: "good", dir: "down" }} />
<Big small label="内存" value={84} unit="%" tone="bad" />
```

- props：`value`，`unit?`（16 px 灰），`label`（上方 14 px 灰），`delta?: { text, tone?, dir?: "up" | "down" }`（下方带箭头），`tone?`（数字变色，只给要处理的），`small?`（26 px，卡内第二级）。
- 32 px（`text-figure`）粗体等宽数字。每张卡 ≤ 3 个。

## Item / Items — 列表行

```tsx
<Card title="最贵的会话">
  <Items>
    <Item icon="repeat" iconTone="warn" title="hub「30 分钟巡检」" sub="反复唤醒 · Beacon 助手" right="$265" push={["session", "hub-30m"]} />
    <Item title="评分开关验收" sub="devbox · Atlas" right={<Sparkline data={d} />} />
    <Item icon="refresh-cw" title="立即刷新" onPress={refresh} action="refresh-clusters" />
  </Items>
  <MoreLink push={["sessions", "all"]}>全部 10 个</MoreLink>
</Card>
```

| Item prop | 说明 |
|---|---|
| `title` | 16 px，最多 2 行（≤ 18 字） |
| `sub?` | 14 px 灰，一行截断（≤ 24 字） |
| `icon?`, `iconTone?` | 左侧 36 px 圆角方块里的图标，底色按 tone 淡色 |
| `lead?` | 自定义左侧内容（如迷你仪表），代替 icon |
| `right?` | 右侧一个东西（金额、火花线、胶囊） |
| `chevron?` | 右箭头；有 `push` / `href` 时默认显示 |
| `tone?` | 标题变色 |
| `push?` / `href?` / `onPress?` | 点行打开子页 / 链接 / 服务端动作（`action` 名、`confirm` 可选） |
| `menu?` | 长按 / 右键打开的 `<Menu id>` |

- 行高 ≥ 56 px；`Items` 给行之间画细分隔线。放在普通（有内边距的）`Card` 里即可；里面的 `Swipe` 行自动贴卡片边。
- `push` / `href` 不进日志；`onPress` 进日志（名字 = `action` ?? 标题文字）。

## MoreLink — 「全部 N 个 ›」

```tsx
<MoreLink push={["alerts", "yellow"]}>黄的 5 条</MoreLink>
<MoreLink onPress={loadMore} action="more-sessions">再看 10 个</MoreLink>
```

- props：`children`，`push?` / `href?` / `onPress?` + `action?`。44 px 高、蓝字居中 + ›。

## InfoLink — 「数据说明 ⓘ」

```tsx
<InfoLink>
  <p>CPU / 内存来自 hub 每分钟推送；gpu-box 是 4 小时前的快照。</p>
  <p>红线：内存可用 &lt; 3 GB，磁盘可用 &lt; 5 GB。</p>
</InfoLink>
```

- props：`title?`（默认「数据说明」/ "About this data"），children = 口径 / 来源说明。
- 每页（或每个分区）底部一个，14 px 灰字居中；点开：手机底部面板、桌面右侧抽屉。不在每张卡下写来源小字。
- 打开是浏览器行为，不进日志。

## SnapTag — 快照 / 过期标签

```tsx
<SnapTag>快照 4 小时前</SnapTag>
<SnapTag icon="circle-check">来得及</SnapTag>
```

- 琥珀色小胶囊（24 px 高、14 px 字、默认 archive 图标）。只给不是实时的数据。

## Card 新 prop

- `push?: [param, id]`：整张卡可点，打开对应 `<Push>`（卡里的按钮 / 链接 / 「…」各自处理，不会触发它）。键盘可聚焦、Enter 打开。
- `menu?: string`：长按 / 右键打开 `<Menu id>`。

## 浏览器端工具（给 F1/F3/F4 的 client-*.js 用）

- `__aui.hash.get(k)`、`__aui.hash.all()`、`__aui.hash.set({k: v, k2: null}, push?)`（null / "" 删除；`push=true` 新增历史条目，后退可撤）、`__aui.hash.on(fn(hashObj))`（hash 变了就调，包括后退）。
- `__aui.layout.showTab(tabsEl, id)`、`__aui.layout.openMenu(id, anchorEl | {x, y}, liftEl?)`、`__aui.layout.closeMenu()`、`__aui.layout.setDetent(sheetEl, "peek" | "half" | "full")`。
- CSS 变量：`--aui-bar-h`（顶栏高，含刘海）、`--aui-tabbar-h`（手机选择栏高，含 home 条；桌面 0）、`--aui-side-w`（桌面 Sidebar 宽；手机 0）——全屏 / 固定定位的东西用它们避开外壳。`.aui-stage` 上另有 `--aui-cover-top / bottom / left`（见 Stage 节）。

---

## 要并进 skill 的段落：手机布局

```markdown
## 手机布局（先手机、再桌面）

一页不再是一条长滚动。按下面的骨架写，桌面自动变形，不用另写：

- **分区**：页面最外层 `<Tabs tabs={[{ id, label, icon, badge? }]}>` + `<Tab id>`，3–5 个分区（图标 + ≤ 4 字 + 角标）。手机是底部选择栏，≥ 1024 px 自动变左侧 Sidebar。**一个分区 1–2 屏**，超了就再拆分区、进分段、进子页或面板。角标只给要处理的数（红 = 要处理，`badgeTone: "warn"` = 快到期）。
- **分区内分段**：`<Seg items>` + `<SegPane id>`（今天 / 3 天 / 7 天，未静音 / 已静音），整行平分。只是换个视图就别给 `onPick`（浏览器切，不发请求）；要服务端重算才给 `onPick`（进动作日志）。
- **页首**：每个分区第一行 `<Lead tone>` 一句结论（22 px，≤ 20 字），关键数字用 `<Big>`（32 px，每卡 ≤ 3 个）。
- **列表**：`<Card><Items><Item icon title sub right push? /></Items><MoreLink>全部 N 个</MoreLink></Card>`，默认只放 3–5 行。
- **详情 = 子页**：点卡片 / 行看详情用 `push={[param, id]}` + `<Push param id title back>`。手机整页推进、桌面右侧抽屉；返回回到原来的滚动位置；`#machine=<id>` 可以直达。不要再用「展开一大块」的 Disclosure 放详情。
- **图是主角**（地图、架构图）：`<Stage panel={<Panel detent="peek">…</Panel>} float={…}>` 全屏主视图 + 三档底部面板（收起 / 半屏 / 全屏，拖动吸附）；桌面变左侧面板列。
- **按钮**：一屏一个实心主按钮放 `<Dock>`（底部拇指区、整宽）；次要动作用文字按钮或「…」；同类重复按钮（每行一个「静音」）改成 `<Swipe>` 左滑或 `<Menu>`（「…」+ 长按 / 右键）。危险 / 对外动作给 `confirm`。
- **口径**：整页（或分区）底部一个 `<InfoLink>`，不在每张卡下写来源；只有快照 / 过期数据才加 `<SnapTag>`。
- **浏览器视图状态 vs `state()`**：当前分区、分段、子页、面板档位、滚动位置都是**浏览器自己的**（存在 URL hash / sessionStorage，手机和桌面各看各的，服务端重绘不跳回，不进动作日志）——**不要**为它们写 `state()` 和 onPick 回调。`state()` 是所有人共享的数据（选了什么、静音了什么），只放需要 Agent / 其他设备知道的东西。
- **URL 深链**：`/p/<page>#tab=alerts`、`#tab=machines&machine=edge-2`、`#sheet=half`。通知里给链接就用这个格式直达。
```
