// Built-in UI strings. A page picks the language with `export const lang = "zh"` (default "en").
const zh: Record<string, string> = {
  never: "从未",
  "Nothing here yet": "暂无内容",
  "No rows": "没有数据",
  "No events": "没有事件",
  "No output yet": "还没有输出",
  "No data": "没有数据",
  "Collecting data": "正在采集数据",
  "The chart appears after the second sample.": "第二个采样点到达后显示曲线。",
  Suggested: "推荐",
  "Add a note": "补充说明",
  Pick: "选这个",
  Change: "改选",
  "Add a note (optional)": "补充说明（可选）",
  "Add a note (optional; fill in before tapping an option)": "补充说明（可选，先写再点选项）",
  Decided: "已决定",
  "Waiting for you": "等你决定",
  "Asks to confirm": "需要二次确认",
  "Zoom in": "放大",
  "Zoom out": "缩小",
  Fit: "适应",
  Back: "上一步",
  Next: "下一步",
  "Start over": "从头开始",
  Step: "第",
  "No places": "没有地点",
  Pages: "页面",
  Reconnecting: "重连中",
  Retry: "重试",
  "Page failed": "页面出错",
  Details: "详情",
  updated: "更新于",
  snapshot: "快照",
  Close: "关闭",
  more: "更多",
  OK: "正常",
  "Needs attention": "需处理",
  Failing: "失败",
  Info: "信息",
};
const tables: Record<string, Record<string, string>> = { zh };
/** Feature modules register their own built-in strings here (keeps this table short and merge-friendly). */
export function addStrings(l: string, table: Record<string, string>) {
  Object.assign((tables[l] ??= {}), table);
}
let current = "en";
let zone: string | undefined;
/** Page time zone (`export const tz = "Asia/Shanghai"`); undefined = server zone. */
export function setTz(z: string | undefined) {
  zone = z;
}
export const tz = () => zone;
export function setLang(l: string | undefined) {
  current = l && tables[l.slice(0, 2)] ? l.slice(0, 2) : "en";
}
export const lang = () => current;
export const t = (s: string) => tables[current]?.[s] ?? s;
