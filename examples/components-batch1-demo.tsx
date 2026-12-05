// Components batch 1: toast · Switch · Combobox / TagInput · DatePicker / DateRangePicker / TimePicker · DataTable ·
// Skeleton / Spinner / Loaded · CopyButton (+ Code / KV copy) · SearchBar.
// Run: aui dev examples/components-batch1-demo.tsx   ·   check: aui check examples/components-batch1-demo.tsx --width 390,430,1440
import {
  Lead, Section, Card, Grid, Row, Button, Form, Input, KV, Code, Items, Item, Kanban, Badge, Status, InfoLink, DataSource,
  Switch, Combobox, TagInput, DatePicker, DateRangePicker, TimePicker, DataTable, SearchBar, Skeleton, Spinner, Loaded, CopyButton,
  toast, state, every, dayKey, type DataColumn, type TableQuery,
} from "aui";

export const title = "组件 · 第一批";
export const lang = "zh";
export const tz = "Asia/Shanghai";
export const wide = true;
export const icon = "blocks";
export const description = "toast、开关、可搜索选择、日期时间、数据表、占位、复制、即时搜索";

// ---------------------------------------------------------------- data
const today = dayKey(Date.now(), tz)!;
const dayOff = (n: number) => {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
};

// 1 200 people for the searchable select (filtered in the browser)
const SUR = "王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤".split("");
const GIVEN = ["伟", "芳", "娜", "敏", "静", "磊", "洋", "艳", "勇", "军", "杰", "娟", "涛", "明", "超", "霞", "平", "刚", "桂英", "建华", "晓东", "子涵", "雨欣", "浩然", "思远", "一鸣", "嘉怡", "梓轩", "欣怡", "宇航", "佳琪", "俊杰", "诗涵", "天佑", "可馨"];
const DEPT = ["平台组", "数据组", "前端组", "运维组", "安全组", "产品部", "设计部", "财务部"];
const PEOPLE = Array.from({ length: 1200 }, (_, i) => {
  const name = SUR[i % SUR.length]! + GIVEN[Math.floor(i / SUR.length) % GIVEN.length]!;
  return { value: `u${1000 + i}`, label: `${name}${i >= SUR.length * GIVEN.length ? i : ""}`, hint: `${DEPT[i % DEPT.length]} · 工号 ${1000 + i}`, group: DEPT[i % DEPT.length] };
});

type Order = { id: string; customer: string; amount: number; status: "paid" | "unpaid" | "overdue"; channel: string; date: string; items: number; note: string };
const STATUS: Record<Order["status"], { label: string; tone: "good" | "warn" | "bad" }> = { paid: { label: "已付", tone: "good" }, unpaid: { label: "待付", tone: "warn" }, overdue: { label: "逾期", tone: "bad" } };
const CUSTOMERS = ["星河科技", "北辰物流", "青禾餐饮", "远山教育", "云杉医疗", "海蓝贸易", "南风文旅", "金石建材", "白鹭传媒", "松果出行", "麦田农业", "极光游戏"];
const CHANNELS = ["官网", "小程序", "门店", "代理商"];
const ORDERS: Order[] = Array.from({ length: 36 }, (_, i) => ({
  id: `SO-${2401 + i}`,
  customer: CUSTOMERS[(i * 7) % CUSTOMERS.length]!,
  amount: Math.round(((i * 7919) % 9000) + 380 + (i % 3) * 0.5) ,
  status: (["paid", "unpaid", "paid", "overdue", "paid", "unpaid"] as const)[i % 6]!,
  channel: CHANNELS[(i * 3) % CHANNELS.length]!,
  date: dayOff(-((i * 5) % 40)),
  items: (i % 5) + 1,
  note: i % 4 === 0 ? "需开专票" : i % 4 === 1 ? "分两次发货" : "",
}));

// ---------------------------------------------------------------- state (shared by every viewer)
const notify = state("notify", true);
const nightMode = state("nightMode", false);
const owner = state<string>("owner", "u1003");
const reviewers = state<string[]>("reviewers", ["u1001", "u1010"]);
const tags = state<string[]>("tags", ["紧急", "客户反馈"]);
const due = state<string>("due", dayOff(3));
const span = state<[string, string] | null>("span", [dayOff(-6), today]);
const at = state<string>("at", "09:30");
const lastForm = state<Record<string, any> | null>("lastForm", null);
const paidIds = state<string[]>("paidIds", []);
const archived = state<string[]>("archived", []);
const logQuery = state<TableQuery>("logQuery", { search: "", sort: null, filters: {}, page: 1 });

// a source whose first run takes a while: <Loaded> shows a skeleton until it is done
const slow = every("10m", async () => {
  await Bun.sleep(1200);
  return [
    { name: "edge-1 上海", load: "18%", ok: true },
    { name: "edge-2 东京", load: "64%", ok: true },
    { name: "db-main", load: "91%", ok: false },
  ];
}, { initial: [] as { name: string; load: string; ok: boolean }[], name: "machines" });

const label = (v: string) => PEOPLE.find((p) => p.value === v)?.label ?? v;
const isWeekend = (d: string) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());

// server-mode table: 200 log lines, the server sorts / filters / pages
const LOGS = Array.from({ length: 200 }, (_, i) => ({ id: `L${i + 1}`, level: (["info", "warn", "error", "info"] as const)[i % 4]!, svc: ["api", "worker", "web"][i % 3]!, msg: ["请求完成", "重试第 2 次", "数据库超时", "缓存命中"][i % 4]!, ms: (i * 37) % 900 }));
function logPage(qy: TableQuery) {
  let rows = LOGS.filter((r) => (!qy.filters.level || r.level === qy.filters.level) && (!qy.search || `${r.id} ${r.svc} ${r.msg}`.includes(qy.search)));
  if (qy.sort) {
    const { key, dir } = qy.sort;
    rows = [...rows].sort((a: any, b: any) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * (dir === "desc" ? -1 : 1));
  }
  return { total: rows.length, rows: rows.slice((qy.page - 1) * 5, qy.page * 5) };
}

// ---------------------------------------------------------------- page
export default function Page() {
  const orders = ORDERS.filter((o) => !archived.value.includes(o.id)).map((o) => (paidIds.value.includes(o.id) ? { ...o, status: "paid" as const } : o));
  const columns: DataColumn<Order>[] = [
    { key: "id", label: "单号", nowrap: true },
    { key: "customer", label: "客户", card: "sub" },
    { key: "amount", label: "金额", align: "right", render: (o) => `¥${o.amount.toLocaleString("zh-CN")}` },
    { key: "status", label: "状态", filter: true, filterLabel: (v) => STATUS[v as Order["status"]]?.label ?? v, render: (o) => <Status tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Status> },
    { key: "channel", label: "渠道", filter: true },
    { key: "date", label: "日期", nowrap: true, render: (o) => o.date.slice(5).replace("-", "/") },
    { key: "items", label: "件数", align: "right", hideOnPhone: true },
  ];
  const lp = logPage(logQuery.value);
  return (
    <>
      <Lead sub="8 个基础组件：服务端渲染，回调在服务端跑并进动作日志，视图状态留在浏览器。">组件第一批</Lead>

      <Grid cols={1} wide={2}>
        <Card title="Toast 提示" subtitle="回调里调用 toast()，推到点按的这台浏览器或所有浏览器">
          <Row class="flex-wrap">
            <Button tone="primary" icon="check" onPress={() => toast("已保存", { tone: "good" })} name="toast:save">
              保存
            </Button>
            <Button icon="megaphone" onPress={() => toast("构建 #418 已部署到预发", { tone: "info", to: "all" })} name="toast:all">
              通知所有人
            </Button>
            <Button tone="danger-soft" icon="wifi-off" onPress={() => toast("同步失败：网络超时，稍后自动重试", { tone: "bad" })} name="toast:fail">
              失败示例
            </Button>
          </Row>
        </Card>

        <Card title="开关 Switch" subtitle="单独用：一翻就进动作日志；Form 里：按 name 提交">
          <div class="-my-1 flex flex-col">
            <Switch name="notify" label="新订单提醒" hint="有新订单时推送到手机" checked={notify.value} onChange={(on) => { notify.set(on); toast(on ? "已开启提醒" : "已关闭提醒"); }} />
            <Switch name="nightMode" label="夜间免打扰" hint="22:00 – 8:00 不推送" tone="good" checked={nightMode.value} onChange={(on) => nightMode.set(on)} />
            <Switch name="locked" label="锁定配置（只读示例）" checked disabled />
          </div>
        </Card>
      </Grid>

      <Section title="可搜索选择 · 标签">
        <Card>
          <Grid cols={1} wide={3}>
            <Combobox name="owner" label="负责人（1 200 人，浏览器端搜索）" options={PEOPLE} value={owner.value} onPick={(v) => { owner.set(v); toast(`负责人改为 ${label(v)}`, { tone: "good" }); }} searchPlaceholder="搜姓名、部门或工号" />
            <Combobox name="reviewers" label="审核人（多选）" multiple max={5} options={PEOPLE.slice(0, 60)} value={reviewers.value} onPick={(vs) => reviewers.set(vs)} placeholder="选择审核人" />
            <TagInput name="tags" label="标签（可新建）" value={tags.value} suggestions={["紧急", "客户反馈", "性能", "安全", "文档", "回归"]} onPick={(vs) => tags.set(vs)} />
          </Grid>
        </Card>
      </Section>

      <Section title="日期 · 时间">
        <Grid cols={1} wide={2}>
          <Card title="单独使用" subtitle="选完就发到服务端">
            <div class="flex flex-col gap-3.5">
              <DatePicker name="due" label="截止日期（周末不行）" value={due.value} onPick={(d) => (isWeekend(d) ? toast("截止日期不能是周末", { tone: "warn" }) : due.set(d))} min={dayOff(-30)} />
              <DateRangePicker name="span" label="统计区间" value={span.value} onPick={(r) => span.set(r.length ? (r as [string, string]) : null)} clearable />
              <TimePicker name="at" label="每日提醒时间" value={at.value} onPick={(t) => at.set(t)} step={15} min="07:00" max="22:00" />
            </div>
          </Card>
          <Card title="在表单里" subtitle="和 Input 一样按 name 提交">
            <Form name="schedule" submit="创建排期" keep onSubmit={(v) => { lastForm.set(v); toast("排期已创建", { tone: "good" }); }}>
              <Input name="title" label="事项" value="季度对账" required />
              <Grid cols={2}>
                <DatePicker name="day" label="日期" value={dayOff(1)} required />
                <TimePicker name="time" label="时间" value="14:00" />
              </Grid>
              <Grid cols={2}>
                <Combobox name="who" label="负责人" options={PEOPLE.slice(0, 200)} required placeholder="选择负责人" />
                <Combobox name="priority" label="优先级" options={["高", "中", "低"]} value="中" />
              </Grid>
              <Switch name="remind" label="提前一天提醒" checked />
            </Form>
            {lastForm.value && (
              <KV
                class="mt-1 text-meta"
                items={[
                  ["上次提交", `${lastForm.value.title ?? ""}`],
                  ["时间", `${lastForm.value.day ?? ""} ${lastForm.value.time ?? ""}`],
                  ["负责人", `${label(String(lastForm.value.who ?? "–"))} · 优先级 ${lastForm.value.priority ?? "–"}`],
                  ["提醒", lastForm.value.remind === "on" ? "开" : "关"],
                ]}
              />
            )}
          </Card>
        </Grid>
      </Section>

      <Section title="数据表 DataTable" aside={<Badge>{`${orders.length} 单`}</Badge>}>
        <DataTable
          name="orders"
          columns={columns}
          rows={orders}
          search="搜单号、客户"
          sort={{ key: "date", dir: "desc" }}
          pageSize={8}
          selectable
          actions={[
            { label: "标记已付", icon: "check", tone: "primary", onRun: (keys) => { paidIds.update((p) => [...new Set([...p, ...keys])]); toast(`${keys.length} 单已标记为已付`, { tone: "good" }); } },
            { label: "归档", icon: "archive", confirm: "归档选中的 {n} 单？归档后不在列表里显示。", onRun: (keys) => { archived.update((a) => [...a, ...keys]); toast(`已归档 ${keys.length} 单`); } },
          ]}
          expand={(o) => (
            <KV items={[["件数", `${o.items} 件`], ["渠道", o.channel], ["备注", o.note || "—"]]} copy={["备注"]} />
          )}
        />
        {archived.value.length > 0 && (
          <Button size="sm" tone="ghost" icon="undo-2" class="self-start" onPress={() => { archived.set([]); paidIds.set([]); toast("已恢复全部订单"); }}>
            恢复示例数据
          </Button>
        )}
      </Section>

      <Section title="服务端排序 / 分页（onQuery）">
        <DataTable
          name="logs"
          columns={[{ key: "id", label: "编号" }, { key: "level", label: "级别", filter: true }, { key: "svc", label: "服务" }, { key: "msg", label: "内容", sortable: false }, { key: "ms", label: "耗时 ms", align: "right" }]}
          rows={lp.rows}
          total={lp.total}
          page={logQuery.value.page}
          sort={logQuery.value.sort}
          filters={logQuery.value.filters}
          query={logQuery.value.search}
          pageSize={5}
          paging="pages"
          search
          dense
          onQuery={(qy) => logQuery.set(qy)}
        />
      </Section>

      <Grid cols={1} wide={2}>
        <Card title="占位 Skeleton · Spinner" subtitle="数据源首次加载时一行写法：<Loaded source skeleton>">
          <Loaded source={slow} skeleton="rows" rows={3}>
            {(list) => (
              <Items>
                {list.map((m) => (
                  <Item icon="server" iconTone={m.ok ? "neutral" : "bad"} title={m.name} sub={m.ok ? "正常" : "负载过高"} right={m.load} />
                ))}
              </Items>
            )}
          </Loaded>
          <Grid cols={2}>
            <Skeleton variant="metric" />
            <Skeleton variant="text" lines={3} />
          </Grid>
          <Row class="items-center justify-between">
            <Spinner label="正在同步…" />
            <Button size="sm" icon="refresh-cw" onPress={() => slow.refresh()} name="machines:refresh">
              重新加载
            </Button>
          </Row>
        </Card>

        <Card title="复制 CopyButton" subtitle="本地复制，不发请求；Code / KV 可加 copy">
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2 text-meta text-fg2">
              安装命令 <Code copy>curl -fsSL aui.sh/install | sh</Code>
            </div>
            <KV items={[["API 地址", "https://hub.example.com/v1"], ["机器 ID", "m-7f3a92c1"], ["区域", "ap-east-1"]]} copy={["API 地址", "机器 ID"]} />
            <Row>
              <CopyButton variant="button" text="SO-2401, SO-2402, SO-2403" label="复制 3 个单号" />
              <CopyButton variant="button" size="sm" text={`${today} 日报`} label="复制标题" />
            </Row>
          </div>
        </Card>
      </Grid>

      <Section title="即时搜索 SearchBar" aside={<span>浏览器端过滤，不发请求</span>}>
        <Grid cols={1} wide={2}>
          <Card pad={false}>
            <div class="px-4 pt-3.5 pb-1">
              <SearchBar placeholder="搜机器、地区" name="machines">
                <Items>
                  {["edge-1 上海 · 电信", "edge-2 东京 · NTT", "edge-3 新加坡 · AWS", "db-main 上海 · 主库", "db-replica 杭州 · 从库", "build-01 深圳 · CI"].map((m, i) => (
                    <Item icon={i < 3 ? "globe" : i < 5 ? "database" : "hammer"} title={m.split(" · ")[0]!} sub={m.split(" · ")[1]} right={<Badge tone={i === 3 ? "warn" : "neutral"}>{i === 3 ? "91%" : `${20 + i * 9}%`}</Badge>} />
                  ))}
                </Items>
              </SearchBar>
            </div>
          </Card>
          <SearchBar placeholder="搜看板卡片">
            <Kanban
              name="tasks"
              columns={[
                { title: "待办", items: [{ title: "接入短信网关", tags: ["后端"] }, { title: "导出 Excel", tags: ["前端"] }] },
                { title: "进行中", tone: "warn", items: [{ title: "订单表加筛选", tags: ["前端"] }, { title: "数据库扩容", tags: ["运维"] }] },
                { title: "已完成", tone: "good", items: [{ title: "暗色模式", tags: ["设计"] }] },
              ]}
            />
          </SearchBar>
        </Grid>
      </Section>

      <InfoLink>
        <DataSource>示例数据在页面文件里生成；开关、选择、日期都写进 state()，所有设备共享。</DataSource>
      </InfoLink>
    </>
  );
}
