// F2 layout demo: Tabs / Seg / Push / Stage + Panel / Menu / Swipe / Dock / Lead / Big / Item / Items / MoreLink / InfoLink / SnapTag.
import { Card, Button, Icon, every, state, MapView, ZoomButtons, Graph, Tabs, Tab, Seg, SegPane, Push, PushLink, Stage, Panel, Menu, Swipe, Dock, Lead, Big, Item, Items, MoreLink, InfoLink, SnapTag } from "aui";

export const title = "机器与集群";
export const lang = "zh";

const tick = every("1s", () => Date.now(), { name: "tick", initial: Date.now() });
const mutes = state<Record<string, boolean>>("mutes", {});
const range = state("range", "today");
const log = state<string[]>("log", []);
const note = (s: string) => log.set([s, ...log.value].slice(0, 5));
const step = state("tour-step", 0);
const ARCH_N = [
  { id: "cli", label: "cli.ts", sub: "12 files", group: "entry" },
  { id: "server", label: "server.tsx", sub: "1 file", group: "core" },
  { id: "worker", label: "worker.ts", sub: "1 file", group: "core" },
  { id: "render", label: "render.ts", sub: "1 file", group: "core" },
  { id: "runtime", label: "runtime.ts", sub: "1 file", group: "core" },
  { id: "components", label: "components.tsx", sub: "1 file", group: "ui" },
  { id: "layout", label: "layout.tsx", sub: "1 file", group: "ui" },
  { id: "map", label: "map.tsx", sub: "1 file", group: "ui" },
  { id: "client", label: "client.js", sub: "5 files", group: "browser" },
  { id: "css", label: "css.ts", sub: "5 css", group: "core" },
];
const ARCH_E = [
  { from: "cli", to: "server" },
  { from: "server", to: "worker" },
  { from: "worker", to: "render" },
  { from: "worker", to: "runtime" },
  { from: "worker", to: "css" },
  { from: "render", to: "components" },
  { from: "components", to: "layout" },
  { from: "components", to: "map" },
  { from: "server", to: "client" },
];
const STEPS = [
  { title: "入口", text: "命令行启动服务，服务端起每页一个 worker。", ids: ["cli", "server"] },
  { title: "渲染", text: "worker 跑页面、渲染成 HTML、算补丁。", ids: ["worker", "render", "css"] },
  { title: "组件", text: "组件库：基础组件、布局、地图。", ids: ["components", "layout", "map"] },
];

const machines = [
  { id: "edge-1", name: "Edge 1", status: "3 项到红线", tone: "bad" as const, cpu: 28, mem: 84, disk: 99 },
  { id: "edge-2", name: "Edge 2", status: "内存偏高", tone: "warn" as const, cpu: 43, mem: 78, disk: 63 },
  { id: "ops-hub", name: "Ops hub", status: "4 小时没推送", tone: "warn" as const, cpu: 1, mem: 10, disk: 73 },
  { id: "gpu-box", name: "gpu-box", status: "快照", tone: "warn" as const, cpu: 8, mem: 40, disk: 60, snap: true },
  { id: "devbox", name: "Devbox", status: "正常", tone: "good" as const, cpu: 12, mem: 30, disk: 51 },
  { id: "mac-studio", name: "Mac Studio", status: "正常", tone: "good" as const, cpu: 5, mem: 22, disk: 40 },
];
const alerts = [
  { key: "edge-1:disk", title: "Edge 1 · 磁盘只剩 3.2 GB", sub: "红线 5 GB" },
  { key: "edge-1:mem", title: "Edge 1 · 内存只剩 2.6 GB", sub: "红线 3 GB" },
  { key: "edge-1:swap", title: "Edge 1 · Swap 16.2 GB", sub: "红线 8 GB（内存不够时）" },
  { key: "edge-2:swap", title: "Edge 2 · Swap 9.8 GB", sub: "红线 8 GB（内存不够时）" },
];

function MachineCard({ m }: { m: (typeof machines)[number] }) {
  const muted = mutes.value[m.id + ":*"];
  return (
    <Card
      push={["machine", m.id]}
      menu={`m-${m.id}`}
      tone={m.tone === "good" ? undefined : m.tone}
      title={m.name}
      aside={
        <>
          {m.snap ? <SnapTag>快照 4 小时前</SnapTag> : <span class="text-meta">{m.status}</span>}
          {muted && <Icon name="bell-off" size={16} />}
          <Menu
            id={`m-${m.id}`}
            title={`${m.name} · 1 小时内不提醒`}
            items={[
              { label: "静音这台 1 小时", icon: "bell-off", action: `mute ${m.id}:*`, onPress: () => (mutes.set({ ...mutes.value, [m.id + ":*"]: true }), note(`mute ${m.id}`)) },
              { label: "取消静音", icon: "bell", action: `unmute ${m.id}:*`, onPress: () => (mutes.set({ ...mutes.value, [m.id + ":*"]: false }), note(`unmute ${m.id}`)) },
              { label: "重启 agent", icon: "rotate-ccw", tone: "bad", confirm: `重启 ${m.name} 上的 agent？`, action: `restart ${m.id}`, onPress: () => note(`restart ${m.id}`) },
            ]}
          />
        </>
      }
    >
      <div class="grid grid-cols-3 gap-2">
        <Big small label="CPU" value={m.cpu} unit="%" />
        <Big small label="内存" value={m.mem} unit="%" tone={m.mem > 80 ? "bad" : undefined} />
        <Big small label="磁盘" value={m.disk} unit="%" tone={m.disk > 95 ? "bad" : undefined} />
      </div>
    </Card>
  );
}

export default function Page() {
  const t = tick.value;
  const live = alerts.filter((a) => !mutes.value[a.key]);
  const muted = alerts.filter((a) => mutes.value[a.key]);
  return (
    <Tabs
      tabs={[
        { id: "machines", label: "机器", icon: "monitor" },
        { id: "clusters", label: "集群", icon: "boxes" },
        { id: "alerts", label: "告警", icon: "siren", badge: live.length },
        { id: "map", label: "地图", icon: "map", badge: 2, badgeTone: "warn" },
        { id: "arch", label: "架构", icon: "network" },
      ]}
    >
      <Tab id="machines">
        <Lead icon="siren" tone="bad" sub={<span class="num" id="tick">渲染 {new Date(t).toLocaleTimeString("zh-CN", { hour12: false })}</span>}>
          4 台机器有问题
        </Lead>
        {machines.map((m) => (
          <MachineCard m={m} />
        ))}
        <Card title="最近操作">
          <Items>
            {log.value.length ? log.value.map((l) => <Item icon="history" title={l} />) : <Item icon="inbox" title="还没有操作" />}
          </Items>
        </Card>
        <InfoLink>
          <p>CPU / 内存 / 磁盘来自 hub 每分钟推送；gpu-box 是快照。</p>
          <p>红线：内存可用 &lt; 3 GB，磁盘可用 &lt; 5 GB。</p>
        </InfoLink>
        {machines.map((m) => (
          <Push param="machine" id={m.id} title={m.name} back="机器" aside={<Menu id={`d-${m.id}`} items={[{ label: "静音这台 1 小时", icon: "bell-off", action: `mute ${m.id}:*`, onPress: () => note(`mute ${m.id} (detail)`) }]} />}>
            <Lead tone={m.tone} sub="ssh 直采 · macOS 26.6 · 16 GB">
              {m.name}：{m.status}
            </Lead>
            <Card>
              <div class="grid grid-cols-3 gap-2">
                <Big label="CPU" value={m.cpu} unit="%" />
                <Big label="内存" value={m.mem} unit="%" delta={{ text: "6%", tone: "bad", dir: "up" }} />
                <Big label="磁盘" value={m.disk} unit="%" />
              </div>
            </Card>
            {Array.from({ length: 8 }, (_, i) => (
              <Card title={`详情段落 ${i + 1}`}>
                <p class="text-meta text-fg2">占位内容，让子页可以滚动。</p>
              </Card>
            ))}
            <Dock>
              <Button tone="primary" icon="bell-off" onPress={() => note(`dock mute ${m.id}`)} name={`mute ${m.id}:*`}>
                静音 1 小时
              </Button>
            </Dock>
          </Push>
        ))}
      </Tab>

      <Tab id="clusters">
        <Lead icon="cloud-off" tone="bad">
          3 个集群连不上
        </Lead>
        <Seg
          name="range"
          value={range.value}
          onPick={(v) => range.set(v)}
          items={[
            { id: "today", label: "今天" },
            { id: "3d", label: "3 天" },
            { id: "7d", label: "7 天" },
          ]}
        />
        <Card title={`范围：${range.value}`}>
          <Items>
            <Item icon="circle-x" iconTone="bad" title="lumen-api" sub="香港 · 03:12 重试" right="连不上" />
            <Item icon="circle-x" iconTone="bad" title="feed-reader" sub="上海 · 03:12 重试" right="连不上" />
            <Item icon="circle-check" iconTone="good" title="prod-eu" sub="3 节点 Ready" push={["cluster", "prod-eu"]} />
          </Items>
          <MoreLink push={["cluster", "prod-eu"]}>全部 5 个</MoreLink>
        </Card>
        {Array.from({ length: 10 }, (_, i) => (
          <Card title={`集群卡片 ${i + 1}`}>
            <p class="text-meta text-fg2">滚动用的填充内容。</p>
          </Card>
        ))}
        <Push param="cluster" id="prod-eu" title="prod-eu" back="集群">
          <Lead tone="good">prod-eu 3 个节点都 Ready</Lead>
          <Card title="节点">
            <Items>
              <Item title="node-1" right="61%" />
              <Item title="node-2" right="48%" />
            </Items>
          </Card>
        </Push>
      </Tab>

      <Tab id="alerts">
        <Seg
          name="alert-seg"
          items={[
            { id: "live", label: "未静音", badge: live.length },
            { id: "muted", label: "已静音", badge: muted.length },
          ]}
        >
          <SegPane id="live">
            <Lead icon="siren" tone="bad">
              {live.length} 条到红线
            </Lead>
            <Card>
              <Items>
                {live.map((a) => (
                  <Swipe actions={[{ label: "静音", icon: "bell-off", tone: "warn", action: `mute ${a.key}`, onPress: () => (mutes.set({ ...mutes.value, [a.key]: true }), note(`mute ${a.key}`)) }]}>
                    <Item icon="circle-x" iconTone="bad" title={a.title} sub={a.sub} />
                  </Swipe>
                ))}
              </Items>
            </Card>
          </SegPane>
          <SegPane id="muted">
            <Card>
              <Items>
                {muted.length ? (
                  muted.map((a) => <Item icon="bell-off" title={a.title} sub="到 04:12 恢复" right={<Button tone="ghost" size="sm" name={`unmute ${a.key}`} onPress={() => mutes.set({ ...mutes.value, [a.key]: false })}>撤销</Button>} />)
                ) : (
                  <Item icon="inbox" title="没有静音的告警" />
                )}
              </Items>
            </Card>
          </SegPane>
        </Seg>
        <Dock>
          <Button tone="primary" icon="bell-off" name="mute-all" confirm="静音全部告警 1 小时？" onPress={() => (mutes.set(Object.fromEntries(alerts.map((a) => [a.key, true]))), note("mute all"))}>
            全部静音 1 小时
          </Button>
        </Dock>
      </Tab>

      <Tab id="map">
        <Stage
          float={<ZoomButtons target="trip" fit="locate-fixed" />}
          panel={
            <Panel id="sheet" detent="peek" title="A 高铁 · 19:43 到" aside={<SnapTag icon="circle-check">来得及</SnapTag>}>
              <Seg items={["A 高铁", "B 打车", "C 城际"]} name="plan" />
              <Items>
                <Item icon="train-front" iconTone="info" title="19:43 到 · 余量 32 分" sub="地铁 → 高铁 → 城际" right="¥131" />
                <Item icon="car" title="18:58 到 · 余量 77 分" sub="打车 · 高速" right="¥420" />
                <Item icon="train-track" title="19:55 到 · 余量 20 分" sub="城际 · 2 次换乘" right="¥89" />
              </Items>
              {Array.from({ length: 6 }, (_, i) => (
                <Item icon="map-pin" title={`第 ${i + 1} 段`} sub="面板全屏时可以滚动" />
              ))}
            </Panel>
          }
        >
          <MapView
            fill
            id="trip"
            controls={false}
            markers={[
              { at: [48.8675, 2.3637], n: "起", tone: "accent", label: "酒店", id: "start" },
              { at: [48.8809, 2.3553], n: "1", label: "北站", id: "nord" },
              { at: [48.9715, 2.5167], n: "2", label: "维勒潘特", id: "villepinte" },
              { at: [49.0035, 2.57], n: "终", tone: "bad", label: "T2 航站楼", id: "t2" },
            ]}
            routes={[{ points: [[48.8675, 2.3637], [48.8809, 2.3553], [48.9245, 2.3602], [48.9715, 2.5167], [49.0035, 2.57]], color: "var(--aui-s1)", width: 5 }]}
          />
        </Stage>
      </Tab>

      <Tab id="arch">
        <Stage
          float={<ZoomButtons target="arch" />}
          panel={
            <Panel id="tour" detent="half" title={`第 ${step.value + 1} / 3 步：${STEPS[step.value]!.title}`}>
              <Seg name="tour-step" value={String(step.value)} onPick={(v) => step.set(+v)} items={STEPS.map((s, i) => ({ id: String(i), label: `第 ${i + 1} 步` }))} />
              <p class="text-body text-fg2">{STEPS[step.value]!.text}</p>
            </Panel>
          }
        >
          <Graph fill id="arch" dir="TB" controls={false} legend={false} nodes={ARCH_N} edges={ARCH_E} highlight={STEPS[step.value]!.ids} focus={STEPS[step.value]!.ids} />
        </Stage>
      </Tab>
    </Tabs>
  );
}
