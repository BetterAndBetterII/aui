# aui 浮层（Dialog · AlertDialog · Popover · Tooltip · HoverCard）— 场景页作者用

在原地问一句、弹一个表单、解释一个词、点开一张名片：用这里的组件。全部从 `"aui"` 导入：

```tsx
import { Dialog, DialogTrigger, DialogClose, AlertDialog, Popover, Tooltip, HoverCard } from "aui";
```

完整演示：`examples/components-batch2-demo.tsx` 的「浮层」标签页。

**开着还是关着是浏览器状态**：不进动作日志、不进 `state()`，页面实时刷新时保持打开（手机和电脑各开各的）。
里面的按钮、表单、Choice 照常是服务端动作，照常记日志。

## Dialog — 放任意内容的模态框

```tsx
<Dialog
  id="edit"                                   // 稳定 id：DialogTrigger、#dialog=edit 都靠它
  title="编辑发布说明"
  description="保存后写进 state，Agent 能读到。"
  trigger={<Button icon="pencil">编辑说明</Button>}
  footer={<DialogClose><Button tone="ghost">取消</Button></DialogClose>}
>
  <Form name="release-note" submit="保存" onSubmit={(v) => note.set(v)}>
    <Input name="title" label="标题" required />
  </Form>
</Dialog>
```

| 属性 | 说明 |
|---|---|
| `id` | 必填，页面内唯一。`<DialogTrigger for="edit">` 打开它；URL `#dialog=edit` 打开页面时就打开 |
| `title` / `description` | 粗体标题一行 + 说明一行（读屏器会读） |
| `trigger?` | 就地渲染的触发元素（任何 JSX）；点它打开 |
| `footer?` | 底部按钮区。手机上按钮自动占满宽度、竖排在拇指区 |
| `size?` | 桌面宽度：`sm` 400 · `md` 520（默认）· `lg` 720 · `xl` 960 |
| `sheet?` | 手机（< 640 px）默认是**底部面板**；`sheet={false}` 手机也居中 |
| `open?` | 服务端控制：变成 `true` 时浏览器打开它（变回 `false` 关掉）。Agent 想「推一个对话框给人看」时用 |
| `closeOnSubmit?` | 里面的表单提交成功后自动关（默认 true） |
| `onClose?` | 人关掉它时（×、Esc、点背景、`DialogClose`）跑的服务端回调，记为 `<id>:close`；不给就不记 |
| `hideClose?` | 不要右上角 × |

- `DialogTrigger for={id}`：任意元素包一层就能打开别处声明的 Dialog（列表行、卡片）。
- `DialogClose`：包住按钮，点了就关；按钮自己的 `onPress` 照样跑。
- 内容长了 Dialog 自己的正文滚动（最高 85% 屏高，手机 90%）；打开时页面背景不滚。
- 用 `Sheet`（服务端 `open` + `onClose`）还是 `Dialog`？详情抽屉、桌面右侧栏用 `Sheet`；表单、确认、预览这类「弹一下就走」的用 `Dialog`。

## AlertDialog — 打断式确认

```tsx
<AlertDialog
  id="delete-branches"
  title="删除 3 个旧分支？"
  description="会从 origin 删除，只能从 reflog 找回。"
  action="删除"
  onAction={async () => { await sh("git push origin --delete a b c"); }}
  trigger={<Button tone="danger-soft" icon="trash">删除旧分支</Button>}
/>
```

| 属性 | 说明 |
|---|---|
| `title` | 一句问句，说清楚做什么 |
| `description?` | 后果、能不能撤回、花多少钱 |
| `action?` / `onAction` | 动作按钮的字（默认「继续」）和服务端回调；成功后自动关闭，失败弹红 toast、对话框留着 |
| `name?` | 动作日志名（默认 `id`）——`aui wait --name delete-branches` |
| `cancel?` / `onCancel?` | 取消按钮的字；给 `onCancel` 才把取消也记成动作（`<id>:cancel`） |
| `tone?` | `danger`（默认：红按钮 + 警告图标）· `primary` · `good` |

手机：底部面板，动作按钮在上、取消在下，全宽 48 px；桌面：小窗居中，按钮在右下。
只想给一个按钮加二次确认，不需要说明区时，`Button confirm="…"` 更省事（那是内置的确认面板）。

## Popover — 点开的富内容面板

```tsx
<Popover trigger={<Button icon="list-filter">筛选</Button>} title="按状态筛选" side="bottom" align="start">
  <Choice name="filter" variant="list" options={["全部", "失败", "进行中"]} value={filter.value} onPick={(v) => filter.set(v)} />
</Popover>
```

- 手机、桌面都是**点一下**开、点外面或 Esc 关；里面的控件刷新后面板不关。
- `side`：`bottom`（默认）/ `top` / `left` / `right`，放不下会自动翻到另一边；`align`：`start` / `center` / `end`；`width` 最大宽度（默认 320，永远不超出屏幕）。

## Tooltip — 一句提示

```tsx
<Tooltip content="p95 = 95% 的请求都比这个快">
  <span>p95 延迟 <Icon name="info" size={14} /></span>
</Tooltip>
```

桌面：鼠标停 250 ms 出现、键盘 Tab 聚焦也出现；手机：点一下出现，点别处消失。只放短句；要放按钮、图片就用 Popover。
图表里的点按提示用 `data-tip`（见 charts.md），不用 Tooltip。

## HoverCard — 人 / 链接的预览卡

```tsx
<div>这次评审由 <HoverCard trigger="@王小明"><Avatar name="王小明" status="online" /> 前端 · 上海</HoverCard> 负责</div>
```

桌面：悬停 400 ms 出现，鼠标可以移进卡片里点东西；手机：点一下出现（触发器里有链接时，第一下只开卡片）。
纯文字触发器自动加虚下划线、可 Tab 聚焦。

**注意**：浮层内容放在 `<div>` / `<span>` 里，**不要放在 `<p>` 里**——HTML 规定 `<p>` 遇到块级元素就提前结束，卡片会被拆出来直接显示在页面上。

## 手机 / 桌面

| | 手机（390 px） | 桌面 |
|---|---|---|
| Dialog | 底部面板，带把手，按钮全宽 | 居中，宽度按 `size` |
| AlertDialog | 底部面板，动作在上 | 小窗居中 |
| Popover | 点开，贴着触发器，不出屏 | 同左 |
| Tooltip / HoverCard | 点开 | 悬停 |
