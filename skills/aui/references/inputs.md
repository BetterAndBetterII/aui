# aui 输入组件（Switch · Combobox · TagInput · DatePicker · DateRangePicker · TimePicker · SearchBar）

全部从 `"aui"` 导入。共同规矩：

- **两种用法**：给 `onPick` / `onChange` → 每次选择都是一次服务端动作（进动作日志，`name` 就是日志名）；放进 `<Form>` 只给 `name` → 提交时按 `name` 进 `values`。
- **选择在浏览器里做**：手机（< 641 px）弹底部面板，宽屏是挂在字段下的浮层；选择过程不发请求，只有选定的值发给服务端。
- 服务端还没回之前，字段先显示刚选的值；服务端渲染出另一个值（别的设备改了）时以服务端为准。
- 内置文案随 `export const lang = "zh"` 变中文；日期按页面 `export const tz` 算「今天」。

完整演示：仓库 `examples/components-batch1-demo.tsx`。

## Switch — 开关

```tsx
<Switch name="notify" label="新订单提醒" hint="推送到手机" checked={notify.value} onChange={(on) => notify.set(on)} />
<Switch name="night" label="夜间免打扰" tone="good" checked={night.value} onChange={(on) => night.set(on)} />
<Form onSubmit={(v) => save(v.remind === "on")}><Switch name="remind" label="提前一天提醒" checked /></Form>
```

| 属性 | 说明 |
|---|---|
| `name` | 日志名 / 表单字段名（Form 里开 = `"on"`，关 = 没有这个键） |
| `label?`, `hint?` | 设置行：左边文字（+ 一行说明），右边开关，整行 ≥ 48 px 可点 |
| `checked?` | 当前值 |
| `onChange?(on: boolean, ev)` | 一翻就发到服务端 |
| `tone?` | 开时的颜色：accent（默认）/ good / warn / bad |
| `disabled?` | 只读 |

一组开关放进 `<Card>`，不要再套 `Items`。

## Combobox — 可搜索选择（上千条也行）

```tsx
<Combobox name="owner" label="负责人" options={people} value={owner.value} onPick={(v) => owner.set(v)} searchPlaceholder="搜姓名、部门或工号" />
<Combobox name="reviewers" label="审核人" multiple max={5} options={people} value={rv.value} onPick={(vs) => rv.set(vs)} />
```

- `options`: `string[]` 或 `{ value, label?, hint?, group?, disabled? }[]`。`hint` 是第二行灰字（也参与搜索），`group` 不搜索时按组分段（按第一次出现的顺序）。
- 浏览器端过滤：多个词都要命中（空格分隔），匹配处高亮；只画前 150 条，后面提示「还有 N 项，输入关键词缩小范围」。选项超过 7 条才显示搜索框；手机上超过 30 条时打开即聚焦搜索框。
- 单选：点一下就选定并关闭；`clearable` 给一个 × 清空。
- `multiple`：字段里是标签片（× 删除），面板不关、可连点，关面板（完成 / 点外面 / Esc）时才把整组值发一次；`max` 限制个数。值是 `string[]`，Form 里也总是数组。
- `required`（Form 里）：没选就不让提交，字段标红并提示。`error` 显示红字，`disabled` 只读。
- 键盘：↑ ↓ 移动、Enter 选、Esc 关；多选时退格删最后一个。

## TagInput — 标签（可新建）

```tsx
<TagInput name="tags" label="标签" value={tags.value} suggestions={["紧急", "客户反馈", "性能"]} onPick={(vs) => tags.set(vs)} />
```

就是 `multiple` + `creatable` 的 Combobox：输入新词 → 第一行「新建「…」」，回车添加；`suggestions` 可以为空。

## DatePicker / DateRangePicker / TimePicker

```tsx
<DatePicker name="due" label="截止日期" value={due.value} onPick={(d) => due.set(d)} min={today} />
<DateRangePicker name="span" label="统计区间" value={span.value} onPick={(r) => span.set(r.length ? r : null)} clearable />
<TimePicker name="at" label="提醒时间" value={at.value} onPick={(t) => at.set(t)} step={15} min="07:00" max="22:00" />
```

| 组件 | 值 | 面板 |
|---|---|---|
| `DatePicker` | `"YYYY-MM-DD"` | 快捷项 今天 / 明天 / 下周一 + 月历（‹ › 或左右滑换月） |
| `DateRangePicker` | `[from, to]`（含两端；Form 里是两项数组） | 快捷项 今天 / 本周 / 近 7 天 / 本月 / 近 30 天；点开始日再点结束日（桌面悬停预览区间） |
| `TimePicker` | `"HH:MM"` | `step` 分钟一档的列表（默认 30），`min`–`max`，滚到当前值 |

- 字段显示：`12月5日 周六`（不是今年才带年份）、区间 `11月29日 – 12月5日`；英文 `Sat 5 Dec`。服务端也导出 `formatDay(day)` / `formatRange(a, b)`，自己的文字用同一种写法。
- `presets`：`false` 关掉，或自己列：`["today", "+3", { label: "发版日", value: "2027-01-10" }]`（区间：`{ label, value: [from, to] }`）。`"+N"` = N 天后。
- `min` / `max`（`"YYYY-MM-DD"`）范围外的日期和快捷项不可点；`weekStart={0}` 周日开头；`tz` 覆盖页面时区。

## SearchBar — 即时搜索（不发请求）

```tsx
<SearchBar placeholder="搜机器、地区" name="machines">
  <Items>{machines.map((m) => <Item title={m.name} sub={m.region} />)}</Items>
</SearchBar>
<SearchBar placeholder="搜看板卡片"><Kanban columns={cols} /></SearchBar>
<SearchBar target="#orders" />   {/* 过滤页面别处的东西 */}
```

- 包住要过滤的内容（或 `target` 写 CSS 选择器）。认得：`Items` 的行、`Table` 的行、`Kanban` 的卡片、`DataTable`（把词交给它的搜索）；别的东西：带 `data-q`（搜索文本）的元素，否则直接子元素。
- 多个词都要命中，不分大小写；命中处高亮（浏览器支持 CSS Highlight 时）；右侧显示「2 / 6」；全不中显示「没有匹配「…」的结果」。
- `/` 键（桌面）聚焦，Esc 清空；`name` 让这个浏览器标签页记住搜索词；`sticky` 滚动时贴在顶栏下。
- 这是视图状态：不进 `state()`、不进动作日志。需要服务端查询（几万条、要查库）就用 `Input` + `onChange` 或 `DataTable onQuery`。
