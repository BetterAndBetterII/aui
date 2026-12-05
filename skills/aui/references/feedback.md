# aui 反馈（toast · Skeleton · Spinner · Loaded · CopyButton）

## toast() — 在服务端回调里提示一句

```tsx
import { toast } from "aui";

<Button tone="primary" onPress={async () => { await save(); toast("已保存", { tone: "good" }); }}>保存</Button>
<Button onPress={() => toast("构建 #418 已部署到预发", { tone: "info", to: "all" })}>通知所有人</Button>
const watcher = every("1m", async () => { if (await failed()) toast("同步失败", { tone: "bad" }); … });   // 回调外：所有浏览器
```

| 选项 | 说明 |
|---|---|
| `tone` | good ✓ / warn ⚠ / bad ✕ / info ⓘ；neutral（默认）没有图标 |
| `to` | `"me"`（回调里的默认）：只给点按的那个浏览器标签页；`"all"`：所有开着这个页面的浏览器（回调外的默认） |
| `ms` | 停留时间（默认 2.6 秒，warn / bad 5 秒）；点一下提前关 |
| `icon` | 换成任意 lucide 图标 |

- 样子和位置同撤销 toast：手机在底部拇指区（有 Dock 时在它上面），桌面在右上角；撤销 toast 正显示时排在它旁边，不挡「撤销」。一次一条，新的替换旧的。
- `await` 之后调用也认得是哪个浏览器点的；只要在回调里就立刻推过去（不用等回调结束）。
- toast 不进动作日志、不进 `state()`；页面上要留下的结论（「上次同步 3 分钟前失败」）照样渲染在页面里。
- 不要在页面函数（渲染）里调用：每次重渲染都会弹一次。

## Skeleton / Spinner — 占位

```tsx
<Skeleton variant="rows" rows={3} />      // text（默认）· rows · card · metric · chart · table · block
<Spinner label="正在同步…" />  <Spinner block />
```

`Skeleton` 画成要来的东西的形状（rows ≈ Items 行，metric ≈ Metric，chart ≈ 柱子，block = 一个 `height` × `width` 的块），减少动效时不闪。

## Loaded — 数据源首次加载的一行写法

```tsx
<Loaded source={repos} skeleton="rows">{(list) => <Items>{list.map((r) => <Item title={r.name} />)}</Items>}</Loaded>
<Loaded source={cpu} skeleton="chart">{(pts) => <LineChart series={{ name: "cpu", data: pts }} />}</Loaded>
<Loaded source={logs} skeleton={<Spinner block />}>{(lines) => <Log lines={lines} />}</Loaded>   // tail / exec 也行（用 items）
```

- 第一次跑完之前：骨架（`skeleton` 写形状名，或直接给一个节点）。`isFirstLoad(source)` 给自己判断用。
- 第一次就失败：红卡片「加载失败」+ 错误 + 「重试」按钮（服务端动作，调 `source.refresh()`，日志名 `retry`）。
- 之后某次刷新失败：照常显示上次的数据，上面加一行黄条「刷新失败，显示的是上次成功的数据」（`stale={false}` 关掉）。
- 子元素必须是函数 `(value) => …`：JSX 是立即求值的，直接写 `repos.value.map` 在数据没来时会先炸。

## CopyButton — 复制

```tsx
<CopyButton text={token.id} />                                        // 小图标按钮
<CopyButton variant="button" text={ids.join(", ")} label="复制 3 个单号" />
<Code copy>curl -fsSL aui.sh/install | sh</Code>                       // 代码后带复制
<KV items={[["API 地址", url], ["机器 ID", id]]} copy={["API 地址", "机器 ID"]} />   // copy 或 copy={true} = 全部
```

- 只在浏览器里复制（http 的 tailnet 页面也能用），不发请求；按完变成 ✓（按钮式变「已复制」，图标式再弹一条「已复制」）。
- 不给 `text` 时复制按钮前一个元素的文字。要记录「谁复制了什么」就给 `onCopy`（变成普通的动作，进日志）。
- 不要拿它展示密钥：页面上不放秘密（规则 3）。
