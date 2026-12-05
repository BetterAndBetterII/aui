import { test, expect, afterEach } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { Button } from "../src/components";
import { Dialog, DialogTrigger, DialogClose, AlertDialog, Popover, Tooltip, HoverCard } from "../src/overlay";
import clientOverlay from "../src/client-overlay.js" with { type: "text" };

const win: any = {};
new Function("window", clientOverlay)(win);
const M = win.__auiOverlayMath;
const html = (t: any) => innerHtml(normalize(t).root);
const byName = (t: any, name: string) => [...normalize(t).handlers.values()].find((h) => h.name === name);
afterEach(() => setLang("en"));

test("Dialog: native <dialog>, open state owned by the browser, trigger, title / description wiring, footer", () => {
  const h = html(
    <Dialog id="edit note" title="Edit" description="Saved to state" trigger={<Button>Open</Button>} footer={<DialogClose><Button>Cancel</Button></DialogClose>}>
      <p>body</p>
    </Dialog>,
  );
  expect(h).toContain('<span class="aui-dlg-trigger" data-aui-dialog-open="edit note"><button');
  expect(h).toMatch(/<dialog id="aui-dlg-edit_note" data-aui="dialog" class="aui-dlg" data-aui-dialog="edit note" data-size="md" data-sheet="" data-submit-close="" data-aui-own="open" aria-labelledby="aui-dlg-edit_note-t" aria-describedby="aui-dlg-edit_note-d">/);
  expect(h).toContain('<h2 id="aui-dlg-edit_note-t" class="aui-dlg-title">Edit</h2>');
  expect(h).toContain('<p id="aui-dlg-edit_note-d" class="aui-dlg-desc">Saved to state</p>');
  expect(h).toContain('class="aui-dlg-x" data-aui-dialog-close="" aria-label="Close"');
  expect(h).toContain('<div class="aui-dlg-body"><p>body</p></div>');
  expect(h).toContain('<div class="aui-dlg-foot"><span class="aui-dlg-closer" data-aui-dialog-close=""><button');
  expect(h).not.toContain(" open=");
  expect(h).not.toContain("data-open");
});

test("Dialog: server-driven open, centered on phones, no close button, onClose is a logged action", async () => {
  let closed = 0;
  const t = <Dialog id="d" open sheet={false} hideClose closeOnSubmit={false} size="lg" onClose={() => closed++}>x</Dialog>;
  const h = html(t);
  expect(h).toContain('data-size="lg"');
  expect(h).toContain('data-open=""');
  expect(h).not.toContain("data-sheet");
  expect(h).not.toContain("data-submit-close");
  expect(h).not.toContain("aui-dlg-x");
  expect(h).toContain('<button type="button" hidden="" data-aui-dialog-onclose=""');
  const hd = byName(t, "d:close")!;
  expect(hd.kind).toBe("click");
  await hd.fn({ seq: 1 });
  expect(closed).toBe(1);
});

test("DialogTrigger opens a dialog declared elsewhere", () => {
  expect(html(<DialogTrigger for="x"><span>row</span></DialogTrigger>)).toBe('<span class="aui-dlg-trigger" data-aui-dialog-open="x"><span>row</span></span>');
});

test("AlertDialog: alertdialog role, tone icon, cancel closes in the browser, the action is a logged server callback", async () => {
  let n = 0, cancelled = 0;
  const t = <AlertDialog id="rm" title="Delete 3 branches?" description="Can't be undone" action="Delete" onAction={() => n++} />;
  const h = html(t);
  expect(h).toContain('role="alertdialog"');
  expect(h).toContain('class="aui-dlg aui-adlg"');
  expect(h).toContain('class="aui-adlg-ic text-bad-ink" data-tone="bad"');
  expect(h).toContain('<button type="button" class="aui-adlg-btn" data-aui-dialog-close="">Cancel</button>');
  expect(h).toMatch(/class="aui-adlg-btn" data-tone="danger" data-aui-dialog-ok="" data-aui-click="[\d.]+c" data-aui-name="rm" data-aui-danger=""><span class="aui-spin-slot">.*<\/span>Delete<\/button>/);
  await byName(t, "rm")!.fn({ seq: 1 });
  expect(n).toBe(1);
  // onCancel makes cancelling an action too; primary tone; zh words
  setLang("zh");
  const t2 = <AlertDialog id="go" title="发布？" tone="primary" onAction={() => {}} onCancel={() => cancelled++} name="publish" />;
  const h2 = html(t2);
  expect(h2).toContain(">取消</button>");
  expect(h2).toContain(">继续</button>");
  expect(h2).toContain('data-tone="primary"');
  expect(h2).not.toContain("data-aui-danger");
  expect(byName(t2, "publish")).toBeTruthy();
  await byName(t2, "go:cancel")!.fn({ seq: 2 });
  expect(cancelled).toBe(1);
});

test("Popover / Tooltip / HoverCard: manual popovers next to a trigger, click vs hover mode, roles", () => {
  const p = html(<Popover trigger={<Button>Filter</Button>} title="By status" side="top" align="start" width={280}><div>list</div></Popover>);
  expect(p).toMatch(/^<span data-aui="popover" class="aui-flt" data-mode="click"><span class="aui-flt-t" data-aui-flt-trigger="" aria-haspopup="dialog"><button/);
  expect(p).toContain('<span popover="manual" class="aui-fpop aui-fpop-popover" data-side="top" data-align="start" role="dialog" style="max-width:min(280px, calc(100vw - 16px))"><span class="aui-fpop-title">By status</span><div>list</div></span>');
  const t = html(<Tooltip content="Copy link"><Button>Link</Button></Tooltip>);
  expect(t).toContain('data-aui="tooltip" class="aui-flt" data-mode="hover"');
  expect(t).toContain('class="aui-fpop aui-fpop-tooltip" data-side="top" data-align="center" role="tooltip"');
  expect(t).toContain(">Copy link</span>");
  // plain-text triggers are focusable and underlined
  const hc = html(<HoverCard trigger="@ann"><div>card</div></HoverCard>);
  expect(hc).toContain('<span class="aui-flt-t aui-flt-u" data-aui-flt-trigger="" tabindex="0">@ann</span>');
  expect(hc).toContain('class="aui-fpop aui-fpop-hovercard" data-side="bottom"');
  expect(hc).toContain("max-width:min(300px");
});

test("browser placement: below by default, flips above at the bottom edge, clamped into the viewport", () => {
  const r = (x: number, y: number, w = 100, h = 40) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
  expect(M.placeBox(r(100, 100), 200, 120, 390, 844, "bottom", "center")).toEqual({ x: 50, y: 148, side: "bottom" });
  expect(M.placeBox(r(100, 760), 200, 120, 390, 844, "bottom", "start")).toEqual({ x: 100, y: 632, side: "top" });
  // a wide box near the right edge stays 8 px inside
  expect(M.placeBox(r(300, 100, 80), 300, 100, 390, 844, "bottom", "start").x).toBe(82);
  // left preferred but no room: goes right
  expect(M.placeBox(r(10, 300), 120, 40, 390, 844, "left", "center")).toEqual({ x: 118, y: 300, side: "right" });
});
