// Tailwind v4 compiled in-process; only classes actually rendered end up in the CSS.
import { compile } from "tailwindcss";
import twIndex from "tailwindcss/index.css" with { type: "text" };
import twTheme from "tailwindcss/theme.css" with { type: "text" };
import twPreflight from "tailwindcss/preflight.css" with { type: "text" };
import twUtilities from "tailwindcss/utilities.css" with { type: "text" };
import themeBase from "./theme.css" with { type: "text" };
import layoutCss from "./layout.css" with { type: "text" };
import chartsCss from "./charts.css" with { type: "text" };
import mapCss from "./map.css" with { type: "text" };
import deckCss from "./deck.css" with { type: "text" };
import calendarCss from "./calendar.css" with { type: "text" };
import feedbackCss from "./feedback.css" with { type: "text" };
import inputsCss from "./inputs.css" with { type: "text" };
import tableCss from "./table.css" with { type: "text" };
import batch2Css from "./batch2-css";
const themeCss = [themeBase, layoutCss, chartsCss, mapCss, deckCss, calendarCss, feedbackCss, inputsCss, tableCss, batch2Css].join("\n");
import { existsSync, readFileSync } from "node:fs";
import { paths } from "./home";

const files: Record<string, string> = {
  tailwindcss: twIndex,
  "tailwindcss/index.css": twIndex,
  "./theme.css": twTheme,
  "tailwindcss/theme.css": twTheme,
  "./preflight.css": twPreflight,
  "tailwindcss/preflight.css": twPreflight,
  "./utilities.css": twUtilities,
  "tailwindcss/utilities.css": twUtilities,
};

export class Css {
  private compiler: Awaited<ReturnType<typeof compile>> | null = null;
  private seen = new Set<string>();
  private cached = "";
  async init() {
    // a user theme (~/.aui/theme.css) is appended: it can override --aui-* variables, add @theme tokens or classes
    let input = themeCss;
    try {
      if (existsSync(paths.userTheme)) input += "\n/* user theme */\n" + readFileSync(paths.userTheme, "utf8");
    } catch {}
    this.compiler = await compile(input, {
      base: "/",
      loadStylesheet: async (id: string, base: string) => {
        const content = files[id];
        if (content == null) throw new Error(`aui css: cannot load ${id}`);
        return { path: id, base, content };
      },
    });
    this.cached = this.compiler.build([]);
  }
  /** Returns new CSS if `classes` added anything, else null. */
  update(classes: Iterable<string>): string | null {
    const fresh: string[] = [];
    for (const c of classes) if (!this.seen.has(c)) this.seen.add(c), fresh.push(c);
    if (!fresh.length) return null;
    this.cached = this.compiler!.build(fresh);
    return this.cached;
  }
  get css() {
    return this.cached;
  }
}
