// Collect the .d.ts files `aui check` needs (aui itself, @types/node, bun-types, undici-types) into one JSON blob
// that gets embedded in the binary.
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

const root = join(import.meta.dir, "..");
const out: Record<string, string> = {};
function add(srcDir: string, dest: string, filter = (f: string) => f.endsWith(".d.ts") || f.endsWith("package.json")) {
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) {
        if (f === "docs") continue;
        walk(p);
      } else if (filter(p)) out[join(dest, relative(srcDir, p))] = readFileSync(p, "utf8");
    }
  };
  walk(srcDir);
}
const nm = join(root, "node_modules");
add(join(root, "build/dts"), "node_modules/aui");
out["node_modules/aui/package.json"] = JSON.stringify({ name: "aui", types: "index.d.ts", exports: { ".": { types: "./index.d.ts" }, "./jsx-runtime": { types: "./jsx-runtime.d.ts" }, "./jsx-dev-runtime": { types: "./jsx-runtime.d.ts" } } });
out["node_modules/aui/jsx-dev-runtime.d.ts"] = `export * from "./jsx-runtime";\n`;
add(join(nm, "@types/node"), "node_modules/@types/node");
add(join(nm, "bun-types"), "node_modules/@types/bun");
add(join(nm, "undici-types"), "node_modules/undici-types");
mkdirSync(join(root, "build"), { recursive: true });
const json = JSON.stringify(out);
writeFileSync(join(root, "build/types.json.gz"), gzipSync(json, { level: 9 }));
console.log(`types: ${Object.keys(out).length} files, ${(json.length / 1e6).toFixed(1)} MB raw`);
