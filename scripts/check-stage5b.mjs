// Stage 5B Cross-Product KPACK v3 / game.json v2 Verification & Fixture Builder
// Verifies:
//   1. Codex's 4 regression probes (Inn navigation, strict nested link check, Sidecar IDs & explicit uselighting=0)
//   2. Fixture A: The Lantern Inn (+ Companion + Missing Media variant + non-zero matrix offset, wall/door/secret/window/terrain/light/mask/pins)
//   3. Fixture B: Foundry VTT NeDB counterpart (Journal, Actor, Item, RollTable, Scene, @UUID)
//   4. Fixture C: game.json v2 core + supplement + negative cases (duplicate game+ruleset, version 99, path traversal, ambiguous case-folded media)
//   5. Clean-room @maelstrom/kpack-tools execution with ONLY fflate + @xmldom/xmldom
//   6. Repeat-build semanticDigest parity + offline read with source deleted
//
// Pass --handoff <dir> to emit the complete redistributable handoff bundle for Codex/Core.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { zipSync, unzipSync, strToU8 } from "fflate";

const require = createRequire(import.meta.url);
const repoRoot = process.cwd();
const tools = require(path.join(repoRoot, "packages", "kpack-tools", "index.cjs"));
const packs = require(path.join(repoRoot, "electron", "packs.cjs"));
const fgModule = require(path.join(repoRoot, "electron", "importers", "fgModule.cjs"));
const fgMaps = require(path.join(repoRoot, "electron", "importers", "fgMaps.cjs"));

// Pure-JS PNG generator (zero sharp dependency!) for arbitrary solid RGB dimensions
function makePng(width, height, rgb = [32, 68, 98]) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y++) {
    const off = y * rowSize;
    raw[off] = 0;
    for (let x = 0; x < width; x++) {
      raw[off + 1 + x * 3] = rgb[0];
      raw[off + 2 + x * 3] = rgb[1];
      raw[off + 3 + x * 3] = rgb[2];
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function zipFolder(dir) {
  const entries = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else entries[path.relative(dir, p).replaceAll("\\", "/")] = new Uint8Array(fs.readFileSync(p));
    }
  };
  walk(dir);
  return zipSync(Object.fromEntries(Object.keys(entries).sort().map((k) => [k, entries[k]])), { level: 6 });
}

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

const handoffIdx = process.argv.indexOf("--handoff");
const handoffDir = handoffIdx >= 0 && process.argv[handoffIdx + 1] ? path.resolve(process.argv[handoffIdx + 1]) : "";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-stage5b-"));

try {
  const png1200 = makePng(1200, 800, [32, 68, 98]);
  const png256 = makePng(256, 256, [120, 84, 42]);
  const srcRoot = path.join(tmp, "sources");
  const outRoot = path.join(tmp, "compiled");
  const outRepeat = path.join(tmp, "compiled-repeat");
  fs.mkdirSync(srcRoot, { recursive: true });
  fs.mkdirSync(outRoot, { recursive: true });
  fs.mkdirSync(outRepeat, { recursive: true });

  // =========================================================================
  // 1. Codex Regression Probes: Inn (with & without invalid link) + Sidecar (folder & .mod zip)
  // =========================================================================
  const probeInn = path.join(srcRoot, "probe-inn");
  fs.mkdirSync(probeInn, { recursive: true });
  fs.writeFileSync(path.join(probeInn, "definition.xml"), "<root><name>The Lantern Inn</name><ruleset>5E</ruleset></root>");
  fs.writeFileSync(
    path.join(probeInn, "db.xml"),
    `<root>
      <library><inn><name type="string">Inn</name><entries><guards><librarylink type="windowreference"><class>list</class><recordname>list.guards</recordname></librarylink></guards></entries></inn></library>
      <list><guards><name type="string">Guards</name><recordtype type="string">npc</recordtype></guards></list>
      <npc><guard><name type="string">Guard</name><features><first><name type="string">Alert</name></first></features></guard></npc>
      <pregencharsheet><id-00001><name type="string">Scout</name></id-00001></pregencharsheet>
      <encounter><hall><name type="string">Hall</name><text type="formattedtext"><p><link class="npc" recordname="npc.guard.features.first">Valid</link><link class="npc" recordname="npc.guard.features.missing">Invalid</link></p></text></hall></encounter>
    </root>`,
  );
  fs.writeFileSync(path.join(probeInn, "common.xml"), `<root><item><key><name type="string">Inn key</name></key></item></root>`);

  const probeInnClean = path.join(srcRoot, "probe-inn-clean");
  fs.cpSync(probeInn, probeInnClean, { recursive: true });
  fs.writeFileSync(
    path.join(probeInnClean, "db.xml"),
    fs.readFileSync(path.join(probeInnClean, "db.xml"), "utf8").replace(/<link[^>]*missing[^>]*>Invalid<\/link>/, ""),
  );

  const probeSidecar = path.join(srcRoot, "probe-sidecar");
  fs.mkdirSync(path.join(probeSidecar, "images"), { recursive: true });
  fs.writeFileSync(path.join(probeSidecar, "definition.xml"), "<root><name>Sidecar</name><ruleset>5E</ruleset></root>");
  for (const name of ["Hall_A", "Hall-A", "Hall B"]) {
    fs.writeFileSync(path.join(probeSidecar, "images", `${name}.png`), png1200);
    fs.writeFileSync(
      path.join(probeSidecar, "images", `${name}.xml`),
      `<root><gridsize>50,50</gridsize><gridoffset>7,11</gridoffset><uselighting type="number">0</uselighting><occluders><occluder><points>-100,50,100,50</points></occluder></occluders></root>`,
    );
  }
  const probeSidecarMod = path.join(srcRoot, "probe-sidecar.mod");
  fs.writeFileSync(probeSidecarMod, zipFolder(probeSidecar));

  const resInn = tools.compile(probeInn, { outDir: outRoot, fileName: "Probe-Inn" });
  const resInnClean = tools.compile(probeInnClean, { outDir: outRoot, fileName: "Probe-Inn-Clean" });
  const resSidecarFolder = tools.compile(probeSidecar, { outDir: outRoot, fileName: "Probe-Sidecar-Folder" });
  const resSidecarFolder2 = tools.compile(probeSidecar, { outDir: outRepeat, fileName: "Probe-Sidecar-Folder" });
  const resSidecarZip = tools.compile(probeSidecarMod, { outDir: outRoot, fileName: "Probe-Sidecar-Zip" });

  assert.equal(resInn.verification.records, 4, "Inn must keep 4 ordinary records");
  assert.equal(resInn.verification.navigation, 3, "Inn must keep 3 navigation targets");
  assert.equal(resInn.verification.brokenInternalLinks, 1, "Inn must flag exactly 1 invalid nested link");
  assert.equal(resInn.status, "Review");
  assert.equal(resInnClean.verification.brokenInternalLinks, 0, "Removing invalid link must clear finding");
  assert.equal(resInnClean.status, "Pass");

  // Private pregen must keep pregencharsheet navigation visibility="gm"
  const innPackRead = packs.readPack(resInn.file);
  const pregenNav = innPackRead.navigation.find((n) => n.data?.fgPath === "pregencharsheet@The Lantern Inn");
  assert.equal(pregenNav?.visibility, "gm", "Private pregen collection must stay gm-only");

  assert.equal(resSidecarFolder.status, "Pass");
  assert.equal(resSidecarFolder.verification.records, 3, "Sidecar folder must emit 3 distinct maps");
  assert.equal(resSidecarZip.verification.records, 3, "Sidecar .mod zip must emit 3 distinct maps");
  assert.equal(resSidecarFolder.semanticDigest, resSidecarFolder2.semanticDigest, "Repeat builds must produce identical semanticDigest");
  const sidePackRead = packs.readPack(resSidecarFolder.file);
  assert.deepEqual(sidePackRead.records.map((r) => r.data.image.uselighting), [0, 0, 0], "Explicit uselighting=0 must be preserved");
  assert.equal(sidePackRead.records.every((r) => r.data.scene?.sceneVersion === 1 && r.data.scene?.coordSpace === "top-left-px"), true);
  assert.deepEqual(sidePackRead.records[0].data.scene.walls[0].c, [500, 350, 700, 350]);

  // Verify Sidecar .mod ZIP ALSO projects data.scene identically (and legacy file ext never leaks @Sidecar!)
  const sideZipRead = packs.readPack(resSidecarZip.file);
  assert.equal(sideZipRead.records.every((r) => r.data.scene?.sceneVersion === 1 && r.data.scene?.coordSpace === "top-left-px"), true, "Sidecar .mod ZIP must project data.scene for all 3 maps");
  assert.deepEqual(sideZipRead.records[0].data.scene.walls[0].c, [500, 350, 700, 350]);
  const sideZipLegacy = fgMaps.imageScene(sideZipRead.records[0], resSidecarZip.file, "hall", resSidecarZip.file, new Map(), () => null, { skipProjection: true });
  assert.equal(sideZipLegacy.file, "hall.png", "Legacy fgMaps file extension must strip @Book qualifier");

  // =========================================================================
  // 2. Fixture A: Full Synthetic "The Lantern Inn" + Companion + Missing Media Variant
  // =========================================================================
  const fixAComp = path.join(srcRoot, "fixture-a-companion");
  fs.mkdirSync(path.join(fixAComp, "images"), { recursive: true });
  fs.writeFileSync(path.join(fixAComp, "images", "innkeeper.png"), png256);
  fs.writeFileSync(path.join(fixAComp, "definition.xml"), "<root><name>Lantern Companion</name><ruleset>5E</ruleset><author>Maelstrom Stage 5B</author></root>");
  fs.writeFileSync(
    path.join(fixAComp, "db.xml"),
    `<root><npc><innkeeper><name type="string">Bram the Innkeeper</name><ac type="number">11</ac><hp type="number">14</hp><picture type="string">images/innkeeper.png</picture></innkeeper></npc></root>`,
  );

  const fixA = path.join(srcRoot, "fixture-a-lantern-inn");
  fs.mkdirSync(path.join(fixA, "images"), { recursive: true });
  fs.writeFileSync(path.join(fixA, "images", "inn-floor.png"), png1200);
  fs.writeFileSync(path.join(fixA, "images", "handout-crest.png"), png256);
  fs.writeFileSync(path.join(fixA, "definition.xml"), "<root><name>The Lantern Inn Full</name><ruleset>5E</ruleset><author>Maelstrom Stage 5B</author></root>");
  fs.writeFileSync(
    path.join(fixA, "db.xml"),
    `<root>
      <library><lantern><name type="string">The Lantern Inn</name><entries><npcs><librarylink type="windowreference"><class>list</class><recordname>list.npcs</recordname></librarylink></npcs></entries></lantern></library>
      <list><npcs><name type="string">Inn NPCs</name><recordtype type="string">npc</recordtype></npcs></list>
      <reference>
        <refmanualindex>
          <chapters>
            <id-00001>
              <name type="string">Chapter 1: Arrival</name>
              <order type="number">1</order>
              <refpages>
                <id-00001><name type="string">Direct Chapter Intro</name><order type="number">0</order><text type="formattedtext"><p>Direct chapter-level inline page.</p></text></id-00001>
              </refpages>
              <subchapters>
                <id-00001>
                  <name type="string">The Common Room</name>
                  <order type="number">1</order>
                  <refpages>
                    <id-00001>
                      <name type="string">Welcome to the Lantern</name>
                      <order type="number">1</order>
                      <listlink type="windowreference"><class>reference_manualtextwide</class><recordname>reference.refmanualdata.welcome@The Lantern Inn Full</recordname></listlink>
                    </id-00001>
                  </refpages>
                </id-00001>
              </subchapters>
            </id-00001>
          </chapters>
        </refmanualindex>
        <refmanualdata>
          <welcome>
            <name type="string">Welcome to the Lantern</name>
            <blocks>
              <id-00001>
                <blocktype type="string">singletext</blocktype>
                <order type="number">1</order>
                <text type="formattedtext"><p>Meet <link class="npc" recordname="npc.innkeeper@Lantern Companion">Bram</link> or inspect the <link class="reference_manualtextwide" recordname="reference.refmanualdata.secret_cellar@The Lantern Inn Full">Hidden Cellar</link>.</p></text>
              </id-00001>
            </blocks>
          </welcome>
          <secret_cellar>
            <name type="string">Unlisted Secret Cellar</name>
            <blocks>
              <id-00001><blocktype type="string">singletext</blocktype><order type="number">1</order><text type="formattedtext"><p>GM secret cellar notes not listed in contents.</p></text></id-00001>
            </blocks>
          </secret_cellar>
        </refmanualdata>
      </reference>
      <npc>
        <category name="Taproom"><id-00001><name type="string">Guard</name><ac type="number">15</ac><hp type="number">11</hp></id-00001></category>
        <category name="Cellar"><id-00002><name type="string">Guard</name><ac type="number">16</ac><hp type="number">18</hp></id-00002></category>
      </npc>
      <item><lantern><name type="string">Brass Lantern</name><cost type="string">5 gp</cost></lantern></item>
      <treasureparcels><id-00001><name type="string">Cellar Chest</name><coinlist><id-00001><amount type="number">25</amount><description type="string">GP</description></id-00001></coinlist></id-00001></treasureparcels>
      <encounter><id-00001><name type="string">01. Taproom Ambush</name><text type="formattedtext"><p>GM-only ambush description.</p></text></id-00001></encounter>
      <battle><id-00001><name type="string">Taproom Fight</name><npclist><id-00001><count type="number">2</count><name type="string">Guard</name><link type="windowreference"><class>npc</class><recordname>npc.id-00001@The Lantern Inn Full</recordname></link></id-00001></npclist></id-00001></battle>
      <tables><id-00001><name type="string">Rumors</name><dice type="string">d6</dice><tablerows><id-00001><fromrange type="number">1</fromrange><torange type="number">2</torange><results><id-00001><result type="string">Rats in the cellar.</result></id-00001></results></id-00001><id-00002><fromrange type="number">3</fromrange><torange type="number">6</torange><results><id-00001><result type="string">Ghostly lanterns on the moor.</result></id-00001></results></id-00002></tablerows></id-00001></tables>
      <image>
        <id-00001>
          <name type="string">Lantern Inn Ground Floor</name>
          <image type="image">
            <grid>on</grid>
            <gridsize>50,50</gridsize>
            <gridoffset>12,18</gridoffset>
            <uselighting>on</uselighting>
            <layers>
              <layer>
                <name>Base</name>
                <id>0</id>
                <type>image</type>
                <bitmap>images/inn-floor.png</bitmap>
                <matrix>1,0,0,0,0,1,0,0,0,0,1,0,600,-400,0,1</matrix>
                <occluders>
                  <occluder><id>1</id><points>100,-100,400,-100</points></occluder>
                  <occluder><id>2</id><points>400,-100,450,-100</points><toggleable /></occluder>
                  <occluder><id>3</id><points>450,-100,500,-100</points><toggleable /><hidden /></occluder>
                  <occluder><id>4</id><points>500,-100,550,-100</points><allow_vision /></occluder>
                  <occluder><id>5</id><points>200,-200,300,-200</points><terrain /></occluder>
                </occluders>
                <lights>
                  <light><id>1</id><position>300,-250</position><range>4,1,8,0.5</range><color>#FFFFAA44</color><on>true</on></light>
                </lights>
              </layer>
              <layer>
                <name>Pin Story</name>
                <id>1</id>
                <type>shortcut</type>
                <matrix>1,0,0,0,0,1,0,0,0,0,1,0,250,-150,0,1</matrix>
                <shortcut><class>encounter</class><recordname>encounter.id-00001@The Lantern Inn Full</recordname></shortcut>
              </layer>
              <layer>
                <name>Pin Cellar</name>
                <id>2</id>
                <type>shortcut</type>
                <matrix>1,0,0,0,0,1,0,0,0,0,1,0,700,-500,0,1</matrix>
                <shortcut><class>reference_manualtextwide</class><recordname>reference.refmanualdata.secret_cellar@The Lantern Inn Full</recordname></shortcut>
              </layer>
              <layer>
                <name>Mist</name>
                <id>3</id>
                <type>effect</type>
                <effect>myst</effect>
                <masks><mask><points>100,-100,500,-100,500,-400,100,-400</points></mask></masks>
              </layer>
            </layers>
          </image>
        </id-00001>
      </image>
    </root>`,
  );
  fs.writeFileSync(
    path.join(fixA, "common.xml"),
    `<root><image><id-00002><name type="string">Inn Crest Handout</name><public /><image type="image"><layers><layer><name>Crest</name><type>image</type><bitmap>images/handout-crest.png</bitmap></layer></layers></image></id-00002></image></root>`,
  );

  // Negative variant: intentionally missing bitmap
  const fixAMissing = path.join(srcRoot, "fixture-a-missing-media");
  fs.cpSync(fixA, fixAMissing, { recursive: true });
  fs.rmSync(path.join(fixAMissing, "images", "handout-crest.png"));

  const resFixAComp = tools.compile(fixAComp, { outDir: outRoot, fileName: "Fixture-A-Companion" });
  const resFixA = tools.compile(fixA, { outDir: outRoot, fileName: "Fixture-A-Lantern-Inn" });
  const resFixAMissing = tools.compile(fixAMissing, { outDir: outRoot, fileName: "Fixture-A-Missing-Media" });

  assert.equal(resFixAComp.status, "Pass");
  assert.equal(resFixA.status, "Pass", `Fixture A must pass cleanly: ${JSON.stringify(resFixA.verification.findings)}`);
  assert.deepEqual(resFixA.verification.externalDependencies, ["Lantern Companion"]);
  assert.equal(resFixAMissing.status, "Review");
  assert.equal(resFixAMissing.verification.missingMedia, 1);

  // Verify Fixture A non-zero matrix map projection vs legacy fgMaps parity (0.0 px error!)
  const fixAPack = packs.readPack(resFixA.file);
  const innMap = fixAPack.records.find((r) => r.name === "Lantern Inn Ground Floor");
  assert.ok(innMap?.data?.scene, "Fixture A map must include data.scene projection");
  const projScene = fgMaps.imageScene(innMap, resFixA.file, "inn-proj");
  const rawScene = fgMaps.imageScene(innMap, resFixA.file, "inn-raw", resFixA.file, new Map(), () => null, { skipProjection: true });
  assert.equal(projScene.fromProjection, true);
  assert.deepEqual(projScene.scene.walls, rawScene.scene.walls, "Projected walls must match legacy transform bit-for-bit");
  assert.deepEqual(projScene.scene.lights, rawScene.scene.lights, "Projected lights must match legacy transform bit-for-bit");
  assert.deepEqual(projScene.pins, rawScene.pins, "Projected pins must match legacy transform bit-for-bit");
  assert.equal(projScene.scene.walls.length, 5, "Wall + door + secret door + window + terrain = 5 segments");
  assert.deepEqual(projScene.scene.walls[0].c, [100, 100, 400, 100], "Non-zero base matrix (600,-400) transforms (100,-100)->(100,100)");

  // Fixture A2: repeated <groups>, loose <linklist>, and modified hit dice (@maelstrom/kpack-tools 0.1.6)
  const fixAGroups = path.join(srcRoot, "fixture-a2-groups-links-hd");
  fs.mkdirSync(fixAGroups, { recursive: true });
  fs.writeFileSync(path.join(fixAGroups, "definition.xml"), "<root><name>Forest</name><ruleset>CoreRPG</ruleset></root>");
  const grpXml = (name, n) => `<section><description>${name}</description><index><row${n}><link type="windowreference"><class>table</class><recordname>tables.id-0000${n}</recordname></link></row${n}></index><spells><entry${n}><name>${name}</name></entry${n}></spells></section>`;
  const diceCases = ["1+2 (d8)", "3 (d10)+1", "5 - 2 (D6)", "2d12 + 3", "2 (d8)", "unknown", "1 (d8)+2 extra"];
  const npcXml = diceCases.map((hd, i) => `<probe${i}><name>Test ${i}</name><monsterac type="number">12</monsterac><hd type="string">${hd}</hd></probe${i}>`).join("");
  const rowXml = `<tablerows><id-00001><fromrange type="number">1</fromrange><torange type="number">6</torange><results><id-00001><result type="string">Drizzle</result></id-00001></results></id-00001></tablerows>`;
  fs.writeFileSync(
    path.join(fixAGroups, "db.xml"),
    `<root><npc>${npcXml}</npc><lists><table><bycategory><groups>${grpXml("Rain", 1)}${grpXml("Mist", 2)}</groups></bycategory></table></lists><tables><id-00001><name>Rain</name>${rowXml}<text type="formattedtext"><p>Clouds</p></text><linklist><link class="table" recordname="tables.id-00002">Mist</link><link class="table" recordname="tables.id-00001">Rain</link></linklist></id-00001><id-00002><name>Mist</name>${rowXml}</id-00002></tables></root>`,
  );
  const resFixAGroups = tools.compile(fixAGroups, { outDir: outRoot, fileName: "Fixture-A2-Groups-Links-HD" });
  assert.equal(resFixAGroups.status, "Pass", `Fixture A2 must pass cleanly: ${JSON.stringify(resFixAGroups.verification.findings)}`);
  const grpPack = packs.readPack(resFixAGroups.file);
  const expectedHd = ["1d8+2", "3d10+1", "5D6-2", "2d12+3", "2d8", "unknown", "1 (d8)+2 extra"];
  const allGrp = [...grpPack.records, ...(grpPack.navigation ?? [])];
  const findRec = (p) => allGrp.find((r) => r.data?.fgPath === `${p}@Forest` || r.data?.fgPath === p || r.id === `${p}@Forest` || r.id === p);
  for (const [i, expr] of expectedHd.entries()) {
    const rec = findRec(`npc.probe${i}`);
    assert.equal(rec?.data?.hd, expr, `HD case ${i} (${diceCases[i]})`);
    if ([0, 1, 2, 4].includes(i)) {
      assert.equal(rec?.data?.hdtext, diceCases[i]);
      assert.equal(rec?.data?.bth, parseInt(diceCases[i], 10));
    }
  }
  const secRec = findRec("lists.table");
  const sec = secRec?.data?.bycategory?.groups?.section;
  assert.equal(sec?.description, "Mist");
  assert.deepEqual(Object.keys(sec?.spells ?? {}), ["entry1", "entry2"]);
  assert.deepEqual(Object.keys(sec?.index ?? {}), ["row1", "row2"]);
  const tbl1 = findRec("tables.id-00001");
  assert.match(tbl1?.data?.text ?? "", /<p>Clouds<\/p><linklist>/);
  assert.deepEqual([...(tbl1?.data?.text ?? "").matchAll(/recordname="([^"]+)"/g)].map((m) => m[1]), ["tables.id-00002", "tables.id-00001"]);

  // =========================================================================
  // 3. Fixture B: Foundry VTT Counterpart (NeDB v10)
  // =========================================================================
  const fixB = path.join(srcRoot, "fixture-b-foundry-inn");
  fs.mkdirSync(path.join(fixB, "packs"), { recursive: true });
  fs.mkdirSync(path.join(fixB, "maps"), { recursive: true });
  fs.writeFileSync(path.join(fixB, "maps", "inn.png"), png1200);
  fs.writeFileSync(
    path.join(fixB, "module.json"),
    JSON.stringify({
      id: "lantern-inn-foundry",
      title: "The Lantern Inn (Foundry)",
      version: "1.0.0",
      relationships: { systems: [{ id: "dnd5e" }] },
      packs: [
        { name: "actors", label: "Actors", path: "packs/actors.db", type: "Actor", system: "dnd5e" },
        { name: "items", label: "Items", path: "packs/items.db", type: "Item", system: "dnd5e" },
        { name: "journals", label: "Journals", path: "packs/journals.db", type: "JournalEntry" },
        { name: "tables", label: "Tables", path: "packs/tables.db", type: "RollTable" },
        { name: "scenes", label: "Scenes", path: "packs/scenes.db", type: "Scene" },
      ],
    }, null, 2),
  );
  fs.writeFileSync(
    path.join(fixB, "packs", "actors.db"),
    `${JSON.stringify({ _id: "act0000000000001", name: "Taproom Guard", type: "npc", system: { attributes: { ac: { value: 15 }, hp: { value: 11, max: 11 } }, details: { cr: 0.125 } } })}\n`,
  );
  fs.writeFileSync(
    path.join(fixB, "packs", "items.db"),
    `${JSON.stringify({ _id: "itm0000000000001", name: "Brass Lantern", type: "loot", system: { price: { value: 5, denomination: "gp" }, description: { value: "<p>A warm brass lantern.</p>" } } })}\n`,
  );
  fs.writeFileSync(
    path.join(fixB, "packs", "journals.db"),
    `${JSON.stringify({ _id: "jrn0000000000001", name: "The Lantern Inn", pages: [{ _id: "pg001", name: "Taproom", type: "text", text: { content: "<p>Guarded by @UUID[Actor.act0000000000001]{Taproom Guard}.</p>" } }] })}\n`,
  );
  fs.writeFileSync(
    path.join(fixB, "packs", "tables.db"),
    `${JSON.stringify({ _id: "tbl0000000000001", name: "Inn Rumors", formula: "1d6", results: [{ range: [1, 3], text: "Rats below." }, { range: [4, 6], text: "Strange fog." }] })}\n`,
  );
  fs.writeFileSync(
    path.join(fixB, "packs", "scenes.db"),
    `${JSON.stringify({ _id: "scn0000000000001", name: "Lantern Inn Scene", width: 1200, height: 800, grid: { size: 50, type: 1, distance: 5, units: "ft" }, background: { src: "modules/lantern-inn-foundry/maps/inn.png" }, walls: [{ _id: "w1", c: [100, 100, 400, 100], move: 20, sight: 20, door: 0 }], lights: [{ _id: "l1", x: 300, y: 250, config: { bright: 20, dim: 40, color: "#FFAA44" } }] })}\n`,
  );
  const resFixB = tools.compile(fixB, { outDir: outRoot, fileName: "Fixture-B-Foundry-Inn" });
  assert.equal(resFixB.status, "Pass", `Fixture B must pass: ${JSON.stringify(resFixB.verification.findings)}`);

  // =========================================================================
  // 4. Fixture C: game.json v2 Core + Supplement + Negative / Blocked Cases
  // =========================================================================
  const fixCCoreFile = path.join(outRoot, "Fixture-C-Core.kpack");
  const coreGame = {
    format: "maelstrom-game",
    version: 2,
    profile: "custom",
    id: "lantern2d6",
    name: "Lantern 2d6",
    dice: { tray: ["d6", "d6"] },
    defaults: { name: "", hp: { current: 8, max: 8 }, grit: 2, notes: "" },
    derive: [{ set: "hp.max", expr: "max(1, hp.max)" }],
    rolls: { check: { label: "Lantern Roll", dice: "2d6", compare: "gte", defaultTarget: 8 } },
    combat: { initiative: { dice: "2d6", mod: "0" }, hpPath: "hp.current", hpMaxPath: "hp.max", acPath: "grit" },
    sheet: { blank: true, tabs: [{ id: "main", label: "Main", parts: [{ kind: "text", label: "Name", into: "name", free: true }, { kind: "number", label: "Grit", into: "grit", roll: "check" }] }] },
  };
  const coreManifest = { format: "kraken-pack", version: 3, name: "Lantern 2d6 Core", title: "Lantern 2d6 Core", ruleset: "Lantern 2d6", kind: "rules", hasBook: false, hasStory: false, records: 0, pictures: [] };
  fs.writeFileSync(fixCCoreFile, zipSync({ "kraken-pack.json": strToU8(JSON.stringify(coreManifest, null, 2)), "records.json": strToU8("[]"), "game.json": strToU8(JSON.stringify(coreGame, null, 2)) }));
  const verifyCore = tools.verify(fixCCoreFile);
  const smokeCore = await tools.ruleset("smoke", { path: fixCCoreFile });
  assert.equal(verifyCore.status, "Pass");
  assert.equal(smokeCore.ok, true);

  // Negative 1: duplicate game.json + ruleset.json -> Blocked
  const negDupGame = path.join(outRoot, "Neg-Duplicate-Game.kpack");
  fs.writeFileSync(negDupGame, zipSync({ "kraken-pack.json": strToU8(JSON.stringify(coreManifest)), "records.json": strToU8("[]"), "game.json": strToU8(JSON.stringify(coreGame)), "ruleset.json": strToU8(JSON.stringify(coreGame)) }));
  const vNegDup = tools.verify(negDupGame);
  assert.equal(vNegDup.status, "Blocked");
  assert.ok(vNegDup.findings.some((f) => f.code === "GAME_DUPLICATE_DEFINITION"));

  // Negative 2: unsupported version 99 -> Blocked
  const negVer99 = path.join(outRoot, "Neg-Future-Version99.kpack");
  fs.writeFileSync(negVer99, zipSync({ "kraken-pack.json": strToU8(JSON.stringify({ ...coreManifest, version: 99 })), "records.json": strToU8("[]") }));
  const vNeg99 = tools.verify(negVer99);
  assert.equal(vNeg99.status, "Blocked");

  // Negative 3: unsafe path traversal in archive -> Blocked
  const negTraversal = path.join(outRoot, "Neg-Path-Traversal.kpack");
  fs.writeFileSync(negTraversal, zipSync({ "kraken-pack.json": strToU8(JSON.stringify(coreManifest)), "records.json": strToU8("[]"), "../escape.txt": strToU8("bad") }));
  const vNegTrav = tools.verify(negTraversal);
  assert.equal(vNegTrav.status, "Blocked");
  assert.ok(vNegTrav.findings.some((f) => f.code === "ARCHIVE_UNSAFE_PATH"));

  // Negative 4: ambiguous case-folded media -> Blocked
  const negAmbig = path.join(outRoot, "Neg-Ambiguous-Media.kpack");
  const ambigRecs = [{ id: "ambig:item.x", type: "item", name: "X", visibility: "all", source: "Ambig", data: { name: "X", picture: "images/MAP.png", fgPath: "item.x@Ambig" } }];
  fs.writeFileSync(negAmbig, zipSync({
    "kraken-pack.json": strToU8(JSON.stringify({ ...coreManifest, name: "Ambig", ruleset: "Any", records: 1, pictures: ["images/Map.png", "images/map.png"] })),
    "records.json": strToU8(JSON.stringify(ambigRecs)),
    "images/Map.png": png256,
    "images/map.png": png256,
  }));
  const vNegAmbig = tools.verify(negAmbig);
  assert.equal(vNegAmbig.status, "Blocked");
  assert.ok(vNegAmbig.findings.some((f) => f.code === "MEDIA_AMBIGUOUS_CASE"));

  // =========================================================================
  // 4b. Clean-Room Distributed Artifact Gate (extracted kpack-tools ZIP with ONLY fflate + @xmldom/xmldom)
  // =========================================================================
  execFileSync(process.execPath, [path.join(repoRoot, "packages", "kpack-tools", "build-artifact.mjs")], { stdio: "inherit" });
  const artifactZip = path.join(repoRoot, "packages", "kpack-tools", "dist", `kpack-tools-${tools.VERSION}.zip`);
  const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), "mvtt-kpack-tools-cleanroom-"));
  let cleanRoomEvidence;
  try {
    const toolDir = path.join(cleanDir, "tool");
    const unzipped = unzipSync(new Uint8Array(fs.readFileSync(artifactZip)));
    for (const [rel, data] of Object.entries(unzipped)) {
      const dest = path.join(toolDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
    }
    fs.cpSync(path.join(repoRoot, "node_modules", "fflate"), path.join(toolDir, "node_modules", "fflate"), { recursive: true });
    fs.cpSync(path.join(repoRoot, "node_modules", "@xmldom", "xmldom"), path.join(toolDir, "node_modules", "@xmldom", "xmldom"), { recursive: true });
    const fixtureCopy = path.join(cleanDir, "Fixture-C-Core.kpack");
    const zipCopy = path.join(cleanDir, "Probe-Sidecar-Zip.kpack");
    fs.copyFileSync(fixCCoreFile, fixtureCopy);
    fs.copyFileSync(resSidecarZip.file, zipCopy);

    const cli = path.join(toolDir, "cli.cjs");
    const runClean = (args) => JSON.parse(execFileSync(process.execPath, [cli, ...args], { cwd: cleanDir, encoding: "utf8" }));
    const cleanValidate = runClean(["ruleset", "validate", fixtureCopy]);
    const cleanSmoke = runClean(["ruleset", "smoke", fixtureCopy]);
    const cleanVerify = runClean(["verify", zipCopy]);

    assert.equal(cleanValidate.ok, true, "Clean-room CLI ruleset validate must pass");
    assert.equal(cleanValidate.id, "packlantern2d6");
    assert.equal(cleanSmoke.ok, true, "Clean-room CLI ruleset smoke must pass");
    assert.equal(cleanSmoke.smoke.tabCount, 1);
    assert.equal(cleanVerify.status, "Pass", "Clean-room CLI verify on Probe-Sidecar-Zip must Pass");

    cleanRoomEvidence = {
      artifact: path.basename(artifactZip),
      artifactSha256: sha256(artifactZip),
      deps: ["fflate", "@xmldom/xmldom"],
      rulesetValidate: cleanValidate,
      rulesetSmoke: cleanSmoke,
      sidecarZipVerifyStatus: cleanVerify.status,
    };
  } finally {
    fs.rmSync(cleanDir, { recursive: true, force: true });
  }

  // =========================================================================
  // 5. Optional: Emit Redistributable Handoff Bundle for Codex/Core
  // =========================================================================
  const summaryReport = {
    generatedAt: new Date().toISOString(),
    converterVersion: tools.VERSION,
    contractVersion: tools.CONTRACT_VERSION,
    cleanRoom: cleanRoomEvidence,
    probes: {
      innWithBrokenLink: { file: path.basename(resInn.file), status: resInn.status, records: resInn.verification.records, navigation: resInn.verification.navigation, brokenInternalLinks: resInn.verification.brokenInternalLinks, packDigest: resInn.packDigest, semanticDigest: resInn.semanticDigest },
      innClean: { file: path.basename(resInnClean.file), status: resInnClean.status, records: resInnClean.verification.records, navigation: resInnClean.verification.navigation, brokenInternalLinks: resInnClean.verification.brokenInternalLinks, packDigest: resInnClean.packDigest, semanticDigest: resInnClean.semanticDigest },
      sidecarFolder: { file: path.basename(resSidecarFolder.file), status: resSidecarFolder.status, records: resSidecarFolder.verification.records, projectedScenes: sidePackRead.records.filter((r) => Boolean(r.data.scene)).length, repeatSemanticMatch: resSidecarFolder.semanticDigest === resSidecarFolder2.semanticDigest, packDigest: resSidecarFolder.packDigest, semanticDigest: resSidecarFolder.semanticDigest },
      sidecarZip: { file: path.basename(resSidecarZip.file), status: resSidecarZip.status, records: resSidecarZip.verification.records, projectedScenes: sideZipRead.records.filter((r) => Boolean(r.data.scene)).length, packDigest: resSidecarZip.packDigest, semanticDigest: resSidecarZip.semanticDigest },
    },
    fixtures: {
      fixtureACompanion: { file: path.basename(resFixAComp.file), status: resFixAComp.status, records: resFixAComp.verification.records, packDigest: resFixAComp.packDigest, semanticDigest: resFixAComp.semanticDigest },
      fixtureALanternInn: { file: path.basename(resFixA.file), status: resFixA.status, records: resFixA.verification.records, navigation: resFixA.verification.navigation, externalDependencies: resFixA.verification.externalDependencies, wallCount: projScene.scene.walls.length, projectedFirstWall: projScene.scene.walls[0].c, packDigest: resFixA.packDigest, semanticDigest: resFixA.semanticDigest },
      fixtureAMissingMedia: { file: path.basename(resFixAMissing.file), status: resFixAMissing.status, missingMedia: resFixAMissing.verification.missingMedia, packDigest: resFixAMissing.packDigest },
      fixtureBFoundryInn: { file: path.basename(resFixB.file), status: resFixB.status, records: resFixB.verification.records, packDigest: resFixB.packDigest, semanticDigest: resFixB.semanticDigest },
      fixtureCCore: { file: path.basename(fixCCoreFile), status: verifyCore.status, smokeOk: smokeCore.ok, packDigest: verifyCore.packDigest, semanticDigest: verifyCore.semanticDigest },
      negatives: {
        duplicateGame: { status: vNegDup.status, codes: vNegDup.findings.map((f) => f.code) },
        futureVersion99: { status: vNeg99.status, codes: vNeg99.findings.map((f) => f.code) },
        pathTraversal: { status: vNegTrav.status, codes: vNegTrav.findings.map((f) => f.code) },
        ambiguousMedia: { status: vNegAmbig.status, codes: vNegAmbig.findings.map((f) => f.code) },
      },
    },
  };

  if (handoffDir) {
    fs.mkdirSync(handoffDir, { recursive: true });
    const stageHandoff = path.join(tmp, "handoff-stage");
    fs.mkdirSync(stageHandoff, { recursive: true });
    fs.cpSync(srcRoot, path.join(stageHandoff, "sources"), { recursive: true });
    fs.cpSync(outRoot, path.join(stageHandoff, "compiled"), { recursive: true });
    fs.copyFileSync(artifactZip, path.join(stageHandoff, path.basename(artifactZip)));
    fs.copyFileSync(`${artifactZip}.sha256`, path.join(stageHandoff, `${path.basename(artifactZip)}.sha256`));
    fs.writeFileSync(path.join(stageHandoff, "web-stage5b-report.json"), JSON.stringify(summaryReport, null, 2));

    // Write digests.sha256 for every file in compiled/ and artifact zip
    const digestLines = [];
    const walkFiles = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walkFiles(p);
        else if (/\.(kpack|zip|json)$/i.test(e.name)) {
          digestLines.push(`${sha256(p)}  ${path.relative(stageHandoff, p).replaceAll("\\", "/")}`);
        }
      }
    };
    walkFiles(stageHandoff);
    digestLines.sort();
    fs.writeFileSync(path.join(stageHandoff, "digests.sha256"), `${digestLines.join("\n")}\n`);

    const outZip = path.join(handoffDir, "Maelstrom-Stage-5B-Web-Handoff.zip");
    fs.writeFileSync(outZip, zipFolder(stageHandoff));
    fs.writeFileSync(`${outZip}.sha256`, `${sha256(outZip)}  ${path.basename(outZip)}\n`);
    console.log("HANDOFF BUNDLE:", outZip, "SHA256:", sha256(outZip));
  }

  console.log("ok stage5b: probes (Inn + Sidecar folder/zip), Fixture A (+ Companion + Missing Media + data.scene parity), Fixture B (Foundry), Fixture C (game.json v2 + 4 Blocked negatives) all passed");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
