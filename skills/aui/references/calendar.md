# aui 按天的日历（MonthView · AgendaView）— 场景页作者用

账单日、截止日期、订阅到期、值班、发布火车、作业 DDL：**按「天」看一个月里的事件**用这里的组件。
按小时排会议用 `WeekView`（见 SKILL.md 组件表）。全部从 `"aui"` 导入：

```tsx
import { MonthView, AgendaView, groupByDay, dayKey, dayTitle, type DayEvent, type DayGroup } from "aui";
```

完整演示（账单 + 截止日期两种数据、月历 / 列表切换、每笔一个子页、onPick）：`examples/calendar-demo.tsx`。

## 事件：一份数据给月历、列表、自己的按天分组共用

```tsx
const bills: DayEvent[] = [
  { id: "r1", date: "2026-12-04", title: "WePC 宽带", value: "AUD 19.90", tone: "warn", group: "manual" },
  { id: "r9", date: "2027-01-01", title: "OVH 独服", value: "€409.95", group: "card", sub: "发票已出 · 银行卡" },
  { id: "d3", date: Date.parse("2026-12-05T15:59:00Z"), title: "作业 4", group: "course" },   // 时刻：按 tz 落到哪天
];
const groups = { card: { label: "银行卡自动扣", color: "s1" }, manual: { label: "手动付", color: "s2" }, balance: { label: "账户余额", color: "s4" } };
```

| 字段 | 说明 |
|---|---|
| `date` | `"YYYY-MM-DD"`（就是那一天，不换算时区），或一个时刻（ms / `Date` / 带时间的 ISO 字符串），按 `tz` 算落在哪天 |
| `title` | 行标题（≤ 18 字）；桌面格子里也显示它 |
| `value?` | 行右侧：金额、「3 天后」、Badge… |
| `sub?` | 行第二行；不给就用分组名（`groups[group].label`） |
| `tone?` | `warn` / `bad` = 要处理：格子右上角「!」角标（红 / 黄），行左侧换成对应图标、标题变色；其他 tone 不加角标 |
| `group?` | `groups` 的键：圆点颜色 + 行副标题 + 网格下的图例 |
| `color?` | 没有分组时的圆点颜色：`"s1"`…`"s8"`、tone 名或任意 CSS 颜色（默认：有 tone 用 tone 色，否则 s1） |
| `icon?` | 行左侧的 lucide 图标（默认：分组色圆点；warn / bad 用 tone 图标） |
| `id?`, `push?`, `href?` | `push: [param, id]` 只给这一行开子页（覆盖视图的 `push`） |

自己的字段随便加（`amount`、`currency`、`status`…）：`sum` / `push` 回调拿回来的就是你的对象，类型跟着推断。

## MonthView — 月历

```tsx
<MonthView
  name="bill"                                   // hash 键 + 动作名；一页两个月历就各起一个
  events={bills}
  groups={groups}
  sum={(es) => sumMoney(es)}                    // 可选：当天 / 当月合计（同币种相加），null / "" 不显示
  push={(e) => ["bill", e.id]}                  // 可选：点行打开 <Push param="bill" id=…>
  onPick={(day) => picked.set(day)}             // 可选：点日期也发给服务端（进动作日志）；不给就只在浏览器里切
/>
{bills.map((b) => <Push param="bill" id={b.id} title={b.title} back="账单">…</Push>)}   // 子页放 Tab 顶层
```

| prop | 说明 |
|---|---|
| `events` | `DayEvent[]`（可带自己的字段） |
| `month?` | 先显示哪个月 `"YYYY-MM"`，默认 `tz` 里的本月 |
| `groups?` | `{ [key]: { label, color } }`；给了就在网格下画图例（`legend={false}` 关掉） |
| `today?` | 高亮今天，默认 `true`；`false` 不高亮；`"YYYY-MM-DD"` 指定哪天算今天（测试 / 演示） |
| `selected?` | 一开始选中哪天（默认：今天在这个月就选今天，否则这个月第一个有事件的日子） |
| `from?`, `to?` | 箭头能到的第一个 / 最后一个月；默认 = 有事件的月份 + `month`，往前最多 12 个月，总共最多 24 个月 |
| `weekStart?` | `1` 周一开头（默认），`0` 周日开头 |
| `sum?` | `(events) => any`：当月合计写在月份标题下（「12 项 · €452.45 + $29.00」），当天合计写在当天标题右边 |
| `push?` | `(e) => [param, id] \| null`：行变成可点、带 ›，打开对应 `<Push>` |
| `onPick?` | `(day, ev) => …`：每个日期变成一个按钮动作，动作名 = `name`，`value` = `"YYYY-MM-DD"`（`aui wait --name bill` 能等到） |
| `name?` | 默认 `"day"`。URL `#day=2026-12-04` 直接打开那天（`#day=2027-01` 只翻到那个月）；也是 `onPick` 的动作名 |
| `tz?` | 默认页面的 `export const tz`；决定「时刻」落在哪天、哪天是今天 |

**手机（月历本身 < 600 px 宽，390 / 430 都是）**

- 一张卡：标题行「2026年12月」+（不在今天时）「今天」+ ‹ ›；标题下一行是当月件数和 `sum`；下面星期行 + **固定 6 行 × 7 列**（翻月不跳高度），每格 ≥ 44 × 50 px。
- 格子里**不放文字**：日期数字；下面一行是圆点（每种颜色一个，最多 3 个）+ 件数（≥ 2 件才写）；`warn` / `bad` 在右上角放 15 px 的「!」角标（红 = 有 `bad`，否则黄），从不只靠颜色。今天 = 蓝字，选中 = 实心圆（今天被选中 = 蓝底白字）；上下月补齐的日期是灰的，圆点变淡，点它直接翻过去。
- 点日期：网格下面的卡片换成那天的行（`Item` 样式：左侧分组色圆点 / tone 图标，标题，副标题 = 分组名，右侧 `value`，有 `push` 就带 ›）。没事件的日子显示「12月9日 周三 · 这天没有事件」。
- **不用来回滚**：屏幕够高（≥ 640 px）时月历卡片吸在顶栏下（sticky），当天的行在它下面滚；点了日期会自动往下滚到行露出来为止，但月历始终整月可见，接着点别的日子不用往回滚。横屏手机（矮）不吸顶。
- 左右滑网格 = 下 / 上个月（竖着滑照常滚页面）；‹ › 在两端变灰。翻月后自动选中「今天（在这个月时）或这个月第一个有事件的日子」。

**桌面 / 宽容器（月历 ≥ 600 px 宽）**

- 网格变成带细线的方格（每格 ≥ 84 px 高），格子里直接列前几个事件的标题色条：≤ 3 个全列，更多就列 2 个 + 「+N 项」；标题太长折成两行。角标仍在右上角。
- 月历 ≥ 960 px 宽（`export const wide = true` 的页面、或桌面 `Tabs` 的内容区）时，当天的行变成右边 320 px 的一栏（sticky），网格在左；窄一点（默认 48 rem 页面）就仍在网格下面。
- 用的是容器宽度（container query），所以放进 480 px 的 `Push` 抽屉里会自动用手机版。

**浏览器状态 vs 服务端**

- 显示哪个月、选中哪天 = **浏览器状态**：不发请求、不进动作日志，服务端重绘不跳回；存在内存、sessionStorage 和 URL hash（`#<name>=YYYY-MM-DD`，replaceState，不新增历史）。手机和桌面各看各的。
- 不要为翻月 / 选日写 `state()`。只有「点了哪天要让 Agent 知道」才给 `onPick`（例如让人点一个日期改约）。
- 键盘：Tab 到日期上，← → ↑ ↓ 按天 / 周移动选中（可跨月），焦点跟着走；Enter / 空格 = 点按（有 `onPick` 时发动作）。

**和 `Seg` 一起：「月历 / 列表」切换**（浏览器切，不发请求）

```tsx
<Seg name="bill-view" items={[{ id: "month", label: "月历" }, { id: "list", label: "列表" }]}>
  <SegPane id="month"><MonthView name="bill" events={bills} groups={groups} sum={sumMoney} push={(b) => ["bill", b.id]} /></SegPane>
  <SegPane id="list"><AgendaView events={bills} groups={groups} days={30} sum={sumMoney} push={(b) => ["bill", b.id]} /></SegPane>
</Seg>
```

## AgendaView — 未来 N 天按天分组的列表（月历的列表版）

```tsx
<AgendaView events={bills} groups={groups} days={14} sum={sumMoney} push={(b) => ["bill", b.id]} />
```

| prop | 说明 |
|---|---|
| `events`, `groups`, `sum`, `push`, `tz` | 同 MonthView |
| `from?` | 第一天 `"YYYY-MM-DD"`，默认今天（想带上逾期的就往前给几天） |
| `days?` | 从 `from` 起多少天，默认 14；没事件的日子不出现 |
| `limit?` | 最多几天（剩下的用 `MoreLink` 引到子页） |
| `today?` | 「今天 / 明天 / 昨天」前缀，默认开 |
| `empty?` | 窗口里一件都没有时的文字（默认「未来 14 天没有事件」） |

- 每天一个标题行（「明天 · 12月5日 周六」左，「2 项 · AUD 39.80」右，太长自动换行）+ 一张卡片里的行（和月历里的行一样）。

## groupByDay / dayKey / dayTitle — 自己拼按天的列表

```tsx
// Timeline / Items 按天分组，和月历共用同一份 events
{groupByDay(events, { tz }).map((d) => (
  <Section title={dayTitle(d.date)}>
    <Timeline items={d.events.map((e) => ({ title: e.title, body: e.sub, tone: e.tone }))} />
  </Section>
))}
```

- `groupByDay(events, { tz? })` → `{ date: "YYYY-MM-DD", events }[]`：天升序，同一天里保持原顺序；日期不合法的跳过。
- `dayKey(date, tz?)` → `"YYYY-MM-DD"`（`"YYYY-MM-DD"` 原样返回；时刻按 tz 换算；不合法 → `null`）。
- `dayTitle("2026-12-04")` → 「12月4日 周五」/ "Fri 4 Dec"（跟页面 `lang`）。

## 写页面时

- 页首一句结论用 `Lead`（「7 天内 5 笔要付」「1 笔扣款失败」），关键合计放 `Lead sub` 或 `Big`；月历本身不当结论。
- `tone` 只给要处理的：手动付 / 要先存钱 = `warn`，扣款失败 / 逾期 = `bad`；已付、自动扣的不给 tone。
- 金额合计按币种分开加（`sum` 里自己算），不要把不同币种加成一个数。
- 详情（扣款来源、发票、操作按钮）放 `Push` 子页，主按钮进子页的 `Dock`；不要在月历下面堆大段说明。
- 截图检查：`aui check page.tsx --width 390,430,1440` —— 390 / 430 整月要在第一屏、点一天能看到行；1440 看格子里的标题。
