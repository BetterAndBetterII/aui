# F4 决策卡与撤销 — API（场景页作者看这份写代码）

都从 `"aui"` 导入：`Decision`、`Button`、`type Option`、`Deck`、`DeckCard`、`DeckNext`、`DeckClose`、`DeckLeft`、`deckHref`、`type DeckItem`。
演示页：`examples/deck-demo.tsx`（这个 skill 目录里）（完整卡片流，含小结卡 / 完成卡 / 样稿 / 撤销 / 稍后，可以照抄结构）。

---

## 1. Option 新字段（Decision 两种布局都认；`layout="card"` 才有完整样子）

| 字段 | 类型 | 用途 |
|---|---|---|
| `sub` | any | 选了会怎样，≤ 16 字，按钮第二行（推荐项第二行显示 `why`） |
| `lock` | string | 不可撤回的短标签，如「花钱收不回」「真发告警」。按钮上锁 + 标签；**一定弹确认**（红色主按钮）|
| `why` | any | 推荐理由一句；推荐项（`primary: true`）第二行显示「推荐 · why」 |
| `preview` | string \| VNode | 样稿：图片 URL 或 TSX。卡片上方出编号缩略图，点开全屏 |
| `confirmTitle` | string | 确认抽屉粗体标题，如「往值班告警群真发一条测试告警？」；`confirm` 成为下面一行灰字 |
| `confirmOk` | string | 确认抽屉主按钮的动作词，如「发测试告警」（默认 = 选项文字）|

旧字段照旧：`value`、`label`、`hint`、`tone`、`icon`、`confirm`、`primary`。
确认规则：有 `lock` → 锁图标 + 红色主按钮；有 `confirm` / `confirmTitle` 没 `lock` → 黄盾牌 + 蓝色主按钮，按钮上挂「要确认」。

## 2. `<Decision layout="card">` —— 一屏一题

```tsx
<Decision
  layout="card"
  id={q.id}                                   // 动作名，Agent 用 aui wait --name <id>
  title="on-sync-failed 告警要不要也演练一次？"     // 22 号，一句话
  who="告警通道接入 · eu-dev"
  cost={{ tone: "warn", icon: "hourglass", text: "不答：这一路告警从没验证过" }}   // tone: bad 红 / warn 黄 / neutral 灰
  since={["rev3 已上线，三项验收都有读回", "你 3 天前在 devbox 发过指令"]}         // 「你离开后」2–3 条
  more={<>…Agent 原话、会话链接…</>}            // 「原话和链接 ›」打开的半屏面板内容
  options={[
    { value: "drill", label: "演练一次", primary: true, why: "只差这一路，演练完就结项", lock: "真发告警",
      confirmTitle: "往值班告警群真发一条测试告警？", confirm: "演练会真的往告警群发一条消息，发出去收不回。", confirmOk: "发测试告警" },
    { value: "skip", label: "不演练，按现在的验收结项", sub: "以后还能再演练" },
  ]}
  context={{ project: q.slug, agent: q.agent, session: q.session, machine: q.machine }}
  chosen={answers[q.id] ?? null}
  onPick={(value, note) => pick(q, value, note)}          // value 可能是 "other"（只发意见，读 note）
  onSkip={() => skip(q)}                                  // 「跳过」→ 动作 skip:<id>
  onSnooze={(until) => snooze(q, until)}                  // 「稍后」动作表 → 动作 snooze:<id> value=<ISO 时间>
  onUndo={(what) => what === "skip" ? unskip(q) : what === "snooze" ? unsnooze(q) : unpick(q)}  // 5 秒撤销
/>
```

其余可选 props：`children`（问题下方一行灰字背景）、`extra`（任意内容，放在「你离开后」下面）、`tag`（右上小标签，如快照过期 SnapTag）、`closed`（Agent 不等了：卡片灰、选项禁用、横幅写这句话；「回复写进待办」按钮放 `extra`）、`snooze`（`{label, value, icon?}[]`，默认「2 小时后（HH:MM）」「明早 9 点」，按页面 `tz` 算）、`undoMs`（默认 5000）、`previewSize`（TSX 样稿的原始尺寸，默认 `[240, 260]`）、`note`（字符串 = 输入框占位；`false` = 不要「其他意见」）、`moreLabel`。

**长相（手机）**：白卡圆角 20，从上到下：代价行（图标 + 颜色）→ 问题 22 号 → who 一行 → 「你离开后」灰块（右上「原话和链接 ›」）→ 样稿缩略图行（有 preview 时，约 112×121，编号对应下面按钮，推荐项描蓝边，右下放大图标）→ 空白撑开 → 选项大按钮（≥ 56 px、间距 8，推荐实心蓝；> 3 个时前 3 个 +「更多选项（N）›」动作表）→ 底行「其他意见…」输入框 +「跳过」「稍后」文字按钮。选项全部在屏幕下半（390×844 实测 y 568–800），一张卡一屏不滚。
**点「其他意见」**：问题以外的东西让位，出「这句意见附在：只发意见 / 选项 1 / 选项 2…」分段 + 3 行输入框 + 发送圆钮；默认「只发意见」= `value="other"` + note；附在某个选项 = 等于点了那个选项（它的确认照样弹）。空意见发不出去。
**点选项**：按钮立刻变绿「已选 · 5 秒内可撤销」，其余变淡，顶部 Toast「已选「…」」+ 撤销 + 5 秒倒计时条。
**样稿全屏**：黑底，样稿放大到屏宽，左右箭头 / 左右滑 / ←→ 键切换，ESC / ✕ 关，底部圆点 + 后果一行 +「选这个：…」（= 点那个选项，同一个 submit）。
**已答（`chosen`）**：选中的那行绿色「已选」，其他淡；有 note 显示引号原话。
**桌面（≥ 1024）**：同一张卡更宽，选项前面显示数字键 1/2/3。

**动作日志**（和以前一样，`aui wait --name q-… / --where project=…` 不用改）：
- 选择：`submit name=<id> value=<选项> values={choice, note, …context}`
- 只发意见：`submit name=<id> value=other values={note, …context}`
- 跳过：`click name=skip:<id>`（不带 context）；稍后：`click name=snooze:<id> value=<到点 ISO>`（不带 context）
- 撤销：`undo name=undo:<id> value=<被撤的原值> undoes=<被撤那条的 seq>`（不带 context）
- 带 `onUndo` 的动作多一个 `settle`（窗口结束时刻）；所有新动作都带 `cid`（浏览器幂等 key）。

`layout` 不写（list）时 Decision 和以前完全一样；新增：支持 `onUndo`、`lock` 显示锁徽章并要求确认、`sub` 当 hint 兜底。

## 3. `<Deck>` —— 跨项目一条队列的卡片流

```tsx
const items: DeckItem[] = queue.map((q) => ({
  id: q.id,                       // 也是深链 #q=<id>
  group: q.project,               // 同组连续排，组之间插小结卡
  node: <Decision layout="card" id={q.id} … />,
  status: answers[q.id] ? "done" : snoozed[q.id] ? "later" : skipped[q.id] ? "skipped" : "open",
  answer: answers[q.id]?.label,   // 别处答了时横幅写「你在别处答了这一张：<answer>」
  title: q.short,                 // 桌面列表一行（默认取 Decision title）
  meta: `等了 ${wait(q)}`,          // 顶部「第 9/11 件 · Lumen · 等了 11 天」的最后一段 + 桌面列表右侧
  icon: "flame", tone: "bad",     // 桌面列表的代价图标
}));

<Deck
  id="queue"
  title="决策台"                   // 手机全屏层顶栏标题（返回键文字 back，默认「全部」）
  items={items}
  interludes={{ Lumen: <DeckCard title="Lumen 这一轮答完了" actions={<><DeckNext /><DeckClose /></>}>…一句小结…</DeckCard> }}
  done={<DeckCard icon="check-check" title="这一轮都答完了" actions={<DeckClose>回首页</DeckClose>}>…</DeckCard>}
  empty={<DeckCard icon="circle-check" title="没有在等你的决定">新问题来了会通知你。</DeckCard>}
/>
// 首页「开始（11 件）」/ 项目行 / 通知：
<Button tone="primary" full size="lg" icon="play" href={deckHref(first.id)}>开始（{n} 件）</Button>
// 通知里的 url：<aui>/p/decisions + deckHref(id, { from: "notify" })  →  #q=<id>&from=notify
```

**重要**：`items` 放这一轮**全部**题（已答的标 `status: "done"`，不要从数组里删）。进度、序号、小结卡、「别处答了」都靠它；删掉会让卡片在重绘时错位。答案 / 跳过 / 稍后照旧存 `state()`（所有人共享）；**位置不要存服务端**（不要再用 `state("focus")`）。

- `open`：`"hash"`（默认）手机上是全屏层，URL 有 `#q=<id>` 时打开（盖住页面和顶栏，自带「‹ 全部」返回 = 浏览器后退）；≥ 1024 一直内嵌成「列表 + 详情」。`"always"`：手机也内嵌，占满一屏高。
- 辅助件：`DeckCard({icon, tone, title, children, actions})` 小结 / 完成 / 空态卡的外框（大勾 + 标题 + 正文 + 底部按钮）；`DeckNext`「继续（还剩 N 件）」（N 浏览器实时算，也可传 children）；`DeckClose`「先歇一下，回首页」（关全屏层）；`DeckLeft` 只是剩余件数；`deckHref(id, {from?})`。
- 桌面列表 + 详情要宽：页面加 `export const wide = true`（F2 的 Sidebar 也要它）。

**浏览器里的行为（都不写服务端）**
- 位置：`#q=<id>` + `localStorage`，每个浏览器各记各的；刷新回到自己上次那张；手机和桌面互不影响。
- 选完：0 ms「已选」→ 250 ms 卡片左滑出（220 ms，带旋转）、下一张从后面浮上（scale .96→1，320 ms）→ 进度那格变绿。下一张 = 队列里下一张没答的（到尾绕回开头），跳过的排到最后；一组答完停在该组小结卡（不自动翻），全部答完 → `done` 卡；打开时就没题 → `empty` 卡。
- 左滑过 30% 宽 = 跳过（盖「跳过」章，不到就回弹）；不做右滑。没给 `onSkip` 时只在本浏览器跳过。
- 撤销：Toast「撤销」→ 卡片滑回来，Toast「已撤销，Agent 没收到」。
- 别处答了当前这张（`status` 变 done 且不是本浏览器答的）：横幅「你在别处答了这一张：…」，1.5 秒后翻页。
- 断网 / 慢网：提交先进 localStorage 待发队列（带 `cid`），照样往下答；顶栏右上「同步中」/「N 件」（云断开图标），常驻黄横幅「N 件没送到：<问题>」+「重试」，进度那格变黄；`online`、每 15 秒、页面重新打开时自动重发；服务端同一 `cid` 只记一次。
- `#…&from=notify`：顶部「从通知打开 · 看全部 N 件 ›」（点了 = 关全屏层回首页）。
- 键盘（桌面，手机外接键盘也行）：`1/2/3…` 选，`S` 跳过，`L` 稍后，`Z` 撤销，`↑↓`（或 j/k）换题；卡底下有一行按键提示。

## 4. 通用撤销窗口 `onUndo`（任何按钮 / 选项 / 表单）

```tsx
<Button tone="primary" name="announce" onPress={() => post()} onUndo={(ev) => unpost(ev.undoes)} undoText="公告已发" undoMs={5000} />
```
- props：`onUndo(ev)`（`ev.undoes` = 被撤动作的 seq，`ev.value` = 原值）、`undoText`（Toast 文案，默认「已选「…」」/「已执行「…」」）、`undoMs`（默认 5000）、`undoAction`（撤销动作名，默认 `undo:<原动作名>`；Decision 固定 `undo:<id>`）。任意 JSX 元素上的 `onUndo` 也生效（和 `onClick` / `onSubmit` / `onChange` 搭配）。
- 浏览器：点了立刻出 Toast「…」+「撤销」+ 倒计时条；点撤销 = 发 `onUndo` 那个动作。
- 服务端：这条动作记 `settle = 时刻 + undoMs + 1 秒网络余量`；窗口内来了撤销 → 原动作在日志里算 `undone`，撤销本身不叫醒按 project 等的 Agent。窗口过了才来的撤销照样执行、照样记，但 Toast 提示「Agent 可能已经收到」。
- 没写 `onUndo` 的动作：行为完全不变（立即进日志、`aui wait` 立即返回）。

## 5. `aui wait` / `aui actions` 的变化

- `aui wait`（和 `GET /api/actions/wait`）：带撤销窗口的动作**等窗口过了（约 6 秒）且没被撤销才返回**；窗口内被撤的永远不返回；按日志顺序交付（前一条还在窗口里时，后面的也先等着）。`--now`（API：`now=1`）立即返回（调试用）。窗口内的 `undo:<id>` 不会被无过滤的 wait 交出去，`--name undo:*` / `--kind undo` 明确要才给。
- `aui actions`：全部列出；被撤的那条后面写 `UNDONE …`，撤销动作写 `(undo of #N)`，还在窗口里的写 `(undo window: settles in Ns)`；`--json` 里是 `undone: true`、`undoes`、`settle`、`cid` 字段。
- 现有用法（`aui wait --page decisions --name release-window`、`--where project=…`）不用改；没有 onUndo 的页面完全一样。

## 6. 确认抽屉（`client.js confirmBox`，所有 `confirm` 都用它）

手机底部抽屉 / 桌面居中：左侧圆形图标（锁 = 红，盾牌 = 黄）+ 粗体 `confirmTitle` + 灰字 `confirm` →「你选的：<选项> · <who>」灰块（Decision 选项才有）→ 有撤销窗口时一行「确认后 5 秒内还能撤销，Agent 那时还没收到」→ 整宽主按钮写 `confirmOk`（lock / danger 红色，其余蓝色）→ 下面「取消」。只写了 `confirm` 的老用法：同样的抽屉，标题位置就是那句话。

---

## 要并进 skill 的段落

### 决策卡（Agent 要人拍板）
- 一个问题一张 `<Decision layout="card">`：`title` 一句话（≤ 20 字最好），`cost` 写不答的代价，`since` 2–3 条「你离开后」，`more` 放 Agent 原话和链接；选项 ≤ 3 个最好，推荐项 `primary: true` + `why` 一句理由，其余写 `sub`（≤ 16 字后果）。
- 收不回的选项写 `lock: "花钱收不回"`（一定确认、红色）；对外但能回滚的写 `confirm` + `confirmTitle` + `confirmOk`（动作词，如「发测试告警」）。
- 多件题放进 `<Deck items=… interludes=… done=… empty=…>`：跨项目一条队列、一张一屏、项目之间小结卡；`items` 保留整轮（已答标 `status: "done"`）；入口用 `deckHref(id)`（通知加 `{ from: "notify" }`）。
- **有样稿就给 `preview`**（TSX 用 aui 组件画的小界面最好，跟深浅色、放大不糊；或图片 URL）。**不要在问题文字里画 ASCII 字符画。**
- 选择照旧进动作日志：`submit name=<id> value=<选项> values={note, …context}`，`aui wait --name <id>` / `--where project=…` 用法不变。
- `value=other` = 人没选任何选项、只发了意见：读 `values.note`。
- 跳过 / 稍后是 `skip:<id>` / `snooze:<id>`（value = 到点时间），不带 context，不会叫醒按 project 等的 Agent。

### 撤销窗口
- 任何按钮 / 选项可以带 `onUndo`（+ `undoText` / `undoMs`）：人点完 5 秒内能撤销；撤销记成 `undo:<名字>`，`ev.undoes` 是被撤那条的 seq。
- **带撤销的动作，`aui wait` 要等 5 秒窗口过了（约 6 秒）才返回；窗口内撤销的，Agent 永远看不到。要立即看用 `aui wait --now`（只用于调试）。** `aui actions` 全部列出，被撤的标 `UNDONE`。
- 收不回、对外的动作也一样：确认 + 5 秒撤销，Agent 窗口过后才收到；做之前不要绕开 `aui wait` 直接读日志文件。

### 状态放哪
- `state()` 是**所有人、所有设备共享、持久**的：放答案、跳过、稍后这类事实。
- 「我看到第几张」「当前选中哪一项」这种视图位置是**每个浏览器自己的**：用 Deck（`#q=` + localStorage）或 URL hash，不要写进 `state()`（否则手机和桌面互相抢）。
- 浏览器提交带 `cid`，断网时卡片流的答案先存本地、恢复后自动重发，服务端同一 `cid` 只记一次，Agent 不会收到重复答案。
