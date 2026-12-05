# aui 代码（CodeBlock · Diff · Tree）— 场景页作者用

给人看一段代码、一次改动、改了哪些文件。

```tsx
import { CodeBlock, Diff, Tree, treeFromPaths, parsePatch, diffText, highlight, type TreeNode } from "aui";
```

完整演示：`examples/components-batch2-demo.tsx` 的「代码」标签页。高亮在服务端做（内置轻量分词器，不依赖第三方），浅色深色各一套配色。

## CodeBlock

```tsx
<CodeBlock code={src} title="pages/ci.tsx" highlight={[4, "9-10"]} maxLines={14} />
<CodeBlock code={"scripts/build.sh linux-x64\ndist/aui version"} lang="sh" />
```

| 属性 | 说明 |
|---|---|
| `code` / children | 代码文本 |
| `lang?` | `ts` `tsx` `js` `py` `go` `rust` `sh` `sql` `json` `yaml` `toml` `css` `html` `xml` `diff` `md` `c` `cpp` `java` `kotlin` `swift` `rb` `lua` `dockerfile`…；不给就按 `title` 的扩展名猜；不认识的语言只高亮字符串 / 数字 / 注释 |
| `title?` | 头部文件名 |
| `lineNumbers?` | 行号（超过 3 行默认开）；行号不会被复制进剪贴板 |
| `start?` | 第一行的行号（摘录文件中段时） |
| `highlight?` | 强调行，按**显示的行号**：`[3, "8-10"]` |
| `maxLines?` | 超过这么多行折叠，显示「展开全部 N 行」（默认 18；0 不折叠） |
| `wrap?` | 一开始就自动换行；头部有切换按钮 |
| `copy?` | 复制按钮（默认开；http 访问也能复制） |

展开 / 换行 / 已复制都是浏览器状态，页面刷新不收起。

## Diff

```tsx
<Diff patch={await sh("git diff HEAD~1")} />                 // 一个或多个文件
<Diff before={oldConfig} after={newConfig} name="aui.yaml" />  // 两段文本
```

| 属性 | 说明 |
|---|---|
| `patch?` | `git diff` / `diff -u` 文本：识别新增、删除、重命名、二进制 |
| `before?` / `after?` / `name?` | 两个版本直接比（Myers 行 diff），`name` 决定高亮语言 |
| `mode?` | `auto`（默认：手机和窄栏统一视图，宽度 ≥ 760 px 并排）· `unified` · `split`；人可以在文件头切换 |
| `context?` | before/after 时每处改动上下保留几行（默认 3），中间显示「⋯ N 行未改动」 |
| `collapseOver?` | 改动超过这么多行的文件默认折叠（默认 400） |
| `lang?` | 强制高亮语言 |

每个文件一个可折叠头：路径（重命名显示 `a → b`）、新文件 / 已删除标签、`+N −M`。同一行里改了的**词**会加深底色。
长行在手机上自动折行并缩进，不用横向拖。

工具函数：`parsePatch(text)` → 文件 / hunk / 行号；`diffText(a, b)` → 同结构；`highlight(code, lang)` → 高亮 HTML。

## Tree — 文件树

```tsx
<Tree
  paths={["src/app.ts", "src/lib/a.ts", { path: "package.json", tone: "warn" }, { path: "test/a.test.ts", badge: 12 }]}
  selected={picked.value}
  onSelect={(id) => picked.set(id)}      // 点文件 → 服务端，id 默认是路径
  name="file"                            // 动作日志名
/>
```

| 属性 | 说明 |
|---|---|
| `paths?` | 路径列表（字符串或 `{ path, badge, tone, icon }`），自动建树：文件夹在前，按字母排 |
| `items?` | 自己给节点：`{ id, label, icon, children, badge, tone, open, disabled }[]` |
| `selected?` | 高亮的节点 id；它所在的文件夹自动展开 |
| `onSelect?` | 点文件（叶子）跑的服务端回调；`selectFolders` 让文件夹也触发 |
| `open?` | 一开始展开哪些文件夹（id 数组，`true` = 全部；默认只展开第一层） |

文件夹展开 / 收起是浏览器状态（每个文件夹记住自己的状态，刷新不变）。图标按扩展名：代码、配置、文档、图片、视频、音频、压缩包、表格、脚本、锁文件。
行高 40 px，手机 44 px。
