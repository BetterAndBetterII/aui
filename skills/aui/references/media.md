# aui 头像与媒体（Avatar · AvatarGroup · Image · Gallery · Compare · Upload）— 场景页作者用

```tsx
import { Avatar, AvatarGroup, Image, Gallery, Compare, Upload, initials, type UploadedFile } from "aui";
```

完整演示：`examples/components-batch2-demo.tsx` 的「浮层」「媒体」标签页。
图片地址：网络 URL、`data:` URL，或页面 `export const assets = "./shots"` 后的 `/p/<页面>/assets/<文件>`。

## Avatar / AvatarGroup

```tsx
<Avatar name="王小明" src="/p/team/assets/wang.jpg" size={40} status="online" />
<Avatar name="部署机器人" icon="bot" shape="square" color="var(--aui-s7)" />
<AvatarGroup people={[{ name: "Ann Lee", src: "…" }, { name: "陈静" }, { name: "Bo" }, { name: "Kai" }, { name: "李雷" }]} max={4} />
```

| 属性 | 说明 |
|---|---|
| `name` | 必填：首字母（"Ann Lee" → AL，「王小明」→ 小明）、固定配色、图片 alt、悬停标题都从它来 |
| `src?` | 图片；没给或加载失败就显示首字母（浏览器自动兜底） |
| `size?` | px，默认 36 |
| `shape?` | `circle`（默认）/ `square`（团队、机器人） |
| `status?` | 右下角圆点：`online` 绿 · `busy` 红 · `away` 黄 · `offline` 灰（读屏器读出文字） |
| `icon?` / `color?` | 用图标代替首字母；固定颜色 |

`AvatarGroup`：叠放，超过 `max`（默认 4）显示「+N」，点 / 悬停「+N」列出其余名字。

## Image / Gallery — 点开看大图

```tsx
<Image src={cover} alt="封面" caption="封面图" ratio="16/9" />
<Gallery images={shots.map((s) => ({ src: s.url, thumb: s.thumb, caption: s.title }))} cols={4} max={8} />
```

- 点任意图打开**灯箱**：双指缩放、双击 / 双击屏幕放大 2.5 倍、滚轮缩放、放大后拖动；左右滑或 ← → 换图；下滑或 Esc / × 关闭。
- `Image`：`ratio` 先占好位置（"4/3"、"16/9"、"1"）不跳动；`fit` `cover`/`contain`；`zoom={false}` 不能点开；`thumb` 小图（灯箱里加载原图）。
- `Gallery`：手机最多 3 列，≥ 640 px 用 `cols`（默认 4）；超过 `max` 的图最后一格显示「+N」，灯箱里照样能翻到。

## Compare — 改前 / 改后对比

```tsx
<Compare before="/p/ui/assets/before.png" after="/p/ui/assets/after.png" ratio="16/10" initial={50} />
```

拖中间把手（手机上竖着划照样滚页面），点任意位置跳过去，键盘聚焦后 ← → 微调。`before` / `after` 也可以是 JSX（两张渲染好的卡片）。
`beforeLabel` / `afterLabel` 默认「改前」「改后」。位置是浏览器状态。

## Upload — 让人传文件给你

```tsx
const receipts = state<UploadedFile[]>("receipts", []);

<Upload
  name="receipts"                 // 动作日志名：aui wait --name receipts
  dir="uploads"                   // 存到页面目录下的这个文件夹（默认 uploads，必须在页面目录内）
  accept="image/*,.pdf"           // MIME 或扩展名，逗号分隔或数组；不给 = 什么都收
  maxSize="10MB"                  // 单个文件上限（默认 20MB）
  multiple max={5}                // 一次最多几个
  camera                          // 手机多一个「拍照」按钮直接开相机
  files={receipts.value}          // 已上传的列表（有 url 的图片显示缩略图）
  onUpload={(files) => receipts.update((r) => [...r, ...files])}
/>
```

- 手机点区域会弹出「拍照 / 照片图库 / 选取文件」；桌面可以把文件拖进虚线框。
- 浏览器先查类型、大小、个数，不合格的就地说明原因；**服务端再查一遍**（以页面里写的限制为准），合格才落盘。
- 文件名清洗（去掉路径、隐藏点号、非法字符），**不覆盖**：同名存成 `a-1.jpg`、`a-2.jpg`。
- 落盘后跑 `onUpload(files)`；它抛错 = 拒收，刚存的文件会删掉，人看到红色提示。
- 动作日志：`kind: "change"`，`name` = `name`，`value` = `[{ name, path, rel, size, type }]`（`path` 是绝对路径，`rel` 相对页面目录），`valueLabel` = 文件名列表。

```sh
aui wait --page expenses --name receipts --timeout 30m   # 拿到 value[].path 直接读文件
```

`variant="button"`：一行按钮（附件、导入 CSV）；默认 `zone` 是大虚线区。上传进度条和失败原因显示在控件里（浏览器状态）。
