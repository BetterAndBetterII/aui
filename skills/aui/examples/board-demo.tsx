// Board demo: a fictional SaaS ("Orbit") explained on whiteboard boards — the six classic layouts, drill-down into
// sub-boards and a flow sheet, detail drawers, a 现状 / 目标 / 仅本周变更 layer filter, and the phone outline.
//   aui check examples/board-demo.tsx --width 390,1440
import { BoardDeck, FlowSheet, KV, Badge, Decision, Items, Item, state, type BoardSpec } from "aui";

export const title = "Orbit 平台架构";
export const lang = "zh";
export const icon = "network";
export const description = "白板式架构画板：6 类构图、下钻、详情抽屉、图层";

// ---------------------------------------------------------------- 1. 分层主链 (layered main chain)
const overview: BoardSpec = {
  rows: [
    ["web", "app", "openapi"],
    ["risk", "gateway", "search"],
    ["auth", "order", "billing"],
    ["db", "mq", "oss"],
  ],
  nodes: [
    { id: "web", label: "Web 控制台", kind: "green", icon: "monitor" },
    { id: "app", label: "移动 App", kind: "green", icon: "smartphone" },
    { id: "openapi", label: "开放 API", kind: "green", icon: "plug" },
    { id: "risk", label: "风控引擎", kind: "salmon", lines: ["规则 + 模型"] },
    { id: "gateway", label: "API 网关", kind: "st", lines: ["鉴权 · 限流 · 路由", "日均 1.2 亿次请求"], num: 1, detail: "gw" },
    { id: "search", label: "搜索服务", kind: "todo", lines: ["Q3 上线"] },
    { id: "auth", label: "账号中心", lines: ["SSO / 多租户"], detail: "auth" },
    { id: "order", label: "订单中心", kind: "core", lines: ["下单 · 履约 · 退款"], num: 2, drill: "order-flow" },
    { id: "billing", label: "计费服务", lines: ["按量 + 订阅"], drill: "billing-sheet", badge: "改造中", badgeTone: "warn" },
    { id: "db", label: "主数据库", shape: "database", drill: "data-chain" },
    { id: "mq", label: "消息队列", kind: "salmon", lines: ["事件总线"] },
    { id: "oss", label: "对象存储", shape: "database" },
  ],
  edges: [
    { from: "web", to: "gateway", junction: "in" },
    { from: "app", to: "gateway", junction: "in" },
    { from: "openapi", to: "gateway", junction: "in" },
    { from: "gateway", to: "risk", label: "风险评分" },
    { from: "gateway", to: "search", label: "检索", todo: true },
    { from: "gateway", to: "auth", label: "校验令牌" },
    { from: "gateway", to: "order", label: "下单请求" },
    { from: "gateway", to: "billing", label: "用量上报" },
    { from: "order", to: "mq", label: "订单事件" },
    { from: "order", to: "db", label: "读写" },
    { from: "mq", to: "billing", label: "异步计费" },
    { from: "billing", to: "oss", label: "账单归档" },
  ],
  zones: [
    { id: "clients", label: "接入端", nodes: ["web", "app", "openapi"] },
    { id: "svc", label: "业务服务", nodes: ["auth", "order", "billing"] },
    { id: "infra", label: "数据与消息", nodes: ["db", "mq", "oss"], pos: "bottom" },
  ],
  conclusion: "所有流量只经网关进入；订单中心是核心，计费正在从同步改为事件驱动。",
};

// ---------------------------------------------------------------- 2. 双泳道流程 (two swim lanes)
const orderFlow: BoardSpec = {
  rows: [
    ["browse", "submit", "pay", "notify"],
    [null, "stock", "create", "ship"],
  ],
  nodes: [
    { id: "browse", label: "浏览商品", kind: "green", num: 1 },
    { id: "submit", label: "提交订单", kind: "green", num: 2 },
    { id: "pay", label: "完成支付", kind: "green", num: 4 },
    { id: "notify", label: "收到发货通知", num: 6 },
    { id: "stock", label: "库存够吗？", shape: "diamond" },
    { id: "create", label: "创建订单", kind: "st", lines: ["锁库存 15 分钟"], num: 3, detail: "create" },
    { id: "ship", label: "生成发货单", num: 5 },
  ],
  edges: [
    { from: "browse", to: "submit" },
    { from: "submit", to: "stock", label: "校验" },
    { from: "stock", to: "create", label: "有货" },
    { from: "create", to: "pay", label: "待支付" },
    { from: "pay", to: "ship", label: "支付成功" },
    { from: "ship", to: "notify", label: "推送" },
  ],
  zones: [
    { id: "user", label: "用户侧", nodes: ["browse", "submit", "pay", "notify"] },
    { id: "platform", label: "平台侧", nodes: ["stock", "create", "ship"], pos: "bottom" },
  ],
  conclusion: "一单从提交到发货 6 步，平台侧只有「创建订单」是同步的。",
};

// ---------------------------------------------------------------- 3. 横向链路 + 下方圆柱存储 (chain over stores)
const dataChain: BoardSpec = {
  rows: [
    ["collect", "ingest", "clean", "serve", "bi"],
    [null, "stream", "lake", "olap", null],
  ],
  nodes: [
    { id: "collect", label: "埋点采集", kind: "green", lines: ["Web / App SDK"] },
    { id: "ingest", label: "实时接入", lines: ["每秒 3 万条"] },
    { id: "clean", label: "清洗聚合", kind: "st", lines: ["去重 · 补维度"] },
    { id: "serve", label: "指标服务", kind: "green" },
    { id: "bi", label: "经营看板", kind: "todo", lines: ["下月接入"] },
    { id: "stream", label: "消息流", shape: "database" },
    { id: "lake", label: "数据湖", shape: "database" },
    { id: "olap", label: "分析库", shape: "database" },
  ],
  edges: [
    { from: "collect", to: "ingest", label: "上报" },
    { from: "ingest", to: "clean", label: "原始事件" },
    { from: "clean", to: "serve", label: "指标" },
    { from: "serve", to: "bi", label: "查询", todo: true },
    { from: "ingest", to: "stream" },
    { from: "clean", to: "lake", both: true },
    { from: "serve", to: "olap", both: true },
  ],
  conclusion: "链路上只有清洗一处做计算，三种存储各管一段。",
};

// ---------------------------------------------------------------- 4. 多行系统关系 (systems on several rows)
const systems: BoardSpec = {
  rows: [
    ["crm", "sso", "pay"],
    ["ops", "orbit", "notify"],
    ["sec", "data", "support"],
  ],
  nodes: [
    { id: "crm", label: "客户管理", lines: ["外部 SaaS"] },
    { id: "sso", label: "企业 SSO", lines: ["外部 SaaS"] },
    { id: "pay", label: "支付通道", lines: ["外部 SaaS"] },
    { id: "ops", label: "运维平台", kind: "salmon" },
    { id: "orbit", label: "Orbit 平台", kind: "st", lines: ["对内对外的唯一入口"], drill: "sot" },
    { id: "notify", label: "通知中心", kind: "green" },
    { id: "sec", label: "安全审计", kind: "todo", lines: ["评估中"] },
    { id: "data", label: "数据中台", kind: "core", drill: "sot" },
    { id: "support", label: "客服工单", kind: "green" },
  ],
  edges: [
    { from: "crm", to: "orbit", label: "客户同步" },
    { from: "sso", to: "orbit", label: "单点登录" },
    { from: "orbit", to: "pay", label: "发起扣款" },
    { from: "ops", to: "orbit", label: "发布 / 回滚" },
    { from: "orbit", to: "notify", label: "消息" },
    { from: "orbit", to: "data", label: "业务数据" },
    { from: "sec", to: "data", label: "审计日志", todo: true },
    { from: "notify", to: "support", label: "转工单" },
  ],
  zones: [{ id: "ext", label: "外部服务", nodes: ["crm", "sso", "pay"] }],
  conclusion: "外部三家服务都只和平台对接，内部系统不直连外部。",
};

// ---------------------------------------------------------------- 5. 并列 SOT 列 (parallel sources of truth)
const sot: BoardSpec = {
  rows: [
    ["crmsrc", "ordsrc", "finsrc"],
    ["custdb", "orddb", "findb"],
    ["custuse", "orduse", "finuse"],
  ],
  nodes: [
    { id: "crmsrc", label: "客户管理", lines: ["外部 SaaS"] },
    { id: "ordsrc", label: "订单中心", kind: "core" },
    { id: "finsrc", label: "财务系统", lines: ["月结"] },
    { id: "custdb", label: "客户主数据", shape: "database" },
    { id: "orddb", label: "订单主数据", shape: "database" },
    { id: "findb", label: "财务主数据", shape: "database" },
    { id: "custuse", label: "营销 / 客服", kind: "green" },
    { id: "orduse", label: "数据中台", kind: "st", lines: ["只读三份主数据"] },
    { id: "finuse", label: "对账 / 报表", kind: "green" },
  ],
  edges: [
    { from: "crmsrc", to: "custdb", label: "每小时同步" },
    { from: "ordsrc", to: "orddb", label: "实时写入" },
    { from: "finsrc", to: "findb", label: "月结导入" },
    { from: "custdb", to: "custuse" },
    { from: "orddb", to: "orduse" },
    { from: "findb", to: "finuse" },
    { from: "custdb", to: "orduse" },
    { from: "findb", to: "orduse" },
  ],
  zones: [
    { id: "c1", label: "客户 SOT", nodes: ["crmsrc", "custdb", "custuse"] },
    { id: "c2", label: "订单 SOT", nodes: ["ordsrc", "orddb", "orduse"] },
    { id: "c3", label: "财务 SOT", nodes: ["finsrc", "findb", "finuse"] },
  ],
  conclusion: "每类数据只有一个权威来源，中台只读不写。",
};

// ---------------------------------------------------------------- 6. 阶段 × 模块路线图 (phases × modules) + layers
const NOW = ["now", "target"], TARGET = ["target"];
const roadmap: BoardSpec = {
  rows: [
    [null, "q1", "q2", "q3"],
    ["mgw", "g1", "g2", "g3"],
    ["mdata", "d1", "d2", "d3"],
    ["mbill", "b1", "b2", "b3"],
  ],
  nodes: [
    { id: "q1", label: "Q1 打底", kind: "salmon" },
    { id: "q2", label: "Q2 扩展", kind: "salmon" },
    { id: "q3", label: "Q3 智能化", kind: "salmon" },
    { id: "mgw", label: "网关", icon: "shield" },
    { id: "mdata", label: "数据", icon: "database" },
    { id: "mbill", label: "计费", icon: "receipt" },
    { id: "g1", label: "统一鉴权", kind: "green", layers: NOW, badge: "已上线", badgeTone: "good" },
    { id: "g2", label: "多区域路由", layers: NOW, change: "added" },
    { id: "g3", label: "智能限流", kind: "todo", layers: TARGET },
    { id: "d1", label: "埋点规范", kind: "green", layers: NOW, badge: "已上线", badgeTone: "good" },
    { id: "d2", label: "实时指标", kind: "st", layers: NOW, change: "changed", lines: ["延迟 5 分钟 → 30 秒"] },
    { id: "d3", label: "异常预测", kind: "todo", layers: TARGET },
    { id: "b1", label: "按量计费", kind: "green", layers: NOW, badge: "已上线", badgeTone: "good" },
    { id: "b2", label: "事件驱动计费", layers: NOW, change: "added", drill: "billing-sheet" },
    { id: "b3", label: "自助对账", kind: "todo", layers: TARGET },
  ],
  edges: [
    { from: "g1", to: "g2", layers: NOW },
    { from: "g2", to: "g3", layers: TARGET },
    { from: "d1", to: "d2", layers: NOW },
    { from: "d2", to: "d3", layers: TARGET },
    { from: "b1", to: "b2", layers: NOW },
    { from: "b2", to: "b3", layers: TARGET },
    { from: "d2", to: "b2", label: "用量数据", layers: NOW, change: "added" },
  ],
  legend: { st: "本季重点", green: "已上线", plain: "进行中", todo: "计划中", salmon: "阶段" },
  conclusion: "本周新增两项（多区域路由、事件驱动计费），实时指标延迟降到 30 秒。",
};

const decided = state<Record<string, { value: string; at: number }>>("decided", {});

export default function Page() {
  return (
    <BoardDeck
      title="Orbit 平台架构"
      views={[
        { id: "overview", title: "架构全景", sub: "点框下钻 · 点 ① 看详情", board: overview },
        { id: "systems", title: "系统关系", sub: "谁和谁对接", board: systems },
        { id: "roadmap", title: "演进路线", sub: "阶段 × 模块", board: roadmap },
      ]}
      panes={[
        { id: "order-flow", title: "下单流程", sub: "用户侧 / 平台侧双泳道", board: orderFlow },
        { id: "data-chain", title: "数据链路", sub: "从采集到看板", board: dataChain },
        { id: "sot", title: "主数据", sub: "三份 SOT 并列", board: sot },
        {
          id: "billing-sheet",
          title: "计费改造",
          parent: "overview",
          content: (
            <FlowSheet
              tag="计费服务"
              tagTone="warn"
              title="一张账单现在怎么出来？"
              desc="从同步扣费改为事件驱动：用量先进消息队列，计费异步汇总，月底出账。"
              steps={[
                { title: "用量上报", sub: "网关每次请求记一条用量", icon: "activity" },
                { title: "事件入队", sub: "消息队列按租户分区", icon: "inbox" },
                { title: "异步汇总", sub: "每小时汇总一次", icon: "calculator", tone: "good" },
                { title: "月底出账", sub: "账单归档到对象存储", icon: "receipt" },
              ]}
              rows={[
                { label: "API 网关", role: "上报用量", detail: "每次请求 1 条，失败重试 3 次", tag: "已上线", tagTone: "good" },
                { label: "消息队列", role: "缓冲 + 重放", detail: "保留 7 天，可按租户重放" },
                { label: "计费服务", role: "汇总 + 出账", detail: "从同步扣费改为每小时汇总", tag: "改造中", tagTone: "warn", push: ["detail", "billing"] },
                { label: "对象存储", role: "账单归档", detail: "PDF + 明细 CSV，保留 3 年" },
              ]}
              conclusion="改造后计费不再拖慢下单：下单路径少一次同步调用。"
            />
          ),
        },
      ]}
      layers={[
        { id: "now", label: "现状" },
        { id: "target", label: "目标" },
        { id: "changes", label: "仅本周变更", changes: true },
      ]}
      details={[
        {
          id: "gw",
          title: "API 网关",
          body: [
            <KV items={[["负责", "平台组"], ["请求量", "日均 1.2 亿次"], ["可用性", "99.95%（近 30 天）"], ["部署", "3 个区域，每区 6 实例"]]} />,
            <Items>
              <Item icon="git-pull-request" title="限流规则改为按租户" sub="已合入 · 本周" href="https://example.com/orbit/pr/101" />
              <Item icon="file-text" title="网关设计文档" sub="v3" href="https://example.com/orbit/docs/gateway" />
            </Items>,
          ],
        },
        {
          id: "auth",
          title: "账号中心",
          body: [<KV items={[["负责", "身份组"], ["登录方式", "密码 / SSO / 扫码"], ["租户", "1,240 个"]]} />],
        },
        {
          id: "create",
          title: "创建订单",
          body: [
            <KV items={[["耗时 P95", "120 ms"], ["库存锁", "15 分钟自动释放"]]} />,
            <Badge tone="good" icon="circle-check">
              本周无故障
            </Badge>,
          ],
        },
        {
          id: "billing",
          title: "计费改造 · 待拍板",
          body: [
            <KV items={[["状态", "灰度 10% 租户"], ["风险", "月底出账要和旧账单对齐"]]} />,
            <Decision
              id="billing-cutover"
              title="下周把事件驱动计费放到 50% 租户？"
              options={[
                { value: "go", label: "放到 50%", primary: true, hint: "旧账单并行对比 2 周" },
                { value: "wait", label: "再等一周", hint: "先补齐对账脚本" },
              ]}
              chosen={decided.value["billing-cutover"]?.value}
              onPick={(value) => decided.update((d) => ({ ...d, "billing-cutover": { value, at: Date.now() } }))}
            />,
          ],
        },
      ]}
    />
  );
}
