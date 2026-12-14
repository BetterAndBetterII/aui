---
name: aui
description: Build a live web page for a human with aui — a short TSX file that runs on the server, refreshes its own data (timers, file watches, log tails, long-running commands), and sends the human's clicks/picks/form input back to server callbacks and to an action log the Agent can wait on. Use when you need to show the user a dashboard/status board that stays current after you leave, or need the user to choose/approve/answer something and want to read their answer (`aui wait`). Triggers: "make a page/dashboard for me", "show me X on my phone", "let me pick/approve", "status board", aui.
---

# aui — Agent → human pages

One page = one `.tsx` file. It runs **on the server** (full Bun/Node: `fetch`, `node:fs`, child processes).
Data sources are declared in code, the page re-renders when they change, and the browser gets DOM patches over SSE.
Clicks, choices and forms call functions in the same file on the server, and every action is appended to an
action log that `aui actions` / `aui wait` read. The `aui` binary is self-contained (no npm install).

## When to use

- The human needs to **see** something that keeps changing (repo/CI/machine/queue status) after you stop running → page with `every` / `watch` / `tail` / `exec`.
- The human needs to **decide or answer** and you need the answer → `Decision` / `Choice` / `Form` + `aui wait`.
- Not for: one-off answers (just reply), secrets display, or anything public-facing (pages are for this person, on localhost/tailnet).

## Workflow

```sh
aui new my-page --template dashboard --dir ~/aui-pages   # templates: blank | dashboard | decisions | monitor | brief (architecture boards + drill-down report)
# edit ~/aui-pages/my-page.tsx
aui check ~/aui-pages/my-page.tsx --width 390,1440   # type-check + render once + board lint + phone & desktop screenshots (light/dark); --strict fails on board warnings
aui list                               # is a server running? which pages, tasks, last update
```
- If `aui list` shows a running server that serves `~/aui-pages`, a new/changed file there is picked up automatically (hot reload). URL: `http://<host>:<port>/p/<file-name-without-.tsx>` — `aui list` / `~/.aui/server.json` show the base URLs.
- Otherwise start one detached: `setsid nohup aui serve ~/aui-pages --port 7790 >/dev/null 2>&1 &` (listens on 127.0.0.1 + the tailnet IP only).
- Look at the PNGs `aui check` prints (Read them) before telling the human the page is ready.

## Page anatomy

```tsx
import { Headline, Card, Grid, Metric, every, sh } from "aui";

export const title = "Build status";            // tab + header title

// Data sources: module level, run on the server, keep running when nobody watches.
const builds = every("1m", async () => {          // runs now, then every minute
  const r = await fetch("https://ci.example.com/api/builds?limit=20");
  return (await r.json()) as { id: string; ok: boolean }[];
}, { initial: [] });

export default function Page() {                  // called again whenever any source changes
  const failed = builds.value.filter((b) => !b.ok);
  return (
    <>
      <Headline title={failed.length ? `${failed.length} failing builds` : "All builds green"} tone={failed.length ? "bad" : "good"} updated={builds.updatedAt} />
      <Grid cols={2}>
        <Metric label="Builds" value={builds.value.length} />
        <Metric label="Failing" value={failed.length} tone={failed.length ? "bad" : "good"} />
      </Grid>
      {builds.error && <Card tone="bad" title="Refresh failed">{builds.error}</Card>}
    </>
  );
}
```
Rules: `export default` a function component; no React hooks (no useState/useEffect) — use `state()` and sources;
`class` (not className) with Tailwind classes; the page function must be fast and synchronous (do I/O in sources or callbacks).

## Data sources (import from "aui")

| API | What it does | Read |
|---|---|---|
| `every(interval, fn, {initial, name, timeout})` | run `fn` now and every `"30s" / "5m" / "1h"`; errors are caught and retried next tick | `.value .error .updatedAt .loading .refresh()` |
| `watch(path, parse?)` | re-read a file on change; `parse(text)` (text is undefined if missing) | `.value .error .updatedAt` |
| `tail(path, {keep, map})` | follow a log file like `tail -F` | `.lines .items .last` |
| `exec(cmd, {keep, map, cwd, env})` | long-running command, one item per stdout line, auto-restart with backoff | `.lines .items .last .running .restarts .error` |
| `state(key, initial)` | persistent value (survives restarts), settable from callbacks **and from outside** | `.value .set(v) .update(fn)` |
| `sh(cmd, {cwd, timeout})` | one-shot shell command → stdout (throws on non-zero) | Promise<string> |
| `readJSON(path)` | read JSON file or undefined | — |
| `ingest(kind)` | data pushed to `POST /api/ingest/<kind>` by another machine | `.value[id] .updatedAt` |

`map(line)` returns an item or `undefined` to skip (e.g. headers). Relative paths resolve from the page's directory.
First load: `<Loaded source={repos} skeleton="rows">{(list) => …}</Loaded>` shows a skeleton until the first run, a red card with 重试 if it failed, the last good value + a warning when a later refresh failed (`isFirstLoad(src)` for your own checks).
External push: `aui data set <page> <key> '<json>'` (or `-` for stdin) sets `state(key)` and re-renders;
`POST /api/pages/<page>/data {"key":..,"value":..}` does the same over HTTP.

## Interaction (callbacks run on the server)

```tsx
<Button tone="primary" onPress={() => runs.refresh()}>Refresh</Button>
<Button tone="danger" confirm="Delete 3 old branches?" onPress={async () => { await sh("git branch -D a b c"); }}>Clean up</Button>
<Choice name="env" options={["staging", "prod"]} value={env.value} onPick={(v) => env.set(v)} />          // fires on tap
<Choice name="checks" multiple options={["lint", "tests", "e2e"]} value={checks.value} onPick={(vs) => checks.set(vs)} />
<Select name="owner" options={["ann", "bo"]} value={owner.value} onPick={(v) => owner.set(v)} />
<Combobox name="owner" options={people} value={owner.value} onPick={(v) => owner.set(v)} />               // searchable, thousands of options
<Switch name="alerts" label="新订单提醒" checked={alerts.value} onChange={(on) => alerts.set(on)} />
<DatePicker name="due" value={due.value} onPick={(d) => due.set(d)} />                                      // "YYYY-MM-DD", page tz
<Button onPress={async () => { await save(); toast("已保存", { tone: "good" }); }}>保存</Button>            // toast to the tapping browser
<Form name="feedback" submit="Send" onSubmit={(values) => notes.update((n) => [...n, values])}>
  <Input name="title" label="Title" required />
  <Textarea name="body" label="Details" />
  <Choice name="priority" options={["low", "high"]} value="low" />                                         // no onPick inside forms
  <Checkbox name="notify" label="Notify me" />
  <DateRangePicker name="span" />  <TimePicker name="at" step={15} />  <TagInput name="tags" suggestions={["bug", "ux"]} />
</Form>
<Decision id="deploy-42" title="Deploy build 42 to prod?" note
  options={[{ value: "go", label: "Deploy" }, { value: "wait", label: "Wait until Monday" }]}
  chosen={picks.value["deploy-42"]}
  onPick={(value, note) => picks.update((p) => ({ ...p, ["deploy-42"]: { value, note, at: Date.now() } }))}>
  Tests green, 3 migrations. Rollback takes ~5 min.
</Decision>
```
- Event object (2nd arg / only arg): `{ value, values, seq }`. Form values: `{ [name]: string | string[] }` (Switch / Checkbox: `"on"` or missing; multiple Combobox / TagInput / DateRangePicker: always an array).
- `toast(text, { tone, to, ms })` from any callback shows a short message in the browser that tapped (`to: "all"`: every open browser; outside callbacks — e.g. in `every` — always all). Not logged; render lasting facts on the page.
- Any intrinsic element also accepts `onClick` / `onChange` / `onSubmit` + `action="name"` (log name) + `confirm="…"`.
- Every action is logged: `{seq, ts, page, kind: click|change|submit, name, label, value, values, ok, error}`.
  `name` = Decision `id`, Form `name`, Choice/Input `name`, or the button's `name`/text.
- Fields named like password/secret/token/api_key and `type="password"` inputs are redacted in the log.

## Human → Agent loop

```sh
aui data set decisions queue '[{"id":"db","title":"Run the migration tonight?","options":["Run","Wait"]}]'
aui wait --page decisions --name db --timeout 30m     # blocks; prints the action as one JSON line; exit 2 on timeout
aui actions --page decisions --limit 20                # history (add --json for JSONL, --since SEQ)
aui data get decisions chosen                          # read page state
```
Filter by context: give `Decision` a `context={{ project: "billing", agent: "release-bot" }}` and wait with `aui wait --where project=billing --where agent=release-bot`; `--name 'deploy-*'` matches a prefix.
`aui wait` only returns actions **after** it started (use `--since SEQ` to include earlier ones). It skips actions the page rejected (`ok:false`, e.g. a required note was empty) unless you pass `--where ok=false`, and undoable actions only after their undo window (see "Decision cards and the undo window").
If you'll wait a long time, run it in the background (`run_in_background`) and end your turn instead of polling.
Files: put an `<Upload name="receipts" …>` on the page and `aui wait --page P --name receipts` — the record's `value` lists the saved files (`path` is absolute, under the page's folder).

## Components

Layout: `Headline` (title, tone, updated, icon) · `Section` (title, aside) · `Card` (title, subtitle, aside, tone — bad/warn also tint the outline, icon, footer, pad, scrollKey) · `Grid` (cols, wide=cols from 1024px) · `Split` (main + `side` column on desktop, stacked on phones; `sideFirst` puts side on top on phones) · `Row` · `Stack` · `Divider` · `Disclosure` (summary, aside, icon — closed by default; put details here)
Numbers: `Metric` (label, value, unit, delta, deltaGood, hint, tone, spark, icon) · `Progress` (value, max, label, detail; neutral until ≥75% warn / ≥90% bad, `invert` for "low is bad") · `KV` (items) · `Countdown` (to — live "1h 12m left" / "8m late")
Data: `DataTable` (columns: {key,label,align,render,sortable,sortValue,filter,filterLabel,card:"sub"|"hide"}, rows, rowKey, search, sort, pageSize, paging "more"|"pages", selectable + actions: {label,icon,tone,confirm "{n}",onRun(keys)}, expand(row), onRow / push, loading, empty; `onQuery(q)` + total/page/filters/query = server-side) — the table people work in: browser-side sort / filter / search / pages, bulk actions logged with the picked keys; table ≥ 600 px, card list below (phones) · `Table` (columns: string | {key,label,align,render,hideOnPhone}, rows, dense; plain read-only rows) · `LineChart` (series: {name,data,color}[], labels, min, max, format, area, marks=[{value,label,tone}]) · `BarChart` (data: {label,value,tone,color,hint}[], vertical) · `SegmentBar` (parts: {label,value,color}[] — one whole split into parts, folds to "Other") · `Heatmap` (rows, cols, cells[r][c], color, legend, onPick) · `Sparkline` · `Kanban` (columns: {title, items:{title,meta,tone,tags,href,value,onPress,selected}[], count, more:{label,onPress}}) · `Timeline` (items: {time,title,body,tone}[]; `clock` for absolute times; string times shown as given) · `Log` (lines, height; dims timestamps, colors error/warn lines) · `Markdown` (text)
Calendar: `MonthView` (events: {date "YYYY-MM-DD" | ms, title, value, sub, tone, group, color, icon, id, push}[], groups: {key: {label, color: "s1"…}}, month, today, sum(events), push(e) → [param, id], onPick(day), name, tz) — month grid for **day-based** things (bills, deadlines, expiries): phones 6 × 7 with dots + count + "!" badge for warn/bad, tap a day → its rows under the grid; ‹ › / swipe change month (browser state); desktop shows titles in the days · `AgendaView` (same events; from, days) — the next N days grouped by day, the list version (put both in a `Seg` 月历 / 列表) · `groupByDay(events)` / `dayKey(date, tz)` / `dayTitle(day)` for your own day lists · `WeekView` (days: midnight ms[], events: {start,end,title,sub,color,tone}[], slots: {start,end,label,tone,icon}[] for suggestions, startHour, endHour, onDrop(value, slotStart)) — **hours** of a week (meetings); one day = a day view
Maps: `MapView` (markers: {at:[lat,lon], n, label, tone, color, dim}[], routes: {points:[lat,lon][], color, dashed, dim}[], height) — OpenStreetMap tiles proxied & cached by the server (every tile a page renders is prefetched into ~/.aui/tiles right away, so viewers never wait on the tile server; `AUI_TILE_URL` picks another tile source); coordinates WGS-84 (`gcjToWgs()` converts Amap/Tencent GCJ-02); `distanceKm(a,b)`
Boards (whiteboard architecture, v0.4): `Board` (rows: grid of node ids, nodes: {id,label,kind st|core|plain|green|todo|salmon,shape rounded|database|diamond,lines,num,badge,icon,avatar,drill,detail,href,layers,change}[], edges: {from,to,label,route "loop",junction,both,todo,fromSide,toSide}[], zones: {id,label,nodes,pos}[], conclusion, legend) — diagram-style colours (light + dark), grid-aligned boxes, orthogonal lines with label capsules, junctions, loops, legend; `lintBoard(spec)` (also run by `aui check`) flags slanted lines, overlaps, lines through boxes / titles / labels, crowded text · `BoardDeck` (views, panes: {id,title,board | content,parent}[], details: {id,title,body}[], layers) — report shell: view Seg, tap a box to zoom into its sub-board, breadcrumbs / 返回上层 / Esc / `#board=<id>`, jump list, layer filter (现状 / 目标 / 仅本周变更), zoom / fit / full screen / print / SVG export, phone 画板 / 大纲, detail drawers · `FlowSheet` (tag, title, desc, steps, rows: {label,role,detail,tag,push,href}[], conclusion) — readable sub-page. Read [references/board.md](references/board.md) first.
Diagrams: `Graph` (nodes: {id,label,sub,group,tone,sections,kind}[], edges: {from,to,label,dashed,head}[], dir "LR"|"TB"|"auto" (auto = best fit separately for phone and desktop), highlight ids, diff, run) · `diffGraphs(before, after)` → {nodes, edges, diff} for animated change (bump `run` to replay) · `ClassDiagram` (classes, relations: extends|implements|has|uses) · `Sequence` (participants, messages: {from,to,label,kind:call|return|async}) — all on a `PanZoom` surface (drag, pinch, ctrl+wheel, +/−/fit)
Panels: `Sheet` (open, title, onClose — bottom sheet on phones, right drawer on desktop; use for item details instead of pushing content far below) · `Card scrollKey` (scrolls into view when the key changes, e.g. the selected id)
Status: `Badge` (tone, icon) · `Status` (icon + label) · `Alert` (tone, title, action) · `Empty` (title, icon, children, action) · `Skeleton` (variant text|rows|card|metric|chart|table|block) · `Spinner` (label, block) · `Loaded` (source, skeleton — first-load placeholder) · `Time` (ts → "3m ago", keeps ticking) · `Code` (copy) · `CopyButton` (text, variant icon|button — clipboard in the browser, no request) · `KV` (copy = true | keys) · `Icon` (name = any lucide icon, https://lucide.dev/icons) · `DataSource` (children = where data came from, at, snapshot) — put it inside the page's one `InfoLink`
Input: `Button` (tone primary|secondary|ghost|danger|danger-soft, icon, confirm, danger, size, full) · `Choice` (variant chips|segmented|list, multiple) · `Select` · `Switch` (label, hint, checked, onChange(on), tone) · `Combobox` (options {value,label,hint,group}[], multiple, max, creatable, clearable, required — bottom sheet + search on phones, popover on desktop, filters thousands in the browser) · `TagInput` (suggestions; new tags allowed) · `DatePicker` / `DateRangePicker` (presets 今天/明天/本周/近 7 天…, min, max, page tz) · `TimePicker` (step, min, max) · `SearchBar` (wrap Items / Table / Kanban / DataTable — instant browser-side filter, no request) · `Slider` (value, min, max, step, format, onChange on release) · `Input` · `Textarea` · `Checkbox` · `Form` · `Field` (label, hint, error) · `Decision` (options with hint, primary, confirm, tone; note; onReopen; extra) · `Steps` (guided tour: steps, current, onStep) · `Draggable` (value) + `DropZone` (target, onDrop) — drag on desktop, tap-then-tap on phones; logged as kind "drop"
Overlays: `Dialog` (id, title, description, trigger, footer, size sm|md|lg|xl, open, onClose, closeOnSubmit) — any content in a modal; phones get a bottom sheet, desktop a centred dialog; a form inside closes it when submitted · `DialogTrigger` (for) / `DialogClose` · `AlertDialog` (id, title, description, action, onAction, cancel, onCancel, tone danger|primary|good) — "Delete 3 branches?" with Cancel / action, the action is logged · `Popover` (trigger, title, side, align, width) — tap-to-open rich panel · `Tooltip` (content) — hover on desktop, tap on phones · `HoverCard` (trigger) — person / link preview; open state is browser-only (not logged)
Media: `Avatar` (name, src, size, shape, status online|busy|away|offline, icon, color) — initials on a stable colour when the image is missing or broken · `AvatarGroup` (people, max) — overlapped + "+N" · `Image` (src, alt, caption, ratio, thumb) · `Gallery` (images, cols, max) — tap = full-screen lightbox: pinch / double-tap / wheel zoom, swipe or ← → between pictures, swipe down to close · `Compare` (before, after, labels, initial %) — drag the handle · `Upload` (name, onUpload(files), dir, accept, maxSize, multiple, max, camera, variant zone|button, files) — **files from the human**: saved under the page's folder (`dir`, default `uploads/`, never overwritten), limits checked on the server, logged as kind `change` with `value: [{ name, path, rel, size, type }]`
Code: `CodeBlock` (code, lang, title, highlight [3, "8-10"], start, maxLines fold, wrap, copy) — built-in highlighting for ts/js, py, go, rust, sh, sql, json, yaml, toml, css, html, diff, md, c/java… · `Diff` (patch = `git diff` text, or before + after; mode auto|unified|split) — phones unified, ≥ 760 px side by side, changed words marked · `Tree` (paths or items, selected, onSelect(id), open, selectFolders) — file / outline tree; `treeFromPaths(paths)`
Status strips: `Tracker` (data: {tone, tip}[], title, value, start, end) — uptime blocks per day · `BarList` (data: {name, value, icon, href, color}[], onPick) — ranked rows, bar behind the label · `CategoryBar` (values, colors, labels, marker {value, label, tip}) — ranges + where the value sits
Feeds & numbers: `PullRefresh` (children, onRefresh?, updated) — pull down on phones (desktop: a Refresh button) re-runs every data source of the page, or `onRefresh` · `InfiniteList` (children, onLoadMore, hasMore, height, count, end) — reaching the end runs `onLoadMore` once per batch · `NumberInput` (name, label, value, min, max, step, unit, onChange) — 44 px − / + either side; quick taps settle into one action · `Stepper` — the compact pill for list rows
Agent views: `Trace` (steps: {kind llm|tool|thought|retrieval|agent|web…, title, name, status pending|running|ok|error|skipped|waiting, start, end, ms, input, output, error, tokens, children}[], title) — a run with tool calls, durations (running ones tick), waterfall bars, input / output behind a tap · `Message` (role user|assistant|system|tool, content markdown, name, avatar, time, streaming, error, tool) · `MessageList` (messages, height) — transcript that follows streaming text and new messages while the human is at the bottom · `ProgressSteps` (steps: {title, sub, status, time}[], current, orientation) — release / approval flow position (not the guided-tour `Steps`)
Helpers: `clock(ts, opts)` (page language + tz) · `ago(ts)` · `fmt(n, {digits, unit, compact})` · `bytes(n)` · `ratio(x, y)` → "x / y" · `cx(...classes)` (merges Tailwind classes; later wins) · `seriesColor(i)` · `niceTicks`
Tones: `neutral | good | warn | bad | info | accent`. Theme classes: `bg-page bg-card bg-fill bg-fill-strong text-fg text-fg2 text-fg3 border-hair ring-hair text-accent-ink bg-accent bg-accent-soft text-good-ink bg-good-soft text-warn-ink bg-warn-soft text-bad-ink bg-bad-soft`, series `s1…s8` (`bg-s1`, `var(--aui-s1)`), sizes `text-title text-body text-meta text-tiny text-figure`, radii `rounded-card rounded-ctl`. Dark mode is automatic; `dark:` variants work. Any Tailwind class is compiled on the fly.
Exact props for every component/source: `~/.aui/types/<version>/node_modules/aui/*.d.ts` (extracted by `aui new` / `aui check`; `<version>` = `aui version`). Read those instead of guessing.
Phone-first components (props, examples, phone vs desktop look) — read the one you need before writing: [references/layout.md](references/layout.md) (Tabs, Seg, Push, Stage/Panel, Menu, Swipe, Dock, Lead, Big, Item, MoreLink, InfoLink, SnapTag) · [references/charts.md](references/charts.md) (Gauge, Donut, HBars, VBars, LineChart, Funnel, Treemap, Sankey, Sparkline, tips) · [references/map.md](references/map.md) (MapView, PanZoom, Graph semantic zoom / focus) · [references/deck.md](references/deck.md) (Decision card, Deck, onUndo) · [references/calendar.md](references/calendar.md) (MonthView, AgendaView, groupByDay — bills, deadlines, expiries by day) · [references/inputs.md](references/inputs.md) (Switch, Combobox, TagInput, DatePicker, DateRangePicker, TimePicker, SearchBar) · [references/datatable.md](references/datatable.md) (DataTable: sort / filter / search / pages / bulk actions, phone card view, server mode) · [references/feedback.md](references/feedback.md) (toast, Skeleton, Spinner, Loaded, CopyButton) · [references/overlay.md](references/overlay.md) (Dialog, AlertDialog, Popover, Tooltip, HoverCard) · [references/media.md](references/media.md) (Avatar, Gallery / lightbox, Compare, Upload) · [references/code.md](references/code.md) (CodeBlock, Diff, Tree) · [references/feeds.md](references/feeds.md) (Tracker, BarList, CategoryBar, PullRefresh, InfiniteList, NumberInput, Stepper) · [references/agent.md](references/agent.md) (Trace, Message, MessageList, ProgressSteps) · [references/board.md](references/board.md) (Board, BoardDeck, FlowSheet, lintBoard — whiteboard architecture boards and drill-down reports).

## Phone layout (phone first, desktop follows)

A page is no longer one long scroll. Use this skeleton; desktop reshapes itself:

- **Sections** — outermost `<Tabs tabs={[{ id, label, icon, badge? }]}>` + `<Tab id>`, 3–5 sections (icon + ≤ 4 chars + badge). Phone: bottom tab bar; ≥ 1024 px: left sidebar. **One section = 1–2 phone screens**; more → split into sections, segments, sub-pages or a panel. Badges only count things to act on.
- **Segments inside a section** — `<Seg items>` + `<SegPane id>` (today / 3 days / 7 days). Pure view switch: no `onPick` (browser-only, no request). Needs the server to recompute: give `onPick` (logged).
- **Top of each section** — `<Lead tone>` one-sentence conclusion (22 px); key numbers `<Big>` (32 px).
- **Lists** — `<Items><Item icon title sub right push? /></Items>` + `<MoreLink>全部 N 个</MoreLink>`, 3–5 rows by default.
- **Things on dates** (bills, deadlines, renewals) — `<MonthView events groups sum push>`: the whole month fits a 390 px screen, a tap on a day shows its rows right under the grid (the month stays on screen); list version `<AgendaView>` in a `Seg`. Not a long `Items` list sorted by date, not `WeekView` (hours).
- **Details = sub-page** — `push={[param, id]}` on an Item / Card + `<Push param id title back>`: full-screen push on phones, right drawer on desktop, back returns to the same scroll position, `#machine=<id>` deep-links. Don't put details in a big `Disclosure` far down the page.
- **Explaining a system / a week of work** (architecture, data flow, who does what, roadmap) — `<BoardDeck>` with 2–3 views, `drill` into sub-boards or `FlowSheet` pages, `detail` drawers for evidence and decisions; phones get the outline. Never draw ASCII boxes. See [references/board.md](references/board.md).
- **Picture is the hero** (map, architecture diagram) — `<Stage panel={<Panel detent="peek">…</Panel>} float={…}>`: full-screen view + bottom panel with three detents (peek / half / full, drag to snap); desktop turns the panel into a left column.
- **Buttons** — one solid primary per screen in `<Dock>` (thumb zone, full width); secondary actions as text buttons or "…"; repeated per-row buttons (a "mute" on every row) become `<Swipe>` (swipe left) or `<Menu>` ("…" + long-press / right-click). Dangerous / outward actions get `confirm`.
- **Ask in place** — a yes/no on something destructive: `<AlertDialog>` (bottom sheet on phones); a form or details that shouldn't push the page around: `<Dialog>`; a short explanation of a term: `<Tooltip>`; filters / extra options next to a control: `<Popover>`.
- **Agent at work** — `<ProgressSteps>` for where the flow stands, `<Trace>` for what the agent did (failed steps open by themselves), `<MessageList>` for a transcript the server keeps appending to.
- **Provenance** — one `<InfoLink>` at the bottom of the page or section, not a source line under every card; `<SnapTag>` only on snapshot / stale data.
- **URL deep links** — `/p/<page>#tab=alerts`, `#tab=machines&machine=edge-2`, `#sheet=half`, `#q=<id>`, `#day=2026-12-04` (MonthView `name`). Use them in notifications.

## Where state lives

- `state()` is **shared by every viewer and device, and persistent**: answers, mutes, settings — facts the Agent or other devices must see.
- View position — current tab, segment, open sub-page, panel detent, scroll, map/diagram camera, calendar month / picked day, open dialog / popover / lightbox, folded code, open tree folders, "which card am I on", SearchBar text, DataTable search / sort / filters / page / ticked rows — is **per browser** (URL hash / sessionStorage / localStorage; survives re-renders, not logged). Never put it in `state()` (phone and desktop would fight) and don't write onPick callbacks for it.

## Phone typography spec

- Sizes: body 16 (`text-body`), secondary 14 (`text-meta`), 12 only for timestamps / axes (`text-tiny`), key figures 32 (`text-figure` / `Big`), the top conclusion 22 (`text-title` / `Lead`). **Nothing below 12 px. At most 3 sizes per screen.**
- Words: the top conclusion is one sentence ≤ 20 Chinese characters with at most 1 number; list titles ≤ 18 chars (2-line clamp), subtitles ≤ 24; explanations ≤ 2 lines, longer goes behind "详情 ›".
- Numbers: ≤ 3 per card, ≤ 5–7 important numbers per screen; round them; prefer relative ("↑12% vs yesterday", "above average").
- Charts instead of numbers (see "Choosing a chart"); label only 1–2 values on a chart, the rest on tap.
- Buttons: touch targets ≥ 44 px, ≥ 8 px apart; one primary per screen at the bottom; secondary as text / "…"; confirm dangerous ones.
- Provenance: one "数据说明 ⓘ" per page; snapshot tags only when stale.
- Progressive disclosure: first screen = conclusion + 3–4 key charts / numbers; lists 3–5 rows + "全部 N 个 ›".
- Colour: red / yellow only for things to act on; normal stays uncoloured; never colour alone (add an icon or word). No emoji; icons via `Icon` (lucide).
- Check at 390 px (`aui check --width 390,430,1440`): the main task works without scrolling back and forth, the main button is in the thumb zone, nothing is covered by the tab bar / panel / top bar, no clipped or overlapping text.

## Choosing a chart

| Question | Use | Notes |
|---|---|---|
| Trend (going up or down?) | in a row / card: `Sparkline`; on its own: `LineChart area` | compare with `baseline` ("last week", "average"); `endLabel` labels only the last value |
| Composition (where did it go?) | ≤ 5 parts: `Donut` (centre = the conclusion, e.g. biggest share); more: `HBars` top 5 + "全部 N 个 ›", overview in `Treemap` | > 5 parts fold into "其他" automatically; don't use `SegmentBar` for new pages |
| Ranking (who is biggest?) | `HBars` (top 5) | sort first; `highlight` the first |
| Per day / per hour | `VBars` (stacked by source) | `mark` only 1–2 bars, `current` = today, `baseline` = daily average |
| Status / usage vs a limit | `Gauge` (4 per row in `GaugeRow`); many normal ones fold into `size="mini"`; only good/bad without a value → red/yellow/green dot (`Status`) | page gives `warn` / `bad`; `invert` when low is bad; `mute` when silenced. Never for trends |
| Time distribution (busy when?) | `Heatmap` | `colEvery` for many columns |
| Conversion (how many get to the next step?) | `Funnel` | a step without data gets `pending: "需要新数据"` — never invent a number |
| Flow (from where to where?) | `Sankey` | two columns on phones; short names |

Every chart has tap (phone) / hover (desktop) tips; any element with `data-tip="line 1\nline 2"` gets one. Same meaning = same colour across charts (pass `color`); "其他" is grey. Push new values from the server; charts animate on their own.

## Maps and big diagrams

- Full-screen: `<Stage panel={<Panel …>} float={<ZoomButtons target="x" />}>` with `<MapView fill id="x" controls={false} …>` or `<Graph fill id="x" controls={false} …>`. Conclusions, options and legends go in the panel, not above / below the picture.
- Markers, text and line widths are fixed pixels: zooming a map loads sharper tiles; zooming a diagram spreads boxes apart while text stays 13 / 12 px. Don't enlarge fonts for phones, don't CSS-scale.
- Highlight one: the chosen route without `dim`, the others `dim: true`; diagrams `highlight={ids}`.
- The camera is browser state (a re-render never jumps back). To move it with a guided tour, change `focus={ids}` (diagram) or `fit={points}` (map); it flies only when the value changes. Details like file counts: `subZoom={1.4}`. Taps: `onNode` (diagram), `onPick` on map markers.
- Coordinates are WGS-84; convert Amap/Tencent GCJ-02 with `gcjToWgs()`. Tiles only go through aui's `/_tiles` proxy + cache.

## Decision cards and the undo window

- One question = one `<Decision layout="card">`: `title` one sentence, `cost` = what not answering costs, `since` = 2–3 "while you were away" bullets, `more` = the Agent's original words + links. ≤ 3 options; the recommended one `primary: true` + `why`; others `sub` (≤ 16 chars of consequence). Irreversible: `lock: "花钱收不回"` (always confirmed, red); outward but reversible: `confirm` + `confirmTitle` + `confirmOk` (the action verb).
- Several questions: `<Deck items interludes done empty>` — one queue across projects, one card per screen, a summary card between projects. Keep the whole round in `items` (answered ones `status: "done"`). Link with `deckHref(id)`.
- **If you have a mockup for an option, give it as `preview`** (a small TSX screen built from aui components, or an image URL) — **never draw ASCII art in the question text.**
- The log is unchanged: `submit name=<id> value=<option> values={note, …context}`; `aui wait --name <id>` / `--where project=…` work as before. `value=other` = no option picked, only a note: read `values.note`. Skip / later = `skip:<id>` / `snooze:<id>` (value = when it comes back), no context, so they don't wake Agents waiting on a project.
- **Undo window** — any button / option can take `onUndo` (+ `undoText`, `undoMs`, default 5 s); decision cards have it built in. The human gets a toast with 撤销; undo is logged as `undo:<name>` with `ev.undoes` = the undone seq. **An undoable action reaches `aui wait` only after its window has passed (~6 s); one undone inside the window is never returned.** `aui wait --now` returns immediately (debugging only). `aui actions` lists everything and marks undone ones `UNDONE`.
- Browsers send each action with a `cid`; if the network drops, card answers are queued locally and resent, and the server logs the same `cid` once — no duplicate answers.

## Page exports

```tsx
export const title = "Machines";              // tab + top bar
export const lang = "zh";                     // built-in strings ("推荐", "3 分钟前", "重连中"…); default "en"
export const tz = "Asia/Shanghai";            // time zone for clock(), DataSource, WeekView, MonthView, Time tooltips (server runs in UTC)
export const icon = "server";                 // lucide icon on the index page
export const description = "7 computers, 5 clusters";
export const wide = true;                     // desktop container 1152px (use with Split / Grid wide); phones unchanged
export const theme = { accent: "#7c3aed", radius: 8, dark: { accent: "#a78bfa" } };   // any --aui-* variable (camelCase)
export const css = `[data-aui=metric] [data-part=value] { letter-spacing: -0.03em }`;   // page-scoped CSS
export const assets = "./shots";              // serve this folder at /p/<page>/assets/… (images, downloads)
```

## Changing styles

1. **Theme tokens** — `export const theme = {...}` in a page, or `~/.aui/theme.css` for every page (plain CSS: `:root { --aui-accent: #0f766e }`, can also add `@theme` tokens and classes).
2. **`class` on any component** — merged with tailwind-merge: `<Card class="bg-fill ring-0">` replaces the default background and ring.
3. **`classes` for inner parts** — `<Metric classes={{ value: "text-[40px] text-accent-ink" }} />`; parts: Headline title/icon/body, Card header/title/body/footer, Metric label/value/unit/hint.
4. **Selectors** — every component root has `data-aui="<name>"`, parts have `data-part="<part>"`; target them from `export const css`.

## Data pushed from other machines

Machines the server cannot reach push JSON to `POST /api/ingest/<kind>` (`{source, items: [{id, ...}]}`, optional bearer token); read it with `const m = ingest("machines")` → `m.value[id]`. Format, field lists and a hub collector script: `docs/INGEST.md` in the aui repo (`hub/collect-machines.sh`).

## Rules for pages

1. **Conclusion first.** Start with a `Headline` whose title is the answer ("2 builds failing", "All clear", "1 decision waiting"), with a tone. Details below.
2. **Phone first.** The first screen at 390 px answers the question without scrolling; each tab section is 1–2 screens (see "Phone layout" and "Phone typography spec"). Prefer charts and gauges to rows of numbers. Check `aui check --width 390,430,1440` screenshots.
3. **No secrets on the page or in the log.** Read tokens from env/files inside sources; never render them; don't put them in `state`, option values or action names.
4. **Double-confirm side effects.** Anything that sends a message outside, spends money, deletes, or deploys gets `confirm="…"` (Button / Form / Decision option `confirm`). Say what will happen and how much.
5. **Show freshness, source and failure.** Pass `updated={source.updatedAt}` to `Headline`; end the page with one `<InfoLink>` (it can hold a `<DataSource at={...} snapshot?>where it came from</DataSource>`), and `<SnapTag>` on cards showing stale data; render `source.error` when set. Never let a failed refresh look like good data. Use real data — if only a snapshot exists, say so on the page.
6. **Keep sources cheap and bounded.** Sensible intervals (≥ 10s for network, ≥ 1m for external APIs), `timeout`s, `keep` on streams. Use read-only commands (e.g. `git --no-optional-locks status`).
7. **Details behind a tap.** Problems first; normal items folded into one row (e.g. `Gauge size="mini"` strip) or summarized; details in a `Push` sub-page / `Panel`. Desktop: `Tabs` becomes a sidebar automatically; use `export const wide = true` + `Grid wide` so 1440px screens are used.
8. **Make it answerable.** For questions, use `Decision` with a stable `id`, 2–4 options, the recommended one first (or `primary: true`), and tell the human what happens next.

## CLI

```
aui new <name> [--template blank|dashboard|decisions|monitor|brief] [--dir DIR]
aui dev <file|dir> [--port 7791]        hot reload + logs in terminal
aui serve <dir|file...> [--port 7790] [--host H,...] [--token] [--no-watch]
aui check <file...> [--out DIR] [--width 390] [--no-shot] [--no-types] [--strict]
aui screenshot <page|url|file.tsx> [-o out.png] [--dark] [--width 390]
aui list [--json] | stop <page> | stop --server | start|restart|refresh <page> | logs <page>
aui actions [--page P] [--name N] [--kind K] [--since SEQ] [--json]
aui wait [--page P] [--name N] [--kind K] [--since SEQ] [--timeout 15m]
aui data set <page> <key> <json|-> [--string] [--merge] | aui data get <page> [key] | aui data del <page> <key>
```
Env: `AUI_HOME` (state, logs, actions; default `~/.aui`), `AUI_URL`, `AUI_TOKEN`, `AUI_CHROME` (browser for screenshots).
Pages directory gets a `tsconfig.json` from `aui new`/`aui types` so editors know `"aui"` types.

## Troubleshooting

- `aui check` prints type errors with file:line — fix them; `render FAILED` shows the exception; `task … error` shows a failing source.
- Page shows a red error banner: `aui logs <page>`. A crashing page process is restarted with backoff; `aui list` shows restarts.
- "This control is stale" toast: the page changed between render and tap; tap again.
- Slow sources (kubectl, big scans): `aui check --settle 90000` waits up to 90 s for the first data before screenshots.
- Screenshots need Chrome/Chromium; set `AUI_CHROME=/path/to/chrome` (and `AUI_CHROME_LIBS` for a lib dir) if none is found.

## Full examples

The repo's `examples/` has three complete pages: `projects.tsx` (git repos, `every` + `sh`), `decisions.tsx` (decisions/forms/confirm, `state` + `aui wait`), `machine.tsx` (`exec("vmstat -n 2")` stream, charts, journal log). A compact monitor:

```tsx
import { Headline, Card, Log, Metric, Grid, LineChart, exec } from "aui";

export const title = "Ping";

const ping = exec("ping -i 2 1.1.1.1", {
  keep: 60,
  map: (line) => { const m = / time=([\d.]+) ms/.exec(line); return m ? Number(m[1]) : undefined; },
});

export default function Page() {
  const ms = ping.items;
  const last = ping.last;
  const slow = last != null && last > 100;
  return (
    <>
      <Headline title={last == null ? "No replies yet" : slow ? `Slow: ${last} ms` : `OK: ${last} ms`} tone={last == null ? "bad" : slow ? "warn" : "good"} updated={ping.updatedAt} />
      <Grid cols={2}>
        <Metric label="Latest" value={last ?? "–"} unit="ms" />
        <Metric label="Restarts" value={ping.restarts} />
      </Grid>
      <Card title="Latency (ms)"><LineChart series={{ name: "rtt", data: ms }} min={0} /></Card>
      <Card title="Raw output"><Log lines={ping.lines} height={160} /></Card>
    </>
  );
}
```

Phone-first demo pages to copy structure from (in this skill folder): `examples/board-demo.tsx` (BoardDeck: six board layouts — layered chain, two swim lanes, chain over storage cylinders, systems on rows, parallel sources of truth, phases × modules roadmap with layers — drill-down, a FlowSheet page, detail drawers with a Decision), `examples/components-batch2-demo.tsx` (Dialog, AlertDialog, Popover, Tooltip, HoverCard, Avatar, Gallery + lightbox, Compare, Upload, CodeBlock, Diff, Tree, Tracker, BarList, CategoryBar, PullRefresh, InfiniteList, NumberInput, Stepper, Trace, MessageList, ProgressSteps — five tabs), `examples/layout-demo.tsx` (Tabs, Seg, Push, Stage/Panel, Menu, Swipe, Dock), `examples/charts-demo.tsx` (every chart), `examples/map-demo.tsx` + `routes.json` and `examples/graph-demo.tsx` (full-screen map / diagram with panel and focus camera), `examples/deck-demo.tsx` (decision card flow with previews, undo, later, summary and done cards), `examples/calendar-demo.tsx` (bills and deadlines on a MonthView, 月历 / 列表 Seg with AgendaView, a Push sub-page per bill, onPick). In the aui repo, `examples/components-batch1-demo.tsx` shows toast, Switch, Combobox / TagInput, the date and time pickers (alone and in a Form), DataTable (browser and server mode), Skeleton / Loaded, CopyButton and SearchBar.
