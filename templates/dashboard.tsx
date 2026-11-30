import { Headline, Grid, Metric, Card, LineChart, every, sh } from "aui";

export const title = "__TITLE__";

// Data sources live in code. This runs now and then every 30s, even with no one watching.
const history: { at: number; one: number }[] = [];
const load = every("30s", async function loadavg() {
  const [one, five, fifteen] = (await sh("cat /proc/loadavg")).split(" ").map(Number);
  history.push({ at: Date.now(), one });
  if (history.length > 60) history.shift();
  return { one, five, fifteen };
});

export default function Page() {
  const l = load.value;
  const busy = l && l.one > 4;
  return (
    <>
      <Headline title={!l ? "Loading…" : busy ? `Busy: load ${l.one}` : `Quiet: load ${l.one}`} tone={!l ? "neutral" : busy ? "warn" : "good"} updated={load.updatedAt} />
      <Grid cols={3}>
        <Metric label="1 min" value={l?.one ?? "–"} />
        <Metric label="5 min" value={l?.five ?? "–"} />
        <Metric label="15 min" value={l?.fifteen ?? "–"} />
      </Grid>
      <Card title="Load (1 min), last 30 min">
        <LineChart series={{ name: "load", data: history.map((h) => h.one) }} labels={history.map((h) => new Date(h.at).toTimeString().slice(0, 5))} area />
      </Card>
      {load.error && <Card tone="bad" title="Last refresh failed">{load.error}</Card>}
    </>
  );
}
