# aui 状态条、列表与数字输入（Tracker · BarList · CategoryBar · PullRefresh · InfiniteList · NumberInput · Stepper）

```tsx
import { Tracker, BarList, CategoryBar, PullRefresh, InfiniteList, NumberInput, Stepper, snapNumber } from "aui";
```

完整演示：`examples/components-batch2-demo.tsx` 的「数据」标签页。

## Tracker — 在线率色块条（Tremor 式）

```tsx
<Tracker title="API" value="99.86%" start="90 天前" end="今天"
  data={days.map((d) => ({ tone: d.down ? "bad" : d.slow ? "warn" : d.ok ? "good" : undefined, tip: `${d.date}\n${d.note}` }))} />
```

一个周期一块：`good` 绿 · `warn` 黄 · `bad` 红 · 不给 = 灰（无数据）；`color` 自定义颜色。点 / 悬停一块看 `tip`（第一行加粗）。
90 块在 390 px 也放得下（自动收窄间距）。读屏器读「88 正常、1 降级、1 故障」。

## BarList — 排行（标签背后是条）

```tsx
<BarList data={[{ name: "/p/decisions", value: 1840, icon: "list-checks" }, { name: "/p/map", value: 96, href: "/p/map" }]} onPick={(key) => focus.set(key)} />
```

默认从大到小排；条长 = 占最大值的比例；`format` 格式化数字，`hint` 数字后的小字，`max` 只显示前 N 行，`more` 放「全部 N 个 ›」。
行可以是链接（`href`）或服务端动作（`onPick(key)`，`key` 默认是 name）。Top 5 用它，比表格好读。

## CategoryBar — 区间 + 当前位置

```tsx
<CategoryBar values={[40, 30, 20, 10]} colors={["bad", "warn", "s1", "good"]} labels={["差", "一般", "良好", "优秀"]}
  marker={{ value: 74, label: "74 分", tip: "当前 74 分 · 良好" }} />
```

`values` 是每段的大小（不是累计）；`colors` 用 tone 名、`s1`…`s8` 或任意颜色（2–4 段默认绿→红）；分界数字自动避让；
`marker` 在条上画一根竖线标出当前值。和 `SegmentBar`（一个整体拆成几份）不同：这里是「量表」。

## PullRefresh — 下拉刷新

```tsx
<PullRefresh updated={metrics.updatedAt}>
  …页面内容…
</PullRefresh>
```

- 手机：在页面顶部往下拉，过线松手 → 默认把这个页面的**所有数据源**（`every` / `watch` / `ingest`…）立刻重跑一遍（同 `aui refresh <页面>`），结果照常推送。
- 给 `onRefresh={async () => { await api.refresh(); }}` 就改成跑这个回调（记进动作日志，名字 `name`，默认 `refresh`）。
- 桌面（鼠标）：内容上方一个小「刷新」按钮，旁边显示 `updated`。页面数据本来就是实时的，下拉刷新给「我现在就要最新的」这种情况用。

## InfiniteList — 到底自动加载更多

```tsx
const shown = state("shown", 20);
<InfiniteList hasMore={shown.value < all.length} onLoadMore={() => shown.update((n) => n + 20)} height={420} end="全部都在这了">
  <Items>{all.slice(0, shown.value).map((e) => <Item title={e.title} sub={e.sub} />)}</Items>
</InfiniteList>
```

- 滚到离底部 ~300 px 时浏览器调用 `onLoadMore`（服务端动作，名字 `name`，默认 `load-more`）；**每批只触发一次**，等页面真的多出内容才会再触发，正在加载时不会重复。
- 底部始终有「加载更多」按钮兜底；`hasMore={false}` 显示 `end`。
- `height` 给列表自己的滚动区；不给就跟着整页滚。`count` 可显式告诉它当前条数（默认数子元素）。
- 「已加载多少条」放 `state()`：所有设备共享。只想让某个人多看几条、不影响别人的话，用 `Push` 子页面代替。

## NumberInput / Stepper

```tsx
<NumberInput name="budget" label="月预算" unit="元" value={budget.value} min={0} max={5000} step={100} onChange={(v) => budget.set(v)} />
<Item title="拿铁" right={<Stepper name="qty" value={qty.value} min={0} max={9} onChange={(v) => qty.set(v)} />} />
```

- 两侧 44 px 的 − / +，到上下限自动变灰；按住连加；手机弹数字键盘；键盘 ↑ ↓。
- 连点几下只发**一次**：最后一下停 500 ms 后才把结果交给 `onChange`（直接输入则在回车 / 离开输入框时）。数值先按 `step` 对齐、夹在 `[min, max]` 里再给你。
- 不给 `onChange` 就是普通表单字段，放进 `<Form>` 里随表单提交（值是字符串）。
- `Stepper` 是紧凑药丸样式，放列表行右侧（数量、份数）。
