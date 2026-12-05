/** @jsxRuntime classic */
/** @jsx h */
/** @jsxFrag Fragment */
// Media: Avatar, AvatarGroup, Image, Gallery (+ lightbox), Compare (before / after slider), Upload (files → page dir).
// Lightbox, comparing and upload progress run in the browser (client-media.js); uploads are written by the server into
// the page's directory and reach the page as an ordinary logged action whose value lists the saved paths.
import { h, Fragment, type ActionEvent } from "./jsx";
import { lang } from "./i18n";
import { cx, Icon, bytes, type Tone } from "./components";

void Fragment;
const L = (en: string, zh: string) => (lang() === "zh" ? zh : en);

// ---------------------------------------------------------------- Avatar

const CJK = /[㐀-鿿豈-﫿぀-ヿ가-힯]/;
/** "Ann Lee" → "AL", "ann" → "A", "王小明" → "小明", "张三" → "张三" */
export function initials(name: string): string {
  const n = String(name ?? "").trim();
  if (!n) return "?";
  if (CJK.test(n[0]!)) {
    const cs = [...n.replace(/\s+/g, "")];
    return cs.length >= 3 ? cs.slice(-2).join("") : cs.join("");
  }
  const words = n.split(/[\s._@-]+/).filter(Boolean);
  const first = [...(words[0] ?? n)][0] ?? "?";
  const last = words.length > 1 ? [...words[words.length - 1]!][0] ?? "" : "";
  return (first + last).toUpperCase();
}
/** Stable series colour slot (1–8) for a name. */
export function nameSlot(name: string): number {
  let x = 0;
  for (const ch of String(name ?? "")) x = (x * 31 + ch.codePointAt(0)!) >>> 0;
  return (x % 8) + 1;
}
const statusTone: Record<string, Tone> = { online: "good", busy: "bad", away: "warn", offline: "neutral" };

export interface AvatarProps {
  /** person / bot / team name: initials and the colour come from it, and it is the image's alt text */
  name: string;
  /** image URL; when it fails to load the initials show */
  src?: string;
  /** px (default 36) */
  size?: number;
  shape?: "circle" | "square";
  /** small dot at the bottom right (colour + label, never colour alone: the label is the dot's title) */
  status?: "online" | "busy" | "away" | "offline";
  /** icon instead of initials (e.g. "bot") */
  icon?: string;
  /** fixed colour, e.g. "var(--aui-s3)" */
  color?: string;
  class?: string;
}

/** Round (or square) picture of a person; initials on a stable colour when there is no image or it fails. */
export function Avatar({ name, src, size = 36, shape = "circle", status, icon, color, class: c }: AvatarProps) {
  const slot = nameSlot(name);
  const ini = initials(name);
  const col = color ?? `var(--aui-s${slot})`;
  const fs = Math.max(11, Math.round(size * (ini.length > 1 && CJK.test(ini) ? 0.34 : 0.4)));
  const statusWord: Record<string, string> = { online: L("Online", "在线"), busy: L("Busy", "忙碌"), away: L("Away", "离开"), offline: L("Offline", "离线") };
  return (
    <span data-aui="avatar" class={cx("aui-av", c)} data-shape={shape} style={{ width: `${size}px`, height: `${size}px`, "--c": col, fontSize: `${fs}px` }} title={name} role="img" aria-label={status ? `${name} · ${statusWord[status]}` : name}>
      <span class="aui-av-ini" aria-hidden="true">
        {icon ? <Icon name={icon} size={Math.round(size * 0.5)} /> : ini}
      </span>
      {src && <img class="aui-av-img" src={src} alt="" loading="lazy" decoding="async" data-aui-avatar-img="" data-aui-own="data-broken data-loaded" />}
      {status && <span class="aui-av-st" data-tone={statusTone[status]} title={statusWord[status]} style={{ width: `${Math.max(8, Math.round(size * 0.28))}px`, height: `${Math.max(8, Math.round(size * 0.28))}px` }} />}
    </span>
  );
}

/** Overlapping avatars; past `max` a "+N" chip lists the rest on tap / hover. */
export function AvatarGroup({ people, max = 4, size = 32, children, class: c }: { people?: AvatarProps[]; /** how many faces before "+N" (default 4) */ max?: number; size?: number; /** <Avatar> elements instead of `people` */ children?: any; class?: string }) {
  const list = people ?? [];
  const shown = list.slice(0, max);
  const rest = list.slice(max);
  return (
    <span data-aui="avatargroup" class={cx("aui-avg", c)} style={{ "--s": `${size}px` }}>
      {shown.map((p) => (
        <Avatar size={size} {...p} />
      ))}
      {children}
      {rest.length > 0 && (
        <span class="aui-av aui-av-more" data-shape="circle" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.max(11, Math.round(size * 0.36))}px` }} data-tip={rest.map((p) => p.name).join("\n")} tabindex="0" role="img" aria-label={L(`${rest.length} more: `, `另外 ${rest.length} 人：`) + rest.map((p) => p.name).join(", ")}>
          <span class="aui-av-ini">+{rest.length}</span>
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------- Image / Gallery

export interface ImageItem {
  src: string;
  alt?: string;
  caption?: any;
  /** smaller picture for the grid (the lightbox loads `src`) */
  thumb?: string;
}

const plain = (x: any) => (typeof x === "string" || typeof x === "number" ? String(x) : "");

/**
 * A picture with rounded corners, an optional caption, and a tap that opens it full screen (pinch / double-tap /
 * wheel zoom, drag to pan, Esc or ✕ closes). `ratio` reserves the space before it loads ("4/3", "16/9", "1").
 */
export function Image({ src, alt = "", caption, ratio, fit = "cover", zoom = true, rounded = true, class: c, thumb }: ImageItem & { ratio?: string; fit?: "cover" | "contain"; /** tap opens the lightbox (default true) */ zoom?: boolean; rounded?: boolean; class?: string }) {
  const img = <img src={thumb ?? src} alt={alt} loading="lazy" decoding="async" class="aui-img-el" style={{ objectFit: fit }} />;
  return (
    <figure data-aui="image" class={cx("aui-img", c)}>
      {zoom ? (
        <button type="button" class={cx("aui-img-box", rounded && "aui-img-r")} style={ratio ? { aspectRatio: ratio } : undefined} data-aui-lightbox="" data-src={src} data-caption={plain(caption) || alt || undefined} aria-label={alt ? L(`Open ${alt}`, `查看大图：${alt}`) : L("Open picture", "查看大图")}>
          {img}
        </button>
      ) : (
        <span class={cx("aui-img-box", rounded && "aui-img-r")} style={ratio ? { aspectRatio: ratio } : undefined}>
          {img}
        </span>
      )}
      {caption && <figcaption class="aui-img-cap">{caption}</figcaption>}
    </figure>
  );
}

/**
 * Grid of pictures (phones 3 columns, wider screens `cols`); a tap opens the lightbox on that picture and
 * left / right swipes (← → keys) step through the whole set. More than `max` pictures: the last tile says "+N".
 */
export function Gallery({ images, cols = 4, max, ratio = "1", gap = 6, class: c }: { images: (ImageItem | string)[]; /** columns from 640 px (default 4; phones use min(cols, 3)) */ cols?: number; /** tiles before "+N" (the lightbox still has all) */ max?: number; ratio?: string; gap?: number; class?: string }) {
  const items: ImageItem[] = images.map((x) => (typeof x === "string" ? { src: x } : x));
  if (!items.length) return null;
  const n = max != null && items.length > max ? max : items.length;
  return (
    <div data-aui="gallery" class={cx("aui-gal", c)} data-aui-lightbox-group="" style={{ "--cols": String(cols), "--cols-sm": String(Math.min(cols, 3)), gap: `${gap}px` }}>
      {items.map((it, i) => (
        <button type="button" class="aui-gal-t" hidden={i >= n ? true : undefined} style={{ aspectRatio: ratio }} data-aui-lightbox="" data-src={it.src} data-caption={plain(it.caption) || it.alt || undefined} aria-label={it.alt || L(`Picture ${i + 1}`, `第 ${i + 1} 张`)}>
          <img src={it.thumb ?? it.src} alt={it.alt ?? ""} loading="lazy" decoding="async" />
          {i === n - 1 && n < items.length && <span class="aui-gal-more">+{items.length - n}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Compare

/**
 * Before / after slider: the two pictures are stacked and a handle reveals one over the other. Drag anywhere on it
 * (vertical scrolling still works on phones), tap a spot to jump, or use ← → on the focused handle. Browser-only.
 */
export function Compare({ before, after, beforeLabel, afterLabel, ratio = "4/3", initial = 50, fit = "cover", class: c }: { /** image URL or any JSX (e.g. a rendered card) */ before: string | any; after: string | any; beforeLabel?: string; afterLabel?: string; ratio?: string; /** start position in % (default 50) */ initial?: number; fit?: "cover" | "contain"; class?: string }) {
  const pos = Math.max(0, Math.min(100, initial));
  const pane = (x: any, alt: string) => (typeof x === "string" ? <img src={x} alt={alt} draggable="false" style={{ objectFit: fit }} /> : x);
  const bl = beforeLabel ?? L("Before", "改前");
  const al = afterLabel ?? L("After", "改后");
  return (
    <div data-aui="compare" class={cx("aui-cmp", c)} style={{ aspectRatio: ratio, "--pos": `${pos}%` }} data-aui-own="style" data-pos={String(pos)}>
      <div class="aui-cmp-pane aui-cmp-after">{pane(after, al)}</div>
      <div class="aui-cmp-pane aui-cmp-before" aria-hidden="true">
        {pane(before, bl)}
      </div>
      <span class="aui-cmp-lbl aui-cmp-lbl-b">{bl}</span>
      <span class="aui-cmp-lbl aui-cmp-lbl-a">{al}</span>
      <span class="aui-cmp-line" aria-hidden="true">
        <span class="aui-cmp-knob">
          <Icon name="chevrons-left-right" size={18} />
        </span>
      </span>
      <input class="aui-cmp-range" type="range" min="0" max="100" step="1" value={String(pos)} aria-label={`${bl} / ${al}`} />
    </div>
  );
}

// ---------------------------------------------------------------- Upload

export interface UploadedFile {
  /** original file name */
  name: string;
  /** absolute path where the server saved it */
  path: string;
  /** path relative to the page's directory, e.g. "uploads/receipt.jpg" */
  rel: string;
  size: number;
  /** MIME type the browser reported ("" when unknown) */
  type: string;
}

/** Limits an Upload enforces on the server (the browser checks them first for a quick message). */
export interface UploadLimits {
  /** directory under the page's directory (default "uploads") */
  dir: string;
  /** `accept` list: MIME types ("image/*", "application/pdf") and/or extensions (".csv"); empty = anything */
  accept: string[];
  maxBytes: number;
  maxFiles: number;
}

/** "10MB" / "500 KB" / 2e6 → bytes */
export function parseSize(s: string | number | undefined, dflt = 20 * 1024 * 1024): number {
  if (s == null || s === "") return dflt;
  if (typeof s === "number") return s;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(b|kb?|mb?|gb?)?\s*$/i.exec(s);
  if (!m) throw new Error(`bad size "${s}" (use e.g. 500KB, 10MB)`);
  const u = (m[2] ?? "b").toLowerCase()[0]!;
  return Math.round(parseFloat(m[1]!) * ({ b: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 } as Record<string, number>)[u]!);
}

/** Does a file (name + MIME type) match an `accept` list? */
export function acceptOk(accept: string[], name: string, type: string): boolean {
  if (!accept.length) return true;
  const n = name.toLowerCase(), t = (type || "").split(";")[0]!.trim().toLowerCase();
  return accept.some((a0) => {
    const a = a0.trim().toLowerCase();
    if (!a) return false;
    if (a.startsWith(".")) return n.endsWith(a);
    if (a.endsWith("/*")) return t.startsWith(a.slice(0, -1));
    return t === a;
  });
}

export interface UploadProps {
  /** action-log name (default "upload") */
  name?: string;
  /** runs on the server after the files are saved: `files` = what was written (absolute `path`, `rel`, size, type) */
  onUpload: (files: UploadedFile[], ev: ActionEvent) => unknown;
  /** folder under the page's directory (default "uploads"); created when needed; must stay inside the page's folder */
  dir?: string;
  /** e.g. "image/*" · "image/*,.pdf" · [".csv", ".xlsx"] (default: anything) */
  accept?: string | string[];
  /** per file, e.g. "10MB" (default 20MB) */
  maxSize?: string | number;
  multiple?: boolean;
  /** at most this many files per upload (default 10 with `multiple`, else 1) */
  max?: number;
  /** phones: an extra "take photo" button that opens the camera directly */
  camera?: boolean | "user" | "environment";
  /** big dashed drop area (default) or a single button */
  variant?: "zone" | "button";
  label?: any;
  hint?: any;
  /** files uploaded so far (e.g. from state()), listed under the area; images get a thumbnail when `url` is set */
  files?: (Partial<UploadedFile> & { name: string; url?: string })[];
  disabled?: boolean;
  class?: string;
}

/**
 * File upload (Dropzone): tap to choose — phones offer camera / photo library / files — or drag files onto it on
 * desktop. Each file is checked against `accept` / `maxSize` / `max` in the browser and again on the server, saved
 * under the page's directory (`dir`, never overwriting: "a.jpg" → "a-1.jpg"), and then `onUpload(files)` runs; the
 * action log records the upload with the saved paths (`value: [{ name, path, rel, size, type }]`).
 */
export function Upload({ name = "upload", onUpload, dir = "uploads", accept, maxSize, multiple, max, camera, variant = "zone", label, hint, files, disabled, class: c }: UploadProps) {
  const acc = (Array.isArray(accept) ? accept : (accept ?? "").split(",")).map((s) => s.trim()).filter(Boolean);
  const limits: UploadLimits = { dir, accept: acc, maxBytes: parseSize(maxSize), maxFiles: Math.max(1, max ?? (multiple ? 10 : 1)) };
  const handler = (ev: ActionEvent) => onUpload((Array.isArray(ev.value) ? ev.value : []) as UploadedFile[], ev);
  (handler as any).__auiUpload = limits; // read by the server (worker "upcfg") before it accepts any bytes
  const images = acc.length > 0 && acc.every((a) => a.startsWith("image/"));
  const typeText = acc.length ? acc.map((a) => (a === "image/*" ? L("images", "图片") : a.endsWith("/*") ? a.slice(0, -2) : a.replace(/^\./, "").toUpperCase())).join(" · ") : "";
  const limitText = [typeText, L(`≤ ${bytes(limits.maxBytes)}`, `单个 ≤ ${bytes(limits.maxBytes)}`), multiple && limits.maxFiles > 1 ? L(`up to ${limits.maxFiles}`, `最多 ${limits.maxFiles} 个`) : ""].filter(Boolean).join(" · ");
  const capture = camera === true ? "environment" : camera || undefined;
  const lbl = label ?? (images ? L("Add photos", "添加照片") : L("Choose files", "选择文件"));
  const input = <input type="file" class="aui-up-in" accept={acc.join(",") || undefined} multiple={multiple} disabled={disabled} tabindex="-1" />;
  return (
    <div data-aui="upload" class={cx("aui-up", c)} data-variant={variant} onChange={handler} action={name} data-accept={acc.join(",")} data-max-bytes={String(limits.maxBytes)} data-max-files={String(limits.maxFiles)} data-disabled={disabled ? "" : undefined}>
      {variant === "zone" ? (
        <label class="aui-up-zone" tabindex={disabled ? undefined : "0"} role="button" aria-disabled={disabled ? "true" : undefined}>
          {input}
          <span class="aui-up-ic">
            <Icon name={images ? "image-plus" : "cloud-upload"} size={22} />
          </span>
          <span class="aui-up-lbl">{lbl}</span>
          <span class="aui-up-hint">
            <span class="aui-up-drag">{L("or drop them here · ", "或拖到这里 · ")}</span>
            {hint ?? limitText}
          </span>
        </label>
      ) : (
        <label class="aui-up-btn" tabindex={disabled ? undefined : "0"} role="button" aria-disabled={disabled ? "true" : undefined}>
          {input}
          <Icon name={images ? "image-plus" : "paperclip"} size={16} />
          <span>{lbl}</span>
        </label>
      )}
      {capture && (
        <label class="aui-up-cam" tabindex={disabled ? undefined : "0"} role="button">
          <input type="file" class="aui-up-in" accept="image/*" capture={capture} disabled={disabled} tabindex="-1" />
          <Icon name="camera" size={16} />
          <span>{L("Take photo", "拍照")}</span>
        </label>
      )}
      {variant === "button" && (hint ?? limitText) && <span class="aui-up-hint">{hint ?? limitText}</span>}
      <div class="aui-up-q" aria-live="polite" />
      {files && files.length > 0 && (
        <ul class="aui-up-list">
          {files.map((f) => {
            const isImg = /\.(png|jpe?g|gif|webp|avif|heic|svg)$/i.test(f.name) || /^image\//.test(f.type ?? "");
            return (
              <li class="aui-up-f">
                {f.url && isImg ? (
                  <button type="button" class="aui-up-th" data-aui-lightbox="" data-src={f.url} data-caption={f.name} aria-label={f.name}>
                    <img src={f.url} alt="" loading="lazy" />
                  </button>
                ) : (
                  <span class="aui-up-th">
                    <Icon name={isImg ? "image" : /\.pdf$/i.test(f.name) ? "file-text" : "file"} size={18} />
                  </span>
                )}
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{f.name}</span>
                  <span class="block truncate text-tiny text-fg3">{[f.size != null ? bytes(f.size) : "", f.rel ?? ""].filter(Boolean).join(" · ")}</span>
                </span>
                <Icon name="circle-check" size={16} class="shrink-0 text-good-ink" label={L("Uploaded", "已上传")} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
