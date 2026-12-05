import { test, expect, afterEach } from "bun:test";
import { normalize, innerHtml } from "../src/render";
import { setLang } from "../src/i18n";
import { tokenize, highlightLines, langOf, langFromPath, CodeBlock, parsePatch, diffOps, diffText, changedSpan, Diff, Tree, treeFromPaths, fileIcon } from "../src/code";

const html = (t: any) => innerHtml(normalize(t).root);
afterEach(() => setLang("en"));
const kinds = (code: string, lang: string) => tokenize(code, lang).filter(([c]) => c).map(([c, t]) => `${c}:${t}`);

test("tokenizer: keywords, strings, comments, numbers, functions, types per language", () => {
  expect(kinds('const x = fetch("a") // hi', "ts")).toEqual(["k:const", "f:fetch", 's:"a"', "c:// hi"]);
  expect(kinds("def run(n=3):\n  return None  # done", "python")).toEqual(["k:def", "f:run", "n:3", "k:return", "b:None", "c:# done"]);
  expect(kinds('echo "$HOME" ${X} --force # c', "bash")).toEqual(["f:echo", 's:"$HOME"', "v:${X}", "a:--force", "c:# c"]);
  expect(kinds('{"a": 1, "b": true}', "json")).toEqual(['p:"a"', "n:1", 'p:"b"', "b:true"]);
  expect(kinds("server:\n  port: 7790 # p", "yml")).toEqual(["p:server", "p:  port", "n:7790", "c:# p"]);
  expect(kinds("SELECT id FROM t WHERE n > 2", "sql")).toEqual(["k:SELECT", "k:FROM", "k:WHERE", "n:2"]);
  expect(kinds('<a href="/x">t</a>', "html")).toEqual(["g:<a", "a:href", 's:"/x"', "g:>", "g:</a", "g:>"]);
  expect(kinds("+add\n-del\n@@ -1 +1 @@", "diff")).toEqual(["i:+add", "d:-del", "m:@@ -1 +1 @@"]);
  expect(tokenize("plain text", "text")).toEqual([["", "plain text"]]);
  expect(langOf("tsx")).toBe("js");
  expect(langOf("Dockerfile")).toBe("docker");
  expect(langOf("brainfuck")).toBe("plain");
  expect(langOf("dockerfile")).toBe("docker");
  expect(langOf("")).toBe("text");
  expect(langFromPath("src/app.tsx")).toBe("tsx");
  expect(langFromPath("build/Dockerfile")).toBe("dockerfile");
});

test("highlighted lines never carry a span across a newline; text is escaped", () => {
  const ls = highlightLines("a /* one\ntwo */ b <x>", "js");
  expect(ls).toEqual(['a <span class="tk-c">/* one</span>', '<span class="tk-c">two */</span> b &lt;x&gt;']);
  // marks split a token at the mark's edges
  expect(highlightLines("const abc = 1", "js", [[6, 9]])[0]).toBe('<span class="tk-k">const</span> <mark class="aui-dw">abc</mark> = <span class="tk-n">1</span>');
});

test("CodeBlock: line numbers, highlighted lines, folding, copy / wrap buttons, language from the title", () => {
  const code = Array.from({ length: 30 }, (_, i) => `let v${i} = ${i};`).join("\n");
  const h = html(<CodeBlock code={code} title="src/a.ts" highlight={[11, "14-15"]} start={10} />);
  expect(h).toContain('data-ln="" data-fold="" data-aui-own="data-wrap data-open data-copied" style="--lnw:2ch;--fold:18"');
  expect(h).toContain('<span class="truncate">src/a.ts</span>');
  expect(h).toContain('<span class="aui-code-lang">ts</span>');
  expect(h).toContain('<span class="aui-cl" data-n="10"><span class="aui-cc"><span class="tk-k">let</span>');
  expect(h).toContain('data-n="11" data-hl>');
  expect(h).toContain('data-n="14" data-hl>');
  expect(h).toContain('data-n="15" data-hl>');
  expect(h).not.toContain('data-n="12" data-hl');
  expect(h).toContain('data-aui-code-copy=""');
  expect(h).toContain('data-aui-code-wrap=""');
  expect(h).toContain('data-more="Show all 30 lines"');
  // short code: no numbers, no fold; children text works; wrap starts on
  setLang("zh");
  const s = html(<CodeBlock lang="sh" wrap copy={false}>{"ls -la\n"}</CodeBlock>);
  expect(s).not.toContain("data-ln");
  expect(s).not.toContain("data-fold");
  expect(s).toContain('data-wrap=""');
  expect(s).not.toContain("data-aui-code-copy");
  expect(s).toContain('<span class="aui-cl"><span class="aui-cc"><span class="tk-f">ls</span> <span class="tk-a">-la</span></span></span>');
});

const PATCH = `diff --git a/src/a.ts b/src/a.ts
index 1..2 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -3,4 +3,5 @@ export function f() {
 const a = 1;
-const b = 2;
+const b = 3;
+const c = 4;
 return a;
@@ -20,2 +21,2 @@
-old
+new
diff --git a/img.png b/img.png
Binary files a/img.png and b/img.png differ
diff --git a/old.txt b/new.txt
similarity index 90%
rename from old.txt
rename to new.txt
diff --git a/gone.md b/gone.md
deleted file mode 100644
--- a/gone.md
+++ /dev/null
@@ -1 +0,0 @@
-bye
`;

test("parsePatch: files, statuses, hunks with old / new line numbers", () => {
  const fs = parsePatch(PATCH);
  expect(fs.map((f) => [f.to, f.status, f.adds, f.dels])).toEqual([
    ["src/a.ts", "modified", 3, 2],
    ["img.png", "binary", 0, 0],
    ["new.txt", "renamed", 0, 0],
    ["gone.md", "deleted", 0, 1],
  ]);
  expect(fs[2]!.from).toBe("old.txt");
  const h = fs[0]!.hunks;
  expect(h).toHaveLength(2);
  expect(h[0]!.lines).toEqual([
    { t: " ", a: 3, b: 3, text: "const a = 1;" },
    { t: "-", a: 4, text: "const b = 2;" },
    { t: "+", b: 4, text: "const b = 3;" },
    { t: "+", b: 5, text: "const c = 4;" },
    { t: " ", a: 5, b: 6, text: "return a;" },
  ]);
  expect(h[1]!.lines[0]).toEqual({ t: "-", a: 20, text: "old" });
  // a bare `diff -u` without the git header
  const u = parsePatch("--- a.txt\t2026-01-01\n+++ b.txt\t2026-01-02\n@@ -1 +1 @@\n-x\n+y\n");
  expect(u.map((f) => [f.from, f.to, f.adds, f.dels])).toEqual([["a.txt", "b.txt", 1, 1]]);
});

test("line diff (Myers) and hunks with context", () => {
  expect(diffOps(["a", "b", "c"], ["a", "x", "c"])).toEqual([["=", "a"], ["-", "b"], ["+", "x"], ["=", "c"]]);
  expect(diffOps([], ["n"])).toEqual([["+", "n"]]);
  const ops = diffOps("a b c d e f".split(" "), "a c d x e f g".split(" "));
  expect(ops.filter(([o]) => o !== "=").map(([o, t]) => o + t)).toEqual(["-b", "+x", "+g"]);
  const before = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n");
  const after = before.replace("line 3", "line three").replace("line 18", "line eighteen");
  const f = diffText(before, after, { name: "x.txt", context: 2 });
  expect(f.adds).toBe(2);
  expect(f.dels).toBe(2);
  expect(f.hunks.map((h) => h.header)).toEqual(["@@ -1,5 +1,5 @@", "@@ -16,5 +16,5 @@"]);
  expect(diffText("", "new\n").status).toBe("added");
  expect(diffText("x", "").status).toBe("deleted");
});

test("changed words: whole words marked, unrelated lines not", () => {
  expect(changedSpan("  token: false", "  token: true")).toEqual([9, 14]);
  expect(changedSpan("  keep: 200", "  keep: 500")).toEqual([8, 11]);
  expect(changedSpan("abc", "abc")).toBeNull();
  expect(changedSpan("completely different", "nothing alike here!")).toBeNull();
});

test("Diff: both layouts rendered (CSS / the human picks), statuses, gap rows, word marks, no-change state", () => {
  const h = html(<Diff patch={PATCH} />);
  expect(h).toMatch(/^<div data-aui="diff" class="aui-diff" data-mode="auto" data-aui-own="data-mode" style="--dlnw:2ch">/);
  expect((h.match(/<details class="aui-diff-file"/g) ?? []).length).toBe(4);
  expect(h).toContain('<table class="aui-diff-u">');
  expect(h).toContain('<table class="aui-diff-s">');
  expect(h).toContain("⋯ 14 unchanged lines");
  expect(h).toContain(">renamed<");
  expect(h).toContain("old.txt → new.txt");
  expect(h).toContain("Binary file not shown");
  expect(h).toContain('<mark class="aui-dw"><span class="tk-n">2</span></mark>');
  expect(h).toContain('data-aui-diff-mode="split"');
  expect(h).toContain('<tr data-t="i"><td class="ln"></td><td class="ln">5</td><td class="cd"><span class="sg">+</span>');
  setLang("zh");
  const n = html(<Diff before="same" after="same" />);
  expect(n).toContain("没有改动");
  const u = html(<Diff before={"a\nb"} after={"a\nc"} name="f.yaml" mode="split" collapseOver={0} />);
  expect(u).toContain('data-mode="split"');
  expect(u).not.toContain('<details class="aui-diff-file" open');
});

test("Tree: folders first, opens the first level and the selected file's folders, onSelect per file", async () => {
  const nodes = treeFromPaths(["src/b.ts", "README.md", "src/lib/a.ts", { path: "src/a.ts", badge: 3 }, "docs/"]);
  expect(nodes.map((n) => n.label)).toEqual(["docs", "src", "README.md"]);
  expect(nodes[1]!.children!.map((n) => n.label)).toEqual(["lib", "a.ts", "b.ts"]);
  expect(nodes[1]!.children![1]!.badge).toBe(3);
  expect(nodes[1]!.children![0]!.id).toBe("src/lib");
  let picked = "";
  const t = <Tree paths={["src/lib/deep/x.ts", "src/a.ts", "top.md"]} selected="src/lib/deep/x.ts" onSelect={(id) => (picked = id)} name="file" />;
  const out = normalize(t);
  const h = innerHtml(out.root);
  expect((h.match(/<details class="aui-tree-d" open="" data-aui-own="open">/g) ?? []).length).toBe(3); // src, lib, deep
  expect(h).toMatch(/<button type="button" class="aui-tree-r" value="src\/lib\/deep\/x.ts" data-aui-click="[\d.]+c" data-aui-name="file" aria-current="true" data-sel="">/);
  const hd = [...out.handlers.values()].find((x) => x.name === "file")!;
  await hd.fn({ value: "src/a.ts", seq: 1 });
  expect(picked).toBe("src/a.ts");
  // read-only tree, everything closed except what's asked; folder selection
  const ro = html(<Tree items={[{ label: "a", children: [{ label: "b.png" }] }, { label: "c", children: [] }]} open={["c"]} />);
  expect(ro).toContain('<details class="aui-tree-d" data-aui-own="open">');
  expect(ro).toContain('<div class="aui-tree-r">');
  expect(ro).toContain("Empty");
  expect(html(<Tree paths={["d/x"]} onSelect={() => {}} selectFolders />)).toContain('data-aui-tree-sel=""');
  expect(fileIcon("a.tsx")).toBe("file-code");
  expect(fileIcon("x.PNG")).toBe("file-image");
  expect(fileIcon("Dockerfile")).toBe("file-cog");
  expect(fileIcon("notes")).toBe("file");
});
