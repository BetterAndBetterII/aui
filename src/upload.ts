// POST /p/<page>/upload — files from an <Upload> control (media.tsx). The page process tells us the control's limits
// (directory, accepted types, size, count) before any file is written; files land in the page's directory and then the
// control's onUpload runs as an ordinary action (logged with the saved paths, same cid / undo rules as /act).
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { acceptOk, type UploadLimits, type UploadedFile } from "./media";
import { bytes } from "./components";

/** A file name that is safe to write: no directories, no leading dots, no control / reserved characters. */
export function safeFileName(name: string): string {
  let n = String(name ?? "").split(/[\\/]/).pop() ?? "";
  n = n.normalize("NFC").replace(/[\u0000-\u001f\u007f<>:"|?*]+/g, "_").replace(/^[.\s]+/, "").replace(/\s+$/, "");
  if (n.length > 120) {
    const ext = extname(n).slice(0, 20);
    n = n.slice(0, 120 - ext.length) + ext;
  }
  return n || "file";
}

/** `dir/name`, or `dir/name-1.ext`, `-2`… when taken (uploads never overwrite). */
export function uniquePath(dir: string, name: string): string {
  const ext = extname(name), stem = name.slice(0, name.length - ext.length);
  let p = join(dir, name);
  for (let i = 1; existsSync(p); i++) p = join(dir, `${stem}-${i}${ext}`);
  return p;
}

/** Check files against the control's limits; returns an error message or null. */
export function checkFiles(files: { name: string; size: number; type: string }[], lim: UploadLimits, zh = false): string | null {
  if (files.length > lim.maxFiles) return zh ? `一次最多 ${lim.maxFiles} 个文件` : `at most ${lim.maxFiles} file(s) per upload`;
  for (const f of files) {
    if (f.size > lim.maxBytes) return zh ? `${f.name} 超过 ${bytes(lim.maxBytes)}` : `${f.name} is larger than ${bytes(lim.maxBytes)}`;
    if (!acceptOk(lim.accept, f.name, f.type)) return zh ? `${f.name}：不支持这种文件（${lim.accept.join(", ")}）` : `${f.name}: type not accepted (${lim.accept.join(", ")})`;
  }
  return null;
}

/** Resolve the upload directory; it must be the page's directory or below it. */
export function uploadDir(pageFile: string, dir: string): string | null {
  const base = dirname(resolve(pageFile));
  const d = resolve(base, dir || "uploads");
  return d === base || d.startsWith(base + sep) ? d : null;
}

interface Host {
  name: string;
  file: string;
  lang: string;
  request(msg: any, timeout?: number): Promise<any>;
}

export async function handleUpload(page: Host, req: Request, act: (body: any) => Promise<Response>): Promise<Response> {
  const zh = /^zh/.test(page.lang || "");
  const bad = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return bad("expected multipart/form-data with h, v and file fields");
  }
  const h = String(fd.get("h") ?? ""), v = Number(fd.get("v")), cid = fd.get("cid"), expect = fd.get("expect"), tid = fd.get("tid");
  const files = fd.getAll("file").filter((f): f is File => typeof f !== "string");
  if (!h) return bad("missing h (the control's handler id)");
  if (!files.length) return bad(zh ? "没有收到文件" : "no files");
  const r = await page.request({ t: "upcfg", v, h, expect: typeof expect === "string" ? expect : undefined }, 10_000);
  const lim: UploadLimits | null = r?.data?.limits ?? null;
  if (!lim) return bad(zh ? "上传控件已过期（页面刚更新），请重试" : "This upload control is stale; the page has changed. Try again.", 409);
  const err = checkFiles(files.map((f) => ({ name: f.name, size: f.size, type: f.type })), lim, zh);
  if (err) return bad(err, 413);
  const dir = uploadDir(page.file, lim.dir);
  if (!dir) return bad(`upload dir "${lim.dir}" is outside the page's folder`, 500);
  mkdirSync(dir, { recursive: true });
  const base = dirname(resolve(page.file));
  const saved: UploadedFile[] = [];
  try {
    for (const f of files) {
      const p = uniquePath(dir, safeFileName(f.name));
      await Bun.write(p, f);
      saved.push({ name: basename(f.name), path: p, rel: relative(base, p), size: f.size, type: f.type || "" });
    }
  } catch (e) {
    for (const s of saved) try { unlinkSync(s.path); } catch {}
    return bad(`could not save: ${(e as Error).message}`, 500);
  }
  const res = await (await act({ h, v, cid: typeof cid === "string" ? cid : undefined, expect: typeof expect === "string" ? expect : undefined, tid: typeof tid === "string" ? tid : undefined, value: saved, valueLabel: saved.map((s) => s.name).join(", ") })).json();
  // the page refused them (its onUpload threw) or the control vanished: don't leave the files behind
  if (!res.ok && !res.replay) for (const s of saved) try { unlinkSync(s.path); } catch {}
  return Response.json({ ...res, files: saved });
}
