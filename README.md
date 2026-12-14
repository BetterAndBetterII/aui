# aui — Agent → human pages

[中文](README.zh-CN.md)

**aui** lets an AI Agent write a small TSX file that becomes a live web page for a person.
The page runs **on the server**, keeps its own data fresh after the Agent has left, and sends the person's taps,
choices and form input back to callbacks in the same file — and into an action log the Agent can wait on.

```tsx
import { Headline, Grid, Metric, Decision, every, sh, state } from "aui";

export const title = "Release";

const tests = every("2m", async () => JSON.parse(await sh("cat ci/last-run.json")));   // data source in code
const pick = state<{ value: string } | null>("ship", null);                            // persistent, settable from outside

export default function Page() {
  const t = tests.value;
  return (
    <>
      <Headline title={t?.failed ? `${t.failed} tests failing` : "Ready to ship"} tone={t?.failed ? "bad" : "good"} updated={tests.updatedAt} />
      <Grid cols={2}>
        <Metric label="Passed" value={t?.passed ?? "–"} />
        <Metric label="Failed" value={t?.failed ?? "–"} tone={t?.failed ? "bad" : "good"} />
      </Grid>
      <Decision id="ship" title="Ship v2.3 today?" options={["Ship", "Wait"]} chosen={pick.value}
        onPick={(value) => pick.set({ value })} />
    </>
  );
}
```
```sh
aui serve pages/                     # page lives at http://<host>:7790/p/release
aui wait --page release --name ship  # Agent blocks until the person decides → {"value":"Ship",...}
```

## Why

- **Code, not config.** Pages are TypeScript + JSX. Data sources (`every`, `watch`, `tail`, `exec`, `state`) are function calls, so anything Bun can do — `fetch`, files, child processes — is a data source.
- **Server-rendered, no client state.** When data changes the server re-runs the page function, diffs the tree, and pushes only the changed subtrees over SSE; a ~10 KB (unminified) client script morphs them into the DOM. Inputs keep focus.
- **Two-way.** `onPress` / `onPick` / `onSubmit` run on the server. Every action is appended to `~/.aui/actions.jsonl`; `aui actions` and `aui wait` read it (human → Agent).
- **One binary.** `bun build --compile` produces a single `aui` executable that contains the runtime, the component library, Tailwind (compiled on the fly, no CDN), TypeScript type checking, and type definitions. Target machines need nothing else (Chrome only for screenshots).
- **Phone-first, light + dark.** Components are designed for 390 px wide screens and follow the OS color scheme.

## What's in the box

- **Components** (all server-rendered; phone-first, light/dark, Chinese or English built-in text via `export const lang`):
  layout (`Headline`, `Section`, `Card`, `Grid`, `Split`, `Disclosure`, `Sheet`), numbers (`Metric`, `Progress`, `Countdown`, `KV`),
  data (`DataTable` — sort / filter / search / pages / row selection with bulk actions / expandable rows, a card list on phones; `Table`, `LineChart`, `BarChart`, `SegmentBar`, `Heatmap`, `Kanban`, `Timeline`, `Log`, `Markdown`),
  calendars (`MonthView` month grid for bills / deadlines with tap-a-day rows, `AgendaView`, `WeekView` with drag-to-slot), maps (`MapView` — OpenStreetMap tiles proxied and cached by the server),
  diagrams (`Graph` with animated diffs between two versions, `ClassDiagram`, `Sequence`), pan/zoom surfaces,
  inputs (`Button`, `Choice`, `Select`, `Switch`, `Combobox` (searchable, thousands of options) / `TagInput`, `DatePicker` / `DateRangePicker` / `TimePicker`, `SearchBar` (instant browser-side filter), `Slider`, `Input`, `Textarea`, `Checkbox`, `Form`, `Decision`, `Steps`, `Draggable`/`DropZone`),
  feedback (`toast()` from server callbacks to the tapping browser or all of them, `Skeleton`, `Spinner`, `<Loaded source>` for a source's first load, `CopyButton` and `copy` on `Code` / `KV`), any lucide `Icon`.
  Pickers open a bottom sheet on phones and a popover on desktop; picking is browser-side, the pick goes to the server callback (and the action log) or into the `Form`. Demo: [`examples/components-batch1-demo.tsx`](examples/components-batch1-demo.tsx).
  Second batch: overlays (`Dialog` — bottom sheet on phones —, `AlertDialog`, `Popover`, `Tooltip`, `HoverCard`), people and media (`Avatar`, `AvatarGroup`, `Image`, `Gallery` with a pinch-zoom lightbox, `Compare` before / after slider, `Upload` — files land in the page's folder and the action log gets their paths),
  code (`CodeBlock` with highlighting / line numbers / fold / copy, `Diff` unified or side by side, `Tree` file tree), status strips (`Tracker`, `BarList`, `CategoryBar`), feeds and numbers (`PullRefresh`, `InfiniteList`, `NumberInput`, `Stepper`),
  agent views (`Trace` run steps / tool calls / timings, `Message` + `MessageList` streaming transcript that sticks to the bottom, `ProgressSteps` release / approval flow).
- **Architecture boards and drill-down reports (v0.4)**: `Board` draws a whiteboard-style diagram from a grid of boxes — fixed colour roles (protagonist / core / existing / direct / to-do / secondary, light and dark), frames that nest, orthogonal lines that route around boxes with label capsules, junctions and loops, an automatic legend and conclusion — and `lintBoard()` (run by `aui check`) flags slanted lines, overlaps, lines through boxes or titles and crowded text. `BoardDeck` turns several boards into a report: view switch, tap a box to zoom into its sub-board, breadcrumbs / Esc / `#board=` deep links, jump list, 现状 / 目标 / 仅本周变更 layers, zoom / full screen / print / SVG export, a phone outline, and detail drawers. `FlowSheet` is the readable sub-page (steps, role table, conclusion). Demo: [`examples/board-demo.tsx`](examples/board-demo.tsx); `aui new <name> --template brief`.
- **Style overrides in four layers**: theme variables (`export const theme` or `~/.aui/theme.css`), `class` on any component (merged with tailwind-merge — later wins), `classes` for inner parts, and `data-aui` / `data-part` selectors for page CSS (`export const css`).
- **Data from machines aui can't reach**: `POST /api/ingest/<kind>` + `ingest(kind)` in pages; format and a hub collector script in [`docs/INGEST.md`](docs/INGEST.md) and [`hub/`](hub).
- **Agent loop details**: `aui wait --where project=… --where agent=…`, `--name 'prefix*'`; each record carries the chosen option's label (`valueLabel`).

## Install

Prebuilt single-file binaries for **Linux x64 / arm64** and **macOS arm64 (Apple silicon) / x64 (Intel)** are on
[GitHub Releases](https://github.com/BetterAndBetterII/aui/releases). Nothing else is needed to run pages;
`aui check` / `aui screenshot` take screenshots with a locally installed Chrome or Chromium (`AUI_CHROME` to point at one).

**One line** (downloads the latest release for your OS and CPU, checks its SHA-256, installs to `~/.local/bin/aui`):

```sh
curl -fsSL https://raw.githubusercontent.com/BetterAndBetterII/aui/master/install.sh | sh
# also install the Agent skill (see below):
curl -fsSL https://raw.githubusercontent.com/BetterAndBetterII/aui/master/install.sh | sh -s -- --skill
```

Options: `--version v0.3.0` (a specific release), `--dir DIR` (instead of `~/.local/bin`), `--skill`,
`--skill-dir DIR` (repeatable). Make sure the install dir is on your `PATH`.

**Manual download**: pick `aui-<os>-<arch>` from the [latest release](https://github.com/BetterAndBetterII/aui/releases/latest),
check it against `SHA256SUMS`, make it executable:

```sh
v=v0.3.0; t=linux-x64          # linux-x64 | linux-arm64 | darwin-arm64 | darwin-x64
curl -fLO https://github.com/BetterAndBetterII/aui/releases/download/$v/aui-$t
curl -fLO https://github.com/BetterAndBetterII/aui/releases/download/$v/SHA256SUMS
grep " aui-$t\$" SHA256SUMS | sha256sum -c -      # macOS: shasum -a 256 -c
install -m 755 aui-$t ~/.local/bin/aui
aui version
```

**From source** (needs [Bun](https://bun.sh) ≥ 1.4, which has the built-in type checker `aui check` uses):

```sh
bun install
scripts/build.sh                 # → dist/aui (linux-x64); scripts/build.sh darwin-arm64 linux-arm64 ... for others
install -m 755 dist/aui ~/.local/bin/aui
```

## Quick start

```sh
aui new hello                     # hello.tsx from the dashboard template (+ tsconfig.json for editor types)
aui dev hello.tsx                 # open the printed URL; edit the file, the page updates in place
aui check hello.tsx               # type-check + render once + phone screenshots (light/dark)
aui serve ~/aui-pages             # long-running: every *.tsx in the folder at http://<host>:7790/p/<name>
aui wait --page hello             # from the Agent: block until the person taps something, print it as JSON
```

By default the server listens on `127.0.0.1` and this machine's Tailscale addresses, so a phone on the same tailnet can
open the pages; see [Security model](#security-model).

## Agent skill

`skills/aui` is a skill for coding Agents (Claude Code, Codex and others that read `SKILL.md` folders): how to write
pages, data sources, the phone layout rules, components, charts, decision cards and `aui wait`.

- With the installer: `install.sh --skill` copies it into each agent skills dir that exists — `~/.claude/skills/aui`,
  `~/.codex/skills/aui`, `~/.agents/skills/aui`, `~/.config/claude-code/profiles/*/skills/aui` — or only into
  `--skill-dir DIR` (repeatable). An existing copy is kept as `aui.bak-<time>`.
- By hand: download `aui-skill.tar.gz` from the release and `tar -xzf aui-skill.tar.gz -C ~/.claude/skills`.
- From a checkout: `scripts/link-skill.sh` symlinks the repo's `skills/aui` into those dirs, so Agents always read the
  current version.

## CLI

| Command | |
|---|---|
| `aui new <name> [--template blank\|dashboard\|decisions\|monitor\|brief] [--dir DIR]` | new page from a template (+ `tsconfig.json` for editor types); `brief` = architecture boards with drill-down |
| `aui dev <file\|dir> [--port 7791]` | hot reload, logs in the terminal |
| `aui serve <dir\|file...> [--port 7790] [--host H,...] [--token] [--no-watch]` | host all pages; restarts crashed pages with backoff; reloads changed files |
| `aui check <file...> [--out DIR] [--width 390]` | type-check, render once (waits for first data), headless screenshots light + dark |
| `aui screenshot <page\|url\|file.tsx> [-o out.png] [--dark]` | one screenshot |
| `aui list [--json]` | pages, status, pid, restarts, every background task with last run / last error |
| `aui stop <page>` · `aui stop --server` · `aui start\|restart\|refresh <page>` · `aui logs <page>` | control |
| `aui actions [--page] [--name] [--kind] [--since SEQ] [--json]` | read the action log |
| `aui wait [--page] [--name] [--kind] [--since SEQ] [--timeout 15m]` | block until the next matching action; prints JSON; exit 2 on timeout |
| `aui data set <page> <key> <json\|->` · `aui data get <page> [key]` | push data into `state(key)` from a shell / read page state |

HTTP equivalents: `GET /api/pages`, `POST /api/pages/<p>/data`, `GET /api/actions`, `GET /api/actions/wait`, `POST /api/pages/<p>/stop|start|restart|refresh`.

## Writing pages

See **[skills/aui/SKILL.md](skills/aui/SKILL.md)** — the full guide written for Agents (data sources, interaction,
components, page rules, phone layout and typography, charts, decision cards and the undo window, examples).
Phone-first demo pages for each component family are in [`skills/aui/examples/`](skills/aui/examples).
Complete examples are in [`examples/`](examples):

| Example | Shows |
|---|---|
| [`projects.tsx`](examples/projects.tsx) | git status + recent commits of local repos, `every("2m")` + `sh` |
| [`decisions.tsx`](examples/decisions.tsx) | decision cards, multi-select, form, confirm dialog, `state` + `aui wait` |
| [`machine.tsx`](examples/machine.tsx) | long-running `vmstat -n 2` via `exec`, charts, disks, live journal |
| [`gallery.tsx`](examples/gallery.tsx) | every built-in component on one page |
| [`components-batch2-demo.tsx`](examples/components-batch2-demo.tsx) | the second batch in five tabs: dialogs / popovers / avatars, gallery + lightbox / compare / upload, code / diff / tree, tracker / bar list / steppers / infinite list, agent trace / streaming chat / progress steps |

## Security model

- Listens on `127.0.0.1` and this machine's **Tailscale** addresses only (100.64.0.0/10). `--host` overrides (warns on `0.0.0.0`).
- Optional token: `aui serve --token` generates one into `~/.aui/token` (mode 600, never printed); open a page once with `?token=…` and it becomes an HttpOnly cookie; the CLI sends it as a bearer token. `AUI_TOKEN` also works.
- Pages are **not sandboxed** — they run with the server user's permissions, by design. Only serve pages you (or your Agent) wrote.
- Form fields named like password/secret/token/api key and `type=password` inputs are redacted in the action log.

## How it works

```
 page.tsx ──import──▶ page process (one per page, own process group)
                       ├─ data sources: timers, fs.watch, tail, child processes
                       ├─ on change: Page() → tree → diff vs previous → patch ops + Tailwind CSS for new classes
                       └─ IPC ▲ actions / data set         │ renders
 aui serve (main) ◀────────────┘                            ▼
   ├─ HTTP: shell HTML, /p/<page>/events (SSE), /act, /upload, /api/*
   ├─ actions.jsonl (seq, page, kind, name, value, values, ok)
   └─ restarts crashed page processes (1s → 30s backoff)
 browser: applies patches by child-index path, morphs DOM, forwards click/change/submit
```

## Development

```sh
bun install
bun test                          # unit tests
bun run check                     # type check
scripts/build.sh && bun scripts/e2e.ts dist/aui   # end-to-end: compiled binary + headless Chrome taps
```

CI runs the tests, the type check and a build smoke test on every push and pull request. Pushing a `v*` tag builds the
four binaries, `SHA256SUMS` and `aui-skill.tar.gz` and publishes them as a GitHub Release
([`.github/workflows/release.yml`](.github/workflows/release.yml)); the tag must match `VERSION` in `src/home.ts` and
`package.json`.

## Status

Early (v0.1): APIs may still change between minor versions.

## License

[MIT](LICENSE).
