import { Headline, Card, Log, Metric, Grid, exec } from "aui";

export const title = "__TITLE__";

// A long-running command; every stdout line arrives here. Restarted automatically if it exits.
const ticks = exec("while true; do date +%T; sleep 2; done", { keep: 50 });

export default function Page() {
  return (
    <>
      <Headline title={ticks.running ? "Streaming" : "Command not running"} tone={ticks.running ? "good" : "bad"} />
      <Grid cols={2}>
        <Metric label="Last line" value={ticks.last ?? "–"} />
        <Metric label="Restarts" value={ticks.restarts} />
      </Grid>
      <Card title="Output">
        <Log lines={ticks.lines} />
      </Card>
    </>
  );
}
