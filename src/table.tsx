/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// DataTable: the table people work in — sort, filter, search, pages / load more, row selection with bulk actions,
// expandable rows, a frozen first column, empty and loading states. Phones (or any narrow container) get a card list.
// Sorting, filtering, searching and paging are browser view state (src/client-table.js) unless the page passes
// `onQuery` (then the server recomputes and every change is a logged action). Bulk actions are server callbacks
// that receive the selected row keys (logged with them). The old <Table> is unchanged.
import { h, Fragment, type ActionEvent } from "./jsx";
import { Icon, Empty, cx } from "./components";
import { Skeleton } from "./feedback";
import { t as tr, addStrings } from "./i18n";

void Fragment;

addStrings("zh", {
  "Search…": "搜索…",
  "Default order": "默认排序",
  All: "全部",
  "Load more": "加载更多",
  "Clear filters": "清除筛选",
  "Select all": "全选",
  "Cancel selection": "取消选择",
  "Show details": "展开详情",
  Yes: "是",
  No: "否",
  rows: "条",
  selected: "已选",
  "No matches": "没有匹配的结果",
  Clear: "清除",
  Loading: "加载中",
});

export interface DataColumn<R = any> {
  key: string;
  label?: any;
  align?: "left" | "right" | "center";
  /** cell content (default: row[key]) */
  render?: (row: R, i: number) => any;
  /** header tap sorts (default true); sorts by sortValue(row) ?? row[key] — numbers numerically, text by locale */
  sortable?: boolean;
  sortValue?: (row: R) => string | number | null | undefined;
  /** a filter menu above the table with this column's distinct values */
  filter?: boolean;
  filterValue?: (row: R) => string | number | boolean | null | undefined;
  /** text for a filter value (default: the value; booleans 是 / 否) */
  filterLabel?: (value: string) => string;
  /** card view (phones / narrow): "sub" = small line under the title, no label; "hide" = left out */
  card?: "sub" | "hide";
  /** same as card: "hide" (kept from <Table>) */
  hideOnPhone?: boolean;
  /** table view column width (CSS), e.g. "8rem" */
  width?: string;
  nowrap?: boolean;
  class?: string;
}

export interface BulkAction {
  label: string;
  icon?: string;
  tone?: "primary" | "danger" | "neutral";
  /** ask first; `{n}` becomes the number of selected rows ("归档 {n} 条？") */
  confirm?: string;
  /** runs on the server with the selected row keys (logged as `<table name>:<name or label>` with value = keys) */
  onRun: (keys: string[], ev: ActionEvent) => unknown;
  name?: string;
}

/** What `onQuery` receives (server mode). */
export interface TableQuery {
  search: string;
  sort: { key: string; dir: "asc" | "desc" } | null;
  /** column key → selected filter value */
  filters: Record<string, string>;
  /** 1-based */
  page: number;
}

const prim = (v: any) => (v instanceof Date ? v.getTime() : typeof v === "boolean" ? (v ? 1 : 0) : v);

/**
 * Rows people sort, filter, search, select and act on. Wide containers: a table (tap a header to sort; first column
 * stays put when scrolling sideways). Narrow (< 600 px — phones, side columns): one card per row, the first column as
 * the title, a sort menu instead of headers. Search / sort / filters / page are browser view state; pass `onQuery`
 * to recompute on the server instead (then `rows` is the current page and `total` the full count).
 */
export function DataTable<R extends Record<string, any>>({
  name = "table",
  columns,
  rows,
  rowKey,
  search,
  pageSize = 20,
  paging = "more",
  selectable,
  actions,
  expand,
  stickyFirst = true,
  loading,
  empty,
  dense,
  sort,
  onQuery,
  total,
  page = 1,
  filters,
  query,
  onRow,
  push,
  class: c,
}: {
  /** action-log prefix and remembered-view key (default "table") */
  name?: string;
  columns: (DataColumn<R> | string)[];
  rows: R[];
  /** row id: a field name or a function (default row.id, else the index — give a stable id when rows can change and you use bulk actions) */
  rowKey?: string | ((row: R, i: number) => string | number);
  /** a search box (true, or its placeholder) */
  search?: boolean | string;
  /** rows per page (0 = all) */
  pageSize?: number;
  /** "more": 加载更多 under the list (default); "pages": ‹ 1 / 5 › */
  paging?: "more" | "pages";
  /** checkboxes; with `actions` a bar appears once something is picked. Inside a <Form> the picked keys are `values[name]`. */
  selectable?: boolean;
  actions?: BulkAction[];
  /** content shown under a row when its chevron is tapped */
  expand?: (row: R, i: number) => any;
  stickyFirst?: boolean;
  /** first load: placeholder rows (pass `source.loading`); with rows already there: a thin busy bar */
  loading?: boolean;
  empty?: any;
  dense?: boolean;
  /** initial sort (browser mode) / current sort (server mode) */
  sort?: { key: string; dir?: "asc" | "desc" } | null;
  /** server mode: every search / sort / filter / page change comes here (logged as `<name>:query`) */
  onQuery?: (q: TableQuery, ev: ActionEvent) => unknown;
  /** server mode: total rows for the pager */
  total?: number;
  /** server mode: current page */
  page?: number;
  /** server mode: current filters (column key → value) */
  filters?: Record<string, string>;
  /** server mode: current search text */
  query?: string;
  /** tap a row → server action with its key (logged as `<name>:row`) */
  onRow?: (key: string, ev: ActionEvent) => unknown;
  /** tap a row → open a <Push> sub-page: [param, id] */
  push?: (row: R) => [string, string];
  class?: string;
}) {
  const server = !!onQuery;
  const cols = columns.map((col) => (typeof col === "string" ? ({ key: col, label: col } as DataColumn<R>) : { label: col.key, ...col }));
  const keyOf = (r: R, i: number) => String(typeof rowKey === "function" ? rowKey(r, i) : rowKey ? r[rowKey] : (r.id ?? i));
  const cardHide = (col: DataColumn<R>) => col.card === "hide" || col.hideOnPhone;
  const textLabel = (col: DataColumn<R>) => (typeof col.label === "string" || typeof col.label === "number" ? String(col.label) : col.key);
  const fval = (col: DataColumn<R>, r: R) => {
    const v = col.filterValue ? col.filterValue(r) : r[col.key];
    return v == null ? "" : typeof v === "boolean" ? (v ? "true" : "false") : String(v);
  };
  const flabel = (col: DataColumn<R>, v: string) => (col.filterLabel ? col.filterLabel(v) : v === "true" ? tr("Yes") : v === "false" ? tr("No") : v);
  const filterCols = cols.map((col, ci) => ({ col, ci })).filter((x) => x.col.filter);
  const sortCols = cols.map((col, ci) => ({ col, ci })).filter((x) => x.col.sortable !== false);
  const sortKey = sort?.key, sortDir = sort?.dir ?? "asc";
  const nCols = cols.length + (expand ? 1 : 0);
  const hasRows = rows.length > 0;
  const qPh = typeof search === "string" ? search : tr("Search…");

  // ---- states without a table
  if (!hasRows && loading) return <div data-aui="datatable" class={cx("aui-dt aui-dt-surface aui-dt-pad", c)}><Skeleton variant="table" rows={5} /></div>;
  const queried = server && (!!query || Object.values(filters ?? {}).some(Boolean));
  if (!hasRows && !queried) return <div data-aui="datatable" class={cx("aui-dt", c)}><Empty>{empty ?? tr("No rows")}</Empty></div>;

  const toolbar = (search || filterCols.length > 0 || sortCols.length > 0) && (
    <div class="aui-dt-bar">
      {search && (
        <div class="aui-search-box aui-dt-search" role="search">
          <Icon name="search" size={17} class="aui-search-ic" />
          <input type="search" class="aui-search-in" data-dt-q="" placeholder={qPh} aria-label={qPh} autocomplete="off" spellcheck="false" enterkeyhint="search" value={server ? query || undefined : undefined} />
          <button type="button" class="aui-search-x" data-dt-qx="" aria-label={tr("Clear")} hidden={!(server && query)}>
            <Icon name="x" size={14} stroke={2.5} />
          </button>
        </div>
      )}
      {(filterCols.length > 0 || sortCols.length > 0) && (
        <div class="aui-dt-tools">
          {sortCols.length > 0 && (
            <label class="aui-dt-sel aui-dt-sortsel">
              <Icon name="arrow-up-down" size={15} />
              <select data-dt-sort="" aria-label={tr("Default order")}>
                <option value="" selected={server && !sortKey ? true : undefined}>{tr("Default order")}</option>
                {sortCols.flatMap(({ col }) => [
                  <option value={`${col.key}:asc`} selected={server && sortKey === col.key && sortDir === "asc" ? true : undefined}>{`${textLabel(col)} ↑`}</option>,
                  <option value={`${col.key}:desc`} selected={server && sortKey === col.key && sortDir === "desc" ? true : undefined}>{`${textLabel(col)} ↓`}</option>,
                ])}
              </select>
            </label>
          )}
          {filterCols.map(({ col, ci }) => {
            const seen = new Map<string, number>();
            for (const r of rows) {
              const v = fval(col, r);
              if (v !== "") seen.set(v, (seen.get(v) ?? 0) + 1);
            }
            const cur = filters?.[col.key];
            if (server && cur && !seen.has(cur)) seen.set(cur, 0);
            return (
              <label class="aui-dt-sel" data-dt-fsel="">
                <Icon name="list-filter" size={15} />
                <select data-dt-filter={String(ci)} data-k={col.key} aria-label={textLabel(col)}>
                  <option value="" selected={server && !cur ? true : undefined}>{`${tr("All")} · ${textLabel(col)}`}</option>
                  {[...seen.keys()].sort((a, b) => a.localeCompare(b, "zh", { numeric: true })).map((v) => (
                    <option value={v} selected={server && cur === v ? true : undefined}>{flabel(col, v)}</option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );

  const selbar = selectable && (
    <div class="aui-dt-selbar" hidden>
      <label class="aui-dt-all aui-dt-ckl">
        <input type="checkbox" class="aui-dt-ckin" data-dt-all="" aria-label={tr("Select all")} />
        <span class="aui-dt-box" aria-hidden="true" />
      </label>
      <span class="aui-dt-seln">
        {tr("selected")} <b class="tabular-nums">0</b>
      </span>
      <div class="aui-dt-acts">
        {(actions ?? []).map((a) => (
          <button type="button" class={cx("aui-dt-act", a.tone === "danger" ? "aui-dt-act-bad" : a.tone === "primary" ? "aui-dt-act-pri" : "")} data-dt-act="" onClick={(ev: ActionEvent) => a.onRun(Array.isArray(ev.value) ? ev.value.map(String) : ev.value != null && ev.value !== "" ? [String(ev.value)] : [], ev)} action={`${name}:${a.name ?? a.label}`} confirm={a.confirm} data-confirm-tpl={a.confirm} data-aui-danger={a.tone === "danger" ? "" : undefined}>
            <span class="aui-spin-slot">
              <Icon name="loader-circle" size={15} class="spin" />
            </span>
            {a.icon && <Icon name={a.icon} size={15} />}
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <button type="button" class="aui-dt-selx" data-dt-clear="" aria-label={tr("Cancel selection")}>
        <Icon name="x" size={16} />
      </button>
    </div>
  );

  const head = (
    <thead>
      <tr>
        {cols.map((col, ci) => {
          const sortable = col.sortable !== false;
          const on = sortKey === col.key;
          const lab = sortable ? (
            <button type="button" class="aui-dt-sortbtn" data-dt-sortk={col.key}>
              <span>{col.label}</span>
              <span class="aui-dt-si" aria-hidden="true">
                <Icon name="chevrons-up-down" size={13} class="aui-dt-si0" />
                <Icon name="arrow-up" size={13} class="aui-dt-si1" />
                <Icon name="arrow-down" size={13} class="aui-dt-si2" />
              </span>
            </button>
          ) : (
            <span>{col.label}</span>
          );
          return (
            <th class={cx("aui-dt-th", ci === 0 && "aui-dt-first", col.align === "right" ? "aui-dt-r" : col.align === "center" ? "aui-dt-c" : "")} style={col.width ? { width: col.width } : undefined} data-k={col.key} aria-sort={sortable ? (on ? (sortDir === "asc" ? "ascending" : "descending") : "none") : undefined} scope="col">
              {ci === 0 && selectable ? (
                <span class="aui-dt-cell1">
                  <label class="aui-dt-ckl">
                    <input type="checkbox" class="aui-dt-ckin" data-dt-all="" aria-label={tr("Select all")} />
                    <span class="aui-dt-box" aria-hidden="true" />
                  </label>
                  {lab}
                </span>
              ) : (
                lab
              )}
            </th>
          );
        })}
        {expand && <th class="aui-dt-th aui-dt-xcol" aria-hidden="true" />}
      </tr>
    </thead>
  );

  const body: any[] = [];
  rows.forEach((r, i) => {
    const key = keyOf(r, i);
    const fattrs: Record<string, string> = {};
    for (const { col, ci } of filterCols) fattrs[`data-f${ci}`] = fval(col, r);
    const pushTo = push?.(r);
    body.push(
      <tr
        class={cx("aui-dt-row", (onRow || pushTo) && "aui-dt-tap")}
        data-key={key}
        data-i={String(i)}
        {...fattrs}
        data-aui-push={pushTo ? `${pushTo[0]}=${pushTo[1]}` : undefined}
        role={pushTo ? "link" : undefined}
        tabindex={pushTo ? "0" : undefined}
        onClick={onRow && !pushTo ? (ev: ActionEvent) => onRow(String(ev.value ?? key), ev) : undefined}
        data-value={onRow && !pushTo ? key : undefined}
        action={onRow && !pushTo ? `${name}:row` : undefined}
      >
        {cols.map((col, ci) => {
          const raw = r[col.key];
          const v = col.render ? col.render(r, i) : raw instanceof Date ? raw.toISOString().slice(0, 10) : typeof raw === "boolean" ? (raw ? tr("Yes") : tr("No")) : raw;
          const sv = col.sortable !== false ? prim(col.sortValue ? col.sortValue(r) : raw) : undefined;
          const content = v == null || v === "" ? <span class="aui-dt-nil">–</span> : v;
          return (
            <td
              class={cx("aui-dt-td", ci === 0 && "aui-dt-first", col.align === "right" ? "aui-dt-r tabular-nums" : col.align === "center" ? "aui-dt-c" : "", col.nowrap && "whitespace-nowrap", col.card === "sub" && "aui-dt-sub", cardHide(col) && "aui-dt-chide", col.class)}
              data-label={ci === 0 ? undefined : textLabel(col)}
              data-sv={sv == null || typeof sv === "object" ? undefined : String(sv)}
              data-num={typeof sv === "number" ? "" : undefined}
            >
              {ci === 0 ? (
                <span class="aui-dt-cell1">
                  {selectable && (
                    <label class="aui-dt-ckl" data-aui-multi="">
                      <input type="checkbox" class="aui-dt-ckin aui-dt-ck" name={name} value={key} data-dt-ck="" aria-label={textLabel(col) + " " + (typeof raw === "string" || typeof raw === "number" ? raw : key)} />
                      <span class="aui-dt-box" aria-hidden="true" />
                    </label>
                  )}
                  <span class="aui-dt-title">{content}</span>
                </span>
              ) : (
                <span class="aui-dt-v">{content}</span>
              )}
            </td>
          );
        })}
        {expand && (
          <td class="aui-dt-td aui-dt-xcell">
            <button type="button" class="aui-dt-xbtn" data-dt-x="" aria-expanded="false" aria-label={tr("Show details")} />
          </td>
        )}
      </tr>,
    );
    if (expand)
      body.push(
        <tr class="aui-dt-detail aui-dt-hide" data-detail-of={key} data-i={String(i)}>
          <td colspan={String(nCols)}>
            <div class="aui-dt-detail-in">{expand(r, i)}</div>
          </td>
        </tr>,
      );
  });

  const pages = server && total != null && pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 0;
  return (
    <div
      data-aui="datatable"
      class={cx("aui-dt", dense && "aui-dt-dense", stickyFirst && "aui-dt-sticky", c)}
      data-aui-dt={name}
      data-page-size={String(Math.max(0, pageSize | 0))}
      data-paging={paging}
      data-server={server ? "" : undefined}
      data-sort={sortKey ? `${sortKey}:${sortDir}` : undefined}
      data-total={server && total != null ? String(total) : undefined}
      data-page={server ? String(page) : undefined}
    >
      {server && <i class="aui-dt-qh" hidden onChange={(ev: ActionEvent) => onQuery!(normQuery(ev.value), ev)} action={`${name}:query`} />}
      {toolbar}
      <div class="aui-dt-surface">
        {selbar}
        {loading && <div class="aui-dt-busy" role="progressbar" aria-label={tr("Loading")} />}
        <div class="aui-dt-wrap">
          <table class="aui-dt-table">
            {head}
            <tbody>{body}</tbody>
          </table>
        </div>
        <div class="aui-dt-none" hidden={hasRows ? true : undefined}>
          <Icon name="search-x" size={18} class="text-fg3" />
          <span>{tr("No matches")}</span>
          <button type="button" class="aui-dt-reset" data-dt-reset="">
            {tr("Clear filters")}
          </button>
        </div>
      </div>
      <div class="aui-dt-pager">
        <span class="aui-dt-count tabular-nums">{server && total != null ? `${total} ${tr("rows")}` : `${rows.length} ${tr("rows")}`}</span>
        {paging === "pages" ? (
          <span class="aui-dt-pages">
            <button type="button" class="aui-dt-pg" data-dt-pg="-1" aria-label={tr("Back")} disabled={server && page <= 1 ? true : undefined}>
              <Icon name="chevron-left" size={18} />
            </button>
            <span class="aui-dt-pn tabular-nums">{server && pages ? `${page} / ${pages}` : ""}</span>
            <button type="button" class="aui-dt-pg" data-dt-pg="1" aria-label={tr("Next")} disabled={server && page >= pages ? true : undefined}>
              <Icon name="chevron-right" size={18} />
            </button>
          </span>
        ) : (
          <button type="button" class="aui-dt-more" data-dt-more="" hidden={server ? (total == null || rows.length >= total ? true : undefined) : true}>
            {tr("Load more")}
            <Icon name="chevron-down" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

function normQuery(v: any): TableQuery {
  const o = v && typeof v === "object" ? v : {};
  const s = o.sort && typeof o.sort === "object" && o.sort.key ? { key: String(o.sort.key), dir: o.sort.dir === "desc" ? "desc" : "asc" } : null;
  const f: Record<string, string> = {};
  if (o.filters && typeof o.filters === "object") for (const [k, x] of Object.entries(o.filters)) if (x != null && x !== "") f[k] = String(x);
  return { search: typeof o.search === "string" ? o.search : "", sort: s as TableQuery["sort"], filters: f, page: Math.max(1, Number(o.page) || 1) };
}
