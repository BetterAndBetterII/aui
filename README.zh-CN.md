# aui —— 给人看的 Agent 页面

[English](README.md)

**aui** 让 AI Agent 写一个简短的 TSX 文件，变成给人用的实时网页。
页面**在服务器上运行**，Agent 离开后自己刷新数据；人在网页上的点击、选择、输入会回到同一个文件里的服务端回调，
同时记进动作日志，Agent 可以等待并读取（人 → Agent 的回路）。

```tsx
import { Headline, Grid, Metric, Decision, every, sh, state } from "aui";

export const title = "发布";

const tests = every("2m", async () => JSON.parse(await sh("cat ci/last-run.json")));   // 数据源写在代码里
const pick = state<{ value: string } | null>("ship", null);                            // 持久状态，也能从外部写入

export default function Page() {
  const t = tests.value;
  return (
    <>
      <Headline title={t?.failed ? `${t.failed} 个测试失败` : "可以发布"} tone={t?.failed ? "bad" : "good"} updated={tests.updatedAt} />
      <Grid cols={2}>
        <Metric label="通过" value={t?.passed ?? "–"} />
        <Metric label="失败" value={t?.failed ?? "–"} tone={t?.failed ? "bad" : "good"} />
      </Grid>
      <Decision id="ship" title="今天发 v2.3 吗？" options={["发布", "再等等"]} chosen={pick.value}
        onPick={(value) => pick.set({ value })} />
    </>
  );
}
```
```sh
aui serve pages/                     # 页面地址 http://<主机>:7790/p/release
aui wait --page release --name ship  # Agent 阻塞等待，人选完后输出 {"value":"发布",...}
```

## 特点

- **写代码，不写配置。** 页面是 TypeScript + JSX；数据源（`every`、`watch`、`tail`、`exec`、`state`）就是函数调用，Bun 能做的事（`fetch`、读写文件、子进程）都能当数据源。
- **服务端渲染，浏览器不维护框架状态。** 数据一变，服务端重跑页面函数、对比新旧树，只把变化的子树通过 SSE 推给浏览器；约 10 KB（未压缩）的客户端脚本把它们 morph 进 DOM，输入框不丢焦点。
- **双向。** `onPress` / `onPick` / `onSubmit` 在服务端执行；每次操作追加到 `~/.aui/actions.jsonl`，`aui actions`、`aui wait` 读取。
- **单个二进制。** `bun build --compile` 打出一个 `aui` 可执行文件，自带运行时、组件库、Tailwind（按需即时编译，不依赖 CDN）、TypeScript 类型检查和类型定义。目标机器不用装任何依赖（截图需要本机有 Chrome）。
- **手机优先，深浅色。** 组件按 390 px 宽设计，跟随系统深浅色。

## 包含什么

- **组件**（全部服务端渲染；手机优先，深浅色；`export const lang = "zh"` 后内置文案为中文）：
  布局（`Headline`、`Section`、`Card`、`Grid`、`Split`、`Disclosure`、`Sheet` 抽屉）、数字（`Metric`、`Progress`、`Countdown`、`KV`）、
  数据（`DataTable`：排序 / 筛选 / 搜索 / 分页或加载更多 / 勾选行批量操作 / 展开行，手机上自动变卡片列表；`Table`、`LineChart`、`BarChart`、`SegmentBar`、`Heatmap`、`Kanban`、`Timeline`、`Log`、`Markdown`）、
  日历（`MonthView` 月历：账单 / 截止日期按天看、点日期看当天明细，`AgendaView` 按天分组列表，`WeekView` 可拖到时段）、地图（`MapView`，OpenStreetMap 瓦片经服务端代理缓存）、
  图（`Graph` 带两个版本间的变化动画、`ClassDiagram` 类图、`Sequence` 时序图）、可平移缩放的画布、
  输入（`Button`、`Choice`、`Select`、`Switch` 开关、`Combobox` 可搜索选择（上千条也行）/ `TagInput` 标签、`DatePicker` / `DateRangePicker` / `TimePicker`、`SearchBar` 浏览器端即时搜索、`Slider`、`Input`、`Textarea`、`Checkbox`、`Form`、`Decision`、`Steps`、`Draggable`/`DropZone`）、
  反馈（服务端回调里 `toast()` 推给点按的浏览器或所有浏览器、`Skeleton` 骨架、`Spinner`、数据源首次加载一行写法 `<Loaded source>`、`CopyButton` 以及 `Code` / `KV` 的 `copy`），以及任意 lucide `Icon`。
  选择器手机弹底部面板、桌面是浮层；选的过程在浏览器里，选定后发给服务端回调（进动作日志）或进 `Form`。演示：[`examples/components-batch1-demo.tsx`](examples/components-batch1-demo.tsx)。
  第二批：浮层（`Dialog` 对话框——手机上是底部面板、`AlertDialog` 确认框、`Popover`、`Tooltip`、`HoverCard`），人和媒体（`Avatar`、`AvatarGroup` 叠放头像、`Image`、`Gallery` 相册 + 双指缩放灯箱、`Compare` 改前改后对比滑块、`Upload` 上传——文件存到页面目录，路径进动作日志），
  代码（`CodeBlock` 高亮 / 行号 / 折叠 / 复制、`Diff` 统一或并排、`Tree` 文件树），状态条（`Tracker` 在线率色块、`BarList`、`CategoryBar`），列表与数字（`PullRefresh` 下拉刷新、`InfiniteList` 无限滚动、`NumberInput`、`Stepper`），
  Agent 视图（`Trace` 运行轨迹：步骤 / 工具调用 / 耗时、`Message` + `MessageList` 流式消息自动贴底、`ProgressSteps` 发布 / 审批流程步骤条）。
- **架构画板与可下钻汇报（v0.4）**：`Board` 用网格摆框，画白板风格的架构图——固定配色语义（主角 / 核心 / 已有 / 直接交互 / 待定 / 次要，深浅色）、可嵌套的分组框、绕开框的横竖走线和线上胶囊、汇合点与回流线、自动图例和结论——`lintBoard()`（`aui check` 会跑）检查斜线、重叠、线穿框 / 标题、文字过密。`BoardDeck` 把几张画板做成汇报：视角切换、点框以点击处为中心放大下钻子画板、面包屑 / Esc / `#board=` 深链、跳转下拉、现状 / 目标 / 仅本周变更图层、缩放 / 全屏 / 打印 / 导出 SVG、手机大纲、详情抽屉。`FlowSheet` 是好读的子页（流程卡、职责表、结论）。演示：[`examples/board-demo.tsx`](examples/board-demo.tsx)；`aui new <名字> --template brief`。
- **样式覆写四层**：主题变量（`export const theme` 或 `~/.aui/theme.css`）、任意组件的 `class`（tailwind-merge 合并，后写的赢）、内部部件 `classes`、`data-aui` / `data-part` 选择器 + 页面 `export const css`。
- **其他机器的数据**：`POST /api/ingest/<kind>` 推送，页面用 `ingest(kind)` 读；格式和 hub 采集脚本见 [`docs/INGEST.md`](docs/INGEST.md)、[`hub/`](hub)。
- **Agent 回路**：`aui wait --where project=… --where agent=…`、`--name '前缀*'`；记录里带所选选项的文字（`valueLabel`）。

## 安装

[GitHub Releases](https://github.com/BetterAndBetterII/aui/releases) 提供 **Linux x64 / arm64**、**macOS arm64（Apple 芯片）/ x64（Intel）**
的单文件二进制。跑页面不需要别的依赖；`aui check` / `aui screenshot` 截图要用本机装的 Chrome 或 Chromium（可用 `AUI_CHROME` 指定）。

**一行安装**（按系统和 CPU 下载最新版本、校验 SHA-256、装到 `~/.local/bin/aui`）：

```sh
curl -fsSL https://raw.githubusercontent.com/BetterAndBetterII/aui/master/install.sh | sh
# 同时安装 Agent skill（见下文）：
curl -fsSL https://raw.githubusercontent.com/BetterAndBetterII/aui/master/install.sh | sh -s -- --skill
```

参数：`--version v0.4.0`（指定版本）、`--dir 目录`（代替 `~/.local/bin`）、`--skill`、`--skill-dir 目录`（可写多次）。
安装目录要在 `PATH` 里。

**手动下载**：从[最新版本](https://github.com/BetterAndBetterII/aui/releases/latest)下载 `aui-<系统>-<架构>`，用 `SHA256SUMS` 校验，加可执行权限：

```sh
v=v0.4.0; t=linux-x64          # linux-x64 | linux-arm64 | darwin-arm64 | darwin-x64
curl -fLO https://github.com/BetterAndBetterII/aui/releases/download/$v/aui-$t
curl -fLO https://github.com/BetterAndBetterII/aui/releases/download/$v/SHA256SUMS
grep " aui-$t\$" SHA256SUMS | sha256sum -c -      # macOS 用 shasum -a 256 -c
install -m 755 aui-$t ~/.local/bin/aui
aui version
```

**从源码构建**（需要 [Bun](https://bun.sh) ≥ 1.4，`aui check` 用它内置的类型检查器）：

```sh
bun install
scripts/build.sh                 # → dist/aui（linux-x64）；scripts/build.sh darwin-arm64 linux-arm64 ... 交叉编译
install -m 755 dist/aui ~/.local/bin/aui
```

## 快速开始

```sh
aui new hello                     # 用 dashboard 模板生成 hello.tsx（并写 tsconfig.json 供编辑器识别类型）
aui dev hello.tsx                 # 打开打印出的地址；改文件，页面就地更新
aui check hello.tsx               # 类型检查 + 渲染一遍 + 手机截图（深浅色）
aui serve ~/aui-pages             # 常驻：目录里每个 *.tsx 都在 http://<主机>:7790/p/<名字>
aui wait --page hello             # Agent 这边：阻塞到人点了什么，输出 JSON
```

服务默认只监听 `127.0.0.1` 和本机的 Tailscale 地址，同一个 tailnet 里的手机可以直接打开；见[安全](#安全)。

## Agent skill

`skills/aui` 是给编程 Agent（Claude Code、Codex 等读 `SKILL.md` 目录的 Agent）用的 skill：怎么写页面、数据源、手机排版规范、组件、图表、决策卡和 `aui wait`。

- 用安装脚本：`install.sh --skill` 复制到已存在的各 Agent skills 目录——`~/.claude/skills/aui`、`~/.codex/skills/aui`、
  `~/.agents/skills/aui`、`~/.config/claude-code/profiles/*/skills/aui`；或只装到 `--skill-dir 目录`（可写多次）。已有的旧副本改名为 `aui.bak-<时间>` 保留。
- 手动：从 Release 下载 `aui-skill.tar.gz`，`tar -xzf aui-skill.tar.gz -C ~/.claude/skills`。
- 从源码目录：`scripts/link-skill.sh` 把仓库里的 `skills/aui` 软链接到上述目录，Agent 读到的永远是当前版本。

## 命令

| 命令 | 说明 |
|---|---|
| `aui new <名字> [--template blank\|dashboard\|decisions\|monitor\|brief] [--dir 目录]` | 从模板新建页面（并写 `tsconfig.json` 供编辑器识别类型）；`brief` = 可下钻的架构画板汇报 |
| `aui dev <文件\|目录> [--port 7791]` | 热重载，日志打在终端 |
| `aui serve <目录\|文件...> [--port 7790] [--host H,...] [--token] [--no-watch]` | 托管多个页面；页面进程崩溃按退避自动重启；文件改动自动重载 |
| `aui check <文件...> [--out 目录] [--width 390]` | 类型检查、渲染一遍（等首批数据）、无头浏览器截深浅色两张手机截图 |
| `aui screenshot <页面\|URL\|文件.tsx> [-o out.png] [--dark]` | 单张截图 |
| `aui list [--json]` | 页面、状态、pid、重启次数、每个后台任务的最后运行时间和错误 |
| `aui stop <页面>` · `aui stop --server` · `aui start\|restart\|refresh <页面>` · `aui logs <页面>` | 控制 |
| `aui actions [--page] [--name] [--kind] [--since 序号] [--json]` | 读动作日志 |
| `aui wait [--page] [--name] [--kind] [--since 序号] [--timeout 15m]` | 等下一条匹配的操作，输出 JSON；超时退出码 2 |
| `aui data set <页面> <key> <json\|->` · `aui data get <页面> [key]` | 从 shell 往 `state(key)` 推数据 / 读页面状态 |

对应的 HTTP 接口：`GET /api/pages`、`POST /api/pages/<p>/data`、`GET /api/actions`、`GET /api/actions/wait`、`POST /api/pages/<p>/stop|start|restart|refresh`。

## 写页面

完整指南见 **[skills/aui/SKILL.md](skills/aui/SKILL.md)**（写给 Agent 的：数据源、交互、组件、写页面的规矩、手机排版、图表、决策卡与撤销窗口、示例）。
各类组件的手机优先演示页在 [`skills/aui/examples/`](skills/aui/examples)。完整示例在 [`examples/`](examples)：

| 示例 | 演示 |
|---|---|
| [`projects.tsx`](examples/projects.tsx) | 本机多个 git 仓库的状态和最近提交，`every("2m")` + `sh` |
| [`decisions.tsx`](examples/decisions.tsx) | 决策卡、多选、表单、二次确认，`state` + `aui wait` |
| [`machine.tsx`](examples/machine.tsx) | 用 `exec` 常驻跑 `vmstat -n 2`、图表、磁盘、实时 journal |
| [`gallery.tsx`](examples/gallery.tsx) | 所有内置组件放在一页 |
| [`components-batch2-demo.tsx`](examples/components-batch2-demo.tsx) | 第二批组件，分五个标签页：对话框 / 浮层 / 头像，相册灯箱 / 对比 / 上传，代码 / diff / 文件树，在线率 / 排行 / 步进器 / 无限滚动，Agent 轨迹 / 流式对话 / 流程步骤 |

## 安全

- 默认只监听 `127.0.0.1` 和本机的 **Tailscale** 地址（100.64.0.0/10）；`--host` 可改（`0.0.0.0` 会警告）。
- 可选 token：`aui serve --token` 生成到 `~/.aui/token`（权限 600，不打印）；浏览器第一次用 `?token=…` 打开后转成 HttpOnly cookie；CLI 自动带 Bearer。也可用 `AUI_TOKEN`。
- 页面**不做沙箱**，按设计以服务进程用户的权限运行。只托管你（或你的 Agent）写的页面。
- 名字像 password/secret/token/api key 的表单字段和 `type=password` 输入在动作日志里会被打码。

## 原理

```
 page.tsx ──import──▶ 页面进程（每页一个，独立进程组）
                       ├─ 数据源：定时器、fs.watch、tail、子进程
                       ├─ 变化时：Page() → 树 → 与上次对比 → 补丁 + 新 class 的 Tailwind CSS
                       └─ IPC ▲ 操作 / data set            │ 渲染结果
 aui serve（主进程）◀──────────┘                            ▼
   ├─ HTTP：页面外壳、/p/<页面>/events（SSE）、/act、/upload、/api/*
   ├─ actions.jsonl（seq、page、kind、name、value、values、ok）
   └─ 页面进程崩溃自动重启（1s → 30s 退避）
 浏览器：按子节点路径应用补丁、morph DOM、把 click/change/submit 发回服务端
```

## 开发

```sh
bun install
bun test                          # 单元测试
bun run check                     # 类型检查
scripts/build.sh && bun scripts/e2e.ts dist/aui   # 端到端：编译好的二进制 + 无头 Chrome 真实点击
```

每次推送和 PR 由 CI 跑测试、类型检查和构建冒烟。推 `v*` 标签会构建四个平台的二进制、`SHA256SUMS` 和 `aui-skill.tar.gz`，
发布成 GitHub Release（[`.github/workflows/release.yml`](.github/workflows/release.yml)）；标签必须和 `src/home.ts`、`package.json` 里的版本号一致。

## 状态

早期版本（v0.1）：小版本之间 API 可能还会变。

## 许可

[MIT](LICENSE)。
