// Machine status: a long-running `vmstat` stream (CPU/memory every 2s), disk/memory snapshots, and the system journal.
import { Headline, Grid, Metric, Card, Section, LineChart, Progress, Log, Table, exec, every, sh, bytes, fmt } from "aui";
import { hostname, cpus, totalmem } from "node:os";

export const title = "Machine";

interface Sample { at: number; us: number; sy: number; wa: number; idle: number; freeKB: number; cacheKB: number; run: number }

// vmstat prints one line every 2 seconds forever; restarted automatically if it dies.
const vm = exec("vmstat -n 2", {
  name: "vmstat",
  keep: 90, // 3 minutes of samples
  map: (line): Sample | undefined => {
    const f = line.trim().split(/\s+/).map(Number);
    if (f.length < 17 || f.some(isNaN)) return undefined; // header lines
    return { at: Date.now(), run: f[0], freeKB: f[3], cacheKB: f[4] + f[5], us: f[12], sy: f[13], idle: f[14], wa: f[15] };
  },
});

const disks = every("30s", async function df() {
  const out = await sh("df -P -k -x tmpfs -x devtmpfs -x overlay -x squashfs");
  return out.split("\n").slice(1).map((l) => {
    const [fs, size, used, avail, pct, mount] = l.split(/\s+/);
    return { fs, mount, size: +size * 1024, used: +used * 1024, avail: +avail * 1024, pct: parseInt(pct) };
  }).filter((d) => d.size > 1e9);
}, { initial: [] });

const top = every("10s", async function topProcs() {
  const out = await sh("ps -eo pid,comm,%cpu,rss --sort=-%cpu --no-headers | head -6");
  return out.split("\n").map((l) => {
    const [pid, comm, cpu, rss] = l.trim().split(/\s+/);
    return { pid, comm, cpu: +cpu, rss: +rss * 1024 };
  });
}, { initial: [] });

const uptime = every("1m", () => sh("uptime -p"), { name: "uptime", initial: "" });

// system journal, followed live (falls back silently if not permitted)
const journal = exec("journalctl -f -n 30 -o short --no-pager 2>/dev/null || tail -F /var/log/syslog", { name: "journal", keep: 80 });

export default function Page() {
  const s = vm.items;
  const last = s[s.length - 1];
  const memTotal = totalmem();
  const memUsed = last ? memTotal - (last.freeKB + last.cacheKB) * 1024 : 0;
  const cpu = last ? 100 - last.idle : 0;
  const worstDisk = [...disks.value].sort((a, b) => b.pct - a.pct)[0];
  const hot = cpu > 85 || (worstDisk && worstDisk.pct > 90);
  return (
    <>
      <Headline
        title={!last ? "Waiting for first sample…" : hot ? `Under pressure: CPU ${cpu}%${worstDisk && worstDisk.pct > 90 ? `, ${worstDisk.mount} ${worstDisk.pct}% full` : ""}` : `Healthy: CPU ${cpu}%, memory ${Math.round((memUsed / memTotal) * 100)}%`}
        tone={!last ? "neutral" : hot ? "warn" : "good"}
        updated={vm.updatedAt}
      >
        {hostname()} · {cpus().length} cores · {bytes(memTotal)} RAM {uptime.value && `· ${uptime.value}`}
      </Headline>

      <Grid cols={3}>
        <Metric label="CPU" value={last ? cpu : "–"} unit="%" tone={cpu > 85 ? "warn" : undefined} spark={s.map((x) => 100 - x.idle)} />
        <Metric label="Memory used" value={last ? bytes(memUsed) : "–"} hint={last ? `${bytes(last.freeKB * 1024)} free` : undefined} />
        <Metric label="Run queue" value={last?.run ?? "–"} hint={last ? `io wait ${last.wa}%` : undefined} />
      </Grid>

      <Card title="CPU %, last 3 min" subtitle="from `vmstat -n 2`, every 2s">
        <LineChart series={[{ name: "user", data: s.map((x) => x.us) }, { name: "system", data: s.map((x) => x.sy) }, { name: "io wait", data: s.map((x) => x.wa) }]} min={0} format={(n) => fmt(n, { digits: 0 })} />
      </Card>

      <Section title="Disks">
        <Card>
          {disks.value.map((d) => (
            <Progress label={d.mount} value={d.pct} tone={d.pct > 90 ? "bad" : d.pct > 75 ? "warn" : "accent"} detail={`${bytes(d.used)} / ${bytes(d.size)}`} />
          ))}
        </Card>
      </Section>

      <Section title="Top processes (CPU)">
        <Card pad={false}>
          <div class="px-4 py-1">
            <Table dense columns={[{ key: "comm", label: "Process" }, { key: "pid", label: "PID", align: "right" }, { key: "cpu", label: "CPU %", align: "right" }, { key: "rss", label: "RSS", align: "right", render: (r) => bytes(r.rss) }]} rows={top.value} />
          </div>
        </Card>
      </Section>

      <Section title="System journal" aside={journal.running ? "live" : `restarting (${journal.restarts})`}>
        <Log lines={journal.lines} height={280} />
      </Section>
    </>
  );
}
