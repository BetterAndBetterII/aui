// Component gallery: every built-in component, fed with real data from this machine and this repo.
import {
  Headline, Section, Card, Grid, Split, Metric, Progress, Badge, Status, Alert, Empty, KV, Table, LineChart, BarChart, Timeline, Kanban, Log,
  Markdown, Button, Choice, Select, Input, Textarea, Checkbox, Form, Decision, Disclosure, Slider, Heatmap, SegmentBar, WeekView, MonthView, Steps,
  MapView, Graph, Sequence, ClassDiagram, Draggable, DropZone, Countdown, DataSource, Icon, every, exec, state, sh, bytes, fmt,
} from "aui";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cpus, totalmem, freemem, loadavg, hostname } from "node:os";

export const title = "Component gallery";
export const icon = "layout-grid";
export const description = "Every aui component with live data from this machine";
export const wide = true;

const repo = join(import.meta.dir, "..");

// module graph of aui itself (real imports)
const modules = every("10m", async function moduleGraph() {
  const dir = join(repo, "src");
  const files = readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts"));
  const tr = new Bun.Transpiler({ loader: "tsx" });
  const edges: { from: string; to: string }[] = [];
  for (const f of files) {
    const imports = tr.scanImports(readFileSync(join(dir, f), "utf8").replace(/^#!.*\n/, ""));
    for (const im of imports) if (im.path.startsWith("./")) edges.push({ from: f.replace(/\.tsx?$/, ""), to: im.path.slice(2).replace(/\.(tsx?|js|css)$/, "") });
  }
  const ids = new Set(files.map((f) => f.replace(/\.tsx?$/, "")));
  return { nodes: [...ids].map((id) => ({ id, label: id, group: ["cli", "server", "worker"].includes(id) ? "process" : ["components", "viz", "map", "diagram"].includes(id) ? "ui" : "core" })), edges: edges.filter((e) => ids.has(e.to)) };
}, { initial: { nodes: [], edges: [] } as any });

const commits = every("5m", async () => (await sh(`git -C '${repo}' log -6 --format=%h%x1f%s%x1f%ct`)).split("\n").map((l) => { const [h, s, t] = l.split("\x1f"); return { h, s, t: +t * 1000 }; }), { name: "git-log", initial: [] as any[] });
const load = exec("vmstat -n 2", { keep: 40, map: (l) => { const f = l.trim().split(/\s+/).map(Number); return f.length >= 17 && !f.some(isNaN) ? 100 - f[14] : undefined; } });
const picked = state("gallery-choice", "B");
const checks = state<string[]>("gallery-checks", ["lint"]);
const step = state("gallery-step", 0);
const minutes = state("gallery-minutes", 45);
const placed = state<Record<string, number>>("gallery-placed", {});

const now = Date.now();
const day0 = new Date(new Date().toDateString()).getTime();

export default function Page() {
  const cpu = load.items;
  const memUsed = totalmem() - freemem();
  const g = modules.value;
  return (
    <>
      <Headline title="All components render" tone="good" updated={modules.updatedAt}>
        {cpus().length} cores · load {loadavg()[0].toFixed(2)} · {g.nodes.length} source modules
      </Headline>
      <Grid cols={3}>
        <Metric label="CPU" value={cpu.at(-1) ?? "–"} unit="%" spark={cpu} icon="cpu" />
        <Metric label="Memory used" value={(memUsed / 2 ** 30).toFixed(1)} unit="GB" hint={`${bytes(freemem())} free`} />
        <Metric label="Commits shown" value={commits.value.length} delta={1} />
      </Grid>
      <Split side={
        <>
          <Card title="Status & badges">
            <div class="flex flex-wrap gap-3"><Status tone="good">Running</Status><Status tone="warn">Pending</Status><Status tone="bad">Failed</Status></div>
            <div class="flex flex-wrap gap-2"><Badge tone="good">clean</Badge><Badge tone="warn" icon="triangle-exclamation-point">4 changed</Badge><Badge tone="info" icon="arrow-down">794</Badge><Badge>no upstream</Badge></div>
            <Alert tone="warn" title="Disk almost full" action={<Button size="sm" tone="danger-soft">Clean up</Button>}>/mnt/data is 93% full.</Alert>
            <Progress label="/" value={56} detail="55 GB / 98 GB" />
            <Progress label="/mnt/data" value={93} />
            <KV items={[["Host", hostname()], ["Cores", cpus().length], ["RAM", bytes(totalmem())]]} />
          </Card>
          <Card title="Steps">
            <Steps current={step.value} onStep={(i) => step.set(i)} steps={[{ title: "Whole system", body: "Start from the top-level picture." }, { title: "Server", body: "Hosts pages and records actions." }, { title: "Worker", body: "One process per page runs its data sources." }]} />
          </Card>
        </>
      }>
        <Card title="CPU %, last 80 s" subtitle="vmstat -n 2">
          <LineChart series={[{ name: "busy", data: cpu }]} min={0} area marks={[{ value: 80, label: "alert 80%", tone: "bad" }]} />
        </Card>
        <Card title="aui module graph" subtitle="imports between src/ files, scanned live">
          <Graph nodes={g.nodes} edges={g.edges} height={300} />
        </Card>
      </Split>
      <Grid cols={2} wide={2}>
        <Card title="Bars"><BarChart data={g.nodes.slice(0, 5).map((n: any) => ({ label: n.id, value: g.edges.filter((e: any) => e.to === n.id).length }))} /></Card>
        <Card title="Part of whole"><SegmentBar parts={[{ label: "cache read", value: 61.2 }, { label: "cache write", value: 24.5 }, { label: "output", value: 9.1 }, { label: "input", value: 5.2 }]} format={(n) => `$${n.toFixed(1)}`} /></Card>
      </Grid>
      <Card title="Commits">
        <Timeline items={commits.value.map((c) => ({ time: c.t, title: c.s, body: c.h }))} />
      </Card>
      <Card title="Heatmap" subtitle="random-free: CPU samples by position">
        <Heatmap rows={["even", "odd"]} cols={cpu.slice(0, 20).map((_, i) => String(i))} cells={[cpu.filter((_, i) => i % 2 === 0).slice(0, 20), cpu.filter((_, i) => i % 2 === 1).slice(0, 20)]} legend={["low", "high"]} colEvery={5} />
      </Card>
      <Card title="Map" subtitle="Louvre → Gare du Nord (straight-line demo)">
        <MapView markers={[{ at: [48.8606, 2.3376], n: "1", label: "Louvre" }, { at: [48.8809, 2.3553], n: "2", label: "Gare du Nord", tone: "good" }]} routes={[{ points: [[48.8606, 2.3376], [48.8809, 2.3553]], dashed: true }]} height={320} />
      </Card>
      <Grid cols={1} wide={2}>
        <Card title="Sequence: a button press">
          <Sequence participants={[{ id: "b", label: "Browser" }, { id: "s", label: "aui serve" }, { id: "w", label: "Page worker" }]} messages={[{ from: "b", to: "s", label: "POST /act" }, { from: "s", to: "w", label: "act (IPC)" }, { from: "w", to: "w", label: "onPress()" }, { from: "w", to: "s", label: "render + ops", kind: "return" }, { from: "s", to: "b", label: "SSE patch", kind: "return" }]} />
        </Card>
        <Card title="Class diagram">
          <ClassDiagram height={300} classes={[{ name: "Server", fields: ["pages", "seq"], methods: ["start()", "act()"] }, { name: "PageHost", fields: ["proc", "html"], methods: ["start()", "stop()"] }, { name: "Css", methods: ["init()", "update()"] }]} relations={[{ from: "Server", to: "PageHost", kind: "has" }, { from: "Server", to: "Css", kind: "uses" }]} />
        </Card>
      </Grid>
      <Card title="Week view + drag to schedule">
        <div class="flex flex-wrap gap-2">
          {["Write report", "Review PR"].map((t) => <Draggable value={t}><Badge icon="grip-vertical">{t}{placed.value[t] ? ` · ${new Date(placed.value[t]).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ""}</Badge></Draggable>)}
        </div>
        <WeekView days={[0, 1, 2].map((i) => day0 + i * 86_400_000)} startHour={8} endHour={20} events={Object.entries(placed.value).map(([t, s]) => ({ start: s, end: s + 3_600_000, title: t, tone: "info" as const }))} slots={[{ start: day0 + 86_400_000 + 9 * 3_600_000, end: day0 + 86_400_000 + 12 * 3_600_000, label: "Deep work", icon: "brain" }]} onDrop={(v, s) => placed.update((p) => ({ ...p, [v]: s }))} />
      </Card>
      <Card title="Month view: recent commits by day">
        <MonthView name="commit-day" events={commits.value.map((c: any) => ({ date: c.t, title: c.s, value: c.h, group: "git" }))} groups={{ git: { label: "commit", color: "s1" } }} />
      </Card>
      <Card title="Inputs">
        <Choice name="plan" variant="segmented" options={["A", "B", "C"]} value={picked.value} onPick={(v) => picked.set(v)} />
        <Choice name="checks" multiple options={["tests", "lint", "e2e"]} value={checks.value} onPick={(v) => checks.set(v)} />
        <Slider name="mins" label="Buffer (minutes)" value={minutes.value} min={0} max={120} step={5} onChange={(v) => minutes.set(v)} ticks={["0", "60", "120"]} />
        <Disclosure summary="More options" aside="2"><Select name="owner" options={["Ann", "Bo"]} value="Ann" /><Checkbox name="n" label="Notify me" checked /></Disclosure>
        <div class="flex items-center gap-2 text-meta">Deadline in <Countdown to={now + 75 * 60_000} /></div>
        <div class="flex flex-wrap gap-2"><Button tone="primary">Primary</Button><Button icon="refresh-cw">Secondary</Button><Button tone="ghost">Ghost</Button><Button tone="primary" disabled>Disabled</Button></div>
      </Card>
      <Decision id="gallery-decision" title="Ship the gallery?" meta="gallery" options={[{ value: "yes", label: "Ship it", primary: true }, { value: "spend", label: "Spend $5 on a runner", confirm: "Spend $5?" }, { value: "no", label: "Not yet" }]} onPick={() => {}} note />
      <Card title="Empty"><Empty title="No open pull requests" icon="git-pull-request">New ones show up within a minute.</Empty></Card>
      <DataSource at={modules.updatedAt}>This repo (src/), vmstat, git log</DataSource>
    </>
  );
}
