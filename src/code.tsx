/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Code: CodeBlock (highlighting, line numbers, collapse, copy), Diff (unified / side by side), Tree (file tree).
// Highlighting runs on the server with a small built-in tokenizer (no dependency); code is sent as one trusted HTML
// unit per block. Expanding, wrapping, copying and the diff layout switch are browser state (client-code.js).
import { h, Fragment, raw, type ActionEvent } from "./jsx";
import { esc } from "./render";
import { lang } from "./i18n";
import { cx, Icon, ink, type Tone } from "./components";

void Fragment;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);

// ---------------------------------------------------------------- tokenizer

/** token classes: c comment · s string · n number · k keyword · b literal/builtin · f function · t type · p key/property
 *  · v variable · a attribute · g tag · i inserted · d deleted · m meta */
export type Token = [cls: string, text: string];
type Rule = [cls: string, re: RegExp];

const STR_D = /"(?:[^"\\\n]|\\.)*"/, STR_S = /'(?:[^'\\\n]|\\.)*'/, STR_B = /`(?:[^`\\]|\\[\s\S])*`/;
const NUM = /\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?[nfFL]?)\b/;
const C_LINE = /\/\/[^\n]*/, C_BLOCK = /\/\*[\s\S]*?\*\//, HASH = /(?<![\w$&])#[^\n]*/;
const FN = /\b[A-Za-z_$][\w$]*(?=\s*\()/, TYPE = /\b[A-Z][A-Za-z0-9_]*[a-z][A-Za-z0-9_]*\b/;
const kw = (words: string, cls = "k"): Rule => [cls, new RegExp(`\\b(?:${words.trim().split(/\s+/).join("|")})\\b`)];
const LIT = kw("true false null undefined NaN Infinity None True False nil", "b");

const JS_KW = "break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await as interface type enum implements private protected public readonly declare namespace abstract satisfies keyof infer is get set";
const C_KW = "auto break case catch char class const continue default delete do double else enum extern final finally float for friend goto if inline int long namespace new operator private protected public register return short signed sizeof static struct switch template this throw try typedef union unsigned using virtual void volatile while import package extends implements interface instanceof abstract boolean byte synchronized throws transient native var val fun object when is in out override open data sealed companion lateinit func let guard defer protocol extension self Self init deinit where async await yield string bool dynamic foreach lock readonly ref params get set";
const RULES: Record<string, Rule[]> = {
  js: [["c", C_BLOCK], ["c", C_LINE], ["s", STR_B], ["s", STR_D], ["s", STR_S], ["n", NUM], LIT, kw(JS_KW), ["f", FN], ["t", TYPE]],
  py: [["s", /(?:[rbfuRBFU]{1,2})?(?:"""[\s\S]*?"""|'''[\s\S]*?''')/], ["c", HASH], ["s", /(?:[rbfuRBFU]{1,2})?(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/], ["n", NUM], LIT, ["m", /@[\w.]+/], kw("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self"), ["f", FN], ["t", TYPE]],
  go: [["c", C_BLOCK], ["c", C_LINE], ["s", STR_B], ["s", STR_D], ["s", STR_S], ["n", NUM], LIT, kw("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var"), kw("string int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 float32 float64 bool byte rune error any make len cap append new panic recover iota", "t"), ["f", FN], ["t", TYPE]],
  rust: [["c", C_BLOCK], ["c", C_LINE], ["s", STR_D], ["s", /'(?:[^'\\\n]|\\.)'/], ["n", NUM], LIT, ["m", /#!?\[[^\]\n]*\]/], ["f", /\b[a-z_][\w]*!/], kw("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while Some None Ok Err"), kw("i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box", "t"), ["f", FN], ["t", TYPE]],
  c: [["c", C_BLOCK], ["c", C_LINE], ["m", /^\s*#\s*\w+[^\n]*/m], ["s", STR_D], ["s", STR_S], ["n", NUM], LIT, ["m", /@\w+/], kw(C_KW), ["f", FN], ["t", TYPE]],
  sh: [["c", HASH], ["s", STR_D], ["s", /'[^']*'/], ["v", /\$\{[^}\n]*\}|\$\w+|\$[@*#?$!-]/], ["n", /\b\d+\b/], kw("if then else elif fi for while until do done case esac in function return local export readonly declare set unset shift exit source alias select time"), ["a", /(?<=\s)--?[A-Za-z][\w-]*/], ["f", /(?<=^|[|;&]\s*|\$\(\s*)(?:sudo\s+)?[A-Za-z_][\w.-]*(?=\s|$)/m]],
  sql: [["c", /--[^\n]*/], ["c", C_BLOCK], ["s", STR_S], ["s", STR_D], ["n", NUM], kw("true false null", "b"), kw("select from where and or not insert into values update set delete create table index view drop alter add column primary key foreign references join left right inner outer full cross on group by order having limit offset as distinct union all case when then else end is like ilike in between exists returning with begin commit rollback default unique check constraint if replace trigger function procedure language returns grant revoke asc desc count sum avg min max coalesce cast interval now"), kw("int integer bigint smallint serial bigserial text varchar char boolean bool date timestamp timestamptz time numeric decimal real float double json jsonb uuid bytea", "t"), ["f", FN]],
  json: [["c", C_LINE], ["c", C_BLOCK], ["p", /"(?:[^"\\\n]|\\.)*"(?=\s*:)/], ["s", STR_D], ["n", /-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/], kw("true false null", "b")],
  yaml: [["c", HASH], ["p", /^[ \t]*(?:- +)?[\w.\-/"'$@]+(?=[ \t]*:(?:[ \t]|$))/m], ["s", STR_D], ["s", STR_S], ["v", /[&*][\w-]+/], ["m", /^(?:---|\.\.\.)$|!![\w]+/m], ["n", /(?<=:[ \t]+|-[ \t]+)-?\d+(?:\.\d+)?\b/], kw("true false null yes no on off", "b")],
  toml: [["c", /(?<![\w"'])[#;][^\n]*/], ["t", /^[ \t]*\[\[?[^\]\n]*\]\]?/m], ["p", /^[ \t]*[\w.\-"]+(?=[ \t]*=)/m], ["s", /"""[\s\S]*?"""/], ["s", STR_D], ["s", STR_S], ["n", NUM], kw("true false", "b")],
  css: [["c", C_BLOCK], ["s", STR_D], ["s", STR_S], ["k", /@[\w-]+/], ["p", /(?<![\w-])--?[a-zA-Z][\w-]*(?=\s*:[^;{}\n]*[;}]|\s*:[^;{}\n]*$)/m], ["n", /#[\da-fA-F]{3,8}\b|-?\b\d+(?:\.\d+)?(?:px|r?em|%|v[hw]|dvh|s|ms|deg|fr|ch|ex|pt)?\b/], ["k", /!important/], ["f", /\b[\w-]+(?=\()/], ["t", /(?<=[\s,{}]|^)[.#][\w-]+/m]],
  html: [["c", /<!--[\s\S]*?-->/], ["m", /<!DOCTYPE[^>]*>/i], ["g", /<\/?[\w:.-]+|\/?>/], ["a", /(?<=\s)[\w:@.-]+(?==)/], ["s", STR_D], ["s", STR_S], ["v", /&[#\w]+;/]],
  diff: [["m", /^(?:diff |index |--- |\+\+\+ |similarity |rename |new file|deleted file)[^\n]*/m], ["m", /^@@[^\n]*/m], ["i", /^\+[^\n]*/m], ["d", /^-[^\n]*/m]],
  md: [["k", /^#{1,6} [^\n]*/m], ["s", /```[\s\S]*?```|`[^`\n]+`/], ["t", /\*\*[^*\n]+\*\*|__[^_\n]+__/], ["f", /\[[^\]\n]+\]\([^)\n]+\)/], ["p", /^[ \t]*(?:[-*+]|\d+\.)(?= )/m], ["c", /^>[^\n]*/m]],
  rb: [["c", HASH], ["s", STR_D], ["s", STR_S], ["b", /:[a-zA-Z_]\w*/], ["v", /@{1,2}\w+|\$\w+/], ["n", NUM], kw("true false nil self", "b"), kw("def end do if unless elsif else while until for in class module return yield begin rescue ensure raise then case when require require_relative include extend attr_accessor attr_reader lambda proc puts new"), ["f", FN], ["t", TYPE]],
  lua: [["c", /--\[\[[\s\S]*?\]\]|--[^\n]*/], ["s", STR_D], ["s", STR_S], ["n", NUM], kw("true false nil", "b"), kw("and break do else elseif end for function goto if in local not or repeat return then until while"), ["f", FN]],
  docker: [["c", HASH], ["k", /^\s*(?:FROM|RUN|CMD|LABEL|EXPOSE|ENV|ADD|COPY|ENTRYPOINT|VOLUME|USER|WORKDIR|ARG|ONBUILD|STOPSIGNAL|HEALTHCHECK|SHELL|AS)\b/im], ["s", STR_D], ["s", STR_S], ["v", /\$\{[^}\n]*\}|\$\w+/], ["n", /\b\d+\b/]],
  text: [],
  plain: [["c", C_BLOCK], ["c", C_LINE], ["c", HASH], ["s", STR_D], ["s", STR_S], ["n", NUM], LIT],
};
const ALIAS: Record<string, string> = {
  ts: "js", tsx: "js", jsx: "js", javascript: "js", typescript: "js", mjs: "js", cjs: "js", mts: "js", vue: "html", svelte: "html",
  python: "py", py3: "py", golang: "go", rs: "rust", bash: "sh", zsh: "sh", shell: "sh", console: "sh", fish: "sh", ps1: "sh",
  jsonc: "json", json5: "json", yml: "yaml", ini: "toml", conf: "toml", env: "sh", scss: "css", less: "css", xml: "html", svg: "html", htm: "html",
  patch: "diff", markdown: "md", mdx: "md", ruby: "rb", dockerfile: "docker", containerfile: "docker",
  h: "c", cpp: "c", cc: "c", cxx: "c", hpp: "c", java: "c", kt: "c", kotlin: "c", swift: "c", cs: "c", csharp: "c", php: "c", dart: "c", scala: "c", m: "c", zig: "c",
  txt: "text", log: "text", none: "text",
};
const compiled = new Map<string, RegExp>();
/** canonical highlighter name for a language / extension ("tsx" → "js", "yml" → "yaml"; unknown → "plain") */
export function langOf(l?: string): string {
  const k = String(l ?? "").toLowerCase().replace(/^\./, "");
  if (!k) return "text";
  if (RULES[k]) return k;
  return ALIAS[k] ?? "plain";
}
/** language from a file name ("src/app.tsx" → "tsx", "Dockerfile" → "dockerfile") */
export function langFromPath(path: string): string | undefined {
  const b = String(path ?? "").split("/").pop() ?? "";
  if (/^(Docker|Container)file/i.test(b)) return "dockerfile";
  if (/^Makefile$/i.test(b)) return "sh";
  const m = /\.([\w]+)$/.exec(b);
  return m ? m[1]!.toLowerCase() : undefined;
}

/** Split code into tokens [class, text] ("" = plain). Unknown languages get strings / numbers / comments. */
export function tokenize(code: string, language?: string): Token[] {
  const lg = langOf(language);
  const rules = RULES[lg] ?? RULES.plain!;
  if (!rules.length) return [["", code]];
  let re = compiled.get(lg);
  if (!re) {
    re = new RegExp(rules.map(([, r]) => `(${r.source})`).join("|"), lg === "sql" || lg === "docker" ? "gmi" : "gm");
    compiled.set(lg, re);
  }
  const out: Token[] = [];
  let last = 0;
  re.lastIndex = 0;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    if (m[0] === "") {
      re.lastIndex++;
      continue;
    }
    if (m.index > last) out.push(["", code.slice(last, m.index)]);
    let gi = 1;
    while (gi < m.length && m[gi] === undefined) gi++;
    out.push([rules[gi - 1]?.[0] ?? "", m[0]]);
    last = m.index + m[0].length;
  }
  if (last < code.length) out.push(["", code.slice(last)]);
  return out;
}

function span(cls: string, text: string, mark?: boolean) {
  const t = esc(text);
  const inner = cls ? `<span class="tk-${cls}">${t}</span>` : t;
  return mark ? `<mark class="aui-dw">${inner}</mark>` : inner;
}

/** Highlighted HTML, one string per line (spans never cross lines). `marks[i]` = [start, end) of line i to underline. */
export function highlightLines(code: string, language?: string, marks?: ([number, number] | null)[]): string[] {
  const lines: string[] = [""];
  let col = 0;
  for (const [cls, text] of tokenize(code, language)) {
    const parts = text.split("\n");
    parts.forEach((part, pi) => {
      if (pi > 0) {
        lines.push("");
        col = 0;
      }
      if (!part) return;
      const mk = marks?.[lines.length - 1];
      if (mk && mk[1] > col && mk[0] < col + part.length) {
        // split at the mark's edges
        const a = Math.max(0, mk[0] - col), b = Math.min(part.length, mk[1] - col);
        lines[lines.length - 1] += span(cls, part.slice(0, a)) + span(cls, part.slice(a, b), true) + span(cls, part.slice(b));
      } else lines[lines.length - 1] += span(cls, part);
      col += part.length;
    });
  }
  return lines;
}

/** Whole-block highlighted HTML (no line wrappers). */
export function highlight(code: string, language?: string): string {
  return highlightLines(code, language).join("\n");
}

// ---------------------------------------------------------------- CodeBlock

const lineSet = (hl?: (number | string)[]) => {
  const s = new Set<number>();
  for (const x of hl ?? []) {
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(String(x));
    if (m) for (let i = +m[1]!; i <= +m[2]!; i++) s.add(i);
    else if (isFinite(+x)) s.add(+x);
  }
  return s;
};

export interface CodeBlockProps {
  /** the code (or pass it as children text) */
  code?: string;
  children?: any;
  /** "ts", "tsx", "py", "go", "rust", "sh", "sql", "json", "yaml", "toml", "css", "html", "diff", "md", "c", "java"… */
  lang?: string;
  /** file name / caption in the header (also picks the language when `lang` is missing) */
  title?: any;
  /** line numbers (default: on for more than 3 lines) */
  lineNumbers?: boolean;
  /** first line's number (default 1), e.g. for an excerpt of a file */
  start?: number;
  /** emphasised lines: [3, "8-10"] (numbers as shown, i.e. counting from `start`) */
  highlight?: (number | string)[];
  /** fold long code to this many lines with "Show all N lines" (default 18; 0 = never) */
  maxLines?: number;
  /** soft-wrap long lines instead of scrolling sideways (browser toggle in the header too) */
  wrap?: boolean;
  /** copy button (default true) */
  copy?: boolean;
  class?: string;
}

/**
 * Highlighted code with line numbers, a copy button, soft-wrap toggle and folding of long code. Phones get
 * the same block (scrolls sideways or wraps); colours follow light / dark.
 */
export function CodeBlock({ code, children, lang: lg, title, lineNumbers, start = 1, highlight: hl, maxLines = 18, wrap, copy = true, class: c }: CodeBlockProps) {
  const src = String(code ?? (Array.isArray(children) ? children.join("") : children ?? "")).replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const language = lg ?? (typeof title === "string" ? langFromPath(title) : undefined);
  const lines = highlightLines(src, language);
  const n = lines.length;
  const ln = lineNumbers ?? n > 3;
  const hs = lineSet(hl);
  const fold = maxLines > 0 && n > maxLines + 3;
  const w = String(start + n - 1).length;
  const body = `<pre class="aui-code-pre"><code>${lines.map((l, i) => `<span class="aui-cl"${ln ? ` data-n="${start + i}"` : ""}${hs.has(start + i) ? " data-hl" : ""}><span class="aui-cc">${l}</span></span>`).join("")}</code></pre>`;
  const label = language ? language.toLowerCase() : "";
  return (
    <div data-aui="codeblock" class={cx("aui-code", c)} data-ln={ln ? "" : undefined} data-wrap={wrap ? "" : undefined} data-fold={fold ? "" : undefined} data-aui-own="data-wrap data-open data-copied" style={{ "--lnw": `${w}ch`, "--fold": `${maxLines}` }}>
      <div class="aui-code-head">
        {title ? (
          <span class="aui-code-title">
            <Icon name="file-code" size={14} />
            <span class="truncate">{title}</span>
          </span>
        ) : (
          <span class="aui-code-title">{label}</span>
        )}
        {title && label && <span class="aui-code-lang">{label}</span>}
        <button type="button" class="aui-code-btn" data-aui-code-wrap="" aria-label={L("Wrap lines", "自动换行")} title={L("Wrap lines", "自动换行")}>
          <Icon name="text-wrap" size={15} />
        </button>
        {copy && (
          <button type="button" class="aui-code-btn" data-aui-code-copy="" aria-label={L("Copy", "复制")} title={L("Copy", "复制")}>
            <Icon name="copy" size={15} class="aui-code-ic-copy" />
            <Icon name="check" size={15} class="aui-code-ic-ok" />
            <span class="aui-code-copied">{L("Copied", "已复制")}</span>
          </button>
        )}
      </div>
      {raw(body, "div", { class: "aui-code-body" })}
      {fold && (
        <button type="button" class="aui-code-more" data-aui-code-more="" data-more={L(`Show all ${n} lines`, `展开全部 ${n} 行`)} data-less={L("Show less", "收起")}>
          <Icon name="chevrons-up-down" size={14} />
          <span>{L(`Show all ${n} lines`, `展开全部 ${n} 行`)}</span>
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- diff

export interface DiffLine {
  /** " " context · "+" added · "-" removed */
  t: " " | "+" | "-";
  /** line number in the old file (context / removed) */
  a?: number;
  /** line number in the new file (context / added) */
  b?: number;
  text: string;
}
export interface DiffHunk {
  header: string;
  /** old / new start lines */
  a: number;
  b: number;
  lines: DiffLine[];
}
export interface DiffFile {
  from: string;
  to: string;
  status: "modified" | "added" | "deleted" | "renamed" | "binary";
  adds: number;
  dels: number;
  hunks: DiffHunk[];
}

/** Parse `git diff` / unified diff text into files and hunks. */
export function parsePatch(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let f: DiffFile | null = null, hk: DiffHunk | null = null, a = 0, b = 0;
  const strip = (p: string) => p.replace(/^"|"$/g, "").replace(/^[ab]\//, "").replace(/\t.*$/, "");
  const newFile = (from = "", to = "") => {
    f = { from, to, status: "modified", adds: 0, dels: 0, hunks: [] };
    files.push(f);
    hk = null;
    return f;
  };
  for (const line of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    let m: RegExpExecArray | null;
    if ((m = /^diff --git (?:"?a\/)?(.+?)"? (?:"?b\/)?(.+?)"?$/.exec(line))) {
      newFile(m[1], m[2]);
      continue;
    }
    if (line.startsWith("--- ") && (!hk || !f)) {
      if (!f || f.hunks.length) newFile();
      const p = strip(line.slice(4));
      f!.from = p === "/dev/null" ? f!.from || "" : p;
      if (p === "/dev/null") f!.status = "added";
      continue;
    }
    if (line.startsWith("+++ ") && f && !hk) {
      const p = strip(line.slice(4));
      if (p === "/dev/null") f.status = "deleted";
      else f.to = p;
      if (!f.from) f.from = f.to;
      continue;
    }
    if (!f) {
      if (!/^@@ /.test(line)) continue;
      newFile();
    }
    const F = f as DiffFile;
    if (/^new file mode/.test(line)) F.status = "added";
    else if (/^deleted file mode/.test(line)) F.status = "deleted";
    else if ((m = /^rename from (.+)$/.exec(line))) (F.from = m[1]!), (F.status = "renamed");
    else if ((m = /^rename to (.+)$/.exec(line))) (F.to = m[1]!), (F.status = "renamed");
    else if (/^Binary files /.test(line)) F.status = "binary";
    else if ((m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line))) {
      a = +m[1]!;
      b = +m[2]!;
      hk = { header: line, a, b, lines: [] };
      F.hunks.push(hk);
    } else if (hk) {
      const H = hk as DiffHunk;
      const c = line[0];
      if (c === "+") H.lines.push({ t: "+", b: b++, text: line.slice(1) }), F.adds++;
      else if (c === "-") H.lines.push({ t: "-", a: a++, text: line.slice(1) }), F.dels++;
      else if (c === " " || (line === "" && H.lines.length)) H.lines.push({ t: " ", a: a++, b: b++, text: line.slice(1) });
      else if (c === "\\") continue; // "\ No newline at end of file"
    }
  }
  for (const x of files) {
    if (!x.to) x.to = x.from;
    if (!x.from) x.from = x.to;
    // trailing empty context line from the final newline
    const lh = x.hunks[x.hunks.length - 1];
    if (lh && lh.lines.length && lh.lines[lh.lines.length - 1]!.t === " " && lh.lines[lh.lines.length - 1]!.text === "") lh.lines.pop();
  }
  return files;
}

/** Line diff (Myers) → edit script: [op, text][], op "=" | "-" | "+". */
export function diffOps(a: string[], b: string[]): ["=" | "-" | "+", string][] {
  // common prefix / suffix first: most edits are small
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const A = a.slice(p, a.length - s), B = b.slice(p, b.length - s);
  const head: ["=", string][] = a.slice(0, p).map((x) => ["=", x]);
  const tail: ["=", string][] = a.slice(a.length - s).map((x) => ["=", x]);
  const n = A.length, m = B.length, max = n + m;
  let mid: ["=" | "-" | "+", string][];
  if (!n || !m || max > 40_000) {
    mid = [...A.map((x) => ["-", x] as ["-", string]), ...B.map((x) => ["+", x] as ["+", string])];
  } else {
    const off = max + 1, v = new Int32Array(2 * max + 3), trace: Int32Array[] = [];
    let done = false;
    for (let d = 0; d <= max && !done; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
        let y = x - k;
        while (x < n && y < m && A[x] === B[y]) x++, y++;
        v[off + k] = x;
        if (x >= n && y >= m) {
          done = true;
          break;
        }
      }
    }
    const rev: ["=" | "-" | "+", string][] = [];
    let x = n, y = m;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d]!, k = x - y;
      const pk = k === -d || (k !== d && vv[off + k - 1]! < vv[off + k + 1]!) ? k + 1 : k - 1;
      const px = vv[off + pk]!, py = px - pk;
      while (x > px && y > py) rev.push(["=", A[--x]!]), y--;
      if (d > 0) {
        if (x === px) rev.push(["+", B[--y]!]);
        else rev.push(["-", A[--x]!]);
      }
    }
    mid = rev.reverse();
  }
  return [...head, ...mid, ...tail];
}

/** Diff two texts into one DiffFile with hunks (`context` unchanged lines around each change, default 3). */
export function diffText(before: string, after: string, opts: { name?: string; context?: number } = {}): DiffFile {
  const nl = (s: string) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const A = before ? nl(before).split("\n") : [], B = after ? nl(after).split("\n") : [];
  const ops = diffOps(A, B);
  const ctx = opts.context ?? 3;
  const all: DiffLine[] = [];
  let a = 1, b = 1, adds = 0, dels = 0;
  for (const [op, text] of ops) {
    if (op === "=") all.push({ t: " ", a: a++, b: b++, text });
    else if (op === "-") all.push({ t: "-", a: a++, text }), dels++;
    else all.push({ t: "+", b: b++, text }), adds++;
  }
  const keep = new Array(all.length).fill(false);
  all.forEach((l, i) => {
    if (l.t !== " ") for (let j = Math.max(0, i - ctx); j <= Math.min(all.length - 1, i + ctx); j++) keep[j] = true;
  });
  const hunks: DiffHunk[] = [];
  let cur: DiffHunk | null = null;
  all.forEach((l, i) => {
    if (!keep[i]) return void (cur = null);
    if (!cur) {
      cur = { header: "", a: l.a ?? (l.b ?? 1), b: l.b ?? (l.a ?? 1), lines: [] };
      hunks.push(cur);
    }
    cur.lines.push(l);
  });
  for (const hk of hunks) {
    const la = hk.lines.filter((l) => l.t !== "+").length, lb = hk.lines.filter((l) => l.t !== "-").length;
    const fa = hk.lines.find((l) => l.a != null)?.a ?? hk.a, fb = hk.lines.find((l) => l.b != null)?.b ?? hk.b;
    hk.a = fa;
    hk.b = fb;
    hk.header = `@@ -${fa},${la} +${fb},${lb} @@`;
  }
  const name = opts.name ?? "";
  return { from: name, to: name, status: !A.length && B.length ? "added" : A.length && !B.length ? "deleted" : "modified", adds, dels, hunks };
}

/** [start, end) of the part of `x` that differs from `y` (common prefix / suffix trimmed), or null when equal / unrelated. */
export function changedSpan(x: string, y: string): [number, number] | null {
  if (x === y) return null;
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let s = 0;
  while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  // mostly different lines: marking nearly all of it says nothing
  if (p + s < Math.min(x.length, y.length) * 0.3) return null;
  // whole words: "false" → "true" marks the word, not "fals" / "tru"
  const w = /[\w$]/;
  let a = p, b = x.length - s;
  while (a > 0 && w.test(x[a - 1]!) && (a >= b || w.test(x[a]!))) a--;
  while (b < x.length && w.test(x[b]!) && (b <= a || w.test(x[b - 1]!))) b++;
  return a < b ? [a, b] : [p, x.length - s];
}

type Row = { kind: "line"; l: DiffLine; html: string } | { kind: "hunk"; text: string } | { kind: "gap"; n: number };

function fileRows(f: DiffFile, language: string | undefined) {
  // per hunk: highlight the whole old / new side once (multi-line strings stay right), mark changed spans of paired lines
  const rows: Row[] = [];
  const pairs: { del?: { l: DiffLine; html: string }; add?: { l: DiffLine; html: string }; ctx?: { l: DiffLine; html: string } }[] = [];
  let prevEnd = 0;
  f.hunks.forEach((hk, hi) => {
    const firstA = hk.lines.find((l) => l.a != null)?.a ?? hk.a;
    if (hi > 0 && firstA - prevEnd > 1) rows.push({ kind: "gap", n: firstA - prevEnd - 1 });
    else if (hi === 0 && firstA > 1 && hk.header.includes("@@")) rows.push({ kind: "hunk", text: hk.header });
    // pair runs of "-" with the following run of "+"
    const marks = new Map<DiffLine, [number, number] | null>();
    for (let i = 0; i < hk.lines.length; ) {
      if (hk.lines[i]!.t !== "-") {
        i++;
        continue;
      }
      let j = i;
      while (j < hk.lines.length && hk.lines[j]!.t === "-") j++;
      let k = j;
      while (k < hk.lines.length && hk.lines[k]!.t === "+") k++;
      for (let q = 0; q < Math.min(j - i, k - j); q++) {
          const d = hk.lines[i + q]!, ad = hk.lines[j + q]!;
          marks.set(d, changedSpan(d.text, ad.text));
          marks.set(ad, changedSpan(ad.text, d.text));
      }
      i = k;
    }
    const oldSide = hk.lines.filter((l) => l.t !== "+"), newSide = hk.lines.filter((l) => l.t !== "-");
    const oh = highlightLines(oldSide.map((l) => l.text).join("\n"), language, oldSide.map((l) => marks.get(l) ?? null));
    const nh = highlightLines(newSide.map((l) => l.text).join("\n"), language, newSide.map((l) => marks.get(l) ?? null));
    const htmlOf = new Map<DiffLine, string>();
    oldSide.forEach((l, i) => htmlOf.set(l, oh[i] ?? ""));
    newSide.forEach((l, i) => l.t === "+" && htmlOf.set(l, nh[i] ?? ""));
    for (const l of hk.lines) rows.push({ kind: "line", l, html: htmlOf.get(l) ?? esc(l.text) });
    // side by side: context rows span both sides; "-" run next to the "+" run
    for (let i = 0; i < hk.lines.length; ) {
      const l = hk.lines[i]!;
      if (l.t === " ") {
        pairs.push({ ctx: { l, html: htmlOf.get(l)! } });
        i++;
        continue;
      }
      const dels: DiffLine[] = [], adds: DiffLine[] = [];
      while (i < hk.lines.length && hk.lines[i]!.t === "-") dels.push(hk.lines[i++]!);
      while (i < hk.lines.length && hk.lines[i]!.t === "+") adds.push(hk.lines[i++]!);
      for (let q = 0; q < Math.max(dels.length, adds.length); q++) pairs.push({ del: dels[q] && { l: dels[q]!, html: htmlOf.get(dels[q]!)! }, add: adds[q] && { l: adds[q]!, html: htmlOf.get(adds[q]!)! } });
    }
    const lastA = [...hk.lines].reverse().find((l) => l.a != null)?.a;
    prevEnd = lastA ?? prevEnd;
    if (hi < f.hunks.length - 1) pairs.push({});
  });
  return { rows, pairs };
}

function unifiedHtml(rows: Row[], gapText: (n: number) => string) {
  return (
    `<table class="aui-diff-u"><colgroup><col class="ln"><col class="ln"><col></colgroup>` +
    rows
      .map((r) =>
        r.kind === "gap"
          ? `<tr class="aui-dg"><td colspan="3">${esc(gapText(r.n))}</td></tr>`
          : r.kind === "hunk"
            ? `<tr class="aui-dg"><td colspan="3">${esc(r.text)}</td></tr>`
            : `<tr data-t="${r.l.t === " " ? "c" : r.l.t === "+" ? "i" : "d"}"><td class="ln">${r.l.a ?? ""}</td><td class="ln">${r.l.b ?? ""}</td><td class="cd"><span class="sg">${r.l.t === " " ? " " : r.l.t === "+" ? "+" : "−"}</span>${r.html}</td></tr>`,
      )
      .join("") +
    `</table>`
  );
}
function splitHtml(pairs: ReturnType<typeof fileRows>["pairs"]) {
  const side = (x: { l: DiffLine; html: string } | undefined, which: "a" | "b", t: string) => (x ? `<td class="ln">${x.l[which] ?? ""}</td><td class="cd" data-t="${t}">${x.html}</td>` : `<td class="ln" data-t="e"></td><td class="cd" data-t="e"></td>`);
  return (
    `<table class="aui-diff-s"><colgroup><col class="ln"><col><col class="ln"><col></colgroup>` +
    pairs
      .map((p) => {
        if (p.ctx) return `<tr data-t="c">${side(p.ctx, "a", "c")}${side(p.ctx, "b", "c")}</tr>`;
        if (!p.del && !p.add) return `<tr class="aui-dg"><td colspan="4">⋯</td></tr>`;
        return `<tr>${side(p.del, "a", "d")}${side(p.add, "b", "i")}</tr>`;
      })
      .join("") +
    `</table>`
  );
}

export interface DiffProps {
  /** unified diff text (`git diff`, `diff -u`) — one or many files */
  patch?: string;
  /** …or two versions of one text */
  before?: string;
  after?: string;
  /** file name for before / after (also picks the highlighting) */
  name?: string;
  /** highlighting language (default: from each file's name) */
  lang?: string;
  /** auto (default): unified on phones / narrow columns, side by side from 760 px; the human can switch */
  mode?: "auto" | "unified" | "split";
  /** unchanged lines kept around each change for before / after (default 3) */
  context?: number;
  /** files start collapsed above this many changed lines (default 400) */
  collapseOver?: number;
  class?: string;
}

/**
 * Code diff: per file a header (path, rename, +adds −dels, fold) and the hunks — unified (one column, old / new line
 * numbers) or side by side. Changed words inside a modified line are marked. Phones default to unified.
 */
export function Diff({ patch, before, after, name, lang: lg, mode = "auto", context, collapseOver = 400, class: c }: DiffProps) {
  const files = patch != null ? parsePatch(patch) : [diffText(before ?? "", after ?? "", { name, context })];
  const gap = (n: number) => L(`⋯ ${n} unchanged line${n === 1 ? "" : "s"}`, `⋯ ${n} 行未改动`);
  const st: Record<DiffFile["status"], [string, Tone, string]> = {
    modified: ["file-pen", "neutral", ""],
    added: ["file-plus", "good", L("new", "新文件")],
    deleted: ["file-minus", "bad", L("deleted", "已删除")],
    renamed: ["file-symlink", "info", L("renamed", "重命名")],
    binary: ["file", "neutral", L("binary", "二进制")],
  };
  if (!files.length || files.every((f) => !f.hunks.length && f.status === "modified"))
    return (
      <div data-aui="diff" class={cx("aui-diff aui-diff-none", c)}>
        <Icon name="circle-check" size={16} class="text-good-ink" />
        {L("No changes", "没有改动")}
      </div>
    );
  let maxLn = 1;
  for (const f of files) for (const hk of f.hunks) for (const l of hk.lines) maxLn = Math.max(maxLn, l.a ?? 0, l.b ?? 0);
  return (
    <div data-aui="diff" class={cx("aui-diff", c)} data-mode={mode} data-aui-own="data-mode" style={{ "--dlnw": `${Math.max(2, String(maxLn).length)}ch` }}>
      {files.map((f) => {
        const [icon, tone, word] = st[f.status];
        const language = lg ?? langFromPath(f.to || f.from);
        const { rows, pairs } = fileRows(f, language);
        const path = f.status === "renamed" && f.from !== f.to ? `${f.from} → ${f.to}` : f.to || f.from || name || L("text", "文本");
        return (
          <details class="aui-diff-file" open={f.adds + f.dels <= collapseOver ? true : undefined} data-aui-own="open">
            <summary class="aui-diff-fh">
              <Icon name="chevron-right" size={15} class="aui-diff-chev" />
              <span class={ink[tone]}>
                <Icon name={icon} size={15} />
              </span>
              <span class="aui-diff-path">{path}</span>
              {word && <span class={cx("aui-diff-st", ink[tone])}>{word}</span>}
              <span class="aui-diff-n">
                {f.adds > 0 && <span class="text-good-ink">+{f.adds}</span>}
                {f.dels > 0 && <span class="text-bad-ink">−{f.dels}</span>}
              </span>
              <span class="aui-diff-tg" role="group" aria-label={L("Layout", "布局")}>
                <button type="button" data-aui-diff-mode="unified" data-m="unified">
                  {L("Unified", "统一")}
                </button>
                <button type="button" data-aui-diff-mode="split" data-m="split">
                  {L("Split", "并排")}
                </button>
              </span>
            </summary>
            {f.status === "binary" ? (
              <div class="aui-diff-bin">{L("Binary file not shown", "二进制文件，不显示内容")}</div>
            ) : (
              raw(unifiedHtml(rows, gap) + splitHtml(pairs), "div", { class: "aui-diff-body" })
            )}
          </details>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Tree

export interface TreeNode {
  /** passed to onSelect (default: the path of labels, "src/app.ts") */
  id?: string;
  label: any;
  /** lucide icon (default: folder / by file extension) */
  icon?: string;
  children?: TreeNode[];
  /** small count / tag on the right */
  badge?: any;
  tone?: Tone;
  /** folder starts open (also: listed in `open`, or an ancestor of `selected`) */
  open?: boolean;
  disabled?: boolean;
}

const EXT_ICON: [RegExp, string][] = [
  [/\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|rb|php|lua|dart|scala|vue|svelte|zig)$/i, "file-code"],
  [/\.(json|jsonc|ya?ml|toml|ini|env|conf|xml)$/i, "file-braces"],
  [/\.(md|mdx|txt|rst|pdf|docx?)$/i, "file-text"],
  [/\.(png|jpe?g|gif|webp|avif|svg|ico|heic|bmp)$/i, "file-image"],
  [/\.(mp4|mov|webm|mkv|avi)$/i, "file-video-camera"],
  [/\.(mp3|wav|flac|ogg|m4a)$/i, "file-music"],
  [/\.(zip|tar|gz|tgz|bz2|xz|7z|rar)$/i, "file-archive"],
  [/\.(csv|tsv|xlsx?|numbers)$/i, "file-spreadsheet"],
  [/\.(sh|bash|zsh|fish|ps1)$/i, "file-terminal"],
  [/(\.lock|lockb|\.pem|\.key)$/i, "file-lock"],
  [/^(Dockerfile|Makefile|\.gitignore|\.editorconfig)$/i, "file-cog"],
];
/** lucide icon for a file name */
export function fileIcon(name: string): string {
  const b = String(name ?? "").split("/").pop() ?? "";
  for (const [re, ic] of EXT_ICON) if (re.test(b)) return ic;
  return "file";
}

/** Build tree nodes from paths ("src/app.ts", "src/lib/a.ts"); folders first, then files, each alphabetical. */
export function treeFromPaths(paths: (string | ({ path: string } & Partial<TreeNode>))[]): TreeNode[] {
  type N = TreeNode & { _kids?: Map<string, N> };
  const top = new Map<string, N>();
  for (const p0 of paths) {
    const p = typeof p0 === "string" ? { path: p0 } : p0;
    const parts = p.path.split("/").filter(Boolean);
    let lvl = top, acc = "";
    parts.forEach((seg, i) => {
      acc = acc ? `${acc}/${seg}` : seg;
      let n = lvl.get(seg);
      const leaf = i === parts.length - 1 && !p.path.endsWith("/");
      if (!n) {
        n = { id: acc, label: seg };
        lvl.set(seg, n);
      }
      if (leaf) {
        const { path: _p, ...extra } = p as any;
        Object.assign(n, extra);
      } else n._kids ??= new Map();
      lvl = n._kids ?? new Map();
    });
  }
  const fin = (m: Map<string, N>): TreeNode[] =>
    [...m.values()]
      .map((n) => {
        const { _kids, ...rest } = n;
        return _kids ? { ...rest, children: fin(_kids) } : rest;
      })
      .sort((x, y) => (x.children ? 0 : 1) - (y.children ? 0 : 1) || String(x.label).localeCompare(String(y.label)));
  return fin(top);
}

export interface TreeProps {
  /** nodes, or build them from `paths` */
  items?: TreeNode[];
  paths?: (string | ({ path: string } & Partial<TreeNode>))[];
  /** id of the highlighted node (its folders open) */
  selected?: string;
  /** tap on a file (leaf) → server, with the node id; logged as `name` */
  onSelect?: (id: string, ev: ActionEvent) => unknown;
  /** folders taps go to onSelect too (they still open / close) */
  selectFolders?: boolean;
  /** ids of folders that start open; true = all; default: the first level */
  open?: string[] | true;
  /** action-log name (default "tree") */
  name?: string;
  class?: string;
}

/**
 * File / outline tree: folders open and close in the browser (each remembers its state across updates), files are
 * rows with an icon by type; with `onSelect` a tap selects one on the server. Rows are 40 px (44 px on phones).
 */
export function Tree({ items, paths, selected, onSelect, selectFolders, open, name = "tree", class: c }: TreeProps) {
  const nodes = items ?? treeFromPaths(paths ?? []);
  const openSet = new Set(Array.isArray(open) ? open : []);
  const idOf = (n: TreeNode, parent: string) => n.id ?? (parent ? `${parent}/${typeof n.label === "string" ? n.label : ""}` : String(n.label));
  const holds = (n: TreeNode, parent: string): boolean => {
    if (selected == null || !n.children) return false;
    const id = idOf(n, parent);
    return n.children.some((k) => idOf(k, id) === selected || holds(k, id));
  };
  const row = (n: TreeNode, id: string, folder: boolean) => [
    folder ? <Icon name="chevron-right" size={14} class="aui-tree-chev" /> : <span class="aui-tree-chev" />,
    <span class={cx("aui-tree-ic", n.tone && n.tone !== "neutral" ? ink[n.tone] : folder ? "text-accent-ink" : "text-fg3")}>{n.icon ? <Icon name={n.icon} size={16} /> : folder ? [<Icon name="folder" size={16} class="aui-tree-closed" />, <Icon name="folder-open" size={16} class="aui-tree-opened" />] : <Icon name={fileIcon(typeof n.label === "string" ? n.label : id)} size={16} />}</span>,
    <span class={cx("aui-tree-lbl", n.tone && n.tone !== "neutral" && ink[n.tone])}>{n.label}</span>,
    n.badge != null && <span class="aui-tree-badge">{n.badge}</span>,
  ];
  const render = (list: TreeNode[], parent: string, depth: number): any =>
    list.map((n) => {
      const id = idOf(n, parent);
      const sel = selected != null && id === selected;
      if (n.children) {
        const isOpen = open === true || n.open || openSet.has(id) || holds(n, parent) || (open == null && depth === 0);
        return (
          <details class="aui-tree-d" open={isOpen ? true : undefined} data-aui-own="open">
            <summary class="aui-tree-r" aria-current={sel ? "true" : undefined} data-sel={sel ? "" : undefined}>
              {row(n, id, true)}
            </summary>
            {selectFolders && onSelect && <button type="button" hidden value={id} onClick={(ev: ActionEvent) => onSelect(String(ev.value), ev)} action={name} data-aui-tree-sel="" />}
            <div class="aui-tree-g" role="group">
              {n.children.length ? render(n.children, id, depth + 1) : <div class="aui-tree-empty">{L("Empty", "空")}</div>}
            </div>
          </details>
        );
      }
      if (onSelect && !n.disabled)
        return (
          <button type="button" class="aui-tree-r" value={id} onClick={(ev: ActionEvent) => onSelect(String(ev.value), ev)} action={name} aria-current={sel ? "true" : undefined} data-sel={sel ? "" : undefined}>
            {row(n, id, false)}
          </button>
        );
      return (
        <div class="aui-tree-r" data-sel={sel ? "" : undefined} aria-disabled={n.disabled ? "true" : undefined}>
          {row(n, id, false)}
        </div>
      );
    });
  return (
    <div data-aui="tree" class={cx("aui-tree", c)} role="tree">
      {render(nodes, "", 0)}
    </div>
  );
}
