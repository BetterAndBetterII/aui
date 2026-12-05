import { test, expect, describe, afterEach, beforeEach } from "bun:test";
import { normalize, innerHtml, diff } from "../src/render";
import { setLang } from "../src/i18n";
import { DataTable, type DataColumn } from "../src/table";
import clientTable from "../src/client-table.js" with { type: "text" };

const win: any = {};
new Function("window", clientTable)(win);
const M = win.__auiTableMath;

const html = (n: any) => innerHtml(normalize(n).root);
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;
beforeEach(() => setLang("en"));
afterEach(() => setLang("en"));

type Row = { id: string; who: string; amount: number; status: string; paid: boolean; note?: string };
const rows: Row[] = [
  { id: "a1", who: "Ann", amount: 120.5, status: "open", paid: false, note: "rush" },
  { id: "b2", who: "Bo", amount: 80, status: "done", paid: true },
  { id: "c3", who: "Cy", amount: 300, status: "open", paid: false },
];
const cols: DataColumn<Row>[] = [
  { key: "id", label: "ID" },
  { key: "who", label: "Customer", card: "sub" },
  { key: "amount", label: "Amount", align: "right", render: (r) => `$${r.amount}` },
  { key: "status", label: "Status", filter: true, filterLabel: (v) => v.toUpperCase() },
  { key: "paid", label: "Paid", filter: true, hideOnPhone: true },
  { key: "note", label: "Note", sortable: false },
];

describe("DataTable (browser mode)", () => {
  test("headers sort, rows carry key / order / sort values / filter values / card labels", () => {
    const h = html(<DataTable name="orders" columns={cols} rows={rows} sort={{ key: "amount", dir: "desc" }} />);
    expect(h).toContain('data-aui="datatable"');
    expect(h).toContain('data-aui-dt="orders" data-page-size="20" data-paging="more" data-sort="amount:desc"');
    expect(h).toContain('<th class="aui-dt-th aui-dt-r" data-k="amount" aria-sort="descending" scope="col"><button type="button" class="aui-dt-sortbtn" data-dt-sortk="amount">');
    expect(h).toContain('data-k="id" aria-sort="none"');
    expect(h).toMatch(/data-k="note" scope="col"><span>Note<\/span>/); // not sortable: no button, no aria-sort
    expect(h).toContain('<tr class="aui-dt-row" data-key="a1" data-i="0" data-f3="open" data-f4="false">');
    expect(h).toContain('data-label="Amount" data-sv="120.5" data-num=""><span class="aui-dt-v">$120.5</span>');
    expect(h).toContain('class="aui-dt-td aui-dt-sub" data-label="Customer" data-sv="Ann"');
    expect(h).toContain("aui-dt-chide"); // hideOnPhone
    expect(h).toContain('<span class="aui-dt-nil">–</span>'); // empty note
    expect(h).toContain(">No<"); // booleans in words
    expect(h).toContain("aui-dt-sticky"); // first column frozen by default
    expect(html(<DataTable columns={cols} rows={rows} stickyFirst={false} />)).not.toContain("aui-dt-sticky");
  });

  test("toolbar: search box, sort menu (card view), one filter menu per filter column", () => {
    const h = html(<DataTable columns={cols} rows={rows} search="Find orders" />);
    expect(h).toContain('data-dt-q="" placeholder="Find orders"');
    expect(h).toContain('<option value="amount:asc">Amount ↑</option><option value="amount:desc">Amount ↓</option>');
    expect(h).not.toContain('value="note:asc"');
    expect(h).toContain('data-dt-filter="3" data-k="status"');
    expect(h).toContain('<option value="">All · Status</option><option value="done">DONE</option><option value="open">OPEN</option>');
    expect(h).toContain('<option value="false">No</option><option value="true">Yes</option>');
    setLang("zh");
    const z = html(<DataTable columns={cols} rows={rows} search />);
    expect(z).toContain('placeholder="搜索…"');
    expect(z).toContain("默认排序");
    expect(z).toContain("全部 · Status");
    expect(z).toContain("3 条");
  });

  test("selection + bulk actions: keys in, logged under <name>:<action>, {n} in the confirm text", () => {
    let got: any;
    const out = normalize(<DataTable name="orders" columns={cols} rows={rows} selectable actions={[{ label: "Archive", confirm: "Archive {n} orders?", tone: "danger", onRun: (keys) => (got = keys) }]} />);
    const h = innerHtml(out.root);
    // in a Form: values.orders is the picked keys (always an array); only those checkboxes are multi-value
    expect(count(h, /<label class="aui-dt-ckl" data-aui-multi="">/g)).toBe(3);
    expect(h).not.toMatch(/data-aui="datatable"[^>]*data-aui-multi/);
    expect(count(h, /<input type="checkbox" class="aui-dt-ckin aui-dt-ck" name="orders" value="/g)).toBe(3);
    expect(count(h, /data-dt-all=""/g)).toBe(2); // header + selection bar
    expect(h).toContain('class="aui-dt-selbar" hidden=""');
    expect(h).toContain('data-confirm-tpl="Archive {n} orders?"');
    expect(h).toContain("aui-dt-act-bad");
    const act = [...out.handlers.values()].find((x) => x.name === "orders:Archive")!;
    expect(act.kind).toBe("click");
    expect(act.confirm).toBe("Archive {n} orders?");
    act.fn({ value: ["a1", "c3"], seq: 1 });
    expect(got).toEqual(["a1", "c3"]);
    act.fn({ value: "b2", seq: 2 });
    expect(got).toEqual(["b2"]);
  });

  test("expandable rows, pages / load more, dense, rowKey", () => {
    const h = html(<DataTable columns={cols} rows={rows} expand={(r) => <p>{`detail ${r.id}`}</p>} rowKey={(r) => r.id.toUpperCase()} paging="pages" pageSize={2} dense />);
    expect(count(h, /data-dt-x="" aria-expanded="false"/g)).toBe(3);
    expect(h).toContain('<tr class="aui-dt-detail aui-dt-hide" data-detail-of="A1" data-i="0"><td colspan="7"><div class="aui-dt-detail-in"><p>detail a1</p>');
    expect(h).toContain('data-dt-pg="-1"');
    expect(h).toContain('data-page-size="2" data-paging="pages"');
    expect(h).toContain("aui-dt-dense");
    expect(html(<DataTable columns={cols} rows={rows} />)).toContain('data-dt-more="" hidden=""'); // the browser shows it when needed
  });

  test("row taps: onRow (server action with the key) or push (sub-page)", () => {
    let got: any;
    const out = normalize(<DataTable name="t" columns={cols} rows={rows} onRow={(k) => (got = k)} />);
    const h = innerHtml(out.root);
    expect(h).toContain('class="aui-dt-row aui-dt-tap" data-key="a1"');
    expect(h).toContain('data-value="a1"');
    const row = [...out.handlers.values()].find((x) => x.name === "t:row")!;
    row.fn({ value: "b2", seq: 1 });
    expect(got).toBe("b2");
    const p = html(<DataTable columns={cols} rows={rows} push={(r) => ["order", r.id]} />);
    expect(p).toContain('data-aui-push="order=a1" role="link" tabindex="0"');
  });

  test("empty and loading states", () => {
    expect(html(<DataTable columns={cols} rows={[]} empty="No orders yet" />)).toContain("No orders yet");
    const l = html(<DataTable columns={cols} rows={[]} loading />);
    expect(l).toContain('data-variant="table"');
    expect(html(<DataTable columns={cols} rows={rows} loading />)).toContain('class="aui-dt-busy" role="progressbar"');
    setLang("zh");
    expect(html(<DataTable columns={cols} rows={[]} />)).toContain("没有数据");
  });

  test("string columns and stable renders", () => {
    const h = html(<DataTable columns={["id", "who"]} rows={rows} />);
    expect(h).toContain('data-k="who"');
    const v = () => <DataTable columns={cols} rows={rows} selectable search expand={(r) => r.id} />;
    expect(diff(normalize(v()).root, normalize(v()).root)).toEqual([]);
  });
});

describe("DataTable (server mode: onQuery)", () => {
  test("the controls show the server's query; changes come back normalized, logged as <name>:query", () => {
    let got: any;
    const out = normalize(<DataTable name="logs" columns={cols} rows={rows.slice(0, 2)} total={42} page={3} pageSize={2} paging="pages" sort={{ key: "amount", dir: "asc" }} filters={{ status: "open" }} query="ann" search onQuery={(q) => (got = q)} />);
    const h = innerHtml(out.root);
    expect(h).toContain('data-server=""');
    expect(h).toContain('data-total="42" data-page="3"');
    expect(h).toContain('value="ann"');
    expect(h).toContain('<option value="open" selected="">OPEN</option>');
    expect(h).toContain('<option value="amount:asc" selected="">');
    expect(h).toContain('<span class="aui-dt-pn tabular-nums">3 / 21</span>');
    expect(h).toContain("42 rows");
    const q = [...out.handlers.values()].find((x) => x.name === "logs:query")!;
    q.fn({ value: { search: "bo", sort: { key: "who", dir: "desc" }, filters: { status: "done", paid: "" }, page: "2" }, seq: 1 });
    expect(got).toEqual({ search: "bo", sort: { key: "who", dir: "desc" }, filters: { status: "done" }, page: 2 });
    q.fn({ value: "junk", seq: 2 });
    expect(got).toEqual({ search: "", sort: null, filters: {}, page: 1 });
  });
  test("a query with no results keeps the table (and its controls) with the no-match line", () => {
    const h = html(<DataTable columns={cols} rows={[]} total={0} query="zzz" search onQuery={() => {}} />);
    expect(h).toContain('data-dt-q=""');
    expect(h).toMatch(/class="aui-dt-none">/); // not hidden
    expect(html(<DataTable columns={cols} rows={[]} total={0} onQuery={() => {}} />)).toContain('data-aui="empty"');
  });
  test("load more in server mode: shown while rows < total", () => {
    expect(html(<DataTable columns={cols} rows={rows} total={10} onQuery={() => {}} />)).toMatch(/data-dt-more="">/);
    expect(html(<DataTable columns={cols} rows={rows} total={3} onQuery={() => {}} />)).toContain('data-dt-more="" hidden=""');
  });
});

describe("browser sorting helpers", () => {
  test("numbers numerically, text by locale, empty values last either way, stable", () => {
    const coll = new Intl.Collator("en", { numeric: true });
    expect(M.cmp("10", "9", "asc", coll)).toBeGreaterThan(0);
    expect(M.cmp("item 10", "item 9", "asc", coll)).toBeGreaterThan(0);
    expect(M.cmp("", "1", "asc", coll)).toBe(1);
    expect(M.cmp("", "1", "desc", coll)).toBe(1);
    const items = [{ v: "b", i: 0 }, { v: "a", i: 1 }, { v: "", i: 2 }, { v: "a", i: 3 }];
    expect(M.sortItems(items, "asc", coll).map((x: any) => x.i)).toEqual([1, 3, 0, 2]);
    expect(M.sortItems(items, "desc", coll).map((x: any) => x.i)).toEqual([0, 1, 3, 2]);
  });
  test("header taps cycle asc → desc → off", () => {
    expect(M.nextSort(null, "a")).toEqual({ key: "a", dir: "asc" });
    expect(M.nextSort({ key: "a", dir: "asc" }, "a")).toEqual({ key: "a", dir: "desc" });
    expect(M.nextSort({ key: "a", dir: "desc" }, "a")).toBeNull();
    expect(M.nextSort({ key: "a", dir: "desc" }, "b")).toEqual({ key: "b", dir: "asc" });
    expect(M.parseSort("amount:desc")).toEqual({ key: "amount", dir: "desc" });
    expect(M.parseSort("x")).toBeNull();
  });
});
