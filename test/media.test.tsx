import { test, expect, afterEach } from "bun:test";
import { mkdtempSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { Avatar, AvatarGroup, Image, Gallery, Compare, Upload, initials, nameSlot, parseSize, acceptOk } from "../src/media";
import { safeFileName, uniquePath, checkFiles, uploadDir } from "../src/upload";
import clientMedia from "../src/client-media.js" with { type: "text" };

const win: any = {};
new Function("window", clientMedia)(win);
const M = win.__auiMediaMath;
const html = (t: any) => innerHtml(normalize(t).root);
afterEach(() => setLang("en"));

test("initials and stable colours", () => {
  expect(initials("Ann Lee")).toBe("AL");
  expect(initials("ann")).toBe("A");
  expect(initials("bo.zhang@example.com")).toBe("BC");
  expect(initials("王小明")).toBe("小明");
  expect(initials("张三")).toBe("张三");
  expect(initials("  ")).toBe("?");
  expect(nameSlot("Ann Lee")).toBe(nameSlot("Ann Lee"));
  expect(nameSlot("Ann Lee")).toBeGreaterThanOrEqual(1);
  expect(nameSlot("Ann Lee")).toBeLessThanOrEqual(8);
});

test("Avatar: initials under the image (browser hides a broken one), status dot with a word, square, icon", () => {
  const h = html(<Avatar name="Ann Lee" src="/a.png" size={40} status="online" />);
  expect(h).toMatch(/^<span data-aui="avatar" class="aui-av" data-shape="circle" style="width:40px;height:40px;--c:var\(--aui-s\d\);font-size:16px" title="Ann Lee" role="img" aria-label="Ann Lee · Online">/);
  expect(h).toContain('<span class="aui-av-ini" aria-hidden="true">AL</span><img class="aui-av-img" src="/a.png" alt="" loading="lazy" decoding="async" data-aui-avatar-img="" data-aui-own="data-broken data-loaded">');
  expect(h).toContain('class="aui-av-st" data-tone="good" title="Online"');
  const sq = html(<Avatar name="bot" icon="bot" shape="square" color="var(--aui-s7)" />);
  expect(sq).toContain('data-shape="square"');
  expect(sq).toContain("--c:var(--aui-s7)");
  expect(sq).toContain("<svg");
  expect(sq).not.toContain("<img");
});

test("AvatarGroup: first `max` faces, then +N listing the rest", () => {
  setLang("zh");
  const people = ["A a", "B b", "C c", "D d", "E e", "F f"].map((name) => ({ name }));
  const h = html(<AvatarGroup people={people} max={4} size={32} />);
  expect((h.match(/data-aui="avatar"/g) ?? []).length).toBe(4);
  expect(h).toContain('style="--s:32px"');
  expect(h).toContain('data-tip="E e\nF f"');
  expect(h).toContain('aria-label="另外 2 人：E e, F f"');
  expect(h).toContain('<span class="aui-av-ini">+2</span>');
});

test("Image and Gallery open the lightbox; Gallery hides tiles past max and says +N", () => {
  const im = html(<Image src="/big.jpg" thumb="/t.jpg" alt="Sea" caption="Sea at 6" ratio="16/9" />);
  expect(im).toContain('<button type="button" class="aui-img-box aui-img-r" style="aspect-ratio:16/9" data-aui-lightbox="" data-src="/big.jpg" data-caption="Sea at 6" aria-label="Open Sea"><img src="/t.jpg"');
  expect(im).toContain('<figcaption class="aui-img-cap">Sea at 6</figcaption>');
  expect(html(<Image src="/x.jpg" zoom={false} />)).not.toContain("data-aui-lightbox");
  const g = html(<Gallery images={["/1.jpg", "/2.jpg", { src: "/3.jpg", caption: "three" }, "/4.jpg", "/5.jpg"]} cols={4} max={3} />);
  expect(g).toContain('data-aui-lightbox-group=""');
  expect(g).toContain("--cols:4;--cols-sm:3");
  expect((g.match(/data-aui-lightbox=""/g) ?? []).length).toBe(5); // all in the lightbox
  expect((g.match(/hidden=""/g) ?? []).length).toBe(2);
  expect(g).toContain('<span class="aui-gal-more">+2</span>');
  expect(g).toContain('data-caption="three"');
  expect(html(<Gallery images={[]} />)).toBe("");
});

test("Compare: both panes, labels, position in --pos (browser-owned style), keyboard range", () => {
  setLang("zh");
  const h = html(<Compare before="/a.png" after="/b.png" initial={30} ratio="16/10" />);
  expect(h).toContain('style="aspect-ratio:16/10;--pos:30%" data-aui-own="style" data-pos="30"');
  expect(h).toContain('<div class="aui-cmp-pane aui-cmp-after"><img src="/b.png" alt="改后"');
  expect(h).toContain('<div class="aui-cmp-pane aui-cmp-before" aria-hidden="true"><img src="/a.png" alt="改前"');
  expect(h).toContain('<input class="aui-cmp-range" type="range" min="0" max="100" step="1" value="30" aria-label="改前 / 改后">');
  expect(html(<Compare before={<b>old</b>} after={<i>new</i>} initial={150} />)).toContain("--pos:100%");
});

test("sizes and accept lists", () => {
  expect(parseSize("10MB")).toBe(10 * 1024 * 1024);
  expect(parseSize("500 kb")).toBe(500 * 1024);
  expect(parseSize(2000)).toBe(2000);
  expect(parseSize(undefined)).toBe(20 * 1024 * 1024);
  expect(() => parseSize("lots")).toThrow();
  expect(acceptOk(["image/*", ".pdf"], "a.JPG", "image/jpeg")).toBe(true);
  expect(acceptOk(["image/*", ".pdf"], "r.PDF", "")).toBe(true);
  expect(acceptOk(["image/*", ".pdf"], "x.exe", "application/octet-stream")).toBe(false);
  expect(acceptOk(["text/csv"], "a.csv", "text/csv")).toBe(true);
  expect(acceptOk(["text/plain"], "a.txt", "text/plain;charset=utf-8")).toBe(true);
  expect(acceptOk([], "anything", "")).toBe(true);
  // the browser's copy agrees
  expect(M.acceptOk("image/*,.pdf", "a.JPG", "image/jpeg")).toBe(true);
  expect(M.acceptOk("image/*,.pdf", "x.exe", "")).toBe(false);
  expect(M.sizeOk(100, 101)).toBe(false);
  expect(M.fmtBytes(1536)).toBe("1.5 KB");
});

test("Upload: limits travel with the handler (server reads them), browser gets the same limits, files list", async () => {
  let got: any[] = [];
  const t = <Upload name="receipts" dir="in/box" accept="image/*,.pdf" maxSize="5MB" multiple max={3} camera onUpload={(f) => (got = f)} files={[{ name: "a.jpg", size: 2048, rel: "in/box/a.jpg", url: "/p/x/assets/a.jpg" }, { name: "b.pdf", size: 10 }]} />;
  const out = normalize(t);
  const h = innerHtml(out.root);
  expect(h).toMatch(/^<div data-aui="upload" class="aui-up" data-variant="zone" data-aui-change="[\d.]+c" data-aui-name="receipts" data-accept="image\/\*,.pdf" data-max-bytes="5242880" data-max-files="3">/);
  expect(h).toContain('<input type="file" class="aui-up-in" accept="image/*,.pdf" multiple="" tabindex="-1">');
  expect(h).toContain('capture="environment"');
  expect(h).toContain("images · PDF · ≤ 5.0 MB · up to 3");
  expect(h).toContain('data-aui-lightbox="" data-src="/p/x/assets/a.jpg"');
  expect(h).toContain("2.0 KB · in/box/a.jpg");
  const hd = [...out.handlers.values()].find((x) => x.name === "receipts")!;
  expect(hd.kind).toBe("change");
  expect((hd.fn as any).__auiUpload).toEqual({ dir: "in/box", accept: ["image/*", ".pdf"], maxBytes: 5 * 1024 * 1024, maxFiles: 3 });
  await hd.fn({ value: [{ name: "a.jpg", path: "/x/a.jpg", rel: "a.jpg", size: 1, type: "image/jpeg" }], seq: 1 });
  expect(got[0].path).toBe("/x/a.jpg");
  // button variant, defaults: one file, 20 MB, "uploads"
  const b = normalize(<Upload variant="button" onUpload={() => {}} />);
  expect(innerHtml(b.root)).toContain('class="aui-up-btn"');
  expect(([...b.handlers.values()][0]!.fn as any).__auiUpload).toEqual({ dir: "uploads", accept: [], maxBytes: 20 * 1024 * 1024, maxFiles: 1 });
});

test("server side: safe names, never overwrite, limits, upload dir stays inside the page folder", () => {
  expect(safeFileName("../../etc/passwd")).toBe("passwd");
  expect(safeFileName("C:\\Users\\me\\photo 1.jpg")).toBe("photo 1.jpg");
  expect(safeFileName(".env")).toBe("env");
  expect(safeFileName('a<b>:"c|?.txt')).toBe("a_b_c_.txt");
  expect(safeFileName("")).toBe("file");
  expect(safeFileName("x".repeat(300) + ".png").length).toBe(120);
  expect(safeFileName("x".repeat(300) + ".png").endsWith(".png")).toBe(true);
  const d = mkdtempSync(join(tmpdir(), "aui-up-"));
  expect(uniquePath(d, "a.jpg")).toBe(join(d, "a.jpg"));
  writeFileSync(join(d, "a.jpg"), "1");
  writeFileSync(join(d, "a-1.jpg"), "1");
  expect(uniquePath(d, "a.jpg")).toBe(join(d, "a-2.jpg"));
  const lim = { dir: "uploads", accept: ["image/*"], maxBytes: 1000, maxFiles: 2 };
  expect(checkFiles([{ name: "a.png", size: 10, type: "image/png" }], lim)).toBeNull();
  expect(checkFiles([{ name: "a.png", size: 2000, type: "image/png" }], lim)).toContain("larger than");
  expect(checkFiles([{ name: "a.exe", size: 10, type: "" }], lim, true)).toContain("不支持");
  expect(checkFiles([1, 2, 3].map((i) => ({ name: `${i}.png`, size: 1, type: "image/png" })), lim)).toContain("at most 2");
  expect(uploadDir("/srv/pages/p.tsx", "uploads")).toBe("/srv/pages/uploads");
  expect(uploadDir("/srv/pages/p.tsx", "")).toBe("/srv/pages/uploads");
  expect(uploadDir("/srv/pages/p.tsx", ".")).toBe("/srv/pages");
  expect(uploadDir("/srv/pages/p.tsx", "../other")).toBeNull();
  expect(uploadDir("/srv/pages/p.tsx", "/tmp")).toBeNull();
  expect(existsSync(d)).toBe(true);
});

test("lightbox pan limits", () => {
  // 400×300 picture centred in a 400×600 stage (oy = 150), zoomed 2×: may pan ±200 px sideways
  expect(M.clampPan(500, 0, 2, 400, 300, 400, 600, 0, 150)).toEqual([0, -150]);
  expect(M.clampPan(-900, 0, 2, 400, 300, 400, 600, 0, 150)).toEqual([-400, -150]);
  // not zoomed: centred
  expect(M.clampPan(30, 30, 1, 400, 300, 400, 600, 0, 150)).toEqual([0, 0]);
});
