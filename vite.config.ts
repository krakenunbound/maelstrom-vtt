import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Match the built-in portion of createDecalLibrary. Only a file shipped in
// this build may be addressed locally. Never turn a campaign ID into a path.
function bundledPictures(folder: "decals" | "wallpapers") {
  const root = new URL(`./public/${folder}/`, import.meta.url);
  const entries: Record<string, string> = {};
  for (const name of readdirSync(root, { recursive: true })) {
    const parts = name.split(path.sep);
    if (parts.length > 2 || !/\.(webp|png|jpe?g|gif)$/i.test(name)) continue;
    const file = parts.map(encodeURIComponent).join("/");
    if (statSync(new URL(file, root)).isFile()) entries[`kraken/${parts.join("/")}`] = `./${folder}/${file}`;
  }
  return entries;
}

// Emit precompressed .gz sidecars beside built JS/CSS chunks so the table server can serve
// them directly when Accept-Encoding allows gzip, without compressing per request at runtime.
function precompressAssets(): Plugin {
  let outDir = "dist";
  return {
    name: "maelstrom-precompress-assets",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const walk = (dir: string) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
            continue;
          }
          const ext = path.extname(entry.name).toLowerCase();
          if (ext !== ".js" && ext !== ".css") continue;
          const st = statSync(full);
          if (st.size < 4096) continue;
          const raw = readFileSync(full);
          const gz = gzipSync(raw, { level: 9 });
          if (gz.length < raw.length) writeFileSync(`${full}.gz`, gz);
        }
      };
      walk(outDir);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), precompressAssets()],
  server: { port: 5173, strictPort: true },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, "/");
          if (norm.includes("node_modules/react/") || norm.includes("node_modules/react-dom/") || norm.includes("node_modules/scheduler/")) {
            return "vendor-react";
          }
          if (norm.includes("node_modules/three/")) return "vendor-three";
          if (norm.includes("node_modules/cannon-es/")) return "vendor-physics";
          if (norm.includes("node_modules/fflate/")) return "vendor-zip";
          if (norm.includes("/src/table/")) return "table-map";
          if (norm.includes("/shared/dnd5e/") || norm.includes("/shared/dnd35/") || norm.includes("/shared/adnd2e/") || norm.includes("/shared/cnc/")) return "rulesets-d20";
          if (norm.includes("/shared/")) return "rulesets-shared";
        },
      },
    },
  },
  define: {
    __KRAKEN_VERSION__: JSON.stringify(version),
    __KRAKEN_ARTWORK__: JSON.stringify({ decal: bundledPictures("decals"), wallpaper: bundledPictures("wallpapers") }),
  },
});
