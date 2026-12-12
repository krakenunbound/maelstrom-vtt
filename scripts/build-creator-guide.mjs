// The wiki owns the chapter bodies. The offline edition keeps numbered filenames
// so existing links, the standalone HTML reader and both manuals stay compatible.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Marked } from "marked";

const dir = new URL("../docs/creator-guide/", import.meta.url);
const read = url => readFileSync(url, "utf8").replace(/\r\n/g, "\n");
const check = process.argv.includes("--check");
const chapters = [
  ["overview", "Overview", "README"],
  ["ruleset-guide", "1. Ruleset Guide", "01-ruleset-guide", "building-a-ruleset", "Building a Drop-In Ruleset Pack"],
  ["schema-reference", "2. Schema & API", "02-schema-and-formula-reference", "ruleset-reference", "Schema, Formulas, Sheet Parts, Rolls & Combat Reference"],
  ["books-modules", "3. Books & Modules", "03-books-and-modules", "books-and-modules-guide", "Books, Adventures & Content Modules (`.kpack`)"],
  ["assets-theming", "4. Assets & CLI", "04-dice-sound-art-and-theming", "dice-sound-art-and-theming", "Dice Packs, Sound Packs, Art Assets, Theming & CLI Reference"],
  ["pack-play", "5. Dice & Characters", "05-pack-dice-and-characters", "pack-dice-and-characters", "Pack Dice and Character Creation"],
];
const esc = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function output(name, content) {
  const file = new URL(name, dir);
  if (existsSync(file) && read(file) === content) return;
  if (check) throw Error("Stale " + fileURLToPath(file) + ". Run npm run docs:build.");
  writeFileSync(file, content);
}

const nav = [], pages = [];
for (const [index, [id, label, file, source, title]] of chapters.entries()) {
  let md;
  if (source) {
    md = read(new URL("../wiki/" + source + ".md", dir)).replace(/^# .+/, "# Chapter " + index + ": " + title);
    for (const [, , dest, wiki] of chapters) {
      if (wiki) md = md.replaceAll("](" + wiki + ".md", "](" + dest + ".md");
    }
    output(file + ".md", md);
  } else {
    md = read(new URL(file + ".md", dir));
  }
  const links = [];
  const marked = new Marked({ renderer: {
    heading({depth, tokens}) {
      const html = this.parser.parseInline(tokens);
      const text = html.replace(/<[^>]+>/g, "");
      const anchor = id + "-" + text.toLowerCase().replace(/&amp;/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (depth === 2) links.push(`<a href="#${anchor}" onclick="jumpTo('${id}','${anchor}');return false;">${text}</a>`);
      return `<h${depth} id="${anchor}">${html}</h${depth}>\n`;
    },
    link({href, tokens}) {
      const target = chapters.find(([, , dest]) => href === dest + ".md");
      if (!target) return false;
      return `<a href="#ch-${target[0]}" onclick="showChapter('${target[0]}');return false;">${this.parser.parseInline(tokens)}</a>`;
    },
    code({text, lang}) {
      return `<div class="code-box"><div class="code-head"><span>${esc(lang || "text")}</span><button type="button" class="copy-btn" onclick="copyCode(this)">Copy</button></div><pre><code>${esc(text)}</code></pre></div>\n`;
    },
  }});
  const body = marked.parse(md).replaceAll("<table>", '<div class="tbl-wrap"><table>').replaceAll("</table>", "</table></div>");
  const active = index ? "" : " active";
  pages.push(`<article class="chapter${active}" id="ch-${id}" data-ch="${id}">${body}</article>`);
  nav.push(`<div class="nav-group"><button type="button" class="nav-chapter${active}" data-ch="${id}" onclick="showChapter('${id}')">${esc(label)}</button><div class="nav-subs" data-subs="${id}">${links.join("")}</div></div>`);
}
const shell = read(new URL("./creator-guide.template.html", import.meta.url));
output("index.html", shell.replace("<!-- NAV -->", () => nav.join("\n")).replace("<!-- PAGES -->", () => pages.join("\n")));
console.log("Offline guide " + (check ? "checked" : "built") + " from " + (chapters.length - 1) + " wiki chapters.");
