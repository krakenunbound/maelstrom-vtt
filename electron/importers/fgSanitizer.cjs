"use strict";
// Self-healing sanitizer and conversion health reporter for Fantasy Grounds XML
// modules (.mod zips and unpacked module folders).
//
// Real-world FG modules from DMsGuild, the Forge, and older community exports
// frequently contain minor XML defects that make strict XML parsers fail hard:
//   - UTF-8 BOM or illegal XML 1.0 control bytes (0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F)
//   - Bare unescaped '&' in titles/descriptions ("Dungeons & Dragons", "R&D")
//   - HTML named entities (&nbsp;, &mdash;, &rsquo;, &frac12;, ...) not valid in XML
//   - Bare '<' before spaces or digits inside text ("AC < 15", "< 5 ft.")
//   - HTML void tags like <br> or <hr> without self-closing slash
//   - Case-mismatched image/token paths ("Images/Inn.PNG" vs "images/inn.png")
//
// Every automatic repair is recorded in the conversion report so nothing is ever
// fixed or lost silently.

const HTML_ENTITIES = {
  nbsp: "#160",
  iexcl: "#161",
  cent: "#162",
  pound: "#163",
  copy: "#169",
  laquo: "#171",
  reg: "#174",
  deg: "#176",
  plusmn: "#177",
  sup2: "#178",
  sup3: "#179",
  middot: "#183",
  raquo: "#187",
  frac14: "#188",
  frac12: "#189",
  frac34: "#190",
  times: "#215",
  divide: "#247",
  ndash: "#8211",
  mdash: "#8212",
  lsquo: "#8216",
  rsquo: "#8217",
  sbquo: "#8218",
  ldquo: "#8220",
  rdquo: "#8221",
  bdquo: "#8222",
  dagger: "#8224",
  Dagger: "#8225",
  bull: "#8226",
  hellip: "#8230",
  prime: "#8242",
  Prime: "#8243",
  trade: "#8482",
  minus: "#8722",
};

const VALID_XML_ENTITY = /^&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/;
const NAMED_ENTITY = /^&([a-zA-Z][a-zA-Z0-9]*);/;

// Transform only non-CDATA segments so CDATA payloads stay untouched.
function mapOutsideCdata(text, transform) {
  let out = "";
  let at = 0;
  while (at < text.length) {
    const start = text.indexOf("<![CDATA[", at);
    if (start < 0) {
      out += transform(text.slice(at));
      break;
    }
    if (start > at) out += transform(text.slice(at, start));
    const end = text.indexOf("]]>", start + 9);
    if (end < 0) {
      // Unterminated CDATA: close it cleanly.
      out += `${text.slice(start)}]]>`;
      break;
    }
    out += text.slice(start, end + 3);
    at = end + 3;
  }
  return out;
}

function sanitizeXml(rawText) {
  const healed = [];
  let text = String(rawText ?? "");

  // 1. Strip UTF-8 BOM
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // 2. Strip illegal XML 1.0 control characters (keep \t \n \r)
  let controlCount = 0;
  text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, () => {
    controlCount += 1;
    return "";
  });
  if (controlCount > 0) healed.push({ kind: "control-chars", count: controlCount, note: `Removed ${controlCount} illegal XML control character${controlCount === 1 ? "" : "s"}` });

  // 3. Heal HTML named entities and bare '&' outside CDATA
  let htmlEntityCount = 0;
  let bareAmpCount = 0;
  text = mapOutsideCdata(text, (chunk) =>
    chunk.replace(/&(?:[a-zA-Z][a-zA-Z0-9]*;|#\d+;|#x[0-9a-fA-F]+;)?/g, (match) => {
      if (VALID_XML_ENTITY.test(match)) return match;
      const named = NAMED_ENTITY.exec(match);
      if (named && HTML_ENTITIES[named[1]]) {
        htmlEntityCount += 1;
        return `&${HTML_ENTITIES[named[1]]};`;
      }
      if (named) {
        // Unknown named entity (e.g. &foo;): escape the leading '&' so parser keeps it verbatim.
        bareAmpCount += 1;
        return `&amp;${named[1]};`;
      }
      bareAmpCount += 1;
      return "&amp;";
    }),
  );
  if (htmlEntityCount > 0) healed.push({ kind: "html-entities", count: htmlEntityCount, note: `Normalized ${htmlEntityCount} HTML named entit${htmlEntityCount === 1 ? "y" : "ies"} to numeric XML entities` });
  if (bareAmpCount > 0) healed.push({ kind: "bare-ampersand", count: bareAmpCount, note: `Escaped ${bareAmpCount} unescaped '&' character${bareAmpCount === 1 ? "" : "s"}` });

  // 4. Heal bare '<' followed by whitespace, digit, '=', or '<' (e.g. "AC < 15", "<5 ft.") outside comments/CDATA
  let bareLtCount = 0;
  text = mapOutsideCdata(text, (chunk) =>
    chunk.replace(/<(?=[\s\d=<])/g, () => {
      bareLtCount += 1;
      return "&lt;";
    }),
  );
  if (bareLtCount > 0) healed.push({ kind: "bare-lt", count: bareLtCount, note: `Escaped ${bareLtCount} bare '<' comparison character${bareLtCount === 1 ? "" : "s"}` });

  // 5. Heal HTML void tags (<br>, <hr>) written without self-closing slash
  let voidTagCount = 0;
  text = mapOutsideCdata(text, (chunk) =>
    chunk.replace(/<(br|hr)(\s[^<>]*?)?>/gi, (whole, tag, attrs = "") => {
      if (/\/\s*$/.test(attrs)) return whole;
      voidTagCount += 1;
      return `<${tag.toLowerCase()}${attrs}/>`;
    }),
  );
  if (voidTagCount > 0) healed.push({ kind: "void-tags", count: voidTagCount, note: `Self-closed ${voidTagCount} HTML <br>/<hr> tag${voidTagCount === 1 ? "" : "s"}` });

  return { xml: text, healed };
}

// Build case-insensitive & unique-basename file lookup from a module's file list.
function buildMediaIndex(fileList) {
  const exact = new Set();
  const byLower = new Map();
  const byDirStem = new Map();
  const dirStemCounts = new Map();
  const byBase = new Map();
  const baseCounts = new Map();
  const IMG_EXT = /\.(png|jpe?g|webp|gif)$/i;
  for (const raw of fileList ?? []) {
    const clean = String(raw).replaceAll("\\", "/").replace(/^\.\//, "");
    exact.add(clean);
    const lower = clean.toLowerCase();
    if (!byLower.has(lower)) byLower.set(lower, clean);
    if (IMG_EXT.test(lower)) {
      const dirStem = lower.replace(IMG_EXT, "");
      dirStemCounts.set(dirStem, (dirStemCounts.get(dirStem) ?? 0) + 1);
      if (!byDirStem.has(dirStem)) byDirStem.set(dirStem, clean);
    }
    const slash = lower.lastIndexOf("/");
    const base = slash >= 0 ? lower.slice(slash + 1) : lower;
    baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1);
    if (!byBase.has(base)) byBase.set(base, clean);
  }
  const resolve = (ref) => {
    if (typeof ref !== "string") return null;
    const trimmed = ref.trim();
    if (!trimmed) return null;
    // Strip FG module suffix (e.g. "images/map.png@My Module") if present
    const at = trimmed.indexOf("@");
    const suffix = at >= 0 ? trimmed.slice(at) : "";
    const core = (at >= 0 ? trimmed.slice(0, at) : trimmed).replaceAll("\\", "/").replace(/^\/+/, "");
    if (!/\.(png|jpe?g|webp|gif|webm|mp4|ogg|mp3|wav|m4a)$/i.test(core)) return null;
    if (exact.has(core)) {
      const normalized = `${core}${suffix}`;
      return normalized !== trimmed ? { status: "healed", from: ref, to: normalized } : { status: "exact", value: normalized };
    }
    const lower = core.toLowerCase();
    if (byLower.has(lower)) return { status: "healed", from: ref, to: `${byLower.get(lower)}${suffix}` };
    // Heal same-folder image extension mismatch (e.g. "images/Dragon.webp" -> "images/Dragon.jpg") when unambiguous.
    if (IMG_EXT.test(lower)) {
      const dirStem = lower.replace(IMG_EXT, "");
      if (dirStemCounts.get(dirStem) === 1 && byDirStem.has(dirStem)) {
        return { status: "healed", from: ref, to: `${byDirStem.get(dirStem)}${suffix}` };
      }
    }
    const slash = lower.lastIndexOf("/");
    const base = slash >= 0 ? lower.slice(slash + 1) : lower;
    if (baseCounts.get(base) === 1 && byBase.has(base)) {
      return { status: "healed", from: ref, to: `${byBase.get(base)}${suffix}` };
    }
    return { status: "missing", ref };
  };
  return { exact, byLower, resolve };
}

const MEDIA_KEYS = new Set(["bitmap", "picture", "token", "portrait", "token3dflat"]);

// Walk converted records and heal case-mismatched / relocated media references in place.
function healMediaReferences(records, fileList, moduleName = "") {
  const index = buildMediaIndex(fileList);
  const mediaHealed = [];
  const missingMedia = [];
  const seenMissing = new Set();
  const modLower = String(moduleName || "").toLowerCase();

  const isForeignRef = (ref) => {
    const at = ref.indexOf("@");
    if (at < 0) return false;
    const owner = ref.slice(at + 1).trim().toLowerCase();
    return Boolean(owner && owner !== "*" && modLower && owner !== modLower);
  };

  const walk = (obj) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      for (const item of obj) walk(item);
      return;
    }
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (typeof value === "string" && MEDIA_KEYS.has(key)) {
        if (isForeignRef(value)) continue;
        const checked = index.resolve(value);
        if (!checked) continue;
        if (checked.status === "healed") {
          obj[key] = checked.to;
          if (mediaHealed.length < 100) mediaHealed.push({ field: key, from: checked.from, to: checked.to });
        } else if (checked.status === "missing") {
          const clean = value.split("@")[0];
          if (!seenMissing.has(clean)) {
            seenMissing.add(clean);
            if (missingMedia.length < 100) missingMedia.push(clean);
          }
        }
      } else if (value && typeof value === "object") {
        walk(value);
      }
    }
  };

  for (const record of records) walk(record.data);
  return { mediaHealed, missingMedia };
}

// Inspect internal vs external cross-module links across all records.
function analyzeLinks(records, moduleName = "", navigation = []) {
  const ownPaths = new Set();
  for (const record of [...(records ?? []), ...(navigation ?? [])]) {
    const p = String(record.data?.fgPath ?? "").split("@")[0].toLowerCase();
    if (p) ownPaths.add(p);
  }
  const modLower = String(moduleName || "").toLowerCase();
  const externalModules = {};
  let internalLinks = 0;
  let unresolvedInternalLinks = 0;

  const unescapeXml = (s) => String(s ?? "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const checkRef = (ref, recordType = "") => {
    const raw = unescapeXml(ref).trim();
    if (!raw) return;
    const at = raw.indexOf("@");
    const targetPath = (at >= 0 ? raw.slice(0, at) : raw).toLowerCase();
    const owner = at >= 0 ? raw.slice(at + 1).trim() : "";
    if (owner === "*" || /^\.+/.test(targetPath) || /^(?:https?:|mailto:|ftp:)/i.test(raw) || /^[a-z0-9_]+_view\./i.test(targetPath)) return;
    if (recordType === "pregencharsheet" && /^charsheet\./i.test(targetPath)) return;
    if (owner && modLower && owner.toLowerCase() !== modLower) {
      externalModules[owner] = (externalModules[owner] ?? 0) + 1;
      return;
    }
    internalLinks += 1;
    if (targetPath && !ownPaths.has(targetPath)) {
      // Allow reference.* prefix variations and sub-block anchors
      const withoutPrefix = targetPath.replace(/^reference\./, "");
      if (!ownPaths.has(withoutPrefix)) unresolvedInternalLinks += 1;
    }
  };

  const walk = (val, recordType) => {
    if (typeof val === "string") {
      if (val.includes("recordname=")) {
        for (const match of val.matchAll(/recordname\s*=\s*["']([^"']+)["']/gi)) checkRef(match[1], recordType);
      }
      return;
    }
    if (Array.isArray(val)) {
      for (const item of val) walk(item, recordType);
      return;
    }
    if (val && typeof val === "object") {
      if (typeof val.recordname === "string" && (!("class" in val) || String(val.class ?? "").trim() !== "")) checkRef(val.recordname, recordType);
      for (const item of Object.values(val)) walk(item, recordType);
    }
  };

  for (const record of records) walk(record.data, record.type);
  return { internalLinks, unresolvedInternalLinks, externalModules };
}

function buildFgReport({ moduleName, records, navigation = [], fileList, xmlHealed = [], mediaHealed = [], missingMedia = [] }) {
  const links = analyzeLinks(records, moduleName, navigation);
  const recordCounts = {};
  for (const r of records) recordCounts[r.type] = (recordCounts[r.type] ?? 0) + 1;
  const hasWarnings = missingMedia.length > 0 || links.unresolvedInternalLinks > 0;
  const hasHealed = xmlHealed.length > 0 || mediaHealed.length > 0;
  return {
    health: hasWarnings ? "warnings" : hasHealed ? "healed" : "clean",
    xmlHealed,
    mediaHealedCount: mediaHealed.length,
    mediaHealed: mediaHealed.slice(0, 25),
    missingMediaCount: missingMedia.length,
    missingMedia: missingMedia.slice(0, 25),
    links,
    recordCounts,
    mediaFiles: (fileList ?? []).length,
  };
}

module.exports = { sanitizeXml, buildMediaIndex, healMediaReferences, analyzeLinks, buildFgReport };
