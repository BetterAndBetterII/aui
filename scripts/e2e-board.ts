// End-to-end test of <BoardDeck> in headless Chrome: real taps on board boxes (drill with zoom, detail drawer), Esc /
// back / #hash deep links, the jump list, layers, outline mode, tools panel, full screen and SVG export, on phone and
// desktop widths. With --shots DIR it also saves screenshots of every state (light + dark) for a visual check.
//   bun scripts/e2e-board.ts [path/to/aui | dev] [--page examples/board-demo.tsx] [--shots DIR] [--port 7898]
import { mkdtempSync, mkdirSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { launch } from "../src/shot";

const argv = process.argv.slice(2);
const opt = (k: string, d?: string) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const binArg = argv[0] && !argv[0].startsWith("--") ? argv[0] : "dist/aui";
const cmd = binArg === "dev" ? [process.execPath, resolve(import.meta.dir, "../src/cli.ts")] : [resolve(binArg)];
const pageFile = resolve(opt("--page", join(import.meta.dir, "../examples/board-demo.tsx"))!);
const shots = opt("--shots");
const port = Number(opt("--port", "7898"));
const home = mkdtempSync(join(tmpdir(), "aui-e2e-board-"));
const pages = join(home, "pages");
mkdirSync(pages);
copyFileSync(pageFile, join(pages, basename(pageFile)));
const name = basename(pageFile).replace(/\.tsx$/, "");
const env = { ...process.env, AUI_HOME: home };
let failures = 0;
const ok = (cond: any, msg: string) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`);
  if (!cond) failures++;
};

const server = Bun.spawn([...cmd, "serve", pages, "--port", String(port), "--host", "127.0.0.1"], { env, stdout: "ignore", stderr: "inherit" });
for (let i = 0; i < 80; i++) {
  if (await fetch(`http://127.0.0.1:${port}/healthz`).then((r) => r.ok).catch(() => false)) break;
  await Bun.sleep(200);
}
const url = `http://127.0.0.1:${port}/p/${name}`;
const b = await launch();
const ev = <T = any>(js: string) => b.eval<T>(js);
const cur = () => ev<string>(`document.querySelector('.bd-deck').__cur`);
const hash = () => ev<string>(`location.hash`);
/** tap the middle of an element (box in a board, button …) with a real mouse press */
const tap = async (selector: string, wait = 650) => {
  const r = await ev<{ x: number; y: number } | null>(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; if (!el.closest(".aui-pz")) el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
  if (!r) throw new Error(`nothing visible at ${selector}`);
  for (const type of ["mousePressed", "mouseReleased"]) await b.cmd("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
  await Bun.sleep(wait);
};
const key = async (k: string) => {
  await b.cmd("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: k === "Escape" ? 27 : 0 });
  await b.cmd("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: k === "Escape" ? 27 : 0 });
  await Bun.sleep(600);
};
const shot = async (file: string) => {
  if (shots) await b.shot(join(shots, file), { full: false });
};
const open = async (width: number, dark = false, hashPart = "") => {
  await b.goto(url + hashPart, { width, height: width >= 1000 ? 900 : 844, dark, scale: width >= 1000 ? 1 : 2 });
  await ev(`sessionStorage.clear()`);
  await b.goto(url + hashPart, { width, height: width >= 1000 ? 900 : 844, dark, scale: width >= 1000 ? 1 : 2 });
  await Bun.sleep(300);
};

try {
  // ---------------------------------------------------------------- desktop
  for (const dark of [false, true]) {
    const sfx = dark ? "-dark" : "";
    await open(1440, dark);
    if (!dark) {
      ok((await cur()) === "overview", "desktop: starts on the first view");
      ok(await ev(`!document.querySelector('[data-bd-lint]')`), "every board on the page lints clean (no data-bd-lint)");
      ok((await ev(`document.querySelector('.bd-deck').getAttribute('data-mode')`)) === "board", "desktop: drawing mode");
    }
    await shot(`1440${sfx}-overview.png`);
    // drill: tap the box, the sub-board zooms in from it
    await tap(`.bd-pane[data-on] [data-bn="order"]`, 120);
    if (!dark) ok((await ev(`document.querySelector('.bd-pane[data-pane="order-flow"]').getAttribute('data-anim')`)) === "in-down", "drill animates the sub-board in from the tapped box");
    await Bun.sleep(600);
    if (!dark) {
      ok((await cur()) === "order-flow", "tap on a box with drill opens its sub-board");
      ok((await hash()).includes("board=order-flow"), `deep link in the URL (${await hash()})`);
      ok((await ev(`document.querySelector('.bd-crumbs[data-on]').innerText.replace(/\\s+/g, " ")`)).includes("架构全景 › 下单流程"), "breadcrumbs show the path");
      ok(!(await ev(`document.querySelector('.bd-pane[data-anim]')`)), "animation attributes are cleared after the zoom");
    }
    await shot(`1440${sfx}-drill-order-flow.png`);
    // Esc goes back up
    await key("Escape");
    if (!dark) {
      ok((await cur()) === "overview", "Esc returns to the parent board");
      ok(!(await hash()).includes("board="), "the hash is back to the start");
    }
    // detail drawer from a box
    await tap(`.bd-pane[data-on] [data-bn="gateway"]`);
    if (!dark) {
      ok((await hash()).includes("detail=gw"), "tap on a box with detail sets #detail=gw");
      ok(await ev(`!!document.querySelector('.aui-push[data-push-id="gw"][data-open]')`), "the detail drawer slides in");
    }
    await shot(`1440${sfx}-detail-drawer.png`);
    await key("Escape");
    if (!dark) {
      ok(await ev(`!document.querySelector('.aui-push[data-open]:not([data-closing])')`), "Esc closes the drawer first");
      ok((await cur()) === "overview", "… and stays on the same board");
    }
    // flow sheet sub-page
    await tap(`.bd-pane[data-on] [data-bn="billing"]`);
    if (!dark) ok((await cur()) === "billing-sheet", "a box can drill into a FlowSheet page");
    await shot(`1440${sfx}-flowsheet.png`);
    if (!dark) {
      await tap(`.bd-crumbs[data-on] [data-bd-up]`);
      ok((await cur()) === "overview", "返回上层 goes to the parent");
    }
    // layers on the roadmap view
    await tap(`[data-bd-view="roadmap"]`);
    if (!dark) {
      ok((await cur()) === "roadmap", "the view Seg switches boards");
      ok(await ev(`getComputedStyle(document.querySelector('.bd-pane[data-on] [data-bn="g3"]')).display === "none"`), "现状 layer hides target-only boxes");
    }
    await tap(`.bd-tools [data-bd-layer="target"]`);
    if (!dark) {
      ok(await ev(`document.querySelector('.bd-deck').getAttribute('data-layer') === 'target'`), "layer switch: 目标");
      ok(await ev(`getComputedStyle(document.querySelector('.bd-pane[data-on] [data-bn="g3"]')).display !== "none"`), "目标 shows the planned boxes");
    }
    await shot(`1440${sfx}-roadmap-target.png`);
    await tap(`.bd-tools [data-bd-layer="changes"]`);
    if (!dark) {
      ok(await ev(`document.querySelector('.bd-deck').hasAttribute('data-changes')`), "仅本周变更 filter on");
      ok(await ev(`+getComputedStyle(document.querySelector('.bd-pane[data-on] [data-bn="g1"]')).opacity < 0.5 && +getComputedStyle(document.querySelector('.bd-pane[data-on] [data-bn="g2"]')).opacity === 1`), "unchanged boxes fade, changed ones stay lit");
    }
    await shot(`1440${sfx}-roadmap-changes.png`);
    await tap(`.bd-tools [data-bd-layer="now"]`);
    // outline
    await tap(`[data-bd-mode="outline"]`);
    if (!dark) ok(await ev(`getComputedStyle(document.querySelector('.bd-pane[data-on] .bd-olwrap')).display === "block"`), "大纲 shows the outline");
    await shot(`1440${sfx}-outline.png`);
    await tap(`[data-bd-mode="board"]`);
    // jump list
    await tap(`[data-bd-jump]`);
    if (!dark) {
      ok(await ev(`document.querySelector('.bd-jm').hasAttribute('data-open') && document.querySelector('[data-bd-jump]').getAttribute('aria-expanded') === "true"`), "the jump trigger opens the menu");
      ok(await ev(`(() => { const r = [...document.querySelectorAll('.bd-jm [data-bd-jump-go]')].map((b) => b.getAttribute('data-bd-jump-go')); return r.indexOf('overview') < r.indexOf('order-flow') && r.filter((x) => x === 'overview').length === 1; })()`), "the jump menu lists each view once, its sub-boards under it");
      ok(await ev(`document.querySelector('.bd-jm [aria-checked="true"]').getAttribute('data-bd-jump-go') === document.querySelector('.bd-deck').getAttribute('data-cur')`), "the current board is ticked");
    }
    await shot(`1440${sfx}-jump.png`);
    await tap(`.bd-jm [data-bd-jump-go="sot"]`);
    await Bun.sleep(650);
    if (!dark) {
      ok((await cur()) === "sot", "the jump list opens any sub-board");
      ok(await ev(`!document.querySelector('.bd-jm').hasAttribute('data-open') && document.querySelector('.bd-jump-t[data-on]').getAttribute('data-for') === "sot"`), "the menu closes and the trigger shows the new board");
    }
    await shot(`1440${sfx}-sot.png`);
    if (!dark) {
      await tap(`.bd-crumbs[data-on] [data-bd-up]`);
      ok((await cur()) === "systems", "返回上层 after a jump goes to the parent board, not to the previous one");
    }
    await tap(`[data-bd-view="overview"]`);
    await tap(`.bd-pane[data-on] [data-bn="db"]`);
    await shot(`1440${sfx}-data-chain.png`);
    if (!dark) {
      // SVG export of what is on screen
      const svg = await ev<string>(`window.__aui.board.svg(document.querySelector('.bd-deck'))`);
      ok(svg && svg.startsWith("<?xml") && svg.includes("<svg") && !svg.includes("var(--") && svg.includes("实时接入"), `SVG export: ${svg ? svg.length : 0} bytes, colours resolved`);
      ok(!svg.includes("data-tap"), "SVG export drops the tap hooks");
      // full screen (headless may refuse the Fullscreen API: then the CSS fallback)
      await tap(`[data-bd-full]`, 400);
      ok(await ev(`document.fullscreenElement === document.querySelector('.bd-deck') || document.querySelector('.bd-deck').hasAttribute('data-full')`), "full screen");
      await tap(`[data-bd-full]`, 400);
      // deep link straight into a sub-board
      await open(1440, false, "#board=sot");
      ok((await cur()) === "sot", "opening /p/…#board=sot shows that sub-board");
      ok((await ev(`document.querySelector('[data-bd-view="systems"]').getAttribute('aria-selected')`)) === "true", "…with its view selected");
      // browser back after a drill returns up
      await open(1440);
      await tap(`.bd-pane[data-on] [data-bn="order"]`);
      await ev(`history.back()`);
      await Bun.sleep(700);
      ok((await cur()) === "overview", "browser Back after a drill returns to the parent");
      // a sub-board restored from this tab's memory (reload without a hash) stays put when a drawer opens
      await tap(`.bd-pane[data-on] [data-bn="order"]`);
      await b.goto(url, { width: 1440, height: 900, scale: 1 });
      await Bun.sleep(300);
      ok((await cur()) === "order-flow" && (await hash()).includes("board=order-flow"), "reload: the tab's last sub-board comes back and is put in the URL");
      await tap(`.bd-pane[data-on] [data-bn="create"]`);
      ok((await hash()).includes("detail=create") && (await cur()) === "order-flow", "…and opening a drawer there does not jump away");
      await key("Escape");
      await key("Escape");
      // keyboard: Tab to a box and Enter
      await ev(`document.querySelector('.bd-pane[data-on] [data-bn="order"]').focus()`);
      await key("Enter");
      ok((await cur()) === "order-flow", "Enter on a focused box drills");
    }
  }

  // ---------------------------------------------------------------- phone
  for (const dark of [false, true]) {
    const sfx = dark ? "-dark" : "";
    await open(390, dark);
    const mode = await ev<string>(`document.querySelector('.bd-deck').getAttribute('data-mode')`);
    if (!dark) ok(mode === "board" || mode === "outline", `phone: starts in ${mode}`);
    await tap(`[data-bd-mode="board"]`);
    await shot(`390${sfx}-board.png`);
    await tap(`[data-bd-mode="outline"]`);
    await shot(`390${sfx}-outline.png`);
    // the outline's 展开 drills too
    await tap(`.bd-pane[data-on] .bd-ol-go[data-bd-go="order-flow"]`);
    if (!dark) ok((await cur()) === "order-flow", "phone: 展开 in the outline drills");
    await shot(`390${sfx}-outline-drill.png`);
    await tap(`.bd-crumbs[data-on] [data-bd-up]`);
    await tap(`[data-bd-mode="board"]`);
    await tap(`.bd-pane[data-on] [data-bn="order"]`);
    if (!dark) ok((await cur()) === "order-flow", "phone: tap on a box drills");
    await shot(`390${sfx}-drill.png`);
    await tap(`.bd-crumbs[data-on] [data-bd-up]`);
    await tap(`[data-bd-tools]`);
    if (!dark) ok(await ev(`document.querySelector('.bd-tools').hasAttribute('data-open')`), "phone: ⚙ opens the tools panel");
    await shot(`390${sfx}-tools.png`);
    await key("Escape");
    if (!dark) ok(await ev(`!document.querySelector('.bd-tools').hasAttribute('data-open')`), "phone: Esc closes the tools panel");
    await tap(`.bd-pane[data-on] [data-bn="billing"]`);
    await shot(`390${sfx}-flowsheet.png`);
    await ev(`document.querySelector('.bd-pane[data-on] .bd-content').scrollTop = 99999`);
    await Bun.sleep(200);
    await shot(`390${sfx}-flowsheet-end.png`);
    await tap(`.bd-crumbs[data-on] [data-bd-up]`);
    await tap(`.bd-pane[data-on] [data-bn="gateway"]`);
    if (!dark) ok(await ev(`!!document.querySelector('.aui-push[data-push-id="gw"][data-open]')`), "phone: detail opens as a full-screen sub-page");
    await shot(`390${sfx}-detail.png`);
    await key("Escape");
    await tap(`[data-bd-view="roadmap"]`);
    await shot(`390${sfx}-roadmap.png`);
  }
} catch (e) {
  failures++;
  console.log(`FAIL  ${(e as Error).message}`);
} finally {
  await b.close();
  server.kill();
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nall board e2e checks passed");
process.exit(failures ? 1 : 0);
