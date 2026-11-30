// F1 demo: every chart with the K-01 / K-02 mockup data. "换一组数据" flips to a second data set (transitions).
import { Card, Grid, Stack, Button, LineChart, Sparkline, BarChart, Metric, Progress, Heatmap, SegmentBar, Gauge, GaugeRow, Donut, HBars, VBars, Funnel, Treemap, Sankey } from "aui";

export const title = "图表组件";
export const lang = "zh";

let alt = false;
const usd = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`);
const days = ["11-23", "11-24", "11-25", "11-26", "11-27", "11-28", "11-29"];
const DAILY = [
  { name: "devbox", data: [531, 474, 356, 770, 1039, 969, 337] },
  { name: "gpu-box", data: [139, 246, 466, 295, 405, 61, 9] },
  { name: "studio", data: [334, 246, 66, 127, 167, 178, 102] },
  { name: "其他", data: [255, 255, 168, 107, 65, 52, 48], color: "var(--aui-fg3)" },
];
const DAILY2 = DAILY.map((s) => ({ ...s, data: s.data.map((v, i) => Math.round(v * (0.6 + ((i * 37) % 9) / 10))) }));
const TOTAL = [1259, 1221, 1056, 1299, 1676, 1260, 496];
const PROJECTS = [
  { label: "Atlas", value: 4158 }, { label: "Beacon 代码", value: 975 }, { label: "评测 gpu-box", value: 575 }, { label: "scoreboard", value: 512 },
  { label: "Beacon 助手", value: 505 }, { label: "Lumen", value: 469 }, { label: "relay", value: 453 }, { label: "aui", value: 210 }, { label: "hub", value: 120 }, { label: "其他 94 个", value: 924 },
];

export default function Page() {
  const k = alt ? 0.7 : 1;
  return (
    <Stack>
      <Button onPress={() => { alt = !alt; }} name="flip" icon="refresh-cw">换一组数据</Button>
      <Grid cols={1} wide={2}>
        <Card title="Mac mini · 3 项到红线" tone="bad">
          <GaugeRow>
            <Gauge label="CPU" value={alt ? 72 : 19} warn={70} bad={90} unit="%" />
            <Gauge label="内存" value={alt ? 58 : 84} warn={62} bad={81} unit="%" />
            <Gauge label="Swap" value={alt ? 3.2 : 16.2} max={20} warn={4} bad={8} unit="G" />
            <Gauge label="磁盘" value={98.6} warn={90} bad={97} unit="%" mute={alt} />
            <Gauge label="温度" value={null} warn={80} bad={95} unit="°" />
          </GaugeRow>
        </Card>
        <Card title="lg 尺寸 + mini 一行">
          <div class="flex flex-wrap justify-around gap-y-4">
            <Gauge size="lg" label="CPU" value={alt ? 91 : 23} warn={70} bad={90} unit="%" />
            <Gauge size="lg" label="空闲额度" value={alt ? 8 : 64} warn={30} bad={10} invert unit="%" />
          </div>
          <div class="mt-3 flex items-center gap-3 text-meta text-fg2">
            <GaugeRow mini>
              {[12, 30, 45, 8, 51, 22].map((v, i) => <Gauge size="mini" label={`机器 ${i + 1}`} value={v} warn={70} bad={90} unit="%" />)}
            </GaugeRow>
            <span>6 台正常</span>
          </div>
        </Card>
        <Card title="花在哪" aside={<span class="text-meta text-fg2">等效成本</span>}>
          <Donut center={alt ? "$6.2k" : "$8.9k"} sub="7 天" format={usd} size={120} parts={[{ label: "缓存读", value: 5020 * k }, { label: "缓存写", value: alt ? 900 : 2563 }, { label: "输出", value: 1291 }, { label: "新输入", value: 36 }]} />
        </Card>
        <Card title="模型构成（7 块 → 折其他）">
          <Donut center="62%" sub="opus" legend="below" pct format={usd} parts={[{ label: "opus-4", value: 5520 }, { label: "sonnet-4", value: 1890 }, { label: "haiku", value: 410 }, { label: "gpt-5", value: 380 }, { label: "gemini", value: 120 }, { label: "mistral", value: 60 }, { label: "local", value: 20 }]} />
        </Card>
        <Card title="每天" aside={<span class="text-meta text-fg2">按机器</span>}>
          <VBars labels={days.map((d) => d.slice(3))} format={usd} mark={[4]} current={6} series={alt ? DAILY2 : DAILY} baseline={{ value: alt ? 900 : 1128, label: "上旬日均" }} />
        </Card>
        <Card title="每小时（24 根，分组）">
          <VBars labels={Array.from({ length: 24 }, (_, i) => String(i))} grouped height={120} series={[{ name: "本周", data: Array.from({ length: 24 }, (_, i) => Math.round((Math.sin(i / 3.8) + 1.2) * 10 * k)) }, { name: "上周", data: Array.from({ length: 24 }, (_, i) => Math.round((Math.cos(i / 4) + 1.2) * 9)), color: "var(--aui-fg3)" }]} baseline={{ data: Array.from({ length: 24 }, () => 14), label: "目标" }} />
        </Card>
        <Card title="项目前 5">
          <HBars format={usd} highlight={0} rows={PROJECTS.map((p, i) => ({ ...p, value: i === 0 ? p.value * k : p.value }))} />
        </Card>
        <Card title="磁盘（阈值刻度）">
          <HBars max={100} format={(n) => `${Math.round(n)}%`} marks={[{ at: 80, tone: "warn", label: "黄线 80%" }, { at: 90, tone: "bad", label: "红线 90%" }]} avg={{ value: 71, label: "平均" }}
            rows={[{ label: "/", value: alt ? 70 : 93, sub: "devbox" }, { label: "/data", value: 84, sub: "edge-1" }, { label: "/home", value: 41, sub: "gpu-box", spark: [30, 34, 35, 38, 41] }, { label: "/backup", value: null, sub: "nas" }]} />
        </Card>
        <Card title="项目构成（treemap）">
          <Treemap format={usd} height={180} parts={alt ? PROJECTS.map((p, i) => ({ ...p, value: i === 0 ? 2400 : p.value })) : PROJECTS} />
        </Card>
        <Card title="每天 vs 11 月上旬日均">
          <LineChart labels={days} format={usd} endLabel area series={{ name: "每天", data: alt ? TOTAL.map((v) => v * 0.8) : TOTAL }} baseline={{ name: "11 月上旬日均", data: 3128 }} height={130} />
        </Card>
        <Card title="堆叠面积（按机器）">
          <LineChart labels={days} format={usd} stacked endLabel series={alt ? DAILY2 : DAILY} height={150} />
        </Card>
        <Card title="从花钱到合入">
          <Funnel steps={[{ label: "会话", value: 30 }, { label: "有提交", pending: "要新数据（会话 → 提交）" }, { label: "开 PR", value: alt ? 21 : 17 }, { label: "合入", value: 16 }]} />
        </Card>
        <Card title="钱从哪流到哪">
          <Sankey height={170} format={usd} columns={[["devbox", "gpu-box", "studio"], ["Atlas", "评测", "Beacon", "其他"]]} flows={[["devbox", "Atlas", 4158 * k], ["devbox", "其他", 625], ["gpu-box", "评测", 1352], ["gpu-box", "其他", 271], ["studio", "Beacon", 971], ["studio", "其他", 419]]} />
        </Card>
        <Card title="三列桑基">
          <Sankey height={200} format={usd} columns={[["devbox", "gpu-box"], ["Atlas", "评测"], ["opus", "sonnet"]]} flows={[["devbox", "Atlas", 4158], ["devbox", "评测", 300], ["gpu-box", "评测", 1352], ["Atlas", "opus", 3500], ["Atlas", "sonnet", 658], ["评测", "opus", 900], ["评测", "sonnet", 752]]} />
        </Card>
        <Card title="行内火花线 + 旧组件">
          <div class="flex flex-col gap-3">
            <div class="flex items-center gap-2"><span class="min-w-0 flex-1 truncate">评分开关验收</span><Sparkline data={[40, 60, 120, 210, 160, 230, 140]} width={64} height={22} tone="warn" /><span class="tabular-nums">$960</span></div>
            <div class="flex items-center gap-2"><span class="min-w-0 flex-1 truncate">预览环境 dev server</span><Sparkline data={[90, 110, 100, 130, 95, 80, 80]} width={64} height={22} tone="info" /><span class="tabular-nums">$685</span></div>
            <Grid cols={2}>
              <Metric label="今天" value="$496" delta={-12} deltaGood="down" hint="半天" spark={[1259, 1221, 1056, 1299, 1676, 1260, 496]} />
              <Metric label="会话" value={30} unit="个" hint="7 天" />
            </Grid>
            <Progress label="额度" value={alt ? 95 : 62} detail={alt ? "95%" : "62%"} />
            <BarChart vertical data={days.map((d, i) => ({ label: d.slice(3), value: TOTAL[i]! }))} format={usd} />
          </div>
        </Card>
        <Card title="热力图 + 分段条">
          <Heatmap rows={["一", "二", "三", "四", "五"]} cols={Array.from({ length: 12 }, (_, i) => String(i * 2))} colEvery={2} cells={Array.from({ length: 5 }, (_, r) => Array.from({ length: 12 }, (_, c) => ((r * 7 + c * 3) % 11) - 2))} legend={["少", "多"]} />
          <div class="mt-3"><SegmentBar parts={PROJECTS.slice(0, 5)} format={usd} max={4} /></div>
        </Card>
      </Grid>
    </Stack>
  );
}
