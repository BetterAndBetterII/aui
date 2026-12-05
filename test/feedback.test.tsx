import { test, expect, describe, afterEach, beforeEach } from "bun:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize, innerHtml, diff } from "../src/render";
import { setLang } from "../src/i18n";
import { Code, KV } from "../src/components";
import { toast, actionScope, setToastSink, Skeleton, Spinner, Loaded, isFirstLoad, CopyButton, type ToastMsg } from "../src/feedback";

const html = (n: any) => innerHtml(normalize(n).root);
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
beforeEach(() => setLang("en"));
afterEach(() => {
  setLang("en");
  setToastSink(null);
});

describe("toast()", () => {
  const capture = () => {
    const sent: [ToastMsg, string | undefined][] = [];
    setToastSink((t, tid) => sent.push([t, tid]));
    return sent;
  };

  test("inside a callback: goes back to the tapping browser (its tab id) and into the /act answer", async () => {
    const sent = capture();
    const scope = { tid: "tab1", toasts: [] as ToastMsg[] };
    await actionScope.run(scope, async () => {
      await Bun.sleep(1); // still known after an await
      toast("Saved", { tone: "good" });
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]![1]).toBe("tab1");
    expect(scope.toasts.map((t) => t.text)).toEqual(["Saved"]);
    const t = scope.toasts[0]!;
    expect(t.tone).toBe("good");
    expect(t.ms).toBe(2600);
    expect(t.svg).toContain("<svg"); // tone icon rendered on the server
    expect(t.k).toMatch(/\w+-\w+-\w+/);
  });

  test("timers a callback started (a source refresh) are not that tap once it answered", async () => {
    const sent = capture();
    const scope = { tid: "tab1", toasts: [] as ToastMsg[], done: false };
    let later: () => void = () => {};
    await actionScope.run(scope, async () => {
      later = () => setTimeout(() => toast("source says hi"), 0) as any;
      later();
    });
    scope.done = true; // what the worker does after answering
    await Bun.sleep(5);
    expect(sent.at(-1)![1]).toBeUndefined(); // to everyone
    expect(scope.toasts).toHaveLength(0); // nothing piles up on the finished tap
  });

  test("to: all, or outside any callback: every viewer; warn / bad stay longer; neutral has no icon", async () => {
    const sent = capture();
    const scope = { tid: "tab1", toasts: [] as ToastMsg[] };
    await actionScope.run(scope, async () => {
      toast("Deployed", { to: "all", tone: "info" });
    });
    expect(scope.toasts).toHaveLength(0);
    expect(sent[0]![1]).toBeUndefined();
    toast("Sync failed", { tone: "bad" });
    toast("plain");
    expect(sent[1]![0].ms).toBe(5000);
    expect(sent[1]![1]).toBeUndefined();
    expect(sent[2]![0].svg).toBeUndefined();
    expect(toast("x", { ms: 10 }).ms).toBe(800); // floor
    expect(toast("x", { icon: "rocket" }).svg).toContain("<svg");
    // an old browser without a tab id: nothing over the live connection, the /act answer still carries it
    const s2 = { toasts: [] as ToastMsg[] };
    const before = sent.length;
    actionScope.run(s2, () => toast("hi"));
    expect(sent.length).toBe(before);
    expect(s2.toasts).toHaveLength(1);
  });

  test("end to end: a callback's toast comes back in the /act answer and over the tapping tab's SSE only", async () => {
    const dir = mkdtempSync(join(tmpdir(), "aui-toast-"));
    const page = join(dir, "t.tsx");
    writeFileSync(page, `import { Button, toast } from "aui";\nexport default () => <Button name="save" onPress={() => toast("已保存", { tone: "good" })}>Save</Button>;\n`);
    const proc = Bun.spawn([process.execPath, join(import.meta.dir, "../src/cli.ts"), "serve", page, "--port", "0", "--host", "127.0.0.1", "--no-watch"], { env: { ...process.env, AUI_HOME: join(dir, "home") }, stdout: "pipe", stderr: "pipe" });
    try {
      let out = "";
      const dec = new TextDecoder();
      const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader();
      while (!/http:\/\/127\.0\.0\.1:\d+/.test(out)) {
        const { value, done } = await reader.read();
        if (done) break;
        out += dec.decode(value);
      }
      const base = /http:\/\/127\.0\.0\.1:\d+/.exec(out)![0] + "/p/t";
      let j: any = {};
      for (let i = 0; i < 50 && !String(j.html ?? "").includes("data-aui-click"); i++) {
        j = await (await fetch(base + "/html")).json().catch(() => ({}));
        if (!String(j.html ?? "").includes("data-aui-click")) await Bun.sleep(100);
      }
      const h = /data-aui-click="([^"]+)"/.exec(j.html)![1];
      // two viewers: the tapping tab and another one
      const listen = (tid: string) => {
        const ctl = new AbortController();
        const got: string[] = [];
        fetch(`${base}/events?tid=${tid}`, { signal: ctl.signal })
          .then(async (r) => {
            const rd = r.body!.getReader();
            for (;;) {
              const { value, done } = await rd.read();
              if (done) break;
              got.push(dec.decode(value));
            }
          })
          .catch(() => {});
        return { got, stop: () => ctl.abort() };
      };
      const me = listen("tapper"), other = listen("other");
      await Bun.sleep(300);
      const res: any = await (await fetch(base + "/act", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ h, v: j.v, tid: "tapper", cid: "c1" }) })).json();
      expect(res.ok).toBe(true);
      expect(res.toasts?.[0]?.text).toBe("已保存");
      await Bun.sleep(300);
      me.stop();
      other.stop();
      expect(me.got.join("")).toContain("event: toast");
      expect(me.got.join("")).toContain("已保存");
      expect(other.got.join("")).not.toContain("event: toast");
    } finally {
      proc.kill();
      await proc.exited;
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("Skeleton / Spinner", () => {
  test("variants draw the shape of what is coming, as a busy status", () => {
    const rows = html(<Skeleton variant="rows" rows={3} />);
    expect(rows).toContain('data-aui="skeleton" data-variant="rows"');
    expect(rows).toContain('role="status" aria-busy="true"');
    expect(rows).toContain('<span class="sr-only">Loading</span>');
    expect(count(rows, /min-h-14/g)).toBe(3);
    expect(count(html(<Skeleton lines={4} />), /aui-skel/g)).toBe(4);
    expect(count(html(<Skeleton variant="table" rows={5} />), /h-\[52px\]/g)).toBe(5);
    expect(html(<Skeleton variant="chart" height={100} />)).toContain("height:92px"); // tallest bar = 92 % of 100
    expect(html(<Skeleton variant="block" height={80} width="50%" />)).toContain("height:80px;width:50%");
    for (const v of ["card", "metric"] as const) expect(html(<Skeleton variant={v} />)).toContain(`data-variant="${v}"`);
    setLang("zh");
    expect(html(<Skeleton />)).toContain(">加载中<");
  });

  test("Spinner: spinning icon, optional word, block form", () => {
    const s = html(<Spinner label="Syncing" />);
    expect(s).toContain('class="icon spin"');
    expect(s).toContain("Syncing");
    expect(html(<Spinner block />)).toContain("justify-center py-6");
    expect(html(<Spinner tone="bad" />)).toContain("text-bad-ink");
  });
});

describe("<Loaded> — a source's first load", () => {
  const src = (o: any) => ({ value: [] as string[], loading: false, ...o });
  const view = (s: any, extra: any = {}) => html(
    <Loaded source={s} skeleton="rows" rows={2} {...extra}>
      {(list: string[]) => <ul>{list.map((x) => <li>{x}</li>)}</ul>}
    </Loaded>,
  );
  test("skeleton until the first run, then the content", () => {
    expect(isFirstLoad(src({ loading: true }))).toBe(true);
    expect(view(src({ loading: true }))).toContain('data-variant="rows"');
    expect(view(src({ loading: true }), { skeleton: <Spinner block /> })).toContain("spin");
    const done = view(src({ value: ["a", "b"], updatedAt: 1 }));
    expect(done).toBe("<ul><li>a</li><li>b</li></ul>");
    expect(isFirstLoad(src({ updatedAt: 1 }))).toBe(false);
    // line sources (tail / exec) have items instead of value
    expect(html(<Loaded source={{ items: ["x"], updatedAt: 1 }}>{(xs: string[]) => xs.join()}</Loaded>)).toBe("x");
  });
  test("first run failed: a red card with 重试 (a server action that refreshes the source)", () => {
    let refreshed = 0;
    const s = src({ error: "HTTP 502", refresh: async () => void refreshed++ });
    expect(isFirstLoad(s)).toBe(false);
    const out = normalize(
      <Loaded source={s} skeleton="rows">
        {(list: string[]) => list.join()}
      </Loaded>,
    );
    const h = innerHtml(out.root);
    expect(h).toContain('data-aui="alert"');
    expect(h).toContain("HTTP 502");
    const retry = [...out.handlers.values()].find((x) => x.name === "retry")!;
    retry.fn({ seq: 1 });
    expect(refreshed).toBe(1);
  });
  test("a later refresh failed: the last good value with a warning above it", () => {
    const h = view(src({ value: ["a"], updatedAt: 1, error: "timeout" }));
    expect(h).toContain("Refresh failed");
    expect(h).toContain("<li>a</li>");
    expect(view(src({ value: ["a"], updatedAt: 1, error: "timeout" }), { stale: false })).toBe("<ul><li>a</li></ul>");
  });
});

describe("CopyButton, Code copy, KV copy", () => {
  test("copies `text`, or the element right before it; no server action unless onCopy", () => {
    const a = normalize(<CopyButton text="abc" />);
    const h = innerHtml(a.root);
    expect(h).toContain('data-aui-copy="abc"');
    expect(h).toContain('aria-label="Copy"');
    expect(h).toContain('data-done="Copied"');
    expect(a.handlers.size).toBe(0);
    expect(html(<CopyButton />)).toContain('data-aui-copy-prev=""');
    const b = normalize(<CopyButton text="x" variant="button" label="Copy id" onCopy={() => {}} name="copy-id" />);
    expect(innerHtml(b.root)).toContain('<span class="aui-copy-t">Copy id</span>');
    expect([...b.handlers.values()][0]!.name).toBe("copy-id");
    setLang("zh");
    expect(html(<CopyButton text="x" />)).toContain('aria-label="复制"');
  });
  test("Code copy / KV copy", () => {
    expect(html(<Code>npm i</Code>)).toBe('<code class="rounded-md bg-fill px-1.5 py-0.5 font-mono text-[0.86em]">npm i</code>');
    const c = html(<Code copy>npm i</Code>);
    expect(c).toContain('data-aui="code"');
    expect(c).toContain("data-aui-copy-prev");
    expect(html(<Code copy="npm install aui">npm i</Code>)).toContain('data-aui-copy="npm install aui"');
    const kv = html(<KV items={{ Host: "a.example", Port: 443, Note: <b>x</b> }} copy={["Host", "Note"]} />);
    expect(count(kv, /data-aui="copy"/g)).toBe(2);
    expect(kv).toContain('data-aui-copy="a.example"');
    expect(kv).toContain("data-aui-copy-prev"); // Note is markup: copy its text in the browser
    expect(count(html(<KV items={[["a", "1"], ["b", "2"]]} copy />), /data-aui="copy"/g)).toBe(2);
    expect(html(<KV items={[["a", "1"]]} />)).not.toContain("copy");
  });
  test("renders are stable (no ids that change every render)", () => {
    const v = () => <div><CopyButton text="a" /><Skeleton variant="rows" /><Spinner /></div>;
    expect(diff(normalize(v()).root, normalize(v()).root)).toEqual([]);
  });
});
