// F3 demo: full-screen architecture graph with semantic zoom (text stays 13 / 12 px), tour steps (focus + highlight
// cross-fade), node taps (onNode), entering a package (enter / leave zoom-through), file counts from k >= 1.4.
import { Graph, ZoomButtons, Button, state, type GNode, type GEdge } from "aui";

export const title = "F3 架构图";
export const lang = "zh";

const N: GNode[] = [
  { id: "web", label: "web", sub: "312 文件", group: "前端" },
  { id: "miniprogram", label: "miniprogram", sub: "88 文件", group: "前端" },
  { id: "extension", label: "extension", sub: "41 文件", group: "前端" },
  { id: "api", label: "api", sub: "457 文件", group: "后端" },
  { id: "search", label: "search", sub: "63 文件", group: "后端" },
  { id: "notify", label: "notify-gateway", sub: "22 文件", group: "后端" },
  { id: "wn", label: "worker-node", sub: "140 文件", group: "异步" },
  { id: "wp", label: "worker-python", sub: "96 文件", group: "异步" },
  { id: "rule", label: "rule-engine", sub: "51 文件", group: "异步" },
  { id: "shared", label: "shared", sub: "120 文件", group: "基础" },
  { id: "db", label: "db", sub: "75 文件", group: "基础" },
  { id: "providers", label: "providers", sub: "34 文件", group: "基础" },
];
const E: GEdge[] = [
  { from: "web", to: "api", label: "tRPC" }, { from: "miniprogram", to: "api" }, { from: "extension", to: "api" },
  { from: "web", to: "search", label: "HTTP" }, { from: "api", to: "wn", label: "BullMQ" }, { from: "api", to: "notify" },
  { from: "wn", to: "wp", label: "Redis Stream" }, { from: "wn", to: "rule" }, { from: "api", to: "shared" },
  { from: "api", to: "db" }, { from: "wn", to: "db" }, { from: "rule", to: "db" }, { from: "search", to: "db" },
  { from: "api", to: "providers" }, { from: "wp", to: "shared" },
];
const SUB: GNode[] = ["trpc", "documents", "feed", "chat", "billing", "auth", "operations", "referral", "shares"].map((id, i) => ({ id, label: id, sub: `${[18, 122, 41, 26, 25, 30, 11, 13, 11][i]} 文件`, group: "api" }));
const SUBE: GEdge[] = [
  { from: "trpc", to: "documents", label: "×46" }, { from: "trpc", to: "feed" }, { from: "trpc", to: "chat" }, { from: "trpc", to: "billing" },
  { from: "documents", to: "auth" }, { from: "chat", to: "billing" }, { from: "billing", to: "operations" }, { from: "chat", to: "referral" }, { from: "documents", to: "shares" },
];
const STEPS = [
  { t: "全局", hl: [] as string[] },
  { t: "入口：三个前端", hl: ["web", "miniprogram", "extension", "api"] },
  { t: "核心：api", hl: ["api", "shared", "db", "providers"] },
  { t: "异步流水线", hl: ["wn", "wp", "rule", "db"] },
];
const step = state("step", 0);
const inside = state("inside", false);
const picked = state("picked", "");

export default function Page() {
  const st = STEPS[step.value]!;
  const g = inside.value ? { nodes: SUB, edges: SUBE, enter: "api" } : { nodes: N, edges: E, leave: picked.value === "back" ? "api" : undefined };
  return (
    <div style="position:fixed;left:0;right:0;top:52px;bottom:0;--aui-cover-bottom:120px">
      <Graph fill id="arch" dir="TB" nodes={g.nodes} edges={g.edges} highlight={inside.value ? undefined : st.hl} focus={inside.value ? undefined : st.hl} subZoom={1.4} onNode={(id) => picked.set(id)} enter={g.enter} leave={g.leave} legend={false} controls={false} />
      <div style="position:absolute;right:12px;bottom:132px;z-index:5">
        <ZoomButtons target="arch" />
      </div>
      <div class="bg-card" style="position:absolute;left:0;right:0;bottom:0;height:120px;z-index:5;padding:12px 16px;border-radius:16px 16px 0 0;box-shadow:0 -2px 12px rgba(0,0,0,.15)">
        <div class="text-body font-strong" id="cap">
          {inside.value ? "api 内部" : `${step.value + 1}/${STEPS.length} ${st.t}`} · 点了 {picked.value || "—"}
        </div>
        <div class="mt-2 flex gap-2">
          <Button onPress={() => step.set(Math.max(0, step.value - 1))} name="prev">‹</Button>
          <Button tone="primary" onPress={() => step.set((step.value + 1) % STEPS.length)} name="next">›</Button>
          <Button onPress={() => (inside.value ? (inside.set(false), picked.set("back")) : (inside.set(true), picked.set("")))} name="enter">
            {inside.value ? "回全局" : "进入 api"}
          </Button>
        </div>
      </div>
    </div>
  );
}
