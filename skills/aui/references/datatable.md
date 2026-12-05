# aui DataTable — 能排序、筛选、搜索、勾选批量操作的表

人要在里面「干活」的表（订单、工单、账单、机器清单）用 `DataTable`；只是展示几行数字用 `Table` / `KV`（旧 `Table` 不变）。

```tsx
import { DataTable, type DataColumn, type TableQuery } from "aui";

const columns: DataColumn<Order>[] = [
  { key: "id", label: "单号", nowrap: true },                       // 第一列 = 卡片标题，横向滚动时固定
  { key: "customer", label: "客户", card: "sub" },                   // 卡片里标题下的一行
  { key: "amount", label: "金额", align: "right", render: (o) => `¥${o.amount}` },   // 按 o.amount 数值排序
  { key: "status", label: "状态", filter: true, filterLabel: (v) => STATUS[v], render: (o) => <Status tone={…}>{…}</Status> },
  { key: "items", label: "件数", hideOnPhone: true },
];

<DataTable
  name="orders" columns={columns} rows={orders}
  search="搜单号、客户" sort={{ key: "date", dir: "desc" }} pageSize={8}
  selectable
  actions={[
    { label: "标记已付", icon: "check", tone: "primary", onRun: (keys) => markPaid(keys) },
    { label: "归档", icon: "archive", confirm: "归档选中的 {n} 单？", onRun: (keys) => archive(keys) },
  ]}
  expand={(o) => <KV items={[["备注", o.note]]} copy={["备注"]} />}
/>
```

## 手机和桌面

- 表自己的宽度 ≥ 600 px（桌面）：表格。点表头排序（升 → 降 → 取消），第一列横向滚动时固定（`stickyFirst={false}` 关）。
- < 600 px（手机，或桌面上的窄侧栏）：每行一张卡片 —— 第一列是标题、`card: "sub"` 的列在标题下、其余「标签 值」两两一行；`card: "hide"` / `hideOnPhone` 不显示。没有表头，工具栏多一个「排序」菜单。
- 工具栏：搜索框 + 每个 `filter` 列一个筛选菜单（列出该列出现过的值），手机上横向滑动。

## 浏览器状态 vs 服务端重算

- 默认：搜索、排序、筛选、翻页、勾选、展开都是**浏览器状态**，不发请求、不进日志；数据刷新（服务端重渲染）也不会把它们冲掉。搜索 / 排序 / 筛选按 `name` 记在这个标签页里。
- 几千行以上、或要查库：给 `onQuery`，每次搜索（停 0.4 秒后）/ 排序 / 筛选 / 翻页都发到服务端（日志名 `<name>:query`），由你算好当前页：

```tsx
const q = state<TableQuery>("q", { search: "", sort: null, filters: {}, page: 1 });
const { rows, total } = query(q.value);            // 你的查询：只返回这一页
<DataTable name="logs" columns={cols} rows={rows} total={total} page={q.value.page} pageSize={20} paging="pages"
  sort={q.value.sort} filters={q.value.filters} query={q.value.search} search onQuery={(next) => q.set(next)} />
```

`TableQuery = { search, sort: { key, dir } | null, filters: { [列 key]: 值 }, page }`（page 从 1 开始）。

## 属性

| 属性 | 说明 |
|---|---|
| `name` | 日志前缀 + 记忆视图的键（默认 "table"） |
| `columns` | `string` 或 `DataColumn`：`key, label, align, render(row, i), sortable`（默认 true）`, sortValue(row), filter, filterValue(row), filterLabel(v), card: "sub" \| "hide", hideOnPhone, width, nowrap, class` |
| `rows`, `rowKey?` | 行；行 id 默认 `row.id`，否则下标（批量操作拿到的就是它） |
| `search?` | 搜索框（`true` 或占位文字），搜所有单元格的文字 |
| `sort?` | 初始排序（浏览器模式）/ 当前排序（服务端模式） |
| `pageSize?`, `paging?` | 每页条数（默认 20，0 = 全部）；`"more"` 底部「加载更多（还有 N 条）」（默认），`"pages"` ‹ 1 / 5 › |
| `selectable?`, `actions?` | 勾选框；有选中时出现「已选 N」条和批量按钮。`BulkAction = { label, icon, tone: "primary" \| "danger", confirm（{n} = 条数）, onRun(keys, ev), name }`，日志 `<name>:<label>`，value = 选中的 keys。在 `<Form>` 里选中的 keys 就是 `values[name]` |
| `expand?(row)` | 每行一个展开箭头，展开内容在行下面 |
| `onRow?(key)` / `push?(row) → [param, id]` | 点行：服务端动作（日志 `<name>:row`）/ 打开 `<Push>` 子页 |
| `loading?` | 没有行时显示骨架行（传 `source.loading`）；有行时顶部一条细进度线 |
| `empty?` | 没有数据时的文字；有数据但搜 / 筛不到时显示「没有匹配的结果 · 清除筛选」 |
| `dense?` | 行高 40 px |
| 服务端模式 | `onQuery(q, ev)`, `total`, `page`, `filters`, `query` |

`<SearchBar>` 包住 DataTable 也行：它的词和表自己的搜索框叠加。
