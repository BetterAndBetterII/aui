// F4 demo: Decision layout="card" + Deck card flow + undo windows. Run: aui dev skills/aui/examples/deck-demo.tsx
import { Deck, DeckCard, DeckNext, DeckClose, deckHref, Decision, Button, Card, Section, Headline, Icon, state, type DeckItem, type Option } from "aui";

export const title = "决策台";
export const lang = "zh";
export const tz = "Asia/Shanghai";
export const wide = true;

interface Q {
  id: string;
  project: string;
  who: string;
  wait: string;
  lvl: 1 | 2 | 3;
  cost: string;
  q: string;
  since: string[];
  options: Option[];
  original?: string;
  preview?: boolean;
}

const COLS = ["专项", "…1124-1", "…1124-2", "avg@3"];
function ColPreview({ v }: { v: 1 | 2 | 3 }) {
  return (
    <div class="relative h-[260px] w-[240px] overflow-hidden rounded-[12px] bg-page p-2 text-fg">
      <div class="mb-1.5 flex h-7 items-center gap-2">
        {v !== 1 && <span class="ml-auto rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-med text-accent-ink">只改我的顺序</span>}
        {v !== 3 && <span class="inline-flex h-6 items-center gap-1 rounded-[7px] bg-accent-soft px-2 text-[12px] font-med text-accent-ink"><Icon name="columns-3" size={13} />列布局</span>}
      </div>
      <div class="overflow-hidden rounded-[8px] ring-1 ring-hair">
        <div class="grid grid-cols-4 bg-fill text-[12px] font-strong">{COLS.map((c, i) => <span class={i ? "truncate border-l border-hair px-1.5 py-1" : "truncate px-1.5 py-1"}>{c}</span>)}</div>
        {[0, 1, 2, 3, 4, 5].map((r) => (
          <div class="grid grid-cols-4 border-t border-hair bg-card">{COLS.map((_, i) => <span class="flex h-[22px] items-center px-1.5"><span class="h-1.5 rounded-full bg-fill-strong" style={{ width: `${40 + ((r * 7 + i * 13) % 45)}%` }} /></span>)}</div>
        ))}
      </div>
      {v !== 2 && (
        <div class="absolute w-[176px] rounded-[12px] bg-overlay p-2 text-[12px] leading-5 shadow-[0_10px_28px_rgb(0_0_0/0.22)] ring-1 ring-hair" style={{ left: v === 3 ? "40px" : "12px", top: v === 3 ? "118px" : "40px" }}>
          {["专项", "…1124-1", "…1124-2", "fx …avg@3"].map((n, i) => (
            <div class={i === 2 ? "flex h-6 items-center gap-1.5 rounded-[6px] bg-card px-1 shadow ring-2 ring-accent" : "flex h-6 items-center gap-1.5 px-1"}><Icon name="grip-vertical" size={12} class="text-fg3" /><Icon name="square-check" size={12} class="text-accent-ink" /><span class="truncate">{n}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

const QS: Q[] = [
  {
    id: "q-export", project: "notes-app", who: "导出 PDF 崩溃 · edge-2", wait: "等了 4 天", lvl: 3, cost: "不答：带空白页的笔记一直导不出来",
    q: "导出 PDF 崩溃：按方案 A 修复并部署吗？",
    since: ["根因找到了：空白页没有页眉对象", "你 3 天前在 edge-2 发过一条短指令"],
    options: [
      { value: "fix-deploy", label: "按方案 A 修复并部署", primary: true, why: "对着根因改，部署能回滚", confirm: "这是一次上线变更；出问题可以回滚。", confirmTitle: "修复后直接部署 notes-app？", confirmOk: "修复并部署" },
      { value: "pr", label: "先修复提 PR，部署前给我看", sub: "只开 PR，不上线" },
      { value: "no", label: "先不修", sub: "导出继续失败" },
    ],
    original: "「空白页没有页眉对象，导出时取页眉高度报错。方案 A：空白页按默认页眉处理。要我直接修复并部署吗？」",
  },
  {
    id: "q-bench", project: "评测平台", who: "榜单接入 · gpu-box", wait: "等了 10 天", lvl: 2, cost: "不答：两个榜单缺数据，正式环境不受影响",
    q: "榜单 A 和榜单 B 的全量数据，现在补跑吗？",
    since: ["两个榜都在测试平台跑通了，正式环境没碰", "你 13 小时前在 gpu-box 问过一次"],
    options: [
      { value: "run", label: "现在补跑（测试平台）", primary: true, why: "只在测试平台跑，风险低", lock: "花钱收不回", confirmTitle: "现在花钱补跑两个榜单？", confirm: "补跑会消耗约 $40 的推理额度，花出去收不回。", confirmOk: "开始补跑" },
      { value: "later", label: "先不跑，过几天再说", sub: "不花钱，榜单继续缺" },
      { value: "never", label: "不补跑了", sub: "按现有数据定稿，以后能补" },
      { value: "partial", label: "只补榜单 B", sub: "花一半钱，榜单 A 继续缺" },
    ],
  },
  {
    id: "q-cols", project: "评测平台", who: "拖拽方式 · gpu-box", wait: "刚刚", lvl: 1, cost: "不答：列顺序还是所有人共用一份",
    q: "个人列顺序用哪种拖法？",
    since: ["「列布局」只改你自己的显示", "表头现在能拖，但改的是所有人的顺序"],
    options: [
      { value: "popover", label: "浮层里拖列表", primary: true, why: "个人顺序和共享顺序分开", preview: <ColPreview v={1} /> },
      { value: "header", label: "直接在表头上拖", sub: "表头现在拖的是所有人的顺序", preview: <ColPreview v={2} /> },
      { value: "both", label: "两者都做", sub: "两处都能拖", preview: <ColPreview v={3} /> },
    ],
    preview: true,
  },
  {
    id: "q-alert", project: "Lumen", who: "告警通道接入 · eu-dev", wait: "等了 11 天", lvl: 1, cost: "不答：这一路告警从没验证过",
    q: "on-sync-failed 告警要不要也演练一次？",
    since: ["rev3 已上线，三项验收都有读回", "你 3 天前在 devbox 发过一条详细指令", "同项目的移动端走查，你 09:30 选了提 PR"],
    options: [
      { value: "drill", label: "演练一次", primary: true, why: "只差这一路，演练完就结项", lock: "真发告警", confirmTitle: "往值班告警群真发一条测试告警？", confirm: "演练会真的往告警群发一条消息，发出去收不回。", confirmOk: "发测试告警" },
      { value: "skip", label: "不演练，按现在的验收结项", sub: "以后还能再演练" },
    ],
  },
  {
    id: "q-rss", project: "RSS 阅读器", who: "RSS 巡检 · eu-dev", wait: "等了 11 天", lvl: 1, cost: "不答：9 月起卡着的旧问题继续挂着",
    q: "9 月卡着的旧问题，第 1 步现在就做吗？",
    since: ["v0.0.615 已上线，Agent 确认没有回归", "近 7 天你没在这个项目发过消息"],
    options: [
      { value: "now", label: "现在做第 1 步", primary: true, why: "新版本已稳，不会冲突" },
      { value: "wait", label: "再等等", sub: "继续挂着，什么都不改" },
      { value: "drop", label: "这个旧问题不做了", sub: "关掉这项，以后可重提" },
    ],
  },
];

const answers = state<Record<string, { value: string; label: string; note?: string; at: number }>>("answers", {});
const skipped = state<Record<string, number>>("skipped", {});
const snoozed = state<Record<string, string>>("snoozed", {});
const pressed = state<number>("pressed", 0);

const LVL_ICON = { 3: "flame", 2: "hourglass", 1: "clock" } as const;
const LVL_TONE = { 3: "bad", 2: "warn", 1: "neutral" } as const;

function pick(q: Q, value: string, note?: string) {
  const label = value === "other" ? "其他意见" : String(q.options.find((o) => o.value === value)?.label ?? value);
  answers.update((a) => ({ ...a, [q.id]: { value, label, note, at: Date.now() } }));
}
function undo(q: Q, what: string) {
  if (what === "skip") skipped.update(({ [q.id]: _, ...r }) => r);
  else if (what === "snooze") snoozed.update(({ [q.id]: _, ...r }) => r);
  else answers.update(({ [q.id]: _, ...r }) => r);
}

function card(q: Q) {
  const a = answers.value[q.id];
  return (
    <Decision
      layout="card"
      id={q.id}
      title={q.q}
      who={q.who}
      cost={{ tone: LVL_TONE[q.lvl], icon: LVL_ICON[q.lvl], text: q.cost }}
      since={q.since}
      more={q.original ? <><div class="text-meta text-fg2">Agent 原话</div><blockquote class="border-l-[3px] border-accent pl-3 text-body">{q.original}</blockquote><div class="text-meta text-fg3">推荐和后果是本页整理的。</div></> : undefined}
      options={q.options}
      context={{ project: q.project, agent: "demo" }}
      chosen={a ? { value: a.value, note: a.note, at: a.at } : null}
      onPick={(v, note) => pick(q, v, note)}
      onSkip={() => skipped.update((s) => ({ ...s, [q.id]: Date.now() }))}
      onSnooze={(until) => snoozed.update((s) => ({ ...s, [q.id]: until }))}
      onUndo={(what) => undo(q, what)}
    />
  );
}

export default function Page() {
  const items: DeckItem[] = QS.map((q) => ({
    id: q.id,
    group: q.project,
    node: card(q),
    status: answers.value[q.id] ? "done" : snoozed.value[q.id] ? "later" : skipped.value[q.id] ? "skipped" : "open",
    answer: answers.value[q.id]?.label,
    title: q.q,
    meta: q.wait,
    icon: LVL_ICON[q.lvl],
    tone: LVL_TONE[q.lvl],
  }));
  const open = items.filter((x) => x.status === "open" || x.status === "skipped");
  const groups = [...new Set(QS.map((q) => q.project))];
  const interludes: Record<string, any> = {};
  groups.forEach((g, gi) => {
    const mine = QS.filter((q) => q.project === g);
    const nextG = groups.slice(gi + 1).find((x) => QS.some((q) => q.project === x && !answers.value[q.id]));
    const nq = QS.find((q) => q.project === nextG && !answers.value[q.id]);
    interludes[g] = (
      <DeckCard title={`${g} 这一轮答完了`} actions={<><DeckNext /><div class="flex justify-center"><DeckClose /></div></>}>
        <div class="text-pretty">{mine.map((q) => (answers.value[q.id] ? `${q.q.replace(/？$/, "")}：${answers.value[q.id]!.label}` : `${q.q.replace(/？$/, "")}：稍后再问`)).join("；")}</div>
        <span class="inline-flex items-center gap-1 text-meta text-good-ink"><Icon name="circle-check" size={15} />Agent 都收到了</span>
        {nq && (
          <div class="mt-6 w-full text-left">
            <div class="text-meta text-fg2">下一个</div>
            <div class="flex min-h-14 items-center gap-3 py-2"><span class="grid size-9 place-items-center rounded-[10px] bg-fill text-fg2"><Icon name={LVL_ICON[nq.lvl]} size={18} /></span><div class="min-w-0 flex-1"><div class="text-body font-med">{nq.project}</div><div class="truncate text-meta text-fg2">{nq.q}</div></div><span class="text-meta text-fg2">{nq.wait.replace("等了 ", "")}</span></div>
          </div>
        )}
      </DeckCard>
    );
  });
  const first = open[0];
  const deck = (
    <Deck
      id="queue"
      title="决策台"
      items={items}
      interludes={interludes}
      done={<DeckCard icon="check-check" title="这一轮都答完了" actions={<DeckClose class="justify-center">回首页</DeckClose>}><span class="inline-flex items-center gap-1 text-meta text-good-ink"><Icon name="circle-check" size={15} />Agent 都收到了</span></DeckCard>}
      empty={<DeckCard icon="circle-check" title="没有在等你的决定" actions={<DeckClose class="justify-center">回首页</DeckClose>}>新问题来了会通知你。</DeckCard>}
    />
  );
  return (
    <>
      <div class="flex flex-col gap-4 lg:hidden">
      <Headline title={open.length ? `${open.length} 件事在等你拍板` : "没有在等你的决定"} tone={open.length ? "warn" : "good"} />
      <Card>
        {QS.map((q) => (
          <a href={deckHref(q.id)} class="flex min-h-14 items-center gap-3 border-b border-hair py-2 last:border-0">
            <span class="text-fg2"><Icon name={LVL_ICON[q.lvl]} size={18} /></span>
            <span class="min-w-0 flex-1"><span class="block text-body font-med">{q.project}</span><span class="block truncate text-meta text-fg2">{q.q}</span></span>
            <span class="text-meta text-fg2">{answers.value[q.id] ? `已答：${answers.value[q.id]!.label}` : q.wait.replace("等了 ", "")}</span>
          </a>
        ))}
      </Card>
      {first && <Button tone="primary" full size="lg" href={deckHref(first.id)} icon="play">开始（{open.length} 件）</Button>}
      </div>
      <h1 class="hidden text-title font-strong lg:block">{open.length ? `${open.length} 件事在等你拍板` : "没有在等你的决定"}</h1>
      {deck}
      <Section title="通用撤销窗口（Button onUndo）">
        <Card>
          <div class="flex items-center justify-between gap-3">
            <span class="text-meta text-fg2">按了 {pressed.value} 次</span>
            <Button tone="primary" name="announce" onPress={() => pressed.update((n) => n + 1)} onUndo={() => pressed.update((n) => n - 1)} confirmTitle="往团队群发一条公告？" confirm="演示：不会真的发。" confirmOk="发公告">发公告</Button>
          </div>
        </Card>
      </Section>
      <Section title="重置">
        <Button name="reset" onPress={() => { answers.set({}); skipped.set({}); snoozed.set({}); }}>清空答案</Button>
      </Section>
    </>
  );
}
