// Second component batch, all on one page (phone first; desktop turns the tabs into a sidebar):
// Dialog / AlertDialog / Popover / Tooltip / HoverCard · Avatar / AvatarGroup · Image / Gallery / lightbox / Compare ·
// Upload · CodeBlock / Diff · Tree · Tracker / BarList / CategoryBar · PullRefresh / InfiniteList · NumberInput /
// Stepper · Trace · Message / MessageList · ProgressSteps.
import {
  Card, Button, Badge, Icon, Lead, Grid, Split, Tabs, Tab, Form, Input, Choice, Item, Items, state, every,
  Dialog, DialogClose, DialogTrigger, AlertDialog, Popover, Tooltip, HoverCard,
  Avatar, AvatarGroup, Image, Gallery, Compare, Upload,
  CodeBlock, Diff, Tree,
  Tracker, BarList, CategoryBar,
  PullRefresh, InfiniteList, NumberInput, Stepper,
  Trace, Message, MessageList, ProgressSteps,
  type UploadedFile, type TraceStep, type ChatMessage,
} from "aui";

export const title = "组件第二批";
export const lang = "zh";
export const wide = true;
export const icon = "blocks";

// ---------------------------------------------------------------- data

const picked = state<string>("picked", "src/media.tsx");
const deleted = state<number>("deleted", 0);
const saved = state<Record<string, any> | null>("saved", null);
const uploads = state<(UploadedFile & { url?: string })[]>("uploads", []);
const qty = state<number>("qty", 2);
const budget = state<number>("budget", 1200);
const loaded = state<number>("loaded", 12);
const filter = state<string>("filter", "all");

// a reply that keeps "streaming" (loops), so the transcript shows text arriving and the list following it
const REPLY = "好的，我先把第二批组件按文件拆开：overlay、media、code、stats、controls、agent。每个组件都在服务端渲染，浏览器只管视图状态；需要你决定的地方（删除、上传）都会进动作日志，Agent 用 aui wait 就能拿到。接下来我会跑一遍 390 和 1440 宽度的截图，亮色暗色各一张。";
const stream = every("300ms", () => (Date.now() / 300) % (REPLY.length / 6 + 12), { name: "stream", initial: 0 });
const runStart = Date.now() - 41_000;

// placeholder pictures: inline SVG (no network)
function pic(hue: number, label: string, w = 800, h = 600, muted = false) {
  const sat = muted ? 8 : 62;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} ${sat}% 72%)"/><stop offset="1" stop-color="hsl(${hue + 30} ${sat}% 88%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.75}" cy="${h * 0.28}" r="${h * 0.1}" fill="hsl(${hue + 180} ${sat + 20}% 85%)"/><path d="M0 ${h * 0.72} L${w * 0.25} ${h * 0.45} L${w * 0.45} ${h * 0.66} L${w * 0.65} ${h * 0.38} L${w} ${h * 0.7} L${w} ${h} L0 ${h}Z" fill="hsl(${hue + 10} ${sat - 10}% 38%)"/><path d="M0 ${h * 0.85} L${w * 0.3} ${h * 0.68} L${w * 0.6} ${h * 0.82} L${w} ${h * 0.74} L${w} ${h} L0 ${h}Z" fill="hsl(${hue + 20} ${sat - 20}% 26%)"/><text x="${w / 2}" y="${h * 0.6}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="${Math.round(h / 9)}" font-weight="600" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
const PICS = [
  { src: pic(200, "海边"), caption: "海边 · 06:12", alt: "海边日出" },
  { src: pic(28, "山谷"), caption: "山谷 · 傍晚", alt: "山谷" },
  { src: pic(140, "草原"), caption: "草原", alt: "草原" },
  { src: pic(265, "夜空"), caption: "夜空 · 长曝光", alt: "夜空" },
  { src: pic(330, "花田"), caption: "花田", alt: "花田" },
  { src: pic(90, "森林"), caption: "森林", alt: "森林" },
  { src: pic(10, "沙漠"), caption: "沙漠", alt: "沙漠" },
  { src: pic(180, "冰川"), caption: "冰川", alt: "冰川" },
];
const face = (hue: number) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="hsl(${hue} 55% 78%)"/><circle cx="32" cy="26" r="12" fill="hsl(${hue} 35% 45%)"/><path d="M10 64c2-14 12-20 22-20s20 6 22 20z" fill="hsl(${hue} 35% 45%)"/></svg>`)}`;
const PEOPLE = [
  { name: "王小明", src: face(210), status: "online" as const },
  { name: "Ann Lee", status: "busy" as const },
  { name: "陈静", src: face(20) },
  { name: "Bo Zhang", src: "/missing-avatar.png" }, // broken → initials
  { name: "李雷" },
  { name: "Kai" },
  { name: "韩梅梅" },
];

const TS = `import { every, Card, Metric } from "aui";

// one data source: runs now, then every minute
const builds = every("1m", async () => {
  const r = await fetch("https://ci.example.com/api/builds?limit=20");
  if (!r.ok) throw new Error(\`CI answered \${r.status}\`);
  return (await r.json()) as { id: string; ok: boolean; ms: number }[];
}, { initial: [] });

export default function Page() {
  const failed = builds.value.filter((b) => !b.ok);
  const slowest = Math.max(0, ...builds.value.map((b) => b.ms));
  return (
    <Card title="Builds">
      <Metric label="Failing" value={failed.length} tone={failed.length ? "bad" : "good"} />
      <Metric label="Slowest" value={(slowest / 1000).toFixed(1)} unit="s" />
    </Card>
  );
}

/* the page re-renders whenever builds.value changes;
   the browser gets a DOM patch over SSE */
export const title = "CI";
export const lang = "zh";`;
const SH = `# build and smoke-test the binary
scripts/build.sh linux-x64 darwin-arm64
dist/aui version && dist/aui check --no-shot examples/*.tsx
export AUI_CHROME=$HOME/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const BEFORE = `server:
  port: 7790
  host: 127.0.0.1
  token: false
pages:
  - decisions.tsx
  - machines.tsx
log:
  level: info
  keep: 200`;
const AFTER = `server:
  port: 7790
  host: 0.0.0.0
  token: true
pages:
  - decisions.tsx
  - machines.tsx
  - components-batch2-demo.tsx
log:
  level: debug
  keep: 500`;
const PATCH = `diff --git a/src/media.tsx b/src/media.tsx
index 3b58942..d7132a4 100644
--- a/src/media.tsx
+++ b/src/media.tsx
@@ -12,7 +12,8 @@ export function Avatar({ name, src, size = 36 }: AvatarProps) {
   const slot = nameSlot(name);
   const ini = initials(name);
-  const col = \`var(--aui-s\${slot})\`;
+  const col = color ?? \`var(--aui-s\${slot})\`;
+  const fs = Math.max(11, Math.round(size * 0.4));
   return (
     <span data-aui="avatar" class="aui-av" title={name}>
       <span class="aui-av-ini">{ini}</span>
diff --git a/README.md b/README.md
--- a/README.md
+++ b/README.md
@@ -40,3 +40,4 @@ Layout: Headline · Section · Card
 Numbers: Metric · Progress · KV
-Data: Table · LineChart · BarChart
+Data: Table · LineChart · BarChart · Tracker · BarList
+Media: Avatar · Image · Gallery · Compare · Upload`;
const FILES = [
  "src/agent.tsx", "src/code.tsx", "src/controls.tsx", "src/media.tsx", "src/overlay.tsx", "src/stats.tsx",
  "src/client-agent.js", "src/client-code.js", "src/client-media.js", "src/client-overlay.js", "src/upload.ts",
  { path: "test/media.test.tsx", badge: "12" }, { path: "test/code.test.tsx", badge: "18" },
  "examples/components-batch2-demo.tsx", "README.md", { path: "package.json", tone: "warn" as const },
];

// 90 days of status, deterministic
const DAYS = Array.from({ length: 90 }, (_, i) => {
  const r = (Math.sin(i * 12.9898) * 43758.5453) % 1;
  const x = Math.abs(r);
  const tone = i === 61 ? ("bad" as const) : x > 0.93 ? ("warn" as const) : i < 3 ? ("neutral" as const) : ("good" as const);
  const d = new Date(Date.UTC(2026, 8, 7) + i * 86400000).toISOString().slice(5, 10);
  return { tone, tip: `${d}\n${tone === "bad" ? "故障 42 分钟" : tone === "warn" ? "降级 · 慢请求 3%" : tone === "neutral" ? "无数据" : "正常 100%"}` };
});

function traceSteps(): TraceStep[] {
  const t = runStart;
  return [
    { kind: "llm", title: "理解任务：补第二批组件", name: "claude-opus-5-5", status: "ok", start: t, end: t + 3200, tokens: { in: 8200, out: 640 }, output: "拆成 6 个文件，先写 overlay 和 media，再写 code / agent。" },
    { kind: "tool", title: "读取现有组件", name: "read_file", status: "ok", start: t + 3300, end: t + 3900, input: { path: "src/components.tsx", lines: [1, 400] }, output: "1539 lines" },
    {
      kind: "agent", title: "子任务：写 Dialog 与 Popover", status: "ok", start: t + 4000, end: t + 21_000,
      children: [
        { kind: "tool", title: "写文件 overlay.tsx", name: "write_file", status: "ok", start: t + 4200, end: t + 4600, input: { path: "src/overlay.tsx", bytes: 9120 } },
        { kind: "tool", title: "类型检查", name: "bash", status: "error", start: t + 4700, end: t + 9800, input: "bun run check", error: "src/overlay.tsx(31,7): error TS2322: Type 'string' is not assignable to type 'Tone'." },
        { kind: "tool", title: "修正后重跑类型检查", name: "bash", status: "ok", start: t + 10_000, end: t + 21_000, input: "bun run check", output: "$ tsc --noEmit -p .\n(no errors)" },
      ],
    },
    { kind: "web", title: "查 shadcn/ui 的 AI 组件清单", name: "web_search", status: "ok", start: t + 21_200, end: t + 24_800, input: { q: "shadcn ui ai elements message conversation" } },
    { kind: "tool", title: "截图 390 / 1440，亮色暗色", name: "aui check", status: "running", start: t + 25_000 },
    { kind: "message", title: "等你确认后合并 PR", status: "pending" },
  ];
}

function transcript(): ChatMessage[] {
  const n = Math.min(REPLY.length, Math.floor(stream.value * 6));
  return [
    { role: "system", content: "会话开始 · 第二批组件" },
    { role: "user", content: "第一批第二批都落，move fast。截图记得看手机和桌面。", time: "09:41" },
    { role: "tool", tool: { name: "read_file", input: { path: "README.md" }, output: "300 lines", status: "ok" }, content: "读取 README.md" },
    { role: "assistant", name: "Claude", content: n < REPLY.length ? REPLY.slice(0, Math.max(1, n)) : REPLY, streaming: n < REPLY.length, time: "09:42" },
  ];
}

// ---------------------------------------------------------------- page

export default function Page() {
  return (
    <Tabs
      tabs={[
        { id: "overlay", label: "浮层", icon: "layers" },
        { id: "media", label: "媒体", icon: "image" },
        { id: "code", label: "代码", icon: "code" },
        { id: "data", label: "数据", icon: "chart-no-axes-column" },
        { id: "agent", label: "Agent", icon: "bot", badge: 1 },
      ]}
    >
      <Tab id="overlay">
        <Lead sub="Dialog · AlertDialog · Popover · Tooltip · HoverCard · Avatar">浮层和头像</Lead>
        <Split
          side={
            <Card title="团队" subtitle="Avatar / AvatarGroup：图片、首字母兜底、叠放 +N">
              <div class="flex flex-wrap items-center gap-3">
                {PEOPLE.slice(0, 5).map((p) => (
                  <Avatar {...p} size={44} />
                ))}
              </div>
              <div class="flex items-center justify-between gap-3">
                <AvatarGroup people={PEOPLE} max={4} size={36} />
                <span class="text-meta text-fg3">7 人在看</span>
              </div>
              <div class="flex items-center gap-3">
                <Avatar name="部署机器人" icon="bot" size={36} shape="square" color="var(--aui-s7)" />
                <Avatar name="Ops Team" size={36} shape="square" />
                <Avatar name="Zoe" size={28} status="away" />
              </div>
            </Card>
          }
        >
          <Card title="对话框" subtitle="手机是底部面板，桌面居中">
            <div class="flex flex-wrap gap-2">
              <Dialog
                id="edit"
                title="编辑发布说明"
                description="保存后会写进 state，Agent 能读到。"
                trigger={<Button icon="pencil">编辑说明</Button>}
                footer={
                  <>
                    <DialogClose>
                      <Button tone="ghost">取消</Button>
                    </DialogClose>
                  </>
                }
              >
                <Form name="release-note" submit="保存" onSubmit={(v) => saved.set({ ...v, at: Date.now() })}>
                  <Input name="title" label="标题" value={saved.value?.title ?? "aui 0.3.0"} required />
                  <Choice name="channel" label="发布渠道" options={["稳定版", "测试版"]} value="稳定版" />
                </Form>
              </Dialog>
              <AlertDialog
                id="delete-branches"
                title="删除 3 个旧分支？"
                description="feat/monthview、feat/a、feat/b 会从 origin 删除，删除后只能从 reflog 找回。"
                action="删除"
                onAction={() => deleted.update((n) => n + 3)}
                trigger={<Button tone="danger-soft" icon="trash">删除旧分支</Button>}
              />
            </div>
            <div class="text-meta text-fg2">
              {saved.value ? `已保存：${saved.value.title}（${saved.value.channel}）` : "还没保存过说明"} · 已删除 {deleted.value} 个分支
            </div>
          </Card>
          <Card title="Popover / Tooltip / HoverCard" subtitle="手机点按，桌面悬停">
            <div class="flex flex-wrap items-center gap-3">
              <Popover trigger={<Button icon="list-filter">筛选 · {filter.value === "all" ? "全部" : filter.value}</Button>} title="按状态筛选" side="bottom" align="start">
                <Choice name="filter" variant="list" options={[{ value: "all", label: "全部" }, { value: "失败", label: "失败", hint: "2 个" }, { value: "进行中", label: "进行中", hint: "1 个" }]} value={filter.value} onPick={(v) => filter.set(v)} />
              </Popover>
              <Tooltip content="复制当前页面链接">
                <Button tone="ghost" icon="link">链接</Button>
              </Tooltip>
              <Tooltip content="p95 = 95% 的请求都比这个快">
                <span class="inline-flex items-center gap-1 text-meta text-fg2">
                  p95 延迟 <Icon name="info" size={14} />
                </span>
              </Tooltip>
            </div>
            <div class="text-body leading-relaxed">
              这次评审由{" "}
              <HoverCard trigger="@王小明">
                <div class="flex items-start gap-3">
                  <Avatar name="王小明" src={face(210)} size={44} status="online" />
                  <div class="min-w-0">
                    <div class="font-strong">王小明</div>
                    <div class="text-meta text-fg2">前端 · 负责 aui 组件库</div>
                    <div class="mt-2 flex gap-2">
                      <Badge tone="good" icon="circle-check">在线</Badge>
                      <Badge>上海</Badge>
                    </div>
                  </div>
                </div>
              </HoverCard>{" "}
              负责，合并前需要他点头。
            </div>
          </Card>
        </Split>
      </Tab>

      <Tab id="media">
        <Lead sub="Image · Gallery · 灯箱 · Compare · Upload">图片与上传</Lead>
        <Grid cols={1} wide={2}>
          <Card title="相册" subtitle="点开大图：双指缩放、左右滑动、下滑关闭">
            <Gallery images={PICS} cols={4} max={7} />
          </Card>
          <Card title="改前 / 改后" subtitle="拖动中间的把手对比">
            <Compare before={pic(210, "改前", 800, 500, true)} after={pic(210, "改后", 800, 500)} ratio="16/10" initial={42} />
          </Card>
          <Card title="单张图片">
            <Image src={PICS[0]!.src} alt="海边日出" caption="封面图 · 点开看大图" ratio="16/9" />
          </Card>
          <Card title="上传收据" subtitle="存到页面目录 uploads/，带路径进动作日志">
            <Upload name="receipts" dir="uploads" accept="image/*,.pdf" maxSize="10MB" multiple max={5} camera label="添加收据照片或 PDF" files={uploads.value} onUpload={(files) => uploads.update((u) => [...u, ...files].slice(-6))} />
            <Upload name="csv" variant="button" accept=".csv" maxSize="2MB" label="导入 CSV" onUpload={() => {}} />
          </Card>
        </Grid>
      </Tab>

      <Tab id="code">
        <Lead sub="CodeBlock · Diff · Tree">代码与改动</Lead>
        <Split
          side={
            <Card title="改了哪些文件" subtitle={`选中：${picked.value}`}>
              <Tree paths={FILES} selected={picked.value} onSelect={(id) => picked.set(id)} name="file" />
            </Card>
          }
        >
          <Card title="代码块" subtitle="高亮、行号、折叠、复制、换行">
            <CodeBlock code={TS} title="pages/ci.tsx" highlight={[4, "9-10"]} maxLines={14} />
            <CodeBlock code={SH} lang="sh" />
          </Card>
          <Card title="配置改动" subtitle="手机默认统一视图，宽屏并排">
            <Diff before={BEFORE} after={AFTER} name="aui.yaml" />
          </Card>
          <Card title="git diff">
            <Diff patch={PATCH} mode="unified" />
          </Card>
        </Split>
      </Tab>

      <Tab id="data">
        <PullRefresh updated={stream.updatedAt}>
          <Lead sub="Tracker · BarList · CategoryBar · 下拉刷新 · 无限滚动 · NumberInput">数据与输入</Lead>
          <Grid cols={1} wide={2}>
            <Card title="服务可用率">
              <Tracker title="API" value="99.86%" data={DAYS} start="90 天前" end="今天" />
              <Tracker title="网页" value="100%" data={DAYS.map((d) => ({ ...d, tone: d.tone === "bad" ? ("good" as const) : d.tone }))} height={24} />
            </Card>
            <Card title="访问最多的页面">
              <BarList
                data={[
                  { name: "/p/decisions", value: 1840, icon: "list-checks" },
                  { name: "/p/machines", value: 1210, icon: "server" },
                  { name: "/p/components-batch2-demo", value: 860, icon: "blocks" },
                  { name: "/p/calendar", value: 410, icon: "calendar" },
                  { name: "/p/map", value: 96, icon: "map" },
                ]}
                onPick={() => {}}
              />
            </Card>
            <Card title="健康分" subtitle="CategoryBar：区间 + 当前位置">
              <CategoryBar values={[40, 30, 20, 10]} colors={["bad", "warn", "s1", "good"]} labels={["差", "一般", "良好", "优秀"]} marker={{ value: 74, label: "74 分", tip: "当前 74 分 · 良好" }} />
              <CategoryBar values={[50, 30, 20]} marker={{ value: 88 }} />
            </Card>
            <Card title="数量与预算" subtitle="NumberInput / Stepper：+/-、最小最大、步长">
              <NumberInput name="budget" label="月预算" unit="元" value={budget.value} min={0} max={5000} step={100} onChange={(v) => budget.set(v)} hint="0–5000，每次 100" />
              <Items>
                <Item icon="coffee" title="拿铁" sub="¥28 / 杯" right={<Stepper name="qty" value={qty.value} min={0} max={9} onChange={(v) => qty.set(v)} />} />
                <Item icon="cookie" title="可颂" sub="¥18 / 个" right={<Stepper name="qty2" value={1} min={0} max={9} />} />
              </Items>
              <div class="text-meta text-fg2">合计 ¥{qty.value * 28 + 18} · 预算 ¥{budget.value}</div>
            </Card>
          </Grid>
          <Card title="最近事件" subtitle={`无限滚动：已加载 ${loaded.value} / 40`}>
            <InfiniteList hasMore={loaded.value < 40} height={320} onLoadMore={async () => { await Bun.sleep(400); loaded.update((n) => Math.min(40, n + 8)); }} end="全部 40 条都在这了">
              <Items>
                {Array.from({ length: loaded.value }, (_, i) => (
                  <Item icon={i % 5 === 0 ? "triangle-alert" : "circle-check"} iconTone={i % 5 === 0 ? "warn" : "good"} title={`事件 #${40 - i}`} sub={i % 5 === 0 ? "慢请求超过阈值" : "部署成功"} right={<span class="text-meta text-fg3">{i * 7 + 2} 分钟前</span>} />
                ))}
              </Items>
            </InfiniteList>
          </Card>
        </PullRefresh>
      </Tab>

      <Tab id="agent">
        <Lead sub="Trace · Message · ProgressSteps" tone="info">Agent 正在截图</Lead>
        <Card title="发布流程" subtitle="ProgressSteps：到第几步">
          <ProgressSteps current={3} steps={[{ title: "构建", time: "09:30" }, { title: "测试", time: "09:34" }, { title: "预发", time: "09:40" }, { title: "审批", sub: "等王小明" }, { title: "上线" }]} />
          <ProgressSteps steps={[{ title: "提交", status: "done" }, { title: "评审", status: "done" }, { title: "合并", status: "error", sub: "CI 失败" }, { title: "发版", status: "pending" }]} />
        </Card>
        <Split
          side={
            <Card title="对话" subtitle="流式追加，自动贴底">
              <MessageList messages={transcript()} height={420} />
            </Card>
          }
        >
          <Card title="运行轨迹" subtitle="步骤、工具调用、耗时、状态">
            <Trace title="补 aui 第二批组件" steps={traceSteps()} />
          </Card>
          <Card title="单条消息">
            <Message role="user" content="截图看完了吗？" time="09:50" />
            <Message role="assistant" name="Claude" content={"看完了：\n\n- 390 宽度**无遮挡**\n- 暗色对比度正常\n\n```sh\naui check examples/components-batch2-demo.tsx --width 390,430,1440\n```"} />
            <Message role="assistant" name="Claude" content="网络断开，回复没发出去。" error="发送失败 · 点重试" />
          </Card>
        </Split>
      </Tab>
    </Tabs>
  );
}
