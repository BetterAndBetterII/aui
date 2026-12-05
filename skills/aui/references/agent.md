# aui Agent 视图（Trace · Message · MessageList · ProgressSteps）— 场景页作者用

给人看 Agent 正在做什么、做过什么、流程走到哪一步、对话说到哪。

```tsx
import { Trace, Message, MessageList, ProgressSteps, fmtMs, type TraceStep, type ChatMessage, type ProgressStep } from "aui";
```

完整演示：`examples/components-batch2-demo.tsx` 的「Agent」标签页。

## ProgressSteps — 流程到第几步

```tsx
<ProgressSteps current={3} steps={[
  { title: "构建", time: Date.parse(build.finishedAt) },
  { title: "测试", time: "09:34" },
  { title: "预发" },
  { title: "审批", sub: "等王小明" },
  { title: "上线" },
]} />
<ProgressSteps steps={[{ title: "提交", status: "done" }, { title: "评审", status: "done" }, { title: "合并", status: "error", sub: "CI 失败" }, { title: "发版" }]} />
```

| 属性 | 说明 |
|---|---|
| `steps` | `{ title, sub?, status?, time? }[]`；`time` 是时刻（显示 时:分，非今天带日期）或任意文字 |
| `current?` | 当前步下标（0 起）：之前的「已完成」、它「当前」、之后「未开始」；`-1` 还没开始，`steps.length` 全部完成 |
| `status` | 单步覆盖：`done` ✓ · `current` 圈 · `running` 圈里转 · `error` 红 ✕ · `skipped` 划掉 · `pending` |
| `orientation?` | `auto`（默认：放得下就横排；手机 / 窄栏且超过 4 步改竖排，`sub`、`time` 有地方放）· `horizontal` · `vertical` |

不是导览用的 `Steps`（那个是带上一步 / 下一步的教程）。

## Trace — Agent 运行轨迹

```tsx
<Trace title="补 aui 第二批组件" steps={[
  { kind: "llm", title: "理解任务", name: "claude-opus-5-5", status: "ok", start: t0, end: t1, tokens: { in: 8200, out: 640 }, output: "拆成 6 个文件…" },
  { kind: "tool", title: "读取现有组件", name: "read_file", status: "ok", start: t1, end: t2, input: { path: "src/components.tsx" }, output: "1539 lines" },
  { kind: "agent", title: "子任务：写 Dialog", status: "ok", start: t2, end: t5, children: [
    { kind: "tool", title: "类型检查", name: "bash", status: "error", start: t2, end: t3, input: "bun run check", error: "TS2322 …" },
    { kind: "tool", title: "修正后重跑", name: "bash", status: "ok", start: t3, end: t5 },
  ] },
  { kind: "tool", title: "截图", name: "aui check", status: "running", start: t5 },
]} />
```

| 字段 | 说明 |
|---|---|
| `kind?` | 图标：`llm` ✦ · `tool` 扳手 · `thought` · `retrieval` · `agent` 机器人 · `web` · `code` · `file` · `message` |
| `title` / `name?` | 这一步做什么（一句话）/ 工具或模型名（等宽小标签） |
| `status?` | `pending` · `running`（转圈，耗时在浏览器里每 0.25 s 跳）· `ok` · `error` · `skipped` · `waiting` |
| `start?` / `end?` / `ms?` | 时刻（ms）或时长；有时刻就在步骤下画瀑布条（这一步在整次运行里的位置） |
| `input?` / `output?` | 对象显示成 JSON、字符串原样；点开这一步才显示（长的折叠，可复制） |
| `error?` | 红底错误文字 |
| `tokens?` | 数字或 `{ in, out }`；头部汇总总 token |
| `detail?` / `children?` | 自定义内容 / 子步骤（子 Agent、重试），缩进显示 |
| `open?` | 一开始展开；默认 `error` / `running` / `waiting` 的步骤自动展开 |

头部：总状态（顶层有失败 = 失败；有进行中 = 进行中）、步数、总耗时（进行中会跳）、token。展开状态是浏览器状态。
数据通常来自 `tail("run.jsonl", { map: JSON.parse })` 或 `watch("trace.json")`：Agent 每完成一步追加一行，页面自己刷新。

## Message / MessageList — 流式对话

```tsx
const run = watch("chat.json", (t) => (t ? JSON.parse(t) : []) as ChatMessage[], { initial: [] });
<MessageList messages={run.value} height={480} />
```

`ChatMessage`：`{ role: "user" | "assistant" | "system" | "tool", content, name?, avatar?, time?, streaming?, error?, tool? }`

- `user`：右侧气泡；`assistant`：头像 + Markdown 正文（不包气泡，占满宽度）；`system`：居中小字；`tool`：一行工具调用（`tool: { name, input, output, status }`），点开看输入输出。
- `streaming: true`：正文末尾一个闪烁光标。服务端每次把更长的 `content` 写回（`state.set` / 改文件），浏览器只追加变化的部分。
- `MessageList`：人在底部时**自动贴底**、平滑跟随新消息和变长的回复；人往上翻着看时不打扰，只出现「新消息 ↓」按钮。新消息淡入。
- 单独用 `<Message …/>` 也行（放在 Card 里展示一条回复）；`markdown={false}` 原样显示文字。
- 输入框不在这里：要人回复就在下面放 `<Form>` / `<Input>`，回调里把人的话追加进消息列表。
