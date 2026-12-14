import { BoardDeck, FlowSheet, KV, type BoardSpec } from "aui";

// A report built from whiteboard boards: views at the top, tap a box with "+" to drill into its sub-board, tap a box
// with "›" for its detail drawer. Run `aui check <this file> --width 390,1440` — it also lints the boards.
export const title = "__TITLE__";
export const lang = "zh";

// One board = boxes on a grid (rows of ids), frames (zones) around groups, lines with labels.
// kind: st (the one protagonist) · core (1–2 key platforms) · plain · green (talks to st) · todo · salmon
const overview: BoardSpec = {
  rows: [
    ["client", "api", "worker"],
    [null, "db", null],
  ],
  nodes: [
    { id: "client", label: "客户端", kind: "green", icon: "monitor" },
    { id: "api", label: "主服务", kind: "st", lines: ["这周的重点"], detail: "api" },
    { id: "worker", label: "后台任务", kind: "salmon", drill: "worker" },
    { id: "db", label: "数据库", shape: "database" },
  ],
  edges: [
    { from: "client", to: "api", label: "请求" },
    { from: "api", to: "worker", label: "投递任务" },
    { from: "api", to: "db", label: "读写" },
  ],
  zones: [{ id: "svc", label: "服务端", nodes: ["api", "worker", "db"] }],
  conclusion: "一句话结论：本周做完了什么、还差什么。",
};

export default function Page() {
  return (
    <BoardDeck
      views={[{ id: "overview", title: "全景", board: overview }]}
      panes={[
        {
          id: "worker",
          title: "后台任务",
          content: (
            <FlowSheet
              tag="后台任务"
              title="一个任务怎么跑完？"
              desc="一句说明。"
              steps={[
                { title: "入队", icon: "inbox" },
                { title: "执行", icon: "play" },
                { title: "回写结果", icon: "check" },
              ]}
              rows={[
                { label: "调度器", role: "分配任务", detail: "每分钟扫描一次" },
                { label: "执行器", role: "跑任务", detail: "失败重试 3 次" },
              ]}
              conclusion="结论：任务链路已打通。"
            />
          ),
        },
      ]}
      details={[{ id: "api", title: "主服务", body: <KV items={[["负责人", "—"], ["状态", "进行中"]]} /> }]}
    />
  );
}
