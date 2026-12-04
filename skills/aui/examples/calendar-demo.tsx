// Calendar demo: MonthView (bills + deadlines), AgendaView in a 月历 / 列表 Seg, Push sub-page per bill, onPick.
// Run: aui dev skills/aui/examples/calendar-demo.tsx   ·   check: aui check skills/aui/examples/calendar-demo.tsx --width 390,430,1440
// Dates are relative to today so the demo always has something this month.
import { Tabs, Tab, Seg, SegPane, Lead, Card, KV, Push, Dock, Button, InfoLink, DataSource, MonthView, AgendaView, dayKey, dayTitle, state, type DayEvent, type DayGroup } from "aui";

export const title = "账单与截止日期";
export const lang = "zh";
export const tz = "Asia/Shanghai";
export const wide = true;

// ---------------------------------------------------------------- data (a real page reads these from a file / API)
const today = dayKey(Date.now(), tz)!;
const on = (days: number) => {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
};

interface Bill extends DayEvent {
  id: string;
  amount: number;
  cur: "AUD" | "EUR" | "USD" | "CNY";
  status: "unpaid" | "paid" | "invoiced" | "failed";
}
const STATUS: Record<Bill["status"], string> = { unpaid: "未付", paid: "已付", invoiced: "发票已出", failed: "扣款失败" };
const SYM: Record<Bill["cur"], string> = { AUD: "AUD ", EUR: "€", USD: "$", CNY: "¥" };
const money = (n: number, cur: Bill["cur"]) => `${SYM[cur]}${n.toFixed(2)}`;
/** same-currency amounts added up: "€452.45 + $29.00" */
const sumMoney = (bs: Bill[]) => {
  const by = new Map<Bill["cur"], number>();
  for (const b of bs) if (b.status !== "paid") by.set(b.cur, (by.get(b.cur) ?? 0) + b.amount);
  return [...by].map(([c, n]) => money(n, c)).join(" + ") || "都已付";
};

const billGroups: Record<string, DayGroup> = {
  card: { label: "银行卡自动扣", color: "s1" },
  balance: { label: "账户余额", color: "s4" },
  manual: { label: "手动付", color: "s2" },
};
const BILLS: Omit<Bill, "date" | "value" | "tone" | "sub">[] = [
  { id: "vultr", title: "Vultr VPS", amount: 24, cur: "USD", group: "card", status: "failed" },
  { id: "aws", title: "AWS", amount: 63.2, cur: "USD", group: "card", status: "paid" },
  { id: "wepc", title: "WePC 宽带", amount: 19.9, cur: "AUD", group: "manual", status: "unpaid" },
  { id: "hetzner", title: "Hetzner 存储盒", amount: 42.5, cur: "EUR", group: "card", status: "unpaid" },
  { id: "domain", title: "域名 .bond 续费", amount: 12.5, cur: "USD", group: "balance", status: "invoiced" },
  { id: "cf", title: "Cloudflare Pro", amount: 25, cur: "USD", group: "card", status: "unpaid" },
  { id: "icloud", title: "iCloud 200G", amount: 21, cur: "CNY", group: "balance", status: "unpaid" },
  { id: "notion", title: "Notion", amount: 10, cur: "USD", group: "card", status: "unpaid" },
  { id: "figma", title: "Figma", amount: 15, cur: "USD", group: "card", status: "unpaid" },
  { id: "1pw", title: "1Password 家庭版", amount: 36, cur: "USD", group: "card", status: "unpaid" },
  { id: "gh", title: "GitHub Copilot", amount: 10, cur: "USD", group: "card", status: "unpaid" },
  { id: "ovh", title: "OVH 独服", amount: 409.95, cur: "EUR", group: "manual", status: "invoiced" },
  { id: "netflix", title: "Netflix", amount: 98, cur: "CNY", group: "balance", status: "unpaid" },
  { id: "tailscale", title: "Tailscale", amount: 6, cur: "USD", group: "card", status: "unpaid" },
];
const WHEN: Record<string, number> = { vultr: -2, aws: -1, wepc: 0, hetzner: 2, domain: 3, cf: 6, icloud: 9, notion: 13, figma: 13, "1pw": 13, gh: 13, ovh: 20, netflix: 27, tailscale: 41 };
const paid = state<Record<string, boolean>>("paid", {});

function bills(): Bill[] {
  return BILLS.map((b) => {
    const status = paid.value[b.id] ? "paid" : b.status;
    const days = WHEN[b.id]!;
    // warn = has to be paid by hand / topped up soon; bad = failed or overdue
    const tone = status === "failed" || (status !== "paid" && days < 0) ? "bad" : status !== "paid" && (b.group === "manual" || b.group === "balance") && days <= 3 ? "warn" : undefined;
    const how = billGroups[b.group!]!.label;
    const sub = status === "paid" ? `已付 · ${how}` : status === "failed" ? `扣款失败 · ${how}` : status === "invoiced" ? `发票已出 · ${how}` : how;
    return { ...b, status, date: on(days), value: money(b.amount, b.cur), tone, sub };
  });
}

// deadlines: no money, grouped by project, tone by how close they are
const dueGroups: Record<string, DayGroup> = { paper: { label: "论文", color: "s5" }, release: { label: "发布", color: "s1" }, course: { label: "课程作业", color: "s3" } };
const DUE: { id: string; title: string; group: string; days: number; done?: boolean }[] = [
  { id: "d1", title: "相关工作初稿", group: "paper", days: -1 },
  { id: "d2", title: "v2.3 冻结代码", group: "release", days: 1 },
  { id: "d3", title: "作业 4：动态规划", group: "course", days: 1 },
  { id: "d4", title: "实验部分图表", group: "paper", days: 5 },
  { id: "d5", title: "v2.3 发布", group: "release", days: 8 },
  { id: "d6", title: "期中报告", group: "course", days: 12 },
  { id: "d7", title: "投稿截止 23:59 AoE", group: "paper", days: 19 },
  { id: "d8", title: "作业 3：图算法", group: "course", days: -4, done: true },
];
const deadlines = (): DayEvent[] =>
  DUE.map((d) => ({
    id: d.id,
    date: on(d.days),
    title: d.title,
    group: d.group,
    tone: d.done ? undefined : d.days < 0 ? "bad" : d.days <= 2 ? "warn" : undefined,
    value: d.done ? "已交" : d.days < 0 ? `逾期 ${-d.days} 天` : d.days === 0 ? "今天" : `${d.days} 天后`,
  }));
const picked = state<string | null>("picked-day", null);

// ---------------------------------------------------------------- page

export default function Page() {
  const bs = bills();
  const week = bs.filter((b) => b.status !== "paid" && b.date >= today && b.date <= on(7));
  const bad = bs.filter((b) => b.tone === "bad");
  const ds = deadlines();
  const soon = ds.filter((d) => d.tone === "warn" || d.tone === "bad");
  return (
    <Tabs
      tabs={[
        { id: "bills", label: "账单", icon: "receipt", badge: bad.length },
        { id: "due", label: "截止", icon: "calendar-clock", badge: soon.length, badgeTone: "warn" },
      ]}
    >
      <Tab id="bills">
        <Lead tone={bad.length ? "bad" : "neutral"} icon={bad.length ? undefined : "calendar-days"} sub={`7 天内要付 ${sumMoney(week)}`}>
          {bad.length ? `${bad.length} 笔扣款失败或逾期` : `7 天内 ${week.length} 笔要付`}
        </Lead>
        <Seg name="bill-view" items={[{ id: "month", label: "月历" }, { id: "list", label: "列表" }]}>
          <SegPane id="month">
            <MonthView name="bill" events={bs} groups={billGroups} sum={sumMoney} push={(b) => ["bill", b.id]} />
          </SegPane>
          <SegPane id="list">
            <AgendaView events={bs} groups={billGroups} from={on(-7)} days={60} sum={sumMoney} push={(b) => ["bill", b.id]} />
          </SegPane>
        </Seg>
        <InfoLink>
          <DataSource at={Date.now()}>演示数据：日期相对今天生成；真实页面从账单文件或 API 读。</DataSource>
          <p>黄色「!」= 手动付或要先往账户里存钱，3 天内到期；红色「!」= 扣款失败或已逾期。合计只算未付的，按币种分开加。</p>
        </InfoLink>
        {bs.map((b) => (
          <Push param="bill" id={b.id} title={b.title} back="账单">
            <Lead tone={b.tone ?? (b.status === "paid" ? "good" : "neutral")} sub={`${dayTitle(String(b.date))} · ${billGroups[b.group!]!.label}`}>
              {b.status === "paid" ? `已付 ${b.value}` : b.status === "failed" ? `扣款失败 ${b.value}` : `要付 ${b.value}`}
            </Lead>
            <Card>
              <KV items={[["金额", b.value], ["日期", dayTitle(String(b.date))], ["扣款来源", billGroups[b.group!]!.label], ["状态", STATUS[b.status]]]} />
            </Card>
            {b.status !== "paid" && (
              <Dock>
                <Button tone="primary" icon="check" name={`paid ${b.id}`} onPress={() => paid.set({ ...paid.value, [b.id]: true })} onUndo={() => paid.set({ ...paid.value, [b.id]: false })}>
                  标记已付
                </Button>
              </Dock>
            )}
          </Push>
        ))}
      </Tab>

      <Tab id="due">
        <Lead tone={soon.length ? "warn" : "good"} sub={picked.value ? `上次点的日期：${dayTitle(picked.value)}（已记进动作日志）` : "点日期看当天要交的东西"}>
          {soon.length ? `${soon.length} 项快到期或已逾期` : "这周没有截止"}
        </Lead>
        <MonthView name="due" events={ds} groups={dueGroups} onPick={(d) => picked.set(d)} />
      </Tab>
    </Tabs>
  );
}
