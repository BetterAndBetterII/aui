// Project overview: git status and recent commits of local repos, refreshed every 2 minutes.
import { Headline, Section, Card, Grid, Metric, Table, Timeline, Badge, Status, Button, Time, every, sh } from "aui";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const title = "Projects";

// Which repos to show: every git repo one level below these folders. Override with AUI_PROJECT_ROOTS (colon-separated)
// or a file $AUI_HOME/projects-roots (default ~/.aui/projects-roots, one folder per line).
const rootsFile = join(process.env.AUI_HOME || join(homedir(), ".aui"), "projects-roots");
const ROOTS = (
  process.env.AUI_PROJECT_ROOTS?.split(":") ??
  (existsSync(rootsFile) ? readFileSync(rootsFile, "utf8").split("\n") : ["~/workspace", "~/code", "~/src", "~/projects"])
)
  .map((r) => r.trim())
  .filter((r) => r && !r.startsWith("#"))
  .map((r) => r.replace(/^~(?=\/|$)/, homedir()));

interface Repo {
  name: string;
  path: string;
  branch: string;
  dirty: number;
  ahead: number;
  behind: number;
  upstream: boolean;
  last?: { hash: string; subject: string; author: string; at: number };
  commits7d: number;
  error?: string;
}

// read-only git: --no-optional-locks keeps `git status` from touching the index
const git = (path: string, args: string) => sh(`git --no-optional-locks -C '${path}' ${args}`, { timeout: "20s" });

async function scan(): Promise<Repo[]> {
  const paths = ROOTS.filter(existsSync).flatMap((root) =>
    readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(root, d.name, ".git")))
      .map((d) => join(root, d.name)),
  );
  return Promise.all(
    paths.map(async (path): Promise<Repo> => {
      const name = path.replace(homedir(), "~");
      try {
        const [branch, status, last, count] = await Promise.all([
          git(path, "rev-parse --abbrev-ref HEAD").catch(() => "?"),
          git(path, "status --porcelain=v2 --branch"),
          git(path, "log -1 --format=%h%x1f%s%x1f%an%x1f%ct").catch(() => ""),
          git(path, "rev-list --count --since=7.days HEAD").catch(() => "0"),
        ]);
        const ab = /# branch\.ab \+(\d+) -(\d+)/.exec(status);
        const [hash, subject, author, ct] = last.split("\x1f");
        return {
          name,
          path,
          branch,
          dirty: status.split("\n").filter((l) => l && !l.startsWith("#")).length,
          ahead: ab ? +ab[1] : 0,
          behind: ab ? +ab[2] : 0,
          upstream: !!ab,
          last: hash ? { hash, subject, author, at: +ct * 1000 } : undefined,
          commits7d: +count || 0,
        };
      } catch (e) {
        return { name, path, branch: "?", dirty: 0, ahead: 0, behind: 0, upstream: false, commits7d: 0, error: (e as Error).message };
      }
    }),
  );
}

const repos = every("2m", scan, { name: "git-scan", initial: [] as Repo[] });

// newest commits across all repos; waits for the first scan so it has repo paths
const recentLog = every("2m", async function recentCommits() {
  if (!repos.value.length) await repos.refresh();
  const all = await Promise.all(
    repos.value.map(async (r) => {
      const out = await git(r.path, "log -8 --format=%h%x1f%s%x1f%ct").catch(() => "");
      return out.split("\n").filter(Boolean).map((l) => {
        const [hash, subject, ct] = l.split("\x1f");
        return { repo: r.name, hash, subject, at: +ct * 1000 };
      });
    }),
  );
  return all.flat().sort((a, b) => b.at - a.at).slice(0, 12);
}, { initial: [] });

export default function Page() {
  const rs = [...repos.value].sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
  const dirty = rs.filter((r) => r.dirty > 0);
  const unpushed = rs.filter((r) => r.ahead > 0);
  const active = rs.filter((r) => r.commits7d > 0);
  const headline = !rs.length
    ? "Scanning repositories…"
    : dirty.length || unpushed.length
      ? `${dirty.length} repo(s) with uncommitted changes, ${unpushed.length} with unpushed commits`
      : `All ${rs.length} repos clean`;
  return (
    <>
      <Headline title={headline} tone={!rs.length ? "neutral" : dirty.length || unpushed.length ? "warn" : "good"} updated={repos.updatedAt}>
        {rs.length > 0 && `${active.length} of ${rs.length} repos had commits in the last 7 days.`}
      </Headline>
      <Grid cols={3}>
        <Metric label="Repos" value={rs.length} />
        <Metric label="Uncommitted" value={dirty.length} tone={dirty.length ? "warn" : "good"} />
        <Metric label="Unpushed" value={unpushed.length} tone={unpushed.length ? "warn" : "good"} />
      </Grid>

      <Section title="Repositories" aside={<Button size="sm" tone="ghost" onPress={() => repos.refresh().then(() => recentLog.refresh())}>Refresh now</Button>}>
        <Card pad={false}>
          <div class="px-4 py-1">
            <Table
              columns={[
                { key: "name", label: "Repo", render: (r: Repo) => (
                  <div class="min-w-0">
                    <div class="font-medium">{r.name.split("/").pop()}</div>
                    <div class="text-xs text-muted">{r.branch}{r.last ? <> · <Time ts={r.last.at} /></> : null}</div>
                  </div>
                ) },
                { key: "state", label: "State", render: (r: Repo) => (
                  <div class="flex flex-wrap gap-1">
                    {r.error ? <Badge tone="bad">error</Badge> : r.dirty ? <Badge tone="warn">{r.dirty} changed</Badge> : <Badge tone="good">clean</Badge>}
                    {r.ahead > 0 && <Badge tone="warn">↑{r.ahead}</Badge>}
                    {r.behind > 0 && <Badge tone="info">↓{r.behind}</Badge>}
                    {!r.upstream && <Badge>no upstream</Badge>}
                  </div>
                ) },
                { key: "commits7d", label: "7d", align: "right" },
              ]}
              rows={rs}
              empty="No repositories found"
            />
          </div>
        </Card>
      </Section>

      <Section title="Latest commits">
        <Card>
          <Timeline items={recentLog.value.map((c) => ({ time: c.at, title: c.subject, body: `${c.repo.split("/").pop()} · ${c.hash}` }))} empty="No commits yet" />
        </Card>
      </Section>
      {repos.error && <Card tone="bad" title="Scan failed">{repos.error}</Card>}
    </>
  );
}
