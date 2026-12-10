const fs = require("fs");
const path = require("path");

// The campaign's own tokens and portraits (the Assets window's This campaign, as FG's campaign assets folder):
// files in Documents/Maelstrom VTT/Campaigns/<campaign>/Assets/tokens and /portraits, beside its Maps (which hold its
// own images). The campaign's named folder goes with it everywhere (export, import, rename, duplicate, delete).
// In the art library under the id prefix @campaign/: the GM's pickers list them; a player is served one only when
// the table uses it (tableServer.cjs campaignArtUsed).
const PREFIX = "@campaign/";
const KINDS = { tokens: "token", portraits: "portrait" };
// What a token or portrait may be, each checked by its first bytes (as a seat's own upload is).
const TYPES = {
  ".png": (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  ".jpg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  ".webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  ".webm": (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
};
const MAX_BYTES = 80 * 1024 * 1024;

const folderOf = (root, kind) => path.join(root, kind);
const kindOf = (kind) => {
  const wanted = String(kind ?? "").toLowerCase();
  const found = Object.keys(KINDS).find((key) => key === wanted || KINDS[key] === wanted);
  if (!found) throw new Error("kind: tokens or portraits.");
  return found;
};

// The art library's roots for them (artLibrary.cjs): ids @campaign/tokens/<file>, in the group This campaign.
function artRoots(root) {
  return Object.entries(KINDS).map(([kind, art]) => ({ dir: folderOf(root, kind), kind: art, group: "This campaign", prefix: `${PREFIX}${kind}/` }));
}

// A file kept: its name cleaned (never a path), the same picture keeps its file, another of that name is numbered.
function add(root, kind, name, bytes) {
  const which = kindOf(kind);
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes ?? []);
  const base = path.basename(String(name ?? "").replace(/\\/g, "/")).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
  const ext = path.extname(base).toLowerCase();
  if (!TYPES[ext]) throw new Error("A token or portrait is a PNG, JPEG or WebP picture, or a WebM video.");
  if (!buffer.length || buffer.length > MAX_BYTES) throw new Error("That file is empty or too large (80 MB at most).");
  if (!TYPES[ext](buffer)) throw new Error("That file is not the picture its name says.");
  const stem = path.basename(base, path.extname(base)).replace(/^[.\s]+/, "").trim().slice(0, 80) || which.slice(0, -1);
  const folder = folderOf(root, which);
  fs.mkdirSync(folder, { recursive: true });
  let file = `${stem}${ext}`;
  for (let n = 2; fs.existsSync(path.join(folder, file)) && !fs.readFileSync(path.join(folder, file)).equals(buffer); n++) file = `${stem} (${n})${ext}`;
  if (!fs.existsSync(path.join(folder, file))) {
    // Written whole first, then put in place: a half-written picture is never listed.
    fs.writeFileSync(path.join(folder, `${file}.part`), buffer);
    fs.renameSync(path.join(folder, `${file}.part`), path.join(folder, file));
  }
  return { kind: which, file, id: `${PREFIX}${which}/${file}`, path: path.join(folder, file) };
}

// What a kind's folder holds (top level and its subfolders), by art id.
function list(root, kind) {
  const which = kindOf(kind);
  const folder = folderOf(root, which);
  let names = [];
  try {
    names = fs.readdirSync(folder, { recursive: true }).map((name) => String(name).split(path.sep).join("/"));
  } catch {
    return [];
  }
  return names
    .filter((name) => TYPES[path.extname(name).toLowerCase()] && !name.split("/").some((part) => part.startsWith(".")))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((file) => ({ kind: which, file, id: `${PREFIX}${which}/${file}`, name: path.basename(file, path.extname(file)), video: /\.webm$/i.test(file) }));
}

const isCampaignArt = (id) => String(id ?? "").startsWith(PREFIX);

module.exports = { PREFIX, KINDS, artRoots, add, list, isCampaignArt };
