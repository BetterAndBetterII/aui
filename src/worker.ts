// One process per page: imports the page module, runs its data sources, re-renders on change,
// and talks to the server over IPC.
import { plugin } from "bun";
import { dirname, resolve, basename } from "node:path";
import * as api from "./index";
import * as jsxRuntime from "./jsx-runtime";
import { hub } from "./runtime";
import { setLang, setTz } from "./i18n";
import { normalize, html as toHtml, innerHtml, diff, ROOT_CLASS, ROOT_CLASS_WIDE, SHELL_CLASSES, type NEl, type HandlerInfo } from "./render";
import { Css } from "./css";
import { h } from "./jsx";
import { paths } from "./home";
import { actionScope, setToastSink, type ToastMsg } from "./feedback";

const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
/** `export const theme = { accent: "#7c3aed", radius: 8, dark: { accent: "#a78bfa" } }` → CSS variables. */
export function themeCss(theme: any): string {
  if (!theme || typeof theme !== "object") return "";
  const vars = (t: any) => {
    const out: string[] = [];
    for (const [k, v] of Object.entries(t)) {
      if (k === "dark" || v == null) continue;
      if (k === "radius") {
        out.push(`--aui-radius-ctl:${Number(v)}px`, `--aui-radius-card:${Number(v) + 6}px`);
        continue;
      }
      if (k === "font") {
        out.push(`--font-sans:${v}`);
        continue;
      }
      out.push(`--aui-${kebab(k)}:${v}`);
    }
    if (t.accent && !t.accentInk) out.push(`--aui-accent-ink:${t.accent}`);
    if (t.accent && !t.accentSoft) out.push(`--aui-accent-soft:color-mix(in oklab, ${t.accent} 14%, var(--aui-card))`);
    return out.join(";");
  };
  let css = `\n/* page theme */\n:root{${vars(theme)}}`;
  if (theme.dark) css += `\n@media (prefers-color-scheme: dark){:root{${vars(theme.dark)}}}`;
  return css;
}

export function registerAuiModules() {
  plugin({
    name: "aui-virtual-modules",
    setup(b) {
      const mods: [string, any][] = [
        ["aui", api],
        ["aui/jsx-runtime", jsxRuntime],
        ["aui/jsx-dev-runtime", jsxRuntime],
        ["react/jsx-runtime", jsxRuntime],
        ["react/jsx-dev-runtime", jsxRuntime],
      ];
      for (const [id, ns] of mods) b.module(id, () => ({ exports: { ...ns }, loader: "object" }));
    },
  });
}

export type ToMain =
  | { t: "render"; v: number; html: string; ops: { p: number[]; t: string; h: string }[] | null; css: string | null; title: string; error: string | null; updatedAt: number; tasks: any[] }
  | { t: "tasks"; tasks: any[]; updatedAt: number }
  | { t: "settled" }
  | { t: "actres"; id: number; ok: boolean; error?: string; meta?: { kind: string; name: string; label: string; undoMs?: number }; /** toast(…) calls of the callback meant for the tapping browser */ toasts?: ToastMsg[] }
  | { t: "toast"; toast: ToastMsg; /** only the browser tab with this id; absent = every viewer */ tid?: string }
  | { t: "data"; id: number; data: any }
  | { t: "fatal"; error: string };

export type ToWorker =
  | { t: "act"; id: number; seq: number; v: number; h: string; value?: any; values?: Record<string, any>; /** undo of action #seq */ undoes?: number; /** action name the client meant (resends after re-renders: found by name if the path moved) */ expect?: string; /** browser tab that sent it (toasts go back there) */ tid?: string }
  | { t: "set"; id: number; key: string; value: any; merge?: boolean }
  | { t: "get"; id: number }
  | { t: "del"; id: number; key: string }
  | { t: "refresh"; id: number }
  | { t: "upcfg"; id: number; v: number; h: string; expect?: string };

function send(m: ToMain) {
  process.send?.(m);
}

function errorPanel(title: string, err: unknown) {
  const msg = err instanceof Error ? `${err.message}\n${(err.stack ?? "").split("\n").slice(1, 6).join("\n")}` : String(err);
  return h("div", { class: "rounded-xl border border-bad/40 bg-bad/10 p-4 text-sm text-bad-ink", "data-aui-render-error": "" }, h("div", { class: "font-semibold" }, title), h("pre", { class: "mt-2 whitespace-pre-wrap font-mono text-xs" }, msg));
}

export async function runWorker(file: string, name: string) {
  registerAuiModules();
  const abs = resolve(file);
  hub.baseDir = dirname(abs);
  hub.loadState(process.env.AUI_STATE_FILE || paths.state(name));
  const css = new Css();
  await css.init();
  css.update([...ROOT_CLASS.split(" "), ...ROOT_CLASS_WIDE.split(" "), ...SHELL_CLASSES.split(" ")]);

  let mod: any;
  try {
    mod = await import(abs);
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    console.error(`[aui] failed to load ${abs}: ${m}`);
    send({ t: "fatal", error: `load failed: ${m}` });
    // stay alive briefly so the server can show the error, then exit to trigger restart/backoff
    await Bun.sleep(500);
    process.exit(3);
  }
  const Page = mod.default;
  const title: string = mod.title ?? mod.meta?.title ?? basename(abs).replace(/\.[tj]sx?$/, "");
  setLang(mod.lang);
  setTz(typeof mod.tz === "string" ? mod.tz : undefined);
  const meta = { assets: typeof mod.assets === "string" ? resolve(dirname(abs), mod.assets) : undefined, lang: (mod.lang as string | undefined) ?? "en", icon: mod.icon as string | undefined, description: mod.description as string | undefined, wide: !!mod.wide };
  const extraCss = themeCss(mod.theme) + (typeof mod.css === "string" ? `\n/* page css */\n${mod.css}` : "");
  const withExtra = (c: string | null) => (c == null ? null : c + extraCss);
  const handlerTables = new Map<number, Map<string, HandlerInfo>>();
  let v = 0;
  let prev: NEl | null = null;
  let lastTasks = "";
  let renderTimer: Timer | null = null;
  let lastRender = 0;

  const tasksSnapshot = () => hub.tasks.map((t) => ({ ...t }));
  setToastSink((toast, tid) => send({ t: "toast", toast, ...(tid ? { tid } : {}) }));

  function render() {
    renderTimer = null;
    lastRender = Date.now();
    let tree: any;
    let error: string | null = null;
    try {
      tree = typeof Page === "function" ? h(Page, {}) : Page;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      console.error(`[aui] render error: ${error}`);
      tree = errorPanel("Render error", e);
    }
    const out = normalize(tree, [["id", "aui-root"]]);
    out.root.attrs.push(["data-v", String(v + 1)]);
    out.root.key += `\u0001v`; // version attr differs on purpose; ignore it in diff
    const ops = prev ? diff(prev, out.root) : null;
    const newCss = css.update(out.classes);
    if (ops && !ops.length && newCss == null && !error) {
      // Nothing visible changed (a data source ticked with the same value): keep the version, send nothing.
      // Handler ids are stable, but the callbacks close over this render's values, so swap them in.
      handlerTables.set(v, out.handlers);
      return;
    }
    v++;
    handlerTables.set(v, out.handlers);
    for (const k of handlerTables.keys()) if (k < v - 30) handlerTables.delete(k);
    prev = out.root;
    const tasks = tasksSnapshot();
    lastTasks = JSON.stringify(tasks);
    send({ t: "render", v, html: innerHtml(out.root), ops, css: withExtra(v === 1 ? css.css : newCss), title, error, updatedAt: hub.updatedAt, tasks, ...meta } as any);
  }
  function schedule() {
    if (renderTimer) return;
    const wait = Math.max(16, 150 - (Date.now() - lastRender));
    renderTimer = setTimeout(render, wait);
  }
  hub.listeners.add(schedule);

  setInterval(() => {
    const s = JSON.stringify(tasksSnapshot());
    if (s !== lastTasks) {
      lastTasks = s;
      send({ t: "tasks", tasks: JSON.parse(s), updatedAt: hub.updatedAt });
    }
  }, 2000);

  // the undo handler that belongs to each action that ran (seq → handler): an undo finds it even if the page
  // re-rendered in between (menus cloned at open time, items that moved or disappeared)
  const undoOf = new Map<number, any>();
  process.on("message", async (m: ToWorker) => {
    if (m.t === "act") {
      const table = handlerTables.get(m.v) ?? handlerTables.get(v);
      let hid: string | undefined = m.h;
      let hd = m.undoes != null ? undoOf.get(m.undoes) : undefined;
      if (hd) hid = undefined;
      else hd = table?.get(m.h);
      if (!hd || (m.expect && hd.name !== m.expect && !(m.undoes != null && undoOf.has(m.undoes)))) {
        if (m.expect && hd?.name !== m.expect) {
          // queued / resent taps name the action they meant: if the page moved it, use the handler with that name now
          hd = undefined;
          for (const [k, x] of handlerTables.get(v)?.entries() ?? []) if (x.name === m.expect && (!m.undoes || x.kind === "undo")) (hd = x), (hid = k);
        }
      }
      const tbl = hid ? (table?.get(hid) === hd ? table : handlerTables.get(v)) : undefined;
      if (hd && hid && tbl && m.undoes == null) {
        const u = tbl.get(hid.slice(0, -1) + "u");
        if (u && u.kind === "undo") {
          undoOf.set(m.seq, u);
          if (undoOf.size > 300) undoOf.delete(undoOf.keys().next().value!);
        }
      }
      if (!hd) return send({ t: "actres", id: m.id, ok: false, error: "This control is stale; the page has changed. Try again." });
      const meta = { kind: hd.kind, name: hd.name, label: hd.label, ...(hd.undoMs ? { undoMs: hd.undoMs } : {}) };
      // toast() inside the callback (also after an await) knows which browser tapped
      const scope = { tid: typeof m.tid === "string" ? m.tid : undefined, toasts: [] as ToastMsg[], done: false };
      const toasts = () => (scope.toasts.length ? { toasts: scope.toasts } : {});
      try {
        const fn = hd.fn;
        await actionScope.run(scope, () => Promise.race([Promise.resolve().then(() => fn({ value: m.value, values: m.values, seq: m.seq, ...(m.undoes != null ? { undoes: m.undoes } : {}) })), Bun.sleep(120_000).then(() => Promise.reject(new Error("callback timed out after 120s")))]));
        send({ t: "actres", id: m.id, ok: true, meta, ...toasts() });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.error(`[aui] callback ${hd.name} failed: ${msg}`);
        send({ t: "actres", id: m.id, ok: false, error: msg, meta, ...toasts() });
      } finally {
        // timers / source refreshes the callback started keep this async context: from now on they are not "this tap"
        scope.done = true;
      }
      // a person is waiting for this one: render now instead of waiting out the 150 ms throttle
      if (renderTimer) clearTimeout(renderTimer);
      render();
    } else if (m.t === "set") {
      if (m.merge && typeof hub.stateData[m.key] === "object" && hub.stateData[m.key] && typeof m.value === "object") hub.stateData[m.key] = { ...hub.stateData[m.key], ...m.value };
      else hub.stateData[m.key] = m.value;
      hub.saveState();
      hub.changed();
      send({ t: "data", id: m.id, data: { ok: true } });
    } else if (m.t === "del") {
      const had = m.key in hub.stateData;
      delete hub.stateData[m.key];
      hub.saveState();
      hub.changed();
      send({ t: "data", id: m.id, data: { ok: true, deleted: had } });
    } else if (m.t === "get") {
      // current values, including defaults of state() keys that were never written
      const st: Record<string, any> = { ...hub.stateData };
      for (const [k, s] of hub.states) st[k] = s.value;
      send({ t: "data", id: m.id, data: { state: st, tasks: tasksSnapshot(), title, v, updatedAt: hub.updatedAt } });
    } else if (m.t === "upcfg") {
      // an <Upload>'s limits (media.tsx), asked by the server before it accepts any file for handler h
      let hd = (handlerTables.get(m.v) ?? handlerTables.get(v))?.get(m.h);
      if (m.expect && hd?.name !== m.expect) {
        hd = undefined;
        for (const x of handlerTables.get(v)?.values() ?? []) if (x.name === m.expect && (x.fn as any).__auiUpload) hd = x;
      }
      send({ t: "data", id: m.id, data: { limits: (hd?.fn as any)?.__auiUpload ?? null } });
    } else if (m.t === "refresh") {
      await Promise.allSettled(hub.refreshers.map((r) => r()));
      schedule();
      send({ t: "data", id: m.id, data: { ok: true } });
    }
  });

  const shutdown = () => {
    hub.stopAll();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  process.on("disconnect", shutdown);

  render();
  const settle = Promise.race([Promise.allSettled([...hub.pending]), Bun.sleep(Number(process.env.AUI_SETTLE_MS || 15000))]);
  settle.then(() => {
    if (renderTimer) {
      clearTimeout(renderTimer);
      render();
    }
    send({ t: "settled" });
  });
}

void toHtml;
