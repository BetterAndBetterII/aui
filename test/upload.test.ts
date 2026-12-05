// Upload end to end: a real server, a page with <Upload>, multipart POST to /p/<page>/upload → file in the page's
// folder, onUpload ran, action log has the saved paths; limits refuse before anything is written.
import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const home = mkdtempSync(join(tmpdir(), "aui-upload-"));
const pages = join(home, "pages");
const port = 17_000 + Math.floor(Math.random() * 2000);
const base = `http://127.0.0.1:${port}`;
let srv: ReturnType<typeof Bun.spawn>;

beforeAll(async () => {
  require("node:fs").mkdirSync(pages);
  writeFileSync(
    join(pages, "up.tsx"),
    `import { Upload, state } from "aui";
const got = state<any[]>("got", []);
export default () => <Upload name="receipt" dir="inbox" accept="image/*,.txt" maxSize="1KB" multiple max={2} onUpload={(files) => { if (files.some((f) => f.name.startsWith("reject"))) throw new Error("no thanks"); got.set([...got.value, ...files.map((f) => f.rel)]); }} />;
`,
  );
  srv = Bun.spawn([process.execPath, resolve(import.meta.dir, "../src/cli.ts"), "serve", pages, "--port", String(port), "--host", "127.0.0.1"], { env: { ...process.env, AUI_HOME: home }, stdout: "ignore", stderr: "ignore" });
  for (let i = 0; i < 100; i++) {
    const r = await fetch(`${base}/p/up/html`).then((r) => r.json()).catch(() => null);
    if (r?.html?.includes("data-aui-change")) break;
    await Bun.sleep(100);
  }
});
afterAll(() => srv?.kill());

async function control() {
  const r = await (await fetch(`${base}/p/up/html`)).json();
  return { h: /data-aui-change="([^"]+)"/.exec(r.html)![1]!, v: String(r.v) };
}
async function send(files: [string, string, string][], extra: Record<string, string> = {}) {
  const { h, v } = await control();
  const fd = new FormData();
  fd.append("h", extra.h ?? h);
  fd.append("v", v);
  fd.append("cid", Math.random().toString(36).slice(2));
  for (const [name, body, type] of files) fd.append("file", new File([body], name, { type }));
  const r = await fetch(`${base}/p/up/upload`, { method: "POST", body: fd });
  return { status: r.status, body: (await r.json()) as any };
}
const actions = () => (existsSync(join(home, "actions.jsonl")) ? readFileSync(join(home, "actions.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

test("saves into the page folder, never overwrites, runs onUpload, logs the paths", async () => {
  const r = await send([["../../notes.txt", "hello", "text/plain"], ["pic.png", "png-bytes", "image/png"]]);
  expect(r.status).toBe(200);
  expect(r.body.ok).toBe(true);
  expect(r.body.files.map((f: any) => f.rel)).toEqual(["inbox/notes.txt", "inbox/pic.png"]);
  expect(readFileSync(join(pages, "inbox", "notes.txt"), "utf8")).toBe("hello");
  const again = await send([["notes.txt", "second", "text/plain"]]);
  expect(again.body.files[0].rel).toBe("inbox/notes-1.txt");
  expect(readFileSync(join(pages, "inbox", "notes.txt"), "utf8")).toBe("hello");
  const st = await (await fetch(`${base}/api/pages/up/data`)).json();
  expect(st.state.got).toEqual(["inbox/notes.txt", "inbox/pic.png", "inbox/notes-1.txt"]);
  const log = actions().filter((a) => a.name === "receipt");
  expect(log).toHaveLength(2);
  expect(log[0].kind).toBe("change");
  expect(log[0].valueLabel).toBe("notes.txt, pic.png");
  expect(log[0].value[0].type).toStartWith("text/plain");
  expect(log[0].value[0]).toMatchObject({ name: "notes.txt", rel: "inbox/notes.txt", size: 5, path: join(pages, "inbox", "notes.txt") });
});

test("limits are enforced on the server before writing: size, type, count, stale control", async () => {
  const before = readdirSync(join(pages, "inbox")).length;
  const big = await send([["big.txt", "x".repeat(2000), "text/plain"]]);
  expect(big.status).toBe(413);
  expect(big.body.error).toContain("larger than");
  const exe = await send([["run.exe", "MZ", "application/octet-stream"]]);
  expect(exe.status).toBe(413);
  expect(exe.body.error).toContain("not accepted");
  const many = await send([["a.txt", "1", "text/plain"], ["b.txt", "2", "text/plain"], ["c.txt", "3", "text/plain"]]);
  expect(many.status).toBe(413);
  const stale = await send([["a.txt", "1", "text/plain"]], { h: "9.9.9c" });
  expect(stale.status).toBe(409);
  expect(readdirSync(join(pages, "inbox")).length).toBe(before);
  // the page refused them (onUpload threw): logged as failed, files removed again
  const no = await send([["reject.txt", "1", "text/plain"]]);
  expect(no.body.ok).toBe(false);
  expect(no.body.error).toContain("no thanks");
  expect(existsSync(join(pages, "inbox", "reject.txt"))).toBe(false);
  expect(actions().some((a) => a.name === "receipt" && a.ok === false)).toBe(true);
});
