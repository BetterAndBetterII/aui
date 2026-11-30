import { test, expect } from "bun:test";
import { normalize, innerHtml, diff } from "../src/render";
import { setLang } from "../src/i18n";
import { Card } from "../src/components";
import { Tabs, Tab, Seg, SegPane, Push, PushLink, Stage, Panel, Menu, Swipe, Dock, Lead, Big, Item, Items, MoreLink, InfoLink, SnapTag } from "../src/layout";

const html = (t: any) => innerHtml(normalize(t).root);
const tabs = (badge = 12, initial?: string) => (
  <Tabs
    initial={initial}
    tabs={[
      { id: "machines", label: "机器", icon: "monitor" },
      { id: "clusters", label: "集群", icon: "boxes", badge: 0 },
      { id: "alerts", label: "告警", icon: "siren", badge, badgeTone: "warn" },
    ]}
  >
    <Tab id="machines">
      <p>m</p>
    </Tab>
    <Tab id="clusters">
      <p>c</p>
    </Tab>
    <Tab id="alerts">
      <p>a</p>
    </Tab>
  </Tabs>
);

test("Tabs: one bar button per tab, first tab shown, badges, browser-owned state", () => {
  const h = html(tabs());
  expect(h).toContain('data-aui-tabs="tab"');
  expect(h.match(/data-tab-btn="/g)!.length).toBe(3);
  expect(h).toContain('data-tab-btn="machines" aria-selected="true" data-aui-own="aria-selected"');
  expect(h).toContain('data-tab-btn="alerts" aria-selected="false"');
  // panes: only the first carries data-on; each pane lets the browser own it
  expect(h).toMatch(/data-tab-id="machines" role="tabpanel" data-aui-own="data-on" data-on=""/);
  expect(h).not.toMatch(/data-tab-id="clusters"[^>]*data-on=""/);
  // badge 0 hidden, badge 12 amber
  expect(h.match(/aui-tab-badge/g)!.length).toBe(1);
  expect(h).toContain('data-tone="warn">12</span>');
});

test("Tabs: `initial` picks the server-rendered tab; badge change patches only the badge", () => {
  expect(html(tabs(12, "alerts"))).toMatch(/data-tab-id="alerts" role="tabpanel" data-aui-own="data-on" data-on=""/);
  const ops = diff(normalize(tabs(12)).root, normalize(tabs(11)).root)!;
  expect(ops.length).toBeGreaterThan(0);
  for (const op of ops) expect(op.h).not.toContain("data-tab-id"); // panes untouched
});

test("Seg without onPick switches SegPanes in the browser (no handler)", () => {
  const out = normalize(
    <Seg name="alert-seg" items={[{ id: "live", label: "未静音", badge: 12 }, { id: "muted", label: "已静音", badge: 1 }]}>
      <SegPane id="live">L</SegPane>
      <SegPane id="muted">M</SegPane>
    </Seg>,
  );
  const h = innerHtml(out.root);
  expect(out.handlers.size).toBe(0);
  expect(h).toContain('data-aui-seg="alert-seg"');
  expect(h).toContain('data-seg-btn="live" aria-selected="true"');
  expect(h).toMatch(/data-seg-id="live" role="tabpanel" data-aui-own="data-on" data-on=""/);
  expect(h).not.toMatch(/data-seg-id="muted"[^>]*data-on=""/);
  expect(h).toContain('<span class="aui-seg-n num">12</span>');
});

test("Seg with onPick is a server action named after `name`", async () => {
  let got = "";
  const out = normalize(<Seg name="range" value="3d" items={["today", "3d", "7d"]} onPick={(v) => (got = v)} />);
  const [, info] = [...out.handlers.entries()][0]!;
  expect(info.kind).toBe("change");
  expect(info.name).toBe("range");
  expect(innerHtml(out.root)).toContain('type="radio" data-seg-radio="" value="3d" checked=""');
  expect(innerHtml(out.root)).not.toMatch(/\sname="range"/); // two same-named Segs must not share one radio group
  await info.fn({ value: "7d", seq: 1 });
  expect(got).toBe("7d");
});

test("Push / PushLink / Item push / Card push all address `param=id`", () => {
  setLang("zh");
  const p = html(
    <Push param="machine" id="edge-2" title="Edge 2" back="机器">
      <p>x</p>
    </Push>,
  );
  expect(p).toContain('data-push-param="machine" data-push-id="edge-2" data-aui-own="data-open data-closing"');
  expect(p).not.toContain("data-open=");
  expect(p).toContain('<span class="aui-push-back-t">机器</span>');
  expect(p).toContain('aria-label="关闭"');
  expect(html(<PushLink param="machine" id="a b">x</PushLink>)).toContain('href="#machine=a%20b" data-aui-push="machine=a b"');
  const it = html(<Item title="Edge 1" push={["machine", "edge-1"]} />);
  expect(it).toMatch(/^<a data-aui="item"/);
  expect(it).toContain('data-aui-push="machine=edge-1"');
  expect(it).toContain('d="m9 18 6-6-6-6"'); // chevron-right by default on push rows
  const c = html(<Card title="x" push={["machine", "m1"]} menu="menu-m1" />);
  expect(c).toContain('data-aui-push="machine=m1" role="link" tabindex="0" data-aui-menu="menu-m1"');
  setLang("en");
});

test("Item: onPress is a button action named after the title; plain Item has no handler", () => {
  const out = normalize(<Item title="Restart" sub="agent" onPress={() => {}} confirm="Sure?" />);
  const info = [...out.handlers.values()][0]!;
  expect(info.name).toBe("Restart");
  expect(info.confirm).toBe("Sure?");
  expect(normalize(<Item title="x" right="$9" />).handlers.size).toBe(0);
});

test("Menu: «…» trigger + hidden item list; items are ordinary actions", () => {
  const out = normalize(
    <Menu
      id="m-mini"
      title="Edge 1"
      items={[
        { label: "静音这台 1 小时", icon: "bell-off", action: "mute edge-1:*", onPress: () => {} },
        { label: "重启", tone: "bad", confirm: "重启？", onPress: () => {} },
      ]}
    />,
  );
  const h = innerHtml(out.root);
  expect(h).toContain('data-aui-menu-open="m-mini" aria-haspopup="menu"');
  expect(h).toContain('data-aui-menu-id="m-mini" role="menu" hidden=""');
  const names = [...out.handlers.values()].map((x) => x.name);
  expect(names).toEqual(["mute edge-1:*", "重启"]);
  expect([...out.handlers.values()][1]!.confirm).toBe("重启？");
  expect(h).toContain("data-aui-danger");
  expect(html(<Menu id="x" trigger={false} items={[]} />)).not.toContain("data-aui-menu-open");
});

test("Swipe: action buttons behind the row, width from the action count", () => {
  const out = normalize(
    <Swipe actions={[{ label: "静音", icon: "bell-off", tone: "warn", action: "mute k", onPress: () => {} }, { label: "删", onPress: () => {} }]}>
      <Item title="row" />
    </Swipe>,
  );
  const h = innerHtml(out.root);
  expect(h).toContain('data-aui-own="data-open" style="--aui-swipe-w:152px"');
  expect(h).toContain('class="aui-swipe-front" data-aui-own="style"');
  expect([...out.handlers.values()].map((x) => x.name)).toEqual(["mute k", "删"]);
});

test("Stage puts `float` inside the panel sheet so it rides the top edge; Panel detent / peek / id", () => {
  const h = html(
    <Stage panel={<Panel id="sheet" detent="peek" peek={120} title="A" />} float={<button>+</button>}>
      <div>map</div>
    </Stage>,
  );
  expect(h).toContain('data-aui-panel="sheet" style="--aui-peek:120px"');
  expect(h).toContain('data-detent="peek" data-aui-own="data-detent style"');
  const sheetStart = h.indexOf('class="aui-panel-sheet"'), floatAt = h.indexOf('class="aui-float"');
  expect(floatAt).toBeGreaterThan(sheetStart);
  expect(h.indexOf("aui-stage-has-panel")).toBeGreaterThan(-1);
  // no panel: the float sits on the stage itself
  expect(html(<Stage float={<b>x</b>}>m</Stage>)).toMatch(/aui-stage-main">m<\/div><div class="aui-float"/);
});

test("Dock, Lead, Big, MoreLink, InfoLink, SnapTag", () => {
  expect(html(<Dock>x</Dock>)).toBe('<div data-aui="dock" class="aui-dock-slot" data-aui-own="style"><div class="aui-dock">x</div></div>');
  const lead = html(<Lead tone="bad" sub="2 台离线">4 台机器有问题</Lead>);
  expect(lead).toContain("text-title");
  expect(lead).toContain("text-bad-ink"); // tone icon (meaning not only by colour: the sentence says it)
  expect(html(<Lead>plain</Lead>)).not.toContain("<svg");
  const big = html(<Big label="今天" value="$692" delta={{ text: "12% 比昨天", tone: "good", dir: "down" }} />);
  expect(big).toContain("text-figure");
  expect(html(<Big small label="x" value={3} />)).toContain("text-[26px]");
  expect(html(<MoreLink push={["list", "all"]}>全部 10 个</MoreLink>)).toContain('data-aui-push="list=all"');
  expect(normalize(<MoreLink onPress={() => {}} action="more">全部</MoreLink>).handlers.size).toBe(1);
  setLang("zh");
  const info = html(<InfoLink>来源：hub</InfoLink>);
  expect(info).toContain("数据说明");
  expect(info).toContain('class="aui-info-body" hidden=""');
  setLang("en");
  expect(html(<SnapTag>快照 4 小时前</SnapTag>)).toContain("bg-warn-soft");
});

test("no text under 12 px in layout components", () => {
  const all = html(
    <>
      {tabs()}
      <Seg items={["a", "b"]} />
      <Items>
        <Item icon="x" title="t" sub="s" right="r" />
      </Items>
      <Lead>l</Lead>
      <Big label="b" value={1} />
      <SnapTag>s</SnapTag>
      <InfoLink>i</InfoLink>
    </>,
  );
  expect(all).not.toMatch(/text-\[(\d|1[01])(\.\d+)?px\]/);
  expect(all).not.toMatch(/font-size:\s*(\d|1[01])px/);
});
