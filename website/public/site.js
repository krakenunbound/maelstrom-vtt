// The download buttons point straight at the newest version's files (Windows .exe, Linux .AppImage, Debian .deb;
// never the art-packs release beside them), and the hero names its version.
// Without the GitHub API (offline, rate limit) Windows still downloads via releases/latest/download and Linux falls back to Releases.
(async () => {
  try {
    const api = "https://api.github.com/repos/krakenunbound/maelstrom-vtt";
    const usable = (item) =>
      item &&
      /^v\d/.test(item.tag_name) &&
      !item.draft &&
      Array.isArray(item.assets) &&
      item.assets.some((asset) => asset.name.endsWith("Setup.exe") || asset.name.endsWith(".AppImage"));
    const fmtSize = (bytes) => {
      if (!bytes) return "";
      const mb = bytes / (1024 * 1024);
      return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`;
    };
    // The highest version tag's release, asked for by its tag (GitHub's list of releases can lag behind a new one),
    // else the newest usable one in the list.
    let release = null;
    const tags = await fetch(`${api}/tags?per_page=30`).then((res) => (res.ok ? res.json() : [])).catch(() => []);
    const newest = tags
      .map((tag) => tag.name)
      .filter((name) => /^v\d/.test(name))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
    if (newest) release = await fetch(`${api}/releases/tags/${newest}`).then((res) => (res.ok ? res.json() : null)).catch(() => null);
    if (!usable(release)) {
      const r = await fetch(`${api}/releases?per_page=20`);
      if (!r.ok) return;
      release = (await r.json()).find(usable) ?? null;
    }
    if (!release) return;
    for (const a of document.querySelectorAll("[data-asset]")) {
      const suffix = a.dataset.asset;
      const asset = release.assets.find((x) => x.name.endsWith(suffix));
      if (asset) {
        a.href = asset.browser_download_url;
        a.setAttribute("download", asset.name);
        a.title = `Download ${asset.name}${asset.size ? ` (${fmtSize(asset.size)})` : ""}`;
      } else {
        a.href = release.html_url;
      }
    }
    for (const span of document.querySelectorAll("[data-asset-meta]")) {
      const suffix = span.dataset.assetMeta;
      const asset = release.assets.find((x) => x.name.endsWith(suffix));
      if (asset && asset.size) {
        const base = span.textContent.split(" · ")[0];
        span.textContent = `${base} · ${fmtSize(asset.size)}`;
      }
    }
    const v = document.querySelector("[data-version]");
    if (v) {
      v.textContent = "";
      v.append("Latest: ");
      const link = document.createElement("a");
      link.href = release.html_url;
      link.textContent = release.name || release.tag_name;
      v.append(link);
    }
  } catch {}
})();

// Screenshots open full size in a dialog (Esc, the × or a click outside closes it).
const box = document.querySelector(".lightbox");
for (const b of document.querySelectorAll("[data-full]")) {
  b.addEventListener("click", () => {
    box.querySelector("img").src = b.dataset.full;
    box.querySelector("img").alt = b.querySelector("img").alt;
    box.querySelector("p").textContent = b.dataset.caption;
    box.showModal();
  });
}
// closedby="any" is not in every browser yet: close on a backdrop click by hand there.
if (!("closedBy" in HTMLDialogElement.prototype)) {
  box.addEventListener("click", (e) => {
    if (e.target !== box) return;
    const r = box.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close();
  });
}
